import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CLIMB_START_DURATION,
  ONEVONE_SPAWN,
  ONEVONE_WALL,
  ROUND_WIN_RESET_DELAY,
  SPECTATE_DURATION,
  createInitialOneVOneState,
  createStartWallCollisionPiece,
  evaluateWallTouch,
  formatSpectateSeconds,
  getOneVOneStarterRamps,
  stepOneVOneState,
  triggerBotDeathRoundWin,
  triggerPlayerDeathSpectate,
} from './onevoneLogic';
import { PLAYER_HEIGHT, PLAYER_RADIUS, resolvePlayerCollisions } from './gridLogic';

test('1v1 wall touch triggers only when BOTH player and bot press against their own side', () => {
  // Neither at wall (spawn distance)
  const spawnTouch = evaluateWallTouch(
    ONEVONE_SPAWN.playerX,
    0,
    ONEVONE_SPAWN.playerZ,
    ONEVONE_SPAWN.botX,
    0,
    ONEVONE_SPAWN.botZ,
    true,
  );
  assert.equal(spawnTouch.playerReady, false);
  assert.equal(spawnTouch.botReady, false);
  assert.equal(spawnTouch.bothReady, false);

  // Only bot pressed against North side
  const botOnly = evaluateWallTouch(
    ONEVONE_SPAWN.playerX,
    0,
    2.4,
    ONEVONE_SPAWN.botWallStandX,
    0,
    ONEVONE_SPAWN.botWallStandZ,
    true,
  );
  assert.equal(botOnly.playerReady, false);
  assert.equal(botOnly.botReady, true);
  assert.equal(botOnly.bothReady, false);

  // Only player pressed against South side
  const playerOnly = evaluateWallTouch(-0.75, 0, 0.58, 0.75, 0, -2.2, true);
  assert.equal(playerOnly.playerReady, true);
  assert.equal(playerOnly.botReady, false);
  assert.equal(playerOnly.bothReady, false);

  // Both pressed against opposite sides of the single wall -> ready!
  const both = evaluateWallTouch(-0.75, 0, 0.6, 0.75, 0, -0.62, true);
  assert.equal(both.playerReady, true);
  assert.equal(both.botReady, true);
  assert.equal(both.bothReady, true);

  // Too far sideways misses the 4m wall
  const offWidth = evaluateWallTouch(-3.5, 0, 0.6, 0.75, 0, -0.62, true);
  assert.equal(offWidth.playerReady, false);
  assert.equal(offWidth.bothReady, false);
});

test('1v1 state machine drops wall immediately when both touch, climbs upward, then starts fight', () => {
  let state = createInitialOneVOneState();
  assert.equal(state.phase, 'waiting_wall');
  assert.equal(state.wallActive, true);

  const botOnly = stepOneVOneState(state, 0.1, { playerReady: false, botReady: true, bothReady: false });
  assert.equal(botOnly.next.phase, 'waiting_wall');
  assert.equal(botOnly.next.wallActive, true);
  assert.equal(botOnly.events.wallDropped, false);

  const drop = stepOneVOneState(botOnly.next, 0.05, { playerReady: true, botReady: true, bothReady: true });
  assert.equal(drop.next.phase, 'climbing_start');
  assert.equal(drop.next.wallActive, false);
  assert.equal(drop.events.wallDropped, true);

  const midClimb = stepOneVOneState(drop.next, CLIMB_START_DURATION * 0.5, {
    playerReady: false,
    botReady: false,
    bothReady: false,
  });
  assert.equal(midClimb.next.phase, 'climbing_start');
  assert.equal(midClimb.events.fightStarted, false);

  const fight = stepOneVOneState(midClimb.next, CLIMB_START_DURATION, {
    playerReady: false,
    botReady: false,
    bothReady: false,
  });
  assert.equal(fight.next.phase, 'fighting');
  assert.equal(fight.events.fightStarted, true);
});

test('player death starts an exact 10-second spectate and auto-resets into next round', () => {
  const fightState = { ...createInitialOneVOneState(), phase: 'fighting' as const, wallActive: false };
  const state = triggerPlayerDeathSpectate(fightState);
  assert.equal(state.phase, 'spectating');
  assert.equal(state.botScore, 1);
  assert.equal(state.spectateRemaining, SPECTATE_DURATION);
  assert.equal(SPECTATE_DURATION, 10);
  assert.equal(formatSpectateSeconds(state.spectateRemaining), 10);

  // After 4.2s, still spectating with 6s ceil remaining
  const mid = stepOneVOneState(state, 4.2, { playerReady: false, botReady: false, bothReady: false });
  assert.equal(mid.next.phase, 'spectating');
  assert.equal(mid.events.roundResetNeeded, false);
  assert.equal(formatSpectateSeconds(mid.next.spectateRemaining), 6);

  // After remaining 5.8s, resets to Round 2 waiting at the Start Wall
  const done = stepOneVOneState(mid.next, 5.8, { playerReady: false, botReady: false, bothReady: false });
  assert.equal(done.next.phase, 'waiting_wall');
  assert.equal(done.next.wallActive, true);
  assert.equal(done.next.round, 2);
  assert.equal(done.events.roundResetNeeded, true);
});

test('bot death awards player a round win and resets after victory beat', () => {
  const start = { ...createInitialOneVOneState(), phase: 'fighting' as const, wallActive: false };
  const won = triggerBotDeathRoundWin(start);
  assert.equal(won.phase, 'round_win');
  assert.equal(won.playerScore, 1);

  const after = stepOneVOneState(won, ROUND_WIN_RESET_DELAY, {
    playerReady: false,
    botReady: false,
    bothReady: false,
  });
  assert.equal(after.next.phase, 'waiting_wall');
  assert.equal(after.next.round, 2);
  assert.equal(after.events.roundResetNeeded, true);
});

test('1v1 starter wall blocks crossing and starter ramps begin flush at z=0 in opposite lanes', () => {
  const wallPiece = createStartWallCollisionPiece();
  const blocked = resolvePlayerCollisions(-0.75, 0, 0.12, 0, 0, PLAYER_RADIUS, PLAYER_HEIGHT, [wallPiece]);
  assert.ok(blocked.z > 0.35, `Expected player to be held behind z=0 Start Wall, got z=${blocked.z}`);

  const ramps = getOneVOneStarterRamps();
  assert.equal(ramps.length, 2);
  // Player lane ramp (-2, 0, -2, dir=0) covers Player spawn X (-0.75) and begins at z=0
  assert.ok(ONEVONE_SPAWN.playerX >= ramps[0].x - 2 && ONEVONE_SPAWN.playerX <= ramps[0].x + 2);
  // Bot lane ramp (+2, 0, +2, dir=2) covers Bot spawn X (+0.75) and begins at z=0
  assert.ok(ONEVONE_SPAWN.botX >= ramps[1].x - 2 && ONEVONE_SPAWN.botX <= ramps[1].x + 2);

  // Verify the single Start Wall spans both player and bot touch positions
  assert.ok(Math.abs(ONEVONE_SPAWN.playerX - ONEVONE_WALL.x) < ONEVONE_WALL.halfWidth);
  assert.ok(Math.abs(ONEVONE_SPAWN.botX - ONEVONE_WALL.x) < ONEVONE_WALL.halfWidth);
});

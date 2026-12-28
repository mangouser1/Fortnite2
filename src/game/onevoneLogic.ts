import { BuildPieceData } from './types';
import { GRID_SIZE, WALL_HEIGHT, PIECE_THICKNESS } from './gridLogic';

/** Duration (seconds) the player spectates the living bot after dying. */
export const SPECTATE_DURATION = 10.0;
/** Brief opening climb phase right after the Start Wall disappears. */
export const CLIMB_START_DURATION = 1.65;
/** Brief victory beat after the player defeats the 1v1 bot before resetting round. */
export const ROUND_WIN_RESET_DELAY = 2.6;

/** Exact center & bounds of the single shared 1v1 Start Wall (spans x in [-2, +2], sits at z = 0). */
export const ONEVONE_WALL = {
  id: '__onevone_start_wall__',
  x: 0,
  y: 0,
  z: 0,
  halfWidth: GRID_SIZE * 0.5, // 2.0m (total 4.0m wide single wall)
  height: WALL_HEIGHT, // 3.6m tall
  halfThickness: PIECE_THICKNESS * 0.5 + 0.04, // slightly sturdier energy gate
  touchDistanceZ: 1.32, // distance from z=0 plane considered "pressed against wall"
  touchHalfWidthX: GRID_SIZE * 0.5 + 0.15, // slight margin at side edges
} as const;

/** Spawn coordinates facing each other across the single Start Wall at z = 0. */
export const ONEVONE_SPAWN = {
  // Player stands inside the x = -2 grid cell lane (x in [-4, 0]), facing -Z toward z = 0
  playerX: -0.75,
  playerY: 0,
  playerZ: 2.55,
  playerYaw: 0, // faces -Z (North)
  // Bot stands inside the x = +2 grid cell lane (x in [0, +4]), facing +Z toward z = 0
  botX: 0.75,
  botY: 0,
  botZ: -2.55,
  botYaw: Math.PI, // faces +Z (South)
  // Exact wall-touch target points
  botWallStandX: 0.75,
  botWallStandZ: -0.62,
} as const;

export type OneVOnePhase = 'waiting_wall' | 'climbing_start' | 'fighting' | 'round_win' | 'spectating';

export interface WallTouchState {
  playerReady: boolean;
  botReady: boolean;
  bothReady: boolean;
}

export interface OneVOneState {
  phase: OneVOnePhase;
  round: number;
  playerScore: number;
  botScore: number;
  playerReady: boolean;
  botReady: boolean;
  wallActive: boolean;
  phaseTimer: number;
  spectateRemaining: number;
  climbElapsed: number;
}

export function createInitialOneVOneState(): OneVOneState {
  return {
    phase: 'waiting_wall',
    round: 1,
    playerScore: 0,
    botScore: 0,
    playerReady: false,
    botReady: false,
    wallActive: true,
    phaseTimer: 0,
    spectateRemaining: 0,
    climbElapsed: 0,
  };
}

/**
 * Pure check for whether both the player (South, z > 0) and bot (North, z < 0)
 * are pressed right up against their respective sides of the single 1v1 Start Wall.
 */
export function evaluateWallTouch(
  playerX: number,
  playerY: number,
  playerZ: number,
  botX: number,
  botY: number,
  botZ: number,
  botAlive: boolean,
): WallTouchState {
  const playerReady =
    Math.abs(playerX - ONEVONE_WALL.x) <= ONEVONE_WALL.touchHalfWidthX &&
    playerY < ONEVONE_WALL.height * 0.8 &&
    playerZ > 0 &&
    playerZ - ONEVONE_WALL.z <= ONEVONE_WALL.touchDistanceZ;

  const botReady =
    botAlive &&
    Math.abs(botX - ONEVONE_WALL.x) <= ONEVONE_WALL.touchHalfWidthX &&
    botY < ONEVONE_WALL.height * 0.8 &&
    botZ < 0 &&
    ONEVONE_WALL.z - botZ <= ONEVONE_WALL.touchDistanceZ;

  return {
    playerReady,
    botReady,
    bothReady: playerReady && botReady,
  };
}

/** Virtual solid BuildPieceData representing the 1v1 Start Wall for exact collision reuse. */
export function createStartWallCollisionPiece(): BuildPieceData {
  return {
    id: ONEVONE_WALL.id,
    slot: {
      type: 'wall',
      x: ONEVONE_WALL.x,
      y: ONEVONE_WALL.y,
      z: ONEVONE_WALL.z,
      dir: 0,
      key: `onevone_wall:0:0:0:0`,
    },
    rows: 3,
    cols: 3,
    cutMask: [false, false, false, false, false, false, false, false, false],
  };
}

/** Returns the symmetric twin starter ramps spawned the instant the Start Wall vanishes. */
export function getOneVOneStarterRamps(): Array<{
  type: 'stairs';
  x: number;
  y: number;
  z: number;
  dir: 0 | 2;
}> {
  return [
    // Player lane (x in [-4, 0], centered at -2): starts at z=0 (y=0), climbs North (-Z) to z=-4 (y=3.6)
    { type: 'stairs', x: -2, y: 0, z: -2, dir: 0 },
    // Bot lane (x in [0, +4], centered at +2): starts at z=0 (y=0), climbs South (+Z) to z=+4 (y=3.6)
    { type: 'stairs', x: 2, y: 0, z: 2, dir: 2 },
  ];
}

export interface OneVOneStepEvents {
  wallDropped: boolean;
  fightStarted: boolean;
  roundResetNeeded: boolean;
}

/** Advances the 1v1 phase state machine deterministically (pure function for unit testing). */
export function stepOneVOneState(
  state: OneVOneState,
  dt: number,
  touch: WallTouchState,
): { next: OneVOneState; events: OneVOneStepEvents } {
  const events: OneVOneStepEvents = {
    wallDropped: false,
    fightStarted: false,
    roundResetNeeded: false,
  };
  const next: OneVOneState = { ...state };

  if (next.phase === 'waiting_wall') {
    next.playerReady = touch.playerReady;
    next.botReady = touch.botReady;
    if (touch.bothReady) {
      next.phase = 'climbing_start';
      next.wallActive = false;
      next.climbElapsed = 0;
      next.phaseTimer = CLIMB_START_DURATION;
      events.wallDropped = true;
    }
    return { next, events };
  }

  if (next.phase === 'climbing_start') {
    next.climbElapsed += dt;
    next.phaseTimer = Math.max(0, next.phaseTimer - dt);
    if (next.phaseTimer <= 0) {
      next.phase = 'fighting';
      events.fightStarted = true;
    }
    return { next, events };
  }

  if (next.phase === 'spectating') {
    next.spectateRemaining = Math.max(0, next.spectateRemaining - dt);
    if (next.spectateRemaining <= 0) {
      next.round += 1;
      next.phase = 'waiting_wall';
      next.wallActive = true;
      next.playerReady = false;
      next.botReady = false;
      next.phaseTimer = 0;
      next.climbElapsed = 0;
      events.roundResetNeeded = true;
    }
    return { next, events };
  }

  if (next.phase === 'round_win') {
    next.phaseTimer = Math.max(0, next.phaseTimer - dt);
    if (next.phaseTimer <= 0) {
      next.round += 1;
      next.phase = 'waiting_wall';
      next.wallActive = true;
      next.playerReady = false;
      next.botReady = false;
      next.climbElapsed = 0;
      events.roundResetNeeded = true;
    }
    return { next, events };
  }

  return { next, events };
}

export function triggerPlayerDeathSpectate(state: OneVOneState): OneVOneState {
  return {
    ...state,
    phase: 'spectating',
    botScore: state.botScore + 1,
    wallActive: false,
    spectateRemaining: SPECTATE_DURATION,
    phaseTimer: SPECTATE_DURATION,
  };
}

export function triggerBotDeathRoundWin(state: OneVOneState): OneVOneState {
  return {
    ...state,
    phase: 'round_win',
    playerScore: state.playerScore + 1,
    wallActive: false,
    phaseTimer: ROUND_WIN_RESET_DELAY,
  };
}

export function formatSpectateSeconds(remaining: number): number {
  return Math.max(0, Math.ceil(remaining));
}

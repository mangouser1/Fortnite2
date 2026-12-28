import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GRID_SIZE,
  WALL_HEIGHT,
  ROOF_PEAK_HEIGHT,
  PLAYER_RADIUS,
  PLAYER_HEIGHT,
  VALID_WALL_PATTERNS,
  computeBuildSlot,
  computeCollapseWaveSteps,
  computeGroundedPieceIds,
  createDefaultCutMask,
  togglePanelMask,
  setPanelMaskValue,
  resetCutMask,
  countCutPanels,
  isPieceEdited,
  isSlotSupported,
  getFacingDirFromYaw,
  getPanelLocalBounds,
  getRoofHeightAtLocal,
  getWallShapeSpec,
  resolvePlayerCollisions,
  validateEditPattern,
} from './gridLogic';
import { BuildPieceData } from './types';

function makeMask(size: number, indices: number[]): boolean[] {
  const m = new Array<boolean>(size).fill(false);
  for (const idx of indices) m[idx] = true;
  return m;
}

test('wall-to-character scale and pyramid roof height match classic Fortnite proportions', () => {
  assert.ok(WALL_HEIGHT >= 3.5 && WALL_HEIGHT <= 4.0);
  assert.equal(PLAYER_HEIGHT, 1.8);
  assert.equal(ROOF_PEAK_HEIGHT, WALL_HEIGHT * 0.5);
});

test('edit grid dimensions and cut mask operations work for wall, floor, stairs, and roof', () => {
  const wallMask = createDefaultCutMask('wall');
  assert.equal(wallMask.length, 9);
  assert.equal(isPieceEdited(wallMask), false);

  const edited = togglePanelMask(togglePanelMask(wallMask, 4), 7);
  assert.equal(countCutPanels(edited), 2);
  assert.equal(isPieceEdited(edited), true);

  const dragged = setPanelMaskValue(edited, 4, false);
  assert.equal(countCutPanels(dragged), 1);

  const reset = resetCutMask('wall');
  assert.equal(countCutPanels(reset), 0);

  assert.equal(createDefaultCutMask('floor').length, 4);
  assert.equal(createDefaultCutMask('stairs').length, 4);
  assert.equal(createDefaultCutMask('roof').length, 4);
});

test('every registered canonical wall edit pattern passes validation with zero floating panels', () => {
  for (const [bits, label] of VALID_WALL_PATTERNS.entries()) {
    const mask = new Array<boolean>(9).fill(false);
    for (let i = 0; i < 9; i++) {
      if ((bits & (1 << i)) !== 0) mask[i] = true;
    }
    const res = validateEditPattern('wall', mask);
    assert.equal(res.valid, true, `Pattern ${label} (bits=${bits}) should be valid`);
    assert.equal(res.label, label);
  }
});

test('canonical edit patterns accept doors, windows, half walls, triangles, and reject floating cuts', () => {
  // Valid
  assert.equal(validateEditPattern('wall', makeMask(9, [4, 7])).valid, true); // center door
  assert.equal(validateEditPattern('wall', makeMask(9, [7])).valid, true); // low door
  assert.equal(validateEditPattern('wall', makeMask(9, [4])).valid, true); // center window
  assert.equal(validateEditPattern('wall', makeMask(9, [0, 1, 2])).valid, true); // half wall
  assert.equal(validateEditPattern('wall', makeMask(9, [4, 5, 7, 8])).valid, true); // bottom-right triangle opening
  assert.equal(validateEditPattern('wall', makeMask(9, [1, 2, 5])).valid, true); // top-right triangle peek
  assert.equal(validateEditPattern('wall', makeMask(9, [4, 7, 8])).valid, true); // grounded arch
  assert.equal(validateEditPattern('wall', makeMask(9, [4, 6, 7, 8])).valid, false); // all bottom cut -> floating

  // Invalid / floating combinations
  assert.equal(validateEditPattern('wall', makeMask(9, [3, 4, 5])).valid, false); // middle row cut leaves top floating
  assert.equal(validateEditPattern('wall', makeMask(9, [6, 7, 8])).valid, false); // bottom row cut leaves upper 2 rows floating
  assert.equal(validateEditPattern('wall', makeMask(9, [0, 1, 2, 3, 4, 5, 6, 7, 8])).valid, false); // all cut
  assert.equal(validateEditPattern('wall', makeMask(9, [1, 4, 7])).valid, false); // splits wall into 2 detached halves

  // Roof: 0..3 corners raised valid, 4 raised invalid
  assert.equal(validateEditPattern('roof', makeMask(4, [])).valid, true);
  assert.equal(validateEditPattern('roof', makeMask(4, [0])).valid, true);
  assert.equal(validateEditPattern('roof', makeMask(4, [0, 1])).label, 'スロープ（屋根）');
  assert.equal(validateEditPattern('roof', makeMask(4, [0, 1, 2])).valid, true);
  assert.equal(validateEditPattern('roof', makeMask(4, [0, 1, 2, 3])).valid, false);
});

test('roof height calculation and collision match pyramid and edited ramp shapes', () => {
  const flatPyramid = makeMask(4, []);
  assert.ok(Math.abs(getRoofHeightAtLocal(0, 0, flatPyramid) - ROOF_PEAK_HEIGHT) < 0.01);
  assert.ok(Math.abs(getRoofHeightAtLocal(-GRID_SIZE / 2, -GRID_SIZE / 2, flatPyramid) - 0) < 0.01);

  // Raise north corners (0=NW, 1=NE) -> clean ramp rising toward -Z!
  const rampMask = makeMask(4, [0, 1]);
  assert.ok(Math.abs(getRoofHeightAtLocal(0, -GRID_SIZE / 2, rampMask) - WALL_HEIGHT) < 0.01);
  assert.ok(Math.abs(getRoofHeightAtLocal(0, GRID_SIZE / 2, rampMask) - 0) < 0.01);
  assert.ok(Math.abs(getRoofHeightAtLocal(0, 0, rampMask) - WALL_HEIGHT * 0.5) < 0.01);

  const roofPiece: BuildPieceData = {
    id: 'r1',
    slot: { type: 'roof', x: 2, y: 0, z: -2, dir: 0, key: 'roof:20:0:-20:0' },
    rows: 2,
    cols: 2,
    cutMask: rampMask,
  };
  const mid = resolvePlayerCollisions(2, WALL_HEIGHT * 0.5 - 0.05, -2, -1, WALL_HEIGHT * 0.5 + 0.1, PLAYER_RADIUS, PLAYER_HEIGHT, [roofPiece]);
  assert.equal(mid.grounded, true);
  assert.ok(Math.abs(mid.y - WALL_HEIGHT * 0.5) < 0.02);
});

test('facing direction maps yaw correctly to cardinal directions', () => {
  assert.equal(getFacingDirFromYaw(0), 0);
  assert.equal(getFacingDirFromYaw(-Math.PI / 2), 1);
  assert.equal(getFacingDirFromYaw(Math.PI), 2);
  assert.equal(getFacingDirFromYaw(Math.PI / 2), 3);
});

test('computeBuildSlot snaps wall to boundary, floor/roof to center/overhead, stairs ahead', () => {
  const wall = computeBuildSlot('wall', 2, 0, 2, 0, 0, -1);
  assert.equal(wall.type, 'wall');
  assert.equal(wall.x, 2);
  assert.equal(wall.z, 0);
  assert.equal(wall.y, 0);

  const floorLow = computeBuildSlot('floor', 2, 0, 2, 0, -0.2, -1);
  assert.equal(floorLow.y, 0);
  assert.equal(floorLow.x, 2);

  const roofHigh = computeBuildSlot('roof', 2, 0, 2, 0, 0.72, -0.68);
  assert.equal(roofHigh.type, 'roof');
  assert.equal(roofHigh.y, WALL_HEIGHT);
  assert.equal(roofHigh.x, 2);
  assert.equal(roofHigh.z, 2);

  const stairs = computeBuildSlot('stairs', 2, 0, 2, 0, 0, -1);
  assert.equal(stairs.type, 'stairs');
  assert.equal(stairs.x, 2);
  assert.equal(stairs.z, -2);
  assert.equal(stairs.dir, 0);

  // Looking steeply down places floor right underfoot (own cell)
  const floorUnderfoot = computeBuildSlot('floor', 2, 0, 2, 0, -0.65, -0.76);
  assert.equal(floorUnderfoot.x, 2);
  assert.equal(floorUnderfoot.z, 2);
  assert.equal(floorUnderfoot.y, 0);

  // Jumping high during a 90 turn places ramp right inside player's own cell
  const ramp90 = computeBuildSlot('stairs', 2, 1.25, 2, 0, 0, -1);
  assert.equal(ramp90.x, 2);
  assert.equal(ramp90.z, 2);
  assert.equal(ramp90.y, 0);

  // Standing in the back half of cell places ramp in own cell (no awkward gap)
  const rampBackHalf = computeBuildSlot('stairs', 2, 0, 3.2, 0, 0, -1);
  assert.equal(rampBackHalf.x, 2);
  assert.equal(rampBackHalf.z, 2);

  // Pressing nose right against front wall boundary steps wall to next boundary instead of behind chest
  const wallNextEdge = computeBuildSlot('wall', 2, 0, 0.08, 0, 0, -1);
  assert.equal(wallNextEdge.z, -4);

  // Fast defensive boxing stays on own cell front boundary even at 0.6m away
  const wallOwnEdge = computeBuildSlot('wall', 2, 0, 0.6, 0, 0, -1);
  assert.equal(wallOwnEdge.z, 0);
});

test('straight diagonal triangle wall edit matches polygon shape and collision precisely', () => {
  const brOpenMask = makeMask(9, [5, 7, 8]); // bottom-right 3-tile diagonal opening
  assert.ok(getWallShapeSpec(brOpenMask) !== null);

  const wall: BuildPieceData = {
    id: 'wd1',
    slot: { type: 'wall', x: 2, y: 0, z: 0, dir: 0, key: 'wall:20:0:0:0' },
    rows: 3,
    cols: 3,
    cutMask: brOpenMask,
  };

  // Standing far right (lx = +1.7 -> wx = 3.7, left edge 1.34 > diagonal 1.28 at y=1.75) passes cleanly!
  const passRight = resolvePlayerCollisions(3.7, 0, 0.08, 0, 0, PLAYER_RADIUS, PLAYER_HEIGHT, [wall]);
  assert.equal(passRight.z, 0.08);

  // Standing mid-right (lx = +1.1 -> wx = 3.1) hits the slanted beam at head height,
  // while crouching (height = 1.25) clears cleanly under the straight diagonal edge!
  const blockedHead = resolvePlayerCollisions(3.1, 0, 0.08, 0, 0, PLAYER_RADIUS, PLAYER_HEIGHT, [wall]);
  assert.ok(blockedHead.z > 0.35);
  const crouchUnder = resolvePlayerCollisions(3.1, 0, 0.08, 0, 0, PLAYER_RADIUS, 1.25, [wall]);
  assert.equal(crouchUnder.z, 0.08);

  // Far left (lx = -1.2 -> wx = 0.8): fully solid wall -> blocked!
  const blockedLeft = resolvePlayerCollisions(0.8, 0, 0.08, 0, 0, PLAYER_RADIUS, PLAYER_HEIGHT, [wall]);
  assert.ok(blockedLeft.z > 0.35, `Expected solid left side pushback > 0.35, got ${blockedLeft.z}`);

  // Bottom-left triangle wall [0, 1, 2, 4, 5, 8]: open on right, solid triangle on lower left
  wall.cutMask = makeMask(9, [0, 1, 2, 4, 5, 8]);
  assert.ok(getWallShapeSpec(wall.cutMask) !== null);
  const openRight = resolvePlayerCollisions(3.2, 0, 0.08, 0, 0, PLAYER_RADIUS, PLAYER_HEIGHT, [wall]);
  assert.equal(openRight.z, 0.08);
  const solidCorner = resolvePlayerCollisions(0.8, 0, 0.08, 0, 0, PLAYER_RADIUS, PLAYER_HEIGHT, [wall]);
  assert.ok(solidCorner.z > 0.35);
});

test('solid wall blocks player while edited center doorway lets player pass through', () => {
  const solidWall: BuildPieceData = {
    id: 'w1',
    slot: { type: 'wall', x: 2, y: 0, z: 0, dir: 0, key: 'wall:20:0:0:0' },
    rows: 3,
    cols: 3,
    cutMask: createDefaultCutMask('wall'),
  };

  const blocked = resolvePlayerCollisions(2, 0, 0.1, 0, 0, PLAYER_RADIUS, PLAYER_HEIGHT, [solidWall]);
  assert.ok(blocked.z > 0.35, `Expected wall pushback z > 0.35, got ${blocked.z}`);

  solidWall.cutMask = makeMask(9, [4, 7]);
  const throughDoor = resolvePlayerCollisions(2, 0, 0.1, 0, 0, PLAYER_RADIUS, PLAYER_HEIGHT, [solidWall]);
  assert.equal(throughDoor.z, 0.1);
});

test('grounding rejects floating placements and BFS collapses detached builds', () => {
  const baseWall: BuildPieceData = {
    id: 'base',
    slot: { type: 'wall', x: 2, y: 0, z: 0, dir: 0, key: 'wall:20:0:0:0' },
    rows: 3,
    cols: 3,
    cutMask: createDefaultCutMask('wall'),
  };
  const upperFloor: BuildPieceData = {
    id: 'upper',
    slot: { type: 'floor', x: 2, y: WALL_HEIGHT, z: -2, dir: 0, key: 'floor:20:36:-20:0' },
    rows: 2,
    cols: 2,
    cutMask: createDefaultCutMask('floor'),
  };
  const floatingRoof = {
    type: 'roof' as const,
    x: 18,
    y: WALL_HEIGHT * 2,
    z: 18,
    dir: 0 as const,
    key: 'roof:180:72:180:0',
  };

  // Floating slot far away is unsupported
  assert.equal(isSlotSupported(floatingRoof, [baseWall]), false);
  // Floor touching top of grounded wall IS supported
  assert.equal(isSlotSupported(upperFloor.slot, [baseWall]), true);

  // Both grounded when connected
  const groundedBoth = computeGroundedPieceIds([baseWall, upperFloor]);
  assert.equal(groundedBoth.has('base'), true);
  assert.equal(groundedBoth.has('upper'), true);

  // Removing base wall leaves upperFloor unsupported -> collapses!
  const detached = computeGroundedPieceIds([upperFloor]);
  assert.equal(detached.has('upper'), false);

  // Editing top row off baseWall disconnects upperFloor!
  baseWall.cutMask = makeMask(9, [0, 1, 2]);
  const afterHalfWall = computeGroundedPieceIds([baseWall, upperFloor]);
  assert.equal(afterHalfWall.has('base'), true);
  assert.equal(afterHalfWall.has('upper'), false);
});

test('stairs elevate player smoothly along slope when solid and drop when cut', () => {
  const stairs: BuildPieceData = {
    id: 's1',
    slot: { type: 'stairs', x: 2, y: 0, z: -2, dir: 0, key: 'stairs:20:0:-20:0' },
    rows: 2,
    cols: 2,
    cutMask: createDefaultCutMask('stairs'),
  };

  const mid = resolvePlayerCollisions(2, WALL_HEIGHT * 0.5 - 0.1, -2, -1, WALL_HEIGHT * 0.5 + 0.05, PLAYER_RADIUS, PLAYER_HEIGHT, [stairs]);
  assert.equal(mid.grounded, true);
  assert.ok(Math.abs(mid.y - WALL_HEIGHT * 0.5) < 0.01);

  stairs.cutMask = togglePanelMask(stairs.cutMask, 3);
  const cutDrop = resolvePlayerCollisions(2.5, WALL_HEIGHT * 0.5 - 0.1, -1.5, -1, WALL_HEIGHT * 0.5, PLAYER_RADIUS, PLAYER_HEIGHT, [stairs]);
  assert.equal(cutDrop.grounded, false);
});

test('floor panel bounds match exact GRID_SIZE division', () => {
  const b = getPanelLocalBounds('floor', 0, 0);
  assert.equal(b.minX, -GRID_SIZE / 2);
  assert.equal(b.maxX, 0);
  assert.equal(b.minZ, -GRID_SIZE / 2);
  assert.equal(b.maxZ, 0);
});

test('computeCollapseWaveSteps ripples outward progressively from break origin', () => {
  const w1: BuildPieceData = {
    id: 'w1',
    slot: { type: 'wall', x: 2, y: WALL_HEIGHT, z: 0, dir: 0, key: 'wall:20:36:0:0' },
    rows: 3,
    cols: 3,
    cutMask: createDefaultCutMask('wall'),
  };
  const w2: BuildPieceData = {
    id: 'w2',
    slot: { type: 'wall', x: 2, y: WALL_HEIGHT * 2, z: 0, dir: 0, key: 'wall:20:72:0:0' },
    rows: 3,
    cols: 3,
    cutMask: createDefaultCutMask('wall'),
  };
  const w3: BuildPieceData = {
    id: 'w3',
    slot: { type: 'wall', x: 2, y: WALL_HEIGHT * 3, z: 0, dir: 0, key: 'wall:20:108:0:0' },
    rows: 3,
    cols: 3,
    cutMask: createDefaultCutMask('wall'),
  };
  const steps = computeCollapseWaveSteps([w1, w2, w3], { x: 2, y: 0, z: 0 });
  assert.equal(steps.get('w1'), 0);
  assert.equal(steps.get('w2'), 1);
  assert.equal(steps.get('w3'), 2);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCameraDeltaFromTouch,
  computeJoystickVector,
  isTouchQueryForced,
  shouldShowTouchControls,
} from './mobileLogic';

test('joystick centers cleanly and respects dead zone', () => {
  const center = computeJoystickVector(0, 0, 50, 0.15);
  assert.equal(center.active, false);
  assert.equal(center.magnitude, 0);
  assert.equal(center.x, 0);
  assert.equal(center.y, 0);

  const insideDeadZone = computeJoystickVector(5, 4, 50, 0.15);
  assert.equal(insideDeadZone.active, false);
  assert.equal(insideDeadZone.magnitude, 0);
  assert.equal(insideDeadZone.clampedDx, 5);
  assert.equal(insideDeadZone.clampedDy, 4);
});

test('joystick maps up to forward (+y) and clamps diagonal pulls to maxRadius', () => {
  const up = computeJoystickVector(0, -50, 50, 0.15);
  assert.equal(up.active, true);
  assert.ok(Math.abs(up.x) < 1e-6);
  assert.ok(Math.abs(up.y - 1) < 1e-6);
  assert.equal(up.clampedDy, -50);

  const farDiag = computeJoystickVector(100, -100, 50, 0.15);
  assert.equal(farDiag.active, true);
  assert.ok(Math.abs(farDiag.magnitude - 1) < 1e-6);
  assert.ok(Math.abs(Math.hypot(farDiag.clampedDx, farDiag.clampedDy) - 50) < 1e-6);
  assert.ok(farDiag.x > 0.7 && farDiag.y > 0.7);
});

test('touch camera deltas rotate yaw left/right and honor invertY', () => {
  const rightLook = computeCameraDeltaFromTouch(40, 0, 1.0, 1.0, false);
  assert.ok(rightLook.dYaw < 0);
  assert.equal(rightLook.dPitch, 0);

  const upLook = computeCameraDeltaFromTouch(0, -25, 1.0, 1.0, false);
  assert.ok(upLook.dPitch > 0);

  const upInverted = computeCameraDeltaFromTouch(0, -25, 1.0, 1.0, true);
  assert.ok(upInverted.dPitch < 0);
});

test('touch control visibility respects auto/on/off preference and device capabilities', () => {
  assert.equal(shouldShowTouchControls('on', false, 0), true);
  assert.equal(shouldShowTouchControls('off', true, 5), false);
  assert.equal(shouldShowTouchControls('auto', true, 0), true);
  assert.equal(shouldShowTouchControls('auto', false, 5), true);
  assert.equal(shouldShowTouchControls('auto', false, 0), false);
});

test('isTouchQueryForced detects ?touch=1 safely', () => {
  assert.equal(isTouchQueryForced('?mode=1v1&touch=1'), true);
  assert.equal(isTouchQueryForced('?mode=1v1'), false);
  assert.equal(isTouchQueryForced(''), false);
});

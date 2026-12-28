export type TouchControlMode = 'auto' | 'on' | 'off';

export interface JoystickVector {
  /** Normalized horizontal movement (-1 = left, +1 = right) */
  x: number;
  /** Normalized forward/back movement (+1 = forward/up on screen, -1 = backward/down) */
  y: number;
  /** Normalized stick magnitude in [0, 1] after dead-zone mapping */
  magnitude: number;
  /** True when the stick is outside the dead zone */
  active: boolean;
  /** Pixel offset from joystick center clamped to maxRadius for rendering the knob */
  clampedDx: number;
  clampedDy: number;
}

/**
 * Computes a normalized analog joystick vector from raw pointer pixel offsets
 * relative to the joystick base center.
 *
 * Screen +Y is downward, while game forward (+y) is upward, so `y` is inverted.
 */
export function computeJoystickVector(
  dx: number,
  dy: number,
  maxRadius: number,
  deadZone = 0.14,
): JoystickVector {
  const safeRadius = Math.max(1, maxRadius);
  const safeDeadZone = Math.max(0, Math.min(0.85, deadZone));
  const rawDist = Math.hypot(dx, dy);

  if (rawDist < 1e-4) {
    return { x: 0, y: 0, magnitude: 0, active: false, clampedDx: 0, clampedDy: 0 };
  }

  const clampedDist = Math.min(rawDist, safeRadius);
  const dirX = dx / rawDist;
  const dirY = dy / rawDist;
  const clampedDx = dirX * clampedDist;
  const clampedDy = dirY * clampedDist;

  const rawNorm = clampedDist / safeRadius;
  if (rawNorm <= safeDeadZone) {
    return { x: 0, y: 0, magnitude: 0, active: false, clampedDx, clampedDy };
  }

  const magnitude = Math.min(1, (rawNorm - safeDeadZone) / (1 - safeDeadZone));
  return {
    x: dirX * magnitude,
    y: -dirY * magnitude,
    magnitude,
    active: true,
    clampedDx,
    clampedDy,
  };
}

/** Converts right-side touch-drag pixel deltas into yaw/pitch radian deltas. */
export function computeCameraDeltaFromTouch(
  dxPx: number,
  dyPx: number,
  sensX: number,
  sensY: number,
  invertY: boolean,
  multiplier = 1.0,
): { dYaw: number; dPitch: number } {
  const baseTouchSens = 0.0054 * multiplier;
  const ySign = invertY ? 1 : -1;
  return {
    dYaw: -dxPx * baseTouchSens * sensX || 0,
    dPitch: dyPx * baseTouchSens * sensY * ySign || 0,
  };
}

/**
 * Determines whether on-screen touch controls should be shown given the user's
 * preference and device pointer/touch capabilities.
 */
export function shouldShowTouchControls(
  mode: TouchControlMode,
  isCoarsePointer: boolean,
  maxTouchPoints: number,
): boolean {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return isCoarsePointer || maxTouchPoints > 0;
}

/** Returns true when a URL query string requests mobile touch controls (e.g. ?touch=1). */
export function isTouchQueryForced(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search);
  return params.get('touch') === '1';
}

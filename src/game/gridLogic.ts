import { BuildPieceData, FacingDir, GridSlot, PieceType } from './types';

export const GRID_SIZE = 4;
/** 3.6m wall height vs 1.8m character height = exact 2:1 classic Fortnite scale */
export const WALL_HEIGHT = 3.6;
/** Classic Fortnite pyramid cone height = half a wall (sleek, walkable hip pyramid) */
export const ROOF_PEAK_HEIGHT = WALL_HEIGHT * 0.5;
export const PIECE_THICKNESS = 0.18;
export const ISLAND_HALF_SIZE = 40; // 80x80m playable flat grid island (20x20 cells)
export const MAX_BUILD_LEVEL = 12;

export const PLAYER_RADIUS = 0.36;
export const PLAYER_HEIGHT = 1.8;

const CONNECT_EPS = 0.32;
const GROUND_EPS = 0.08;

export interface AnchorPoint {
  x: number;
  y: number;
  z: number;
}

export interface EditPatternResult {
  valid: boolean;
  label: string | null;
}

/**
 * Wall 3x3 edit grid bitmask (row 0 = top, row 2 = bottom):
 *   0 1 2
 *   3 4 5
 *   6 7 8
 */
function indicesToBitmask(indices: number[]): number {
  let mask = 0;
  for (let i = 0; i < indices.length; i++) {
    mask |= 1 << indices[i];
  }
  return mask;
}

function cutMaskToBitmask(cutMask: boolean[]): number {
  let mask = 0;
  for (let i = 0; i < cutMask.length; i++) {
    if (cutMask[i]) mask |= 1 << i;
  }
  return mask;
}

export const VALID_WALL_PATTERNS: ReadonlyMap<number, string> = new Map<number, string>([
  // Solid (no cutouts)
  [indicesToBitmask([]), 'フルウォール'],

  // Doors (bottom + center column, or bottom center)
  [indicesToBitmask([3, 6]), '左ドア'],
  [indicesToBitmask([4, 7]), 'ドア'],
  [indicesToBitmask([7]), 'ドア'],
  [indicesToBitmask([5, 8]), '右ドア'],

  // Windows (middle row single/pair; bottom & top connected via sides)
  [indicesToBitmask([3]), '左窓'],
  [indicesToBitmask([4]), '窓'],
  [indicesToBitmask([5]), '右窓'],
  [indicesToBitmask([3, 5]), '両サイド窓'],
  [indicesToBitmask([3, 4]), 'ワイド窓（左）'],
  [indicesToBitmask([4, 5]), 'ワイド窓（右）'],

  // Door + Window combos
  [indicesToBitmask([3, 4, 7]), 'ドア＋左窓'],
  [indicesToBitmask([4, 5, 7]), 'ドア＋右窓'],
  [indicesToBitmask([3, 5, 6]), '左ドア＋右窓'],
  [indicesToBitmask([3, 5, 8]), '右ドア＋左窓'],

  // Arches & passages (grounded by intact bottom corner/side panel)
  [indicesToBitmask([3, 6, 7]), '左下角抜き'],
  [indicesToBitmask([4, 6, 7]), '左アーチ'],
  [indicesToBitmask([5, 7, 8]), '右下角抜き'],
  [indicesToBitmask([4, 7, 8]), '右アーチ'],

  // Classic Fortnite Triangle / Peek edits
  [indicesToBitmask([4, 5, 7, 8]), '右下三角（通行口）'],
  [indicesToBitmask([3, 4, 6, 7]), '左下三角（通行口）'],
  [indicesToBitmask([1, 2, 5]), '右上三角壁'],
  [indicesToBitmask([0, 1, 3]), '左上三角壁'],
  [indicesToBitmask([1, 2, 4, 5]), '右上4マス開口'],
  [indicesToBitmask([0, 1, 3, 4]), '左上4マス開口'],
  [indicesToBitmask([0, 1, 2, 4, 5, 8]), '左下斜め壁'],
  [indicesToBitmask([0, 1, 2, 3, 4, 6]), '右下斜め壁'],
  [indicesToBitmask([0]), '左上角抜き'],
  [indicesToBitmask([2]), '右上角抜き'],

  // Half walls & low walls
  [indicesToBitmask([0, 1, 2]), 'ハーフウォール'],
  [indicesToBitmask([0, 1, 2, 3, 4, 5]), 'ローウォール（1/3）'],
  [indicesToBitmask([0, 1, 2, 3]), 'ハーフ＋左抜き'],
  [indicesToBitmask([0, 1, 2, 4]), 'ハーフ＋中央抜き'],
  [indicesToBitmask([0, 1, 2, 5]), 'ハーフ＋右抜き'],

  // Vertical strips & pillar
  [indicesToBitmask([0, 3, 6]), '2/3壁（右）'],
  [indicesToBitmask([2, 5, 8]), '2/3壁（左）'],
  [indicesToBitmask([0, 1, 3, 4, 6, 7]), '縦1/3壁（右）'],
  [indicesToBitmask([1, 2, 4, 5, 7, 8]), '縦1/3壁（左）'],
  [indicesToBitmask([0, 2, 3, 5, 6, 8]), '中央柱'],
  [indicesToBitmask([0, 2, 3, 5]), 'T型ウォール'],
]);

export interface WallPoint2D {
  x: number;
  y: number;
}

export interface WallEdge2D {
  a: WallPoint2D;
  b: WallPoint2D;
}

export interface WallShapeSpec {
  /** Closed CCW polygon vertices of the solid wall in local (x, y) coords */
  polygon: WallPoint2D[];
  /** Slanted/diagonal cut edges used for timber edge beams */
  diagonalEdges: WallEdge2D[];
}

const WX0 = -GRID_SIZE * 0.5; // -2
const WX1 = -GRID_SIZE / 6;   // -0.6667
const WX2 = GRID_SIZE / 6;    // +0.6667
const WX3 = GRID_SIZE * 0.5;  // +2

const WY0 = 0;
const WY1 = WALL_HEIGHT / 3;       // 1.2
const WY2 = (WALL_HEIGHT * 2) / 3; // 2.4
const WY3 = WALL_HEIGHT;           // 3.6

/**
 * Single source of truth for straight diagonal triangle & chamfered arch wall edits.
 * Both Three.js ExtrudeGeometry rendering and player collision read these exact polygons.
 */
const WALL_CUSTOM_SHAPES: ReadonlyMap<number, WallShapeSpec> = new Map<number, WallShapeSpec>([
  // Top-right 3-tile peek triangle cut: [1, 2, 5]
  [indicesToBitmask([1, 2, 5]), {
    polygon: [
      { x: WX0, y: WY0 }, { x: WX3, y: WY0 }, { x: WX3, y: WY1 },
      { x: WX1, y: WY3 }, { x: WX0, y: WY3 },
    ],
    diagonalEdges: [{ a: { x: WX1, y: WY3 }, b: { x: WX3, y: WY1 } }],
  }],
  // Top-left 3-tile peek triangle cut: [0, 1, 3]
  [indicesToBitmask([0, 1, 3]), {
    polygon: [
      { x: WX0, y: WY0 }, { x: WX3, y: WY0 }, { x: WX3, y: WY3 },
      { x: WX2, y: WY3 }, { x: WX0, y: WY1 },
    ],
    diagonalEdges: [{ a: { x: WX0, y: WY1 }, b: { x: WX2, y: WY3 } }],
  }],
  // Bottom-right 3-tile diagonal opening: [5, 7, 8]
  [indicesToBitmask([5, 7, 8]), {
    polygon: [
      { x: WX0, y: WY0 }, { x: WX1, y: WY0 }, { x: WX3, y: WY2 },
      { x: WX3, y: WY3 }, { x: WX0, y: WY3 },
    ],
    diagonalEdges: [{ a: { x: WX1, y: WY0 }, b: { x: WX3, y: WY2 } }],
  }],
  // Bottom-left 3-tile diagonal opening: [3, 6, 7]
  [indicesToBitmask([3, 6, 7]), {
    polygon: [
      { x: WX2, y: WY0 }, { x: WX3, y: WY0 }, { x: WX3, y: WY3 },
      { x: WX0, y: WY3 }, { x: WX0, y: WY2 },
    ],
    diagonalEdges: [{ a: { x: WX0, y: WY2 }, b: { x: WX2, y: WY0 } }],
  }],
  // Classic 4-tile bottom-right wide arch (chamfered corner): [4, 5, 7, 8]
  [indicesToBitmask([4, 5, 7, 8]), {
    polygon: [
      { x: WX0, y: WY0 }, { x: WX1, y: WY0 }, { x: WX1, y: WY1 },
      { x: WX2, y: WY2 }, { x: WX3, y: WY2 }, { x: WX3, y: WY3 },
      { x: WX0, y: WY3 },
    ],
    diagonalEdges: [{ a: { x: WX1, y: WY1 }, b: { x: WX2, y: WY2 } }],
  }],
  // Classic 4-tile bottom-left wide arch (chamfered corner): [3, 4, 6, 7]
  [indicesToBitmask([3, 4, 6, 7]), {
    polygon: [
      { x: WX2, y: WY0 }, { x: WX3, y: WY0 }, { x: WX3, y: WY3 },
      { x: WX0, y: WY3 }, { x: WX0, y: WY2 }, { x: WX1, y: WY2 },
      { x: WX2, y: WY1 },
    ],
    diagonalEdges: [{ a: { x: WX1, y: WY2 }, b: { x: WX2, y: WY1 } }],
  }],
  // Top-right 4-tile wide chamfered opening: [1, 2, 4, 5]
  [indicesToBitmask([1, 2, 4, 5]), {
    polygon: [
      { x: WX0, y: WY0 }, { x: WX3, y: WY0 }, { x: WX3, y: WY1 },
      { x: WX2, y: WY1 }, { x: WX1, y: WY2 }, { x: WX1, y: WY3 },
      { x: WX0, y: WY3 },
    ],
    diagonalEdges: [{ a: { x: WX1, y: WY2 }, b: { x: WX2, y: WY1 } }],
  }],
  // Top-left 4-tile wide chamfered opening: [0, 1, 3, 4]
  [indicesToBitmask([0, 1, 3, 4]), {
    polygon: [
      { x: WX0, y: WY0 }, { x: WX3, y: WY0 }, { x: WX3, y: WY3 },
      { x: WX2, y: WY3 }, { x: WX2, y: WY2 }, { x: WX1, y: WY1 },
      { x: WX0, y: WY1 },
    ],
    diagonalEdges: [{ a: { x: WX1, y: WY1 }, b: { x: WX2, y: WY2 } }],
  }],
  // Bottom-left triangle wall (6 cut): [0, 1, 2, 4, 5, 8]
  [indicesToBitmask([0, 1, 2, 4, 5, 8]), {
    polygon: [
      { x: WX0, y: WY0 }, { x: WX2, y: WY0 }, { x: WX0, y: WY2 },
    ],
    diagonalEdges: [{ a: { x: WX0, y: WY2 }, b: { x: WX2, y: WY0 } }],
  }],
  // Bottom-right triangle wall (6 cut): [0, 1, 2, 3, 4, 6]
  [indicesToBitmask([0, 1, 2, 3, 4, 6]), {
    polygon: [
      { x: WX1, y: WY0 }, { x: WX3, y: WY0 }, { x: WX3, y: WY2 },
    ],
    diagonalEdges: [{ a: { x: WX1, y: WY0 }, b: { x: WX3, y: WY2 } }],
  }],
]);

/** Returns exact custom diagonal/arch wall polygon if cutMask matches a diagonal Fortnite edit pattern. */
export function getWallShapeSpec(cutMask: boolean[]): WallShapeSpec | null {
  if (cutMask.length !== 9) return null;
  const bits = cutMaskToBitmask(cutMask);
  return WALL_CUSTOM_SHAPES.get(bits) ?? null;
}

/**
 * Returns horizontal solid X intervals [minX, maxX] where a closed polygon intersects height y.
 * Used for exact zero-GC collision against straight diagonal triangle / chamfered arch walls.
 */
function getPolygonXSpanAtY(polygon: WallPoint2D[], y: number): [number, number] | null {
  let minX = Infinity;
  let maxX = -Infinity;
  const n = polygon.length;
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    const minEY = Math.min(a.y, b.y);
    const maxEY = Math.max(a.y, b.y);
    if (y < minEY - 1e-4 || y > maxEY + 1e-4) continue;
    if (Math.abs(b.y - a.y) < 1e-5) {
      if (Math.abs(y - a.y) < 1e-3) {
        if (a.x < minX) minX = a.x;
        if (a.x > maxX) maxX = a.x;
        if (b.x < minX) minX = b.x;
        if (b.x > maxX) maxX = b.x;
      }
      continue;
    }
    const t = Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y)));
    const ix = a.x + (b.x - a.x) * t;
    if (ix < minX) minX = ix;
    if (ix > maxX) maxX = ix;
  }
  return minX <= maxX ? [minX, maxX] : null;
}

/** Returns true if every remaining solid cell on a rows×cols grid is orthogonally connected (and for wall, touches bottom row). */
function areSolidPanelsConnected(rows: number, cols: number, cutMask: boolean[], requireBottomTouch: boolean): boolean {
  const solid: number[] = [];
  for (let i = 0; i < rows * cols; i++) {
    if (!cutMask[i]) solid.push(i);
  }
  if (solid.length === 0) return false;

  const visited = new Set<number>();
  const queue: number[] = [];

  if (requireBottomTouch) {
    const bottomRow = rows - 1;
    for (let c = 0; c < cols; c++) {
      const idx = bottomRow * cols + c;
      if (!cutMask[idx]) {
        visited.add(idx);
        queue.push(idx);
      }
    }
    if (queue.length === 0) return false;
  } else {
    visited.add(solid[0]);
    queue.push(solid[0]);
  }

  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const r = Math.floor(cur / cols);
    const c = cur % cols;
    const neighbors = [
      r > 0 ? (r - 1) * cols + c : -1,
      r < rows - 1 ? (r + 1) * cols + c : -1,
      c > 0 ? r * cols + (c - 1) : -1,
      c < cols - 1 ? r * cols + (c + 1) : -1,
    ];
    for (let i = 0; i < neighbors.length; i++) {
      const n = neighbors[i];
      if (n >= 0 && !cutMask[n] && !visited.has(n)) {
        visited.add(n);
        queue.push(n);
      }
    }
  }

  return visited.size === solid.length;
}

/**
 * Validates whether a proposed edit cutMask forms a legal Fortnite edit shape.
 * Invalid / floating combinations return valid: false so confirming cancels the edit.
 */
export function validateEditPattern(type: PieceType, cutMask: boolean[]): EditPatternResult {
  if (type === 'wall') {
    const bits = cutMaskToBitmask(cutMask);
    const label = VALID_WALL_PATTERNS.get(bits);
    if (!label) {
      return { valid: false, label: null };
    }
    if (!areSolidPanelsConnected(3, 3, cutMask, true)) {
      return { valid: false, label: null };
    }
    return { valid: true, label };
  }

  if (type === 'roof') {
    const raisedCount = countCutPanels(cutMask);
    if (raisedCount === 0) return { valid: true, label: 'ピラミッド' };
    if (raisedCount === 1) return { valid: true, label: '片角上げ' };
    if (raisedCount === 2) {
      // Adjacent pairs form a ramp: NW+NE (0,1), NE+SE (1,3), SE+SW (2,3), SW+NW (0,2)
      const [nw, ne, sw, se] = cutMask;
      const isRamp = (nw && ne) || (ne && se) || (sw && se) || (nw && sw);
      return { valid: true, label: isRamp ? 'スロープ（屋根）' : 'ダブルピーク' };
    }
    if (raisedCount === 3) return { valid: true, label: '3角上げ' };
    // All 4 raised is disallowed — prompt specifies 1 to 3 corners raised
    return { valid: false, label: null };
  }

  // Floor & Stairs (2x2 grid)
  const cutCount = countCutPanels(cutMask);
  if (cutCount === 0) {
    return { valid: true, label: type === 'floor' ? 'フルフロア' : 'フル階段' };
  }
  if (cutCount >= 4) {
    return { valid: false, label: null };
  }
  if (!areSolidPanelsConnected(2, 2, cutMask, false)) {
    return { valid: false, label: null };
  }

  if (type === 'floor') {
    if (cutCount === 1) return { valid: true, label: 'コーナー開口' };
    if (cutCount === 2) return { valid: true, label: 'ハーフフロア' };
    return { valid: true, label: '1/4フロア' };
  }

  // Stairs
  const isHalfStair = (cutMask[0] && cutMask[2]) || (cutMask[1] && cutMask[3]);
  if (isHalfStair) return { valid: true, label: 'ハーフ階段' };
  if (cutCount === 1) return { valid: true, label: 'カット階段' };
  if (cutCount === 2) return { valid: true, label: '半段階段' };
  return { valid: true, label: 'コーナー階段' };
}

export function getEditGridDims(type: PieceType): { rows: number; cols: number } {
  if (type === 'wall') {
    return { rows: 3, cols: 3 };
  }
  return { rows: 2, cols: 2 };
}

export function createDefaultCutMask(type: PieceType): boolean[] {
  const { rows, cols } = getEditGridDims(type);
  return new Array<boolean>(rows * cols).fill(false);
}

export function countCutPanels(mask: boolean[]): number {
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) count++;
  }
  return count;
}

export function isPieceEdited(mask: boolean[]): boolean {
  return countCutPanels(mask) > 0;
}

export function togglePanelMask(mask: boolean[], index: number): boolean[] {
  if (index < 0 || index >= mask.length) return mask;
  const next = mask.slice();
  next[index] = !next[index];
  return next;
}

export function setPanelMaskValue(mask: boolean[], index: number, value: boolean): boolean[] {
  if (index < 0 || index >= mask.length || mask[index] === value) return mask;
  const next = mask.slice();
  next[index] = value;
  return next;
}

export function resetCutMask(type: PieceType): boolean[] {
  return createDefaultCutMask(type);
}

/** 4-bit roof key: bit0=NW(0), bit1=NE(1), bit2=SW(2), bit3=SE(3) */
export function getRoofMaskIndex(cutMask: boolean[]): number {
  return (
    (cutMask[0] ? 1 : 0) |
    (cutMask[1] ? 2 : 0) |
    (cutMask[2] ? 4 : 0) |
    (cutMask[3] ? 8 : 0)
  );
}

export interface RoofHeights {
  nw: number;
  ne: number;
  sw: number;
  se: number;
  center: number;
}

export function getRoofCornerHeights(cutMask: boolean[]): RoofHeights {
  const nw = cutMask[0] ? WALL_HEIGHT : 0;
  const ne = cutMask[1] ? WALL_HEIGHT : 0;
  const sw = cutMask[2] ? WALL_HEIGHT : 0;
  const se = cutMask[3] ? WALL_HEIGHT : 0;
  const raised = (cutMask[0] ? 1 : 0) + (cutMask[1] ? 1 : 0) + (cutMask[2] ? 1 : 0) + (cutMask[3] ? 1 : 0);

  let center: number;
  if (raised === 0) {
    center = ROOF_PEAK_HEIGHT;
  } else if (raised === 1) {
    center = WALL_HEIGHT * 0.44;
  } else if (raised === 2) {
    center = WALL_HEIGHT * 0.5;
  } else if (raised === 3) {
    center = WALL_HEIGHT * 0.86;
  } else {
    center = WALL_HEIGHT;
  }

  return { nw, ne, sw, se, center };
}

/**
 * Exact surface height of a roof at local coordinates (lx, lz) in [-GRID_SIZE/2, +GRID_SIZE/2].
 * Uses the exact same 4-triangle fan around (0, center, 0) as the rendered Three.js mesh.
 */
export function getRoofHeightAtLocal(lx: number, lz: number, cutMask: boolean[]): number {
  const half = GRID_SIZE * 0.5;
  const x = Math.max(-half, Math.min(half, lx)) / half; // -1..1
  const z = Math.max(-half, Math.min(half, lz)) / half; // -1..1
  const h = getRoofCornerHeights(cutMask);

  // Pick quadrant triangle sharing center (0,0)
  // |z| >= |x| -> North (z < 0) or South (z >= 0) triangle
  // |x| > |z|  -> West (x < 0) or East (x >= 0) triangle
  if (Math.abs(z) >= Math.abs(x)) {
    if (z < 0) {
      // North triangle: C(0,0), NW(-1,-1), NE(1,-1)
      const t = -z; // 0 at center, 1 at north edge
      const u = t > 1e-6 ? (x / t + 1) * 0.5 : 0.5;
      const edgeH = h.nw * (1 - u) + h.ne * u;
      return h.center * (1 - t) + edgeH * t;
    } else {
      // South triangle: C(0,0), SW(-1,1), SE(1,1)
      const t = z;
      const u = t > 1e-6 ? (x / t + 1) * 0.5 : 0.5;
      const edgeH = h.sw * (1 - u) + h.se * u;
      return h.center * (1 - t) + edgeH * t;
    }
  } else {
    if (x < 0) {
      // West triangle: C(0,0), NW(-1,-1), SW(-1,1)
      const t = -x;
      const u = t > 1e-6 ? (z / t + 1) * 0.5 : 0.5;
      const edgeH = h.nw * (1 - u) + h.sw * u;
      return h.center * (1 - t) + edgeH * t;
    } else {
      // East triangle: C(0,0), NE(1,-1), SE(1,1)
      const t = x;
      const u = t > 1e-6 ? (z / t + 1) * 0.5 : 0.5;
      const edgeH = h.ne * (1 - u) + h.se * u;
      return h.center * (1 - t) + edgeH * t;
    }
  }
}

/** Determine nearest cardinal facing direction from a yaw angle in radians (0 faces -Z). */
export function getFacingDirFromYaw(yaw: number): FacingDir {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  if (Math.abs(fz) >= Math.abs(fx)) {
    return fz <= 0 ? 0 : 2;
  }
  return fx >= 0 ? 1 : 3;
}

/** Returns normalized unit XZ forward vector for a FacingDir. */
export function getFacingVector(dir: FacingDir): { x: number; z: number } {
  switch (dir) {
    case 0:
      return { x: 0, z: -1 };
    case 1:
      return { x: 1, z: 0 };
    case 2:
      return { x: 0, z: 1 };
    case 3:
      return { x: -1, z: 0 };
  }
}

/** Returns rotation.y radians for a piece oriented by FacingDir. */
export function getRotationYForDir(type: PieceType, dir: FacingDir): number {
  if (type === 'floor' || type === 'roof') return 0;
  if (type === 'wall') {
    return dir === 1 || dir === 3 ? Math.PI / 2 : 0;
  }
  return -dir * (Math.PI / 2);
}

export function buildSlotKey(type: PieceType, x: number, y: number, z: number, dir: FacingDir): string {
  const rx = Math.round(x * 10);
  const ry = Math.round(y * 10);
  const rz = Math.round(z * 10);
  const normDir =
    type === 'wall' ? (dir === 1 || dir === 3 ? 1 : 0) : type === 'floor' || type === 'roof' ? 0 : dir;
  return `${type}:${rx}:${ry}:${rz}:${normDir}`;
}

export function clampCoordToIsland(value: number, margin = 0): number {
  const limit = ISLAND_HALF_SIZE - margin;
  return Math.max(-limit, Math.min(limit, value));
}

function getCellCenter(coord: number): number {
  return Math.floor(coord / GRID_SIZE) * GRID_SIZE + GRID_SIZE * 0.5;
}

/**
 * Authentic Fortnite-style grid placement calculation based on player position, look vector, and piece type.
 * - Wall: reliably snaps to the front boundary of the player's current cell for instant 1x1 boxing;
 *   only steps to the next boundary when pressed right against the edge (< 0.15m).
 *   Perpendicular axis follows the look ray (clamped within ±1 cell) for natural diagonal side-walls.
 * - Floor & Roof: steep down/up targets the player's own cell underfoot/overhead; moderate pitch projects forward.
 * - Stairs: places inside player's own cell when looking down, standing in the back half, or jumping (90s!);
 *   otherwise places in the cell directly ahead rising in the facing direction.
 */
export function computeBuildSlot(
  pieceType: PieceType,
  playerX: number,
  playerY: number,
  playerZ: number,
  lookX: number,
  lookY: number,
  lookZ: number,
): GridSlot {
  const horizLen = Math.hypot(lookX, lookZ) || 1e-4;
  const hx = lookX / horizLen;
  const hz = lookZ / horizLen;

  const yaw = Math.atan2(-hx, -hz);
  const dir = getFacingDirFromYaw(yaw);
  const f = getFacingVector(dir);

  const playerCellX = getCellCenter(playerX);
  const playerCellZ = getCellCenter(playerZ);
  const pLevel = Math.max(0, Math.floor((playerY + 0.55) / WALL_HEIGHT));

  // Distance along cardinal facing direction f to the front boundary of the player's own cell
  const frontEdgeX = playerCellX + f.x * (GRID_SIZE * 0.5);
  const frontEdgeZ = playerCellZ + f.z * (GRID_SIZE * 0.5);
  const d1 = (frontEdgeX - playerX) * f.x + (frontEdgeZ - playerZ) * f.z;

  if (pieceType === 'wall') {
    // Use boundary 1 (own box front edge) whenever player isn't literally pressed past it;
    // step to boundary 2 only when nose is right on the edge looking outward.
    const useSecondBoundary = d1 < 0.15 || (d1 < 0.35 && lookY > -0.35 && lookY < 0.35);
    const edgeOffset = useSecondBoundary ? GRID_SIZE : 0;

    let x = frontEdgeX + f.x * edgeOffset;
    let z = frontEdgeZ + f.z * edgeOffset;

    // Project look ray onto the chosen wall plane for natural diagonal side-wall boxing (±1 cell)
    const wallDist = d1 + edgeOffset;
    const forwardDot = Math.max(0.32, hx * f.x + hz * f.z);
    const rayT = Math.min(GRID_SIZE * 1.45, Math.max(0.4, wallDist / forwardDot));
    const hitX = playerX + hx * rayT;
    const hitZ = playerZ + hz * rayT;

    if (dir === 0 || dir === 2) {
      const rayCellX = getCellCenter(hitX);
      const clampedOffset = Math.max(-GRID_SIZE, Math.min(GRID_SIZE, rayCellX - playerCellX));
      x = playerCellX + clampedOffset;
    } else {
      const rayCellZ = getCellCenter(hitZ);
      const clampedOffset = Math.max(-GRID_SIZE, Math.min(GRID_SIZE, rayCellZ - playerCellZ));
      z = playerCellZ + clampedOffset;
    }

    x = clampCoordToIsland(x, 0);
    z = clampCoordToIsland(z, 0);

    let level = pLevel;
    if (lookY > 0.36) {
      level = Math.min(MAX_BUILD_LEVEL, pLevel + 1);
    } else if (lookY < -0.58 && pLevel > 0) {
      level = Math.max(0, pLevel - 1);
    }

    const y = level * WALL_HEIGHT;
    const normDir: FacingDir = dir === 1 || dir === 3 ? 1 : 0;
    return {
      type: 'wall',
      x,
      y,
      z,
      dir: normDir,
      key: buildSlotKey('wall', x, y, z, normDir),
    };
  }

  if (pieceType === 'floor' || pieceType === 'roof') {
    let x: number;
    let z: number;
    let level = pLevel;

    if (lookY < -0.45) {
      // Steep downward look -> player's own cell underfoot (or one level down if nearly straight down)
      x = playerCellX;
      z = playerCellZ;
      if (lookY < -0.82 && pLevel > 0) {
        level = Math.max(0, pLevel - 1);
      }
    } else if (lookY > 0.45) {
      // Upward look -> player's own cell directly overhead (classic cone/floor box roof!)
      x = playerCellX;
      z = playerCellZ;
      level = Math.min(MAX_BUILD_LEVEL, pLevel + 1);
    } else {
      // Forward horizontal look -> project ~3.6m ahead along look ray
      const rawX = playerX + hx * 3.6;
      const rawZ = playerZ + hz * 3.6;
      x = getCellCenter(rawX);
      z = getCellCenter(rawZ);
      if (lookY > 0.25) {
        level = Math.min(MAX_BUILD_LEVEL, pLevel + 1);
      }
    }

    x = clampCoordToIsland(x, GRID_SIZE * 0.5);
    z = clampCoordToIsland(z, GRID_SIZE * 0.5);

    const y = level * WALL_HEIGHT;
    return {
      type: pieceType,
      x,
      y,
      z,
      dir: 0,
      key: buildSlotKey(pieceType, x, y, z, 0),
    };
  }

  // Stairs (ramp): own cell when looking down, standing in back half, or jumping high (Fortnite 90s!)
  const heightInLevel = playerY - pLevel * WALL_HEIGHT;
  const placeInOwnCell = lookY < -0.45 || d1 > 2.3 || heightInLevel > 0.9;
  const stairCellX = placeInOwnCell ? playerCellX : playerCellX + f.x * GRID_SIZE;
  const stairCellZ = placeInOwnCell ? playerCellZ : playerCellZ + f.z * GRID_SIZE;
  const x = clampCoordToIsland(stairCellX, GRID_SIZE * 0.5);
  const z = clampCoordToIsland(stairCellZ, GRID_SIZE * 0.5);

  let stairLevel = pLevel;
  if (lookY > 0.36) {
    stairLevel = Math.min(MAX_BUILD_LEVEL, pLevel + 1);
  } else if (lookY < -0.58 && pLevel > 0) {
    stairLevel = Math.max(0, pLevel - 1);
  }

  const y = stairLevel * WALL_HEIGHT;
  return {
    type: 'stairs',
    x,
    y,
    z,
    dir,
    key: buildSlotKey('stairs', x, y, z, dir),
  };
}

/**
 * Local panel coordinates for a piece before world rotation/translation.
 * Wall: 3x3 (row 0 = top, row 2 = bottom; col 0 = -X, col 2 = +X).
 * Floor/Roof/Stairs: 2x2 (row 0 = -Z, row 1 = +Z; col 0 = -X, col 1 = +X).
 */
export function getPanelLocalBounds(
  type: PieceType,
  row: number,
  col: number,
): { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number } {
  const { rows, cols } = getEditGridDims(type);
  const w = GRID_SIZE / cols;
  const minX = -GRID_SIZE * 0.5 + col * w;
  const maxX = minX + w;

  if (type === 'wall') {
    const h = WALL_HEIGHT / rows;
    const maxY = WALL_HEIGHT - row * h;
    const minY = maxY - h;
    return {
      minX,
      maxX,
      minY,
      maxY,
      minZ: -PIECE_THICKNESS * 0.5,
      maxZ: PIECE_THICKNESS * 0.5,
    };
  }

  const d = GRID_SIZE / rows;
  const minZ = -GRID_SIZE * 0.5 + row * d;
  const maxZ = minZ + d;

  if (type === 'floor') {
    return {
      minX,
      maxX,
      minY: -PIECE_THICKNESS * 0.5,
      maxY: PIECE_THICKNESS * 0.5,
      minZ,
      maxZ,
    };
  }

  if (type === 'roof') {
    return {
      minX,
      maxX,
      minY: 0,
      maxY: WALL_HEIGHT,
      minZ,
      maxZ,
    };
  }

  // Stairs ramp height along Z (-GRID_SIZE/2 is top at WALL_HEIGHT, +GRID_SIZE/2 is bottom at 0)
  const yAtMinZ = ((GRID_SIZE * 0.5 - minZ) / GRID_SIZE) * WALL_HEIGHT;
  const yAtMaxZ = ((GRID_SIZE * 0.5 - maxZ) / GRID_SIZE) * WALL_HEIGHT;
  return {
    minX,
    maxX,
    minY: Math.min(yAtMinZ, yAtMaxZ),
    maxY: Math.max(yAtMinZ, yAtMaxZ),
    minZ,
    maxZ,
  };
}

/** Transform world XZ offset to piece local XZ using inverse rotationY. */
export function worldToLocalXZ(
  wx: number,
  wz: number,
  slot: GridSlot,
): { lx: number; lz: number } {
  const dx = wx - slot.x;
  const dz = wz - slot.z;
  const rot = getRotationYForDir(slot.type, slot.dir);
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  return {
    lx: dx * cos + dz * sin,
    lz: -dx * sin + dz * cos,
  };
}

/** Transform local XZ vector back to world XZ. */
export function localToWorldXZ(
  lx: number,
  lz: number,
  slot: GridSlot,
): { wx: number; wz: number } {
  const rot = getRotationYForDir(slot.type, slot.dir);
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return {
    wx: slot.x + lx * cos + lz * sin,
    wz: slot.z - lx * sin + lz * cos,
  };
}

/**
 * Generates lightweight world-space structural anchor points for grounding & BFS collapse checks.
 * Factors in cutMask so editing away bottom panels or floor quadrants properly disconnects pieces!
 */
export function getPieceAnchorPoints(piece: BuildPieceData): AnchorPoint[] {
  const { slot, rows, cols, cutMask } = piece;
  const pts: AnchorPoint[] = [];

  const pushLocal = (lx: number, ly: number, lz: number) => {
    const w = localToWorldXZ(lx, lz, slot);
    pts.push({ x: w.wx, y: slot.y + ly, z: w.wz });
  };

  if (slot.type === 'wall') {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (cutMask[r * cols + c]) continue;
        const b = getPanelLocalBounds('wall', r, c);
        const mx = (b.minX + b.maxX) * 0.5;
        const my = (b.minY + b.maxY) * 0.5;
        // 4 corners + edge midpoints along the thin wall plane
        pushLocal(b.minX, b.minY, 0);
        pushLocal(b.maxX, b.minY, 0);
        pushLocal(b.minX, b.maxY, 0);
        pushLocal(b.maxX, b.maxY, 0);
        pushLocal(mx, b.minY, 0);
        pushLocal(mx, b.maxY, 0);
        pushLocal(b.minX, my, 0);
        pushLocal(b.maxX, my, 0);
      }
    }
    return pts;
  }

  if (slot.type === 'floor') {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (cutMask[r * cols + c]) continue;
        const b = getPanelLocalBounds('floor', r, c);
        const mx = (b.minX + b.maxX) * 0.5;
        const mz = (b.minZ + b.maxZ) * 0.5;
        pushLocal(b.minX, 0, b.minZ);
        pushLocal(b.maxX, 0, b.minZ);
        pushLocal(b.minX, 0, b.maxZ);
        pushLocal(b.maxX, 0, b.maxZ);
        pushLocal(mx, 0, b.minZ);
        pushLocal(mx, 0, b.maxZ);
        pushLocal(b.minX, 0, mz);
        pushLocal(b.maxX, 0, mz);
      }
    }
    return pts;
  }

  if (slot.type === 'roof') {
    const h = getRoofCornerHeights(cutMask);
    const half = GRID_SIZE * 0.5;
    // 4 outer corners at exact edited heights
    pushLocal(-half, h.nw, -half);
    pushLocal(half, h.ne, -half);
    pushLocal(-half, h.sw, half);
    pushLocal(half, h.se, half);
    // 4 edge midpoints
    pushLocal(0, (h.nw + h.ne) * 0.5, -half);
    pushLocal(0, (h.sw + h.se) * 0.5, half);
    pushLocal(-half, (h.nw + h.sw) * 0.5, 0);
    pushLocal(half, (h.ne + h.se) * 0.5, 0);
    return pts;
  }

  // Stairs
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (cutMask[r * cols + c]) continue;
      const b = getPanelLocalBounds('stairs', r, c);
      const yMinZ = ((GRID_SIZE * 0.5 - b.minZ) / GRID_SIZE) * WALL_HEIGHT;
      const yMaxZ = ((GRID_SIZE * 0.5 - b.maxZ) / GRID_SIZE) * WALL_HEIGHT;
      const mx = (b.minX + b.maxX) * 0.5;
      const mz = (b.minZ + b.maxZ) * 0.5;
      const my = (yMinZ + yMaxZ) * 0.5;
      pushLocal(b.minX, yMinZ, b.minZ);
      pushLocal(b.maxX, yMinZ, b.minZ);
      pushLocal(b.minX, yMaxZ, b.maxZ);
      pushLocal(b.maxX, yMaxZ, b.maxZ);
      pushLocal(mx, yMinZ, b.minZ);
      pushLocal(mx, yMaxZ, b.maxZ);
      pushLocal(b.minX, my, mz);
      pushLocal(b.maxX, my, mz);
    }
  }
  return pts;
}

function areAnchorsConnected(a: AnchorPoint[], b: AnchorPoint[], epsSq: number): boolean {
  for (let i = 0; i < a.length; i++) {
    const pa = a[i];
    for (let j = 0; j < b.length; j++) {
      const pb = b[j];
      const dx = pa.x - pb.x;
      if (dx > CONNECT_EPS || dx < -CONNECT_EPS) continue;
      const dy = pa.y - pb.y;
      if (dy > CONNECT_EPS || dy < -CONNECT_EPS) continue;
      const dz = pa.z - pb.z;
      if (dz > CONNECT_EPS || dz < -CONNECT_EPS) continue;
      if (dx * dx + dy * dy + dz * dz <= epsSq) return true;
    }
  }
  return false;
}

function isDirectlyGrounded(anchors: AnchorPoint[]): boolean {
  for (let i = 0; i < anchors.length; i++) {
    if (anchors[i].y <= GROUND_EPS) return true;
  }
  return false;
}

/**
 * Checks whether a candidate placement slot is either resting on ground (Y=0)
 * or touching at least one existing grounded building piece.
 */
export function isSlotSupported(slot: GridSlot, existingPieces: BuildPieceData[]): boolean {
  if (slot.y <= GROUND_EPS) return true;

  const { rows, cols } = getEditGridDims(slot.type);
  const candidate: BuildPieceData = {
    id: '__candidate__',
    slot,
    rows,
    cols,
    cutMask: createDefaultCutMask(slot.type),
  };
  const candAnchors = getPieceAnchorPoints(candidate);
  const epsSq = CONNECT_EPS * CONNECT_EPS;

  for (let i = 0; i < existingPieces.length; i++) {
    const other = existingPieces[i];
    // Fast coarse bounding sphere rejection
    if (
      Math.abs(other.slot.x - slot.x) > GRID_SIZE + CONNECT_EPS ||
      Math.abs(other.slot.z - slot.z) > GRID_SIZE + CONNECT_EPS ||
      Math.abs(other.slot.y - slot.y) > WALL_HEIGHT + CONNECT_EPS
    ) {
      continue;
    }
    const otherAnchors = getPieceAnchorPoints(other);
    if (areAnchorsConnected(candAnchors, otherAnchors, epsSq)) {
      return true;
    }
  }

  return false;
}

/**
 * Computes the set of piece IDs that still have a structural path to ground (Y=0) via BFS.
 * Called ONLY on build place / edit confirm / piece destroy so steady-state FPS is unaffected.
 */
export function computeGroundedPieceIds(pieces: BuildPieceData[]): Set<string> {
  const n = pieces.length;
  const grounded = new Set<string>();
  if (n === 0) return grounded;

  const anchorsList: AnchorPoint[][] = new Array(n);
  const visited = new Uint8Array(n);
  const queue: number[] = [];

  for (let i = 0; i < n; i++) {
    const anchors = getPieceAnchorPoints(pieces[i]);
    anchorsList[i] = anchors;
    if (isDirectlyGrounded(anchors)) {
      visited[i] = 1;
      queue.push(i);
      grounded.add(pieces[i].id);
    }
  }

  const epsSq = CONNECT_EPS * CONNECT_EPS;
  let head = 0;
  while (head < queue.length) {
    const curIdx = queue[head++];
    const curSlot = pieces[curIdx].slot;
    const curAnchors = anchorsList[curIdx];

    for (let j = 0; j < n; j++) {
      if (visited[j]) continue;
      const otherSlot = pieces[j].slot;
      if (
        Math.abs(otherSlot.x - curSlot.x) > GRID_SIZE + CONNECT_EPS ||
        Math.abs(otherSlot.z - curSlot.z) > GRID_SIZE + CONNECT_EPS ||
        Math.abs(otherSlot.y - curSlot.y) > WALL_HEIGHT + CONNECT_EPS
      ) {
        continue;
      }
      if (areAnchorsConnected(curAnchors, anchorsList[j], epsSq)) {
        visited[j] = 1;
        grounded.add(pieces[j].id);
        queue.push(j);
      }
    }
  }

  return grounded;
}

/**
 * Assigns a progressive wave step (0, 1, 2, ...) to each detached floating piece,
 * starting from the broken piece location (`origin`) and rippling outward/upward
 * across connected neighbors just like Fortnite's cascading build destruction!
 */
export function computeCollapseWaveSteps(
  detachedPieces: BuildPieceData[],
  origin?: { x: number; y: number; z: number },
): Map<string, number> {
  const result = new Map<string, number>();
  const n = detachedPieces.length;
  if (n === 0) return result;

  const anchorsList = detachedPieces.map((p) => getPieceAnchorPoints(p));
  const distToOrigin = detachedPieces.map((p) => {
    if (!origin) return p.slot.y;
    return Math.hypot(p.slot.x - origin.x, (p.slot.y - origin.y) * 1.15, p.slot.z - origin.z);
  });

  // Seed BFS with the piece(s) nearest the break point (or lowest detached piece if no origin)
  const visited = new Uint8Array(n);
  const queue: number[] = [];
  let minDist = Infinity;
  for (let i = 0; i < n; i++) {
    if (distToOrigin[i] < minDist) minDist = distToOrigin[i];
  }
  for (let i = 0; i < n; i++) {
    if (distToOrigin[i] <= minDist + 1.2) {
      visited[i] = 1;
      result.set(detachedPieces[i].id, 0);
      queue.push(i);
    }
  }

  const epsSq = CONNECT_EPS * CONNECT_EPS;
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const curStep = result.get(detachedPieces[cur].id) ?? 0;
    const curSlot = detachedPieces[cur].slot;
    const curAnchors = anchorsList[cur];

    for (let j = 0; j < n; j++) {
      if (visited[j]) continue;
      const otherSlot = detachedPieces[j].slot;
      if (
        Math.abs(otherSlot.x - curSlot.x) > GRID_SIZE + CONNECT_EPS ||
        Math.abs(otherSlot.z - curSlot.z) > GRID_SIZE + CONNECT_EPS ||
        Math.abs(otherSlot.y - curSlot.y) > WALL_HEIGHT + CONNECT_EPS
      ) {
        continue;
      }
      if (areAnchorsConnected(curAnchors, anchorsList[j], epsSq)) {
        visited[j] = 1;
        result.set(detachedPieces[j].id, curStep + 1);
        queue.push(j);
      }
    }
  }

  // Handle any isolated secondary floating clusters ordered by distance from origin
  for (let i = 0; i < n; i++) {
    if (!result.has(detachedPieces[i].id)) {
      result.set(detachedPieces[i].id, Math.max(1, Math.round(distToOrigin[i] / GRID_SIZE)));
    }
  }

  return result;
}

export interface PlayerCollisionResult {
  x: number;
  y: number;
  z: number;
  vy: number;
  grounded: boolean;
}

/**
 * Resolve player cylinder collision against island floor and all solid (non-cut) sub-panels
 * of placed walls, floors, stairs, and roofs (using exact surface height for roofs!).
 */
export function resolvePlayerCollisions(
  x: number,
  y: number,
  z: number,
  vy: number,
  prevY: number,
  radius: number,
  height: number,
  pieces: BuildPieceData[],
): PlayerCollisionResult {
  let outX = x;
  let outY = y;
  let outZ = z;
  let outVy = vy;
  let grounded = false;

  const edgeLimit = ISLAND_HALF_SIZE - radius - 0.35;
  outX = Math.max(-edgeLimit, Math.min(edgeLimit, outX));
  outZ = Math.max(-edgeLimit, Math.min(edgeLimit, outZ));

  let highestSupportY = 0;

  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    const { slot, rows, cols, cutMask } = piece;

    if (
      Math.abs(outX - slot.x) > GRID_SIZE * 0.8 + radius ||
      Math.abs(outZ - slot.z) > GRID_SIZE * 0.8 + radius
    ) {
      continue;
    }

    if (slot.type === 'wall') {
      const shapeSpec = getWallShapeSpec(cutMask);
      if (shapeSpec) {
        // Exact straight-edge diagonal/arch collision matching the rendered ExtrudeGeometry 1:1
        const local = worldToLocalXZ(outX, outZ, slot);
        const halfThick = PIECE_THICKNESS * 0.5;
        if (Math.abs(local.lz) < halfThick + radius) {
          const pMinY = Math.max(0, outY + 0.05 - slot.y);
          const pMaxY = Math.min(WALL_HEIGHT, outY + height - 0.05 - slot.y);
          if (pMaxY > pMinY) {
            let blocked = false;
            const samples = 5;
            for (let s = 0; s < samples; s++) {
              const sy = pMinY + ((pMaxY - pMinY) * s) / (samples - 1);
              const span = getPolygonXSpanAtY(shapeSpec.polygon, sy);
              if (span) {
                const closestX = Math.max(span[0], Math.min(span[1], local.lx));
                const closestZ = Math.max(-halfThick, Math.min(halfThick, local.lz));
                const dx = local.lx - closestX;
                const dz = local.lz - closestZ;
                if (dx * dx + dz * dz < radius * radius) {
                  blocked = true;
                  break;
                }
              }
            }
            if (blocked) {
              const pushSign = local.lz >= 0 ? 1 : -1;
              const nlz = pushSign * (halfThick + radius);
              const world = localToWorldXZ(local.lx, nlz, slot);
              outX = world.wx;
              outZ = world.wz;
            }
          }
        }
      } else {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            if (cutMask[idx]) continue; // Opening! Player passes cleanly through
            const b = getPanelLocalBounds('wall', r, c);
            const minWY = slot.y + b.minY;
            const maxWY = slot.y + b.maxY;

            if (outY + height <= minWY + 0.05 || outY >= maxWY - 0.05) {
              continue;
            }

            const local = worldToLocalXZ(outX, outZ, slot);
            const closestX = Math.max(b.minX, Math.min(b.maxX, local.lx));
            const closestZ = Math.max(b.minZ, Math.min(b.maxZ, local.lz));
            const dx = local.lx - closestX;
            const dz = local.lz - closestZ;
            const distSq = dx * dx + dz * dz;

            if (distSq < radius * radius) {
              if (distSq > 1e-8) {
                const dist = Math.sqrt(distSq);
                const push = radius - dist;
                const nlx = local.lx + (dx / dist) * push;
                const nlz = local.lz + (dz / dist) * push;
                const world = localToWorldXZ(nlx, nlz, slot);
                outX = world.wx;
                outZ = world.wz;
              } else {
                const pushSign = local.lz >= 0 ? 1 : -1;
                const nlz = pushSign * (b.maxZ + radius);
                const world = localToWorldXZ(local.lx, nlz, slot);
                outX = world.wx;
                outZ = world.wz;
              }
            }
          }
        }
      }
    } else if (slot.type === 'floor') {
      const local = worldToLocalXZ(outX, outZ, slot);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          if (cutMask[idx]) continue;
          const b = getPanelLocalBounds('floor', r, c);
          if (
            local.lx >= b.minX - radius * 0.65 &&
            local.lx <= b.maxX + radius * 0.65 &&
            local.lz >= b.minZ - radius * 0.65 &&
            local.lz <= b.maxZ + radius * 0.65
          ) {
            const topY = slot.y + b.maxY;
            const bottomY = slot.y + b.minY;
            if (prevY >= topY - 0.45 && outY <= topY + 0.05 && outVy <= 0) {
              if (topY > highestSupportY) {
                highestSupportY = topY;
              }
            } else if (prevY + height <= bottomY + 0.15 && outY + height >= bottomY && outVy > 0) {
              outY = bottomY - height;
              outVy = 0;
            }
          }
        }
      }
    } else if (slot.type === 'roof') {
      const local = worldToLocalXZ(outX, outZ, slot);
      const half = GRID_SIZE * 0.5;
      if (
        local.lx >= -half - radius * 0.4 &&
        local.lx <= half + radius * 0.4 &&
        local.lz >= -half - radius * 0.4 &&
        local.lz <= half + radius * 0.4
      ) {
        const surfY = slot.y + getRoofHeightAtLocal(local.lx, local.lz, cutMask);
        if (outY <= surfY + 0.28 && prevY >= surfY - 0.72) {
          if (surfY > highestSupportY) {
            highestSupportY = surfY;
          }
        } else if (prevY + height <= surfY - 0.05 && outY + height >= surfY - 0.12 && outVy > 0) {
          outY = surfY - 0.12 - height;
          outVy = 0;
        }
      }
    } else if (slot.type === 'stairs') {
      const local = worldToLocalXZ(outX, outZ, slot);
      const half = GRID_SIZE * 0.5;
      if (
        local.lx >= -half - radius * 0.5 &&
        local.lx <= half + radius * 0.5 &&
        local.lz >= -half - radius * 0.5 &&
        local.lz <= half + radius * 0.5
      ) {
        const clampedX = Math.max(-half + 0.01, Math.min(half - 0.01, local.lx));
        const clampedZ = Math.max(-half + 0.01, Math.min(half - 0.01, local.lz));
        const col = clampedX < 0 ? 0 : 1;
        const row = clampedZ < 0 ? 0 : 1;
        const idx = row * cols + col;
        if (!cutMask[idx]) {
          const t = (half - clampedZ) / GRID_SIZE;
          const rampY = slot.y + t * WALL_HEIGHT;
          const stepTolerance = 0.65;
          if (outY <= rampY + 0.25 && prevY >= rampY - stepTolerance) {
            if (rampY > highestSupportY) {
              highestSupportY = rampY;
            }
          }
        }
      }
    }
  }

  if (outY <= highestSupportY + 0.001 && outVy <= 0) {
    outY = highestSupportY;
    outVy = 0;
    grounded = true;
  }

  return { x: outX, y: outY, z: outZ, vy: outVy, grounded };
}

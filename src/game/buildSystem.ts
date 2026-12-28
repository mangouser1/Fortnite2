import * as THREE from 'three';
import {
  GRID_SIZE,
  WALL_HEIGHT,
  PIECE_THICKNESS,
  getPanelLocalBounds,
  getRoofCornerHeights,
  getRoofMaskIndex,
  getRotationYForDir,
  getWallShapeSpec,
  WallShapeSpec,
} from './gridLogic';
import { BuildPieceData, PieceType, PreviewStatus } from './types';
import { ProceduralTextureSet } from './textures';

export interface BuildPieceMeshRecord {
  data: BuildPieceData;
  group: THREE.Group;
  solidPanels: THREE.Mesh[];
  editPanels: THREE.Mesh[];
  trimGroup: THREE.Group;
  customTrimGroup: THREE.Group;
  leftPost?: THREE.Mesh;
  rightPost?: THREE.Mesh;
  roofMesh?: THREE.Mesh;
  roofTrimGroup?: THREE.Group;
  roofEditOutline?: THREE.LineSegments;
  customWallMesh?: THREE.Mesh;
  spawnAnim: number; // 0 -> 1 pop-in scale animation
}

function wallMaskToKey(mask: boolean[]): number {
  let k = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i]) k |= 1 << i;
  }
  return k;
}

/**
 * Helper to create a 3D beam oriented precisely between two 3D points (used for roof ridges,
 * perimeter rims, and straight diagonal wall trim beams).
 */
function createBeamBetween(
  a: THREE.Vector3,
  b: THREE.Vector3,
  width: number,
  height: number,
  material: THREE.Material,
): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = Math.max(dir.length(), 0.01);
  const geo = new THREE.BoxGeometry(width, height, len + width * 0.25);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  const unitDir = dir.clone().normalize();
  // Align box local +Z cleanly along the local edge direction (independent of parent world transform)
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), unitDir);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds a sleek Fortnite-authentic hip pyramid roof geometry matching getRoofHeightAtLocal() exactly.
 * Uses horizontal-aligned plank UVs on every slope face (avoiding stretched diagonal stripes and outer border bands).
 */
function createRoofGeometry(cutMask: boolean[]): THREE.BufferGeometry {
  const half = GRID_SIZE * 0.5;
  const h = getRoofCornerHeights(cutMask);
  const t = 0.08;

  const nw: [number, number, number] = [-half, h.nw, -half];
  const ne: [number, number, number] = [half, h.ne, -half];
  const sw: [number, number, number] = [-half, h.sw, half];
  const se: [number, number, number] = [half, h.se, half];
  const c: [number, number, number] = [0, h.center, 0];

  const positions: number[] = [];
  const uvs: number[] = [];

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    d: [number, number, number],
    uvA: [number, number],
    uvB: [number, number],
    uvD: [number, number],
    yOffset = 0,
  ) => {
    positions.push(
      a[0], a[1] + yOffset, a[2],
      b[0], b[1] + yOffset, b[2],
      d[0], d[1] + yOffset, d[2],
    );
    uvs.push(uvA[0], uvA[1], uvB[0], uvB[1], uvD[0], uvD[1]);
  };

  // Sample inner wood plank region [0.06..0.94] so planks wrap horizontally around all 4 pyramid sides!
  // Base edge goes u: 0.06 -> 0.94 at v = 0.08; apex sits centered at (u = 0.5, v = 0.88).
  const uvBaseL: [number, number] = [0.06, 0.08];
  const uvBaseR: [number, number] = [0.94, 0.08];
  const uvApex: [number, number] = [0.5, 0.88];

  // Top faces (CCW facing upward) — North, East, South, West
  pushTri(nw, c, ne, uvBaseR, uvApex, uvBaseL, 0);
  pushTri(ne, c, se, uvBaseR, uvApex, uvBaseL, 0);
  pushTri(se, c, sw, uvBaseR, uvApex, uvBaseL, 0);
  pushTri(sw, c, nw, uvBaseR, uvApex, uvBaseL, 0);

  // Bottom faces (CW for underside)
  pushTri(ne, c, nw, uvBaseL, uvApex, uvBaseR, -t);
  pushTri(se, c, ne, uvBaseL, uvApex, uvBaseR, -t);
  pushTri(sw, c, se, uvBaseL, uvApex, uvBaseR, -t);
  pushTri(nw, c, sw, uvBaseL, uvApex, uvBaseR, -t);

  // 4 outer skirt walls so thickness reads solidly from every angle
  const pushQuad = (p0: [number, number, number], p1: [number, number, number]) => {
    const p0b: [number, number, number] = [p0[0], p0[1] - t, p0[2]];
    const p1b: [number, number, number] = [p1[0], p1[1] - t, p1[2]];
    pushTri(p0, p1, p1b, [0.08, 0.25], [0.92, 0.25], [0.92, 0.08]);
    pushTri(p0, p1b, p0b, [0.08, 0.25], [0.92, 0.08], [0.08, 0.08]);
  };
  pushQuad(ne, nw);
  pushQuad(se, ne);
  pushQuad(sw, se);
  pushQuad(nw, sw);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/** Builds crisp Fortnite-style timber hip ridges, apex cap, and base rim trim for any roof corner mask. */
function buildRoofTrimGroup(cutMask: boolean[], trimMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const half = GRID_SIZE * 0.5;
  const h = getRoofCornerHeights(cutMask);
  const yLift = 0.03;

  const nw = new THREE.Vector3(-half, h.nw + yLift, -half);
  const ne = new THREE.Vector3(half, h.ne + yLift, -half);
  const sw = new THREE.Vector3(-half, h.sw + yLift, half);
  const se = new THREE.Vector3(half, h.se + yLift, half);
  const c = new THREE.Vector3(0, h.center + yLift, 0);

  // 4 diagonal hip ridge beams meeting neatly at apex
  g.add(createBeamBetween(nw, c, 0.14, 0.11, trimMat));
  g.add(createBeamBetween(ne, c, 0.14, 0.11, trimMat));
  g.add(createBeamBetween(sw, c, 0.14, 0.11, trimMat));
  g.add(createBeamBetween(se, c, 0.14, 0.11, trimMat));

  // 4 outer perimeter rim beams
  g.add(createBeamBetween(nw, ne, 0.15, 0.12, trimMat));
  g.add(createBeamBetween(ne, se, 0.15, 0.12, trimMat));
  g.add(createBeamBetween(se, sw, 0.15, 0.12, trimMat));
  g.add(createBeamBetween(sw, nw, 0.15, 0.12, trimMat));

  // Apex cap block (classic Fortnite pyramid tip detail)
  const capGeo = new THREE.BoxGeometry(0.32, 0.12, 0.32);
  const cap = new THREE.Mesh(capGeo, trimMat);
  cap.position.set(0, h.center + 0.04, 0);
  cap.rotation.y = Math.PI / 4;
  cap.castShadow = true;
  cap.receiveShadow = true;
  g.add(cap);

  return g;
}

/** Builds crisp ExtrudeGeometry for straight diagonal triangle / chamfered arch wall edits. */
function createCustomWallGeometry(spec: WallShapeSpec): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pts = spec.polygon;
  shape.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, pts[i].y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: PIECE_THICKNESS,
    bevelEnabled: false,
    steps: 1,
  });
  // Center slab along Z = 0
  geo.translate(0, 0, -PIECE_THICKNESS * 0.5);

  // Normalize UVs into inner wood plank region [0.06..0.94] so planks run cleanly horizontally across the wall
  const posAttr = geo.getAttribute('position');
  const uvAttr = geo.getAttribute('uv');
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const u = 0.06 + ((px + GRID_SIZE * 0.5) / GRID_SIZE) * 0.88;
    const v = 0.06 + (py / WALL_HEIGHT) * 0.88;
    uvAttr.setXY(i, u, v);
  }
  uvAttr.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Shared reusable geometries and materials for lightweight high-FPS building */
export class BuildMeshFactory {
  public readonly woodMat: THREE.MeshStandardMaterial;
  public readonly roofWoodMat: THREE.MeshStandardMaterial;
  public readonly trimMat: THREE.MeshStandardMaterial;
  public readonly editSolidMat: THREE.MeshBasicMaterial;
  public readonly editCutMat: THREE.MeshBasicMaterial;
  public readonly editInvalidSolidMat: THREE.MeshBasicMaterial;
  public readonly previewValidMat: THREE.MeshBasicMaterial;
  public readonly previewOccupiedMat: THREE.MeshBasicMaterial;
  public readonly previewUnsupportedMat: THREE.MeshBasicMaterial;
  public readonly previewLineValidMat: THREE.LineBasicMaterial;
  public readonly previewLineOccupiedMat: THREE.LineBasicMaterial;
  public readonly previewLineUnsupportedMat: THREE.LineBasicMaterial;
  public readonly roofEditOutlineMat: THREE.LineBasicMaterial;

  private readonly wallPanelGeo: THREE.BoxGeometry;
  private readonly floorPanelGeo: THREE.BoxGeometry;
  private readonly stairPanelGeo: THREE.BufferGeometry;
  private readonly roofGeoCache: Map<number, THREE.BufferGeometry> = new Map();
  private readonly roofEdgesCache: Map<number, THREE.EdgesGeometry> = new Map();
  private readonly customWallGeoCache: Map<number, THREE.BufferGeometry> = new Map();
  private readonly editWallPanelGeo: THREE.PlaneGeometry;
  private readonly editFloorPanelGeo: THREE.PlaneGeometry;
  private readonly editStairPanelGeo: THREE.PlaneGeometry;
  private readonly editRoofPanelGeo: THREE.PlaneGeometry;
  private readonly wallPostGeo: THREE.BoxGeometry;

  constructor(textures: ProceduralTextureSet) {
    this.woodMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.woodColor,
      bumpMap: textures.woodBump,
      bumpScale: 0.035,
      roughnessMap: textures.woodRoughness,
      roughness: 0.82,
      metalness: 0.04,
    });

    this.roofWoodMat = new THREE.MeshStandardMaterial({
      color: 0xf7e7d2,
      map: textures.woodColor,
      bumpMap: textures.woodBump,
      bumpScale: 0.04,
      roughnessMap: textures.woodRoughness,
      roughness: 0.84,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0x6b3e1d,
      roughness: 0.88,
      metalness: 0.02,
    });

    this.editSolidMat = new THREE.MeshBasicMaterial({
      map: textures.editSolidMap,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.editCutMat = new THREE.MeshBasicMaterial({
      map: textures.editCutMap,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.editInvalidSolidMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.52,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });

    this.previewValidMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.previewOccupiedMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.0,
      visible: false,
      depthWrite: false,
    });

    this.previewUnsupportedMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.previewLineValidMat = new THREE.LineBasicMaterial({ color: 0x7dd3fc });
    this.previewLineOccupiedMat = new THREE.LineBasicMaterial({
      color: 0xfcd34d,
      transparent: true,
      opacity: 0.35,
    });
    this.previewLineUnsupportedMat = new THREE.LineBasicMaterial({ color: 0xfca5a5 });
    this.roofEditOutlineMat = new THREE.LineBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.85,
    });

    // Shared panel geometries synced with WALL_HEIGHT = 3.6m
    const wallW = GRID_SIZE / 3;
    const wallH = WALL_HEIGHT / 3;
    this.wallPanelGeo = new THREE.BoxGeometry(wallW - 0.02, wallH - 0.02, PIECE_THICKNESS);
    this.wallPostGeo = new THREE.BoxGeometry(0.14, WALL_HEIGHT, PIECE_THICKNESS + 0.04);

    const floorD = GRID_SIZE / 2;
    this.floorPanelGeo = new THREE.BoxGeometry(floorD - 0.02, PIECE_THICKNESS, floorD - 0.02);

    const sw = GRID_SIZE / 2 - 0.02;
    const sd = GRID_SIZE / 2;
    const sh = WALL_HEIGHT / 2;
    const thick = PIECE_THICKNESS * 0.9;
    this.stairPanelGeo = this.createSlopedPanelGeometry(sw, sd, sh, thick);

    this.editWallPanelGeo = new THREE.PlaneGeometry(wallW - 0.06, wallH - 0.06);
    this.editFloorPanelGeo = new THREE.PlaneGeometry(floorD - 0.08, floorD - 0.08);
    const slopeLen = Math.hypot(sd, sh);
    this.editStairPanelGeo = new THREE.PlaneGeometry(sw - 0.06, slopeLen - 0.08);
    this.editRoofPanelGeo = new THREE.PlaneGeometry(floorD - 0.14, floorD - 0.14);

    // Pre-cache default pyramid geometry (mask 0)
    const baseRoof = createRoofGeometry([false, false, false, false]);
    this.roofGeoCache.set(0, baseRoof);
    this.roofEdgesCache.set(0, new THREE.EdgesGeometry(baseRoof, 18));
  }

  private getRoofGeometry(cutMask: boolean[]): THREE.BufferGeometry {
    const key = getRoofMaskIndex(cutMask);
    let geo = this.roofGeoCache.get(key);
    if (!geo) {
      geo = createRoofGeometry(cutMask);
      this.roofGeoCache.set(key, geo);
    }
    return geo;
  }

  private getRoofEdgesGeometry(cutMask: boolean[]): THREE.EdgesGeometry {
    const key = getRoofMaskIndex(cutMask);
    let edges = this.roofEdgesCache.get(key);
    if (!edges) {
      edges = new THREE.EdgesGeometry(this.getRoofGeometry(cutMask), 18);
      this.roofEdgesCache.set(key, edges);
    }
    return edges;
  }

  private getCustomWallGeometry(maskKey: number, spec: WallShapeSpec): THREE.BufferGeometry {
    let geo = this.customWallGeoCache.get(maskKey);
    if (!geo) {
      geo = createCustomWallGeometry(spec);
      this.customWallGeoCache.set(maskKey, geo);
    }
    return geo;
  }

  private createSlopedPanelGeometry(width: number, run: number, rise: number, thickness: number): THREE.BufferGeometry {
    const slopeLen = Math.hypot(run, rise);
    const slopeAngle = Math.atan2(rise, run);
    const geo = new THREE.BoxGeometry(width, thickness, slopeLen);
    geo.rotateX(slopeAngle);
    geo.translate(0, rise * 0.5 - thickness * 0.35, 0);
    geo.computeVertexNormals();
    return geo;
  }

  private disposeTrimChildren(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
      }
    }
  }

  /** Adds crisp wooden door/window framing around rectangular cutouts on standard 3x3 walls. */
  private rebuildDoorWindowTrim(group: THREE.Group, mask: boolean[]): void {
    this.disposeTrimChildren(group);
    const t = PIECE_THICKNESS + 0.05;
    const w = GRID_SIZE / 3;
    const h = WALL_HEIGHT / 3;

    const addBar = (cx: number, cy: number, bw: number, bh: number) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, t), this.trimMat);
      mesh.position.set(cx, cy, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    };

    // Detect clean vertical cut edges adjacent to solid panels for door jambs & window frames
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const idx = r * 3 + c;
        if (!mask[idx]) continue;
        const b = getPanelLocalBounds('wall', r, c);
        const cx = (b.minX + b.maxX) * 0.5;
        const cy = (b.minY + b.maxY) * 0.5;

        // Top lintel if panel above is solid
        if (r > 0 && !mask[(r - 1) * 3 + c]) {
          addBar(cx, b.maxY, w + 0.06, 0.12);
        }
        // Bottom sill if panel below is solid
        if (r < 2 && !mask[(r + 1) * 3 + c]) {
          addBar(cx, b.minY, w + 0.06, 0.12);
        }
        // Left jamb if panel left is solid
        if (c > 0 && !mask[r * 3 + (c - 1)]) {
          addBar(b.minX, cy, 0.12, h + 0.04);
        }
        // Right jamb if panel right is solid
        if (c < 2 && !mask[r * 3 + (c + 1)]) {
          addBar(b.maxX, cy, 0.12, h + 0.04);
        }
      }
    }
  }

  public createPieceRecord(data: BuildPieceData): BuildPieceMeshRecord {
    const group = new THREE.Group();
    group.name = `build_${data.id}`;
    group.position.set(data.slot.x, data.slot.y, data.slot.z);
    group.rotation.y = getRotationYForDir(data.slot.type, data.slot.dir);

    const solidPanels: THREE.Mesh[] = [];
    const editPanels: THREE.Mesh[] = [];
    const trimGroup = new THREE.Group();
    const customTrimGroup = new THREE.Group();
    group.add(trimGroup, customTrimGroup);

    let leftPost: THREE.Mesh | undefined;
    let rightPost: THREE.Mesh | undefined;
    let roofMesh: THREE.Mesh | undefined;
    let roofTrimGroup: THREE.Group | undefined;
    let roofEditOutline: THREE.LineSegments | undefined;
    let customWallMesh: THREE.Mesh | undefined;

    const { rows, cols } = data;
    const slopeAngle = Math.atan2(WALL_HEIGHT, GRID_SIZE);

    if (data.slot.type === 'roof') {
      roofMesh = new THREE.Mesh(this.getRoofGeometry(data.cutMask), this.roofWoodMat);
      roofMesh.castShadow = true;
      roofMesh.receiveShadow = true;
      roofMesh.userData = { pieceId: data.id, panelIndex: 0, isBuildSolid: true };
      group.add(roofMesh);
      solidPanels.push(roofMesh);

      roofTrimGroup = buildRoofTrimGroup(data.cutMask, this.trimMat);
      roofTrimGroup.userData = { roofMaskKey: getRoofMaskIndex(data.cutMask) };
      trimGroup.add(roofTrimGroup);

      // Subtle wireframe preview of resulting roof shape shown below flat 2x2 blue edit tiles
      roofEditOutline = new THREE.LineSegments(this.getRoofEdgesGeometry(data.cutMask), this.roofEditOutlineMat);
      roofEditOutline.visible = false;
      group.add(roofEditOutline);

      // ALL 4 blue roof edit tiles sit on ONE clean flat horizontal 2x2 plane at the cone base (real Fortnite feel!)
      const flatEditY = 0.14;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const b = getPanelLocalBounds('roof', r, c);
          const cx = (b.minX + b.maxX) * 0.5;
          const cz = (b.minZ + b.maxZ) * 0.5;
          const editMesh = new THREE.Mesh(this.editRoofPanelGeo, this.editSolidMat);
          editMesh.rotation.x = -Math.PI / 2;
          editMesh.position.set(cx, flatEditY, cz);
          editMesh.visible = false;
          editMesh.userData = { pieceId: data.id, panelIndex: idx, isEditPanel: true };
          group.add(editMesh);
          editPanels.push(editMesh);
        }
      }
    } else {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const b = getPanelLocalBounds(data.slot.type, r, c);
          const cx = (b.minX + b.maxX) * 0.5;
          const cy = (b.minY + b.maxY) * 0.5;
          const cz = (b.minZ + b.maxZ) * 0.5;

          let mesh: THREE.Mesh;
          let editMesh: THREE.Mesh;

          if (data.slot.type === 'wall') {
            mesh = new THREE.Mesh(this.wallPanelGeo, this.woodMat);
            mesh.position.set(cx, cy, 0);

            editMesh = new THREE.Mesh(this.editWallPanelGeo, this.editSolidMat);
            editMesh.position.set(cx, cy, 0);
          } else if (data.slot.type === 'floor') {
            mesh = new THREE.Mesh(this.floorPanelGeo, this.woodMat);
            mesh.position.set(cx, 0, cz);

            editMesh = new THREE.Mesh(this.editFloorPanelGeo, this.editSolidMat);
            editMesh.rotation.x = -Math.PI / 2;
            // Center plane sits flush whether viewed from above or below!
            editMesh.position.set(cx, 0, cz);
          } else {
            mesh = new THREE.Mesh(this.stairPanelGeo, this.woodMat);
            mesh.position.set(cx, b.minY, cz);

            editMesh = new THREE.Mesh(this.editStairPanelGeo, this.editSolidMat);
            editMesh.rotation.x = -Math.PI / 2 + slopeAngle;
            // Align flush onto exact sloped surface center
            editMesh.position.set(cx, cy + 0.05, cz);
          }

          mesh.castShadow = true;
          mesh.receiveShadow = true;
          mesh.userData = { pieceId: data.id, panelIndex: idx, isBuildSolid: true };
          group.add(mesh);
          solidPanels.push(mesh);

          editMesh.visible = false;
          editMesh.userData = { pieceId: data.id, panelIndex: idx, isEditPanel: true };
          group.add(editMesh);
          editPanels.push(editMesh);
        }
      }

      if (data.slot.type === 'wall') {
        leftPost = new THREE.Mesh(this.wallPostGeo, this.trimMat);
        leftPost.position.set(-GRID_SIZE * 0.5 + 0.07, WALL_HEIGHT * 0.5, 0);
        leftPost.castShadow = true;
        rightPost = new THREE.Mesh(this.wallPostGeo, this.trimMat);
        rightPost.position.set(GRID_SIZE * 0.5 - 0.07, WALL_HEIGHT * 0.5, 0);
        rightPost.castShadow = true;
        trimGroup.add(leftPost, rightPost);

        customWallMesh = new THREE.Mesh(this.wallPanelGeo, this.woodMat);
        customWallMesh.visible = false;
        customWallMesh.castShadow = true;
        customWallMesh.receiveShadow = true;
        customWallMesh.userData = { pieceId: data.id, panelIndex: 0, isBuildSolid: true };
        group.add(customWallMesh);
      }
    }

    const record: BuildPieceMeshRecord = {
      data,
      group,
      solidPanels,
      editPanels,
      trimGroup,
      customTrimGroup,
      leftPost,
      rightPost,
      roofMesh,
      roofTrimGroup,
      roofEditOutline,
      customWallMesh,
      spawnAnim: 0,
    };

    this.syncRecordVisuals(record, false, null, true);
    return record;
  }

  public syncRecordVisuals(
    record: BuildPieceMeshRecord,
    isEditingThis: boolean,
    draftMask: boolean[] | null,
    isValidPattern = true,
  ): void {
    const mask = isEditingThis && draftMask ? draftMask : record.data.cutMask;

    if (record.data.slot.type === 'roof' && record.roofMesh) {
      const maskKey = getRoofMaskIndex(mask);
      record.roofMesh.geometry = this.getRoofGeometry(mask);
      record.roofMesh.visible = !isEditingThis;
      record.roofMesh.castShadow = !isEditingThis;
      record.roofMesh.receiveShadow = !isEditingThis;

      // Rebuild roof ridges & perimeter rim beams whenever the 4-bit roof shape changes
      if (record.roofTrimGroup && record.roofTrimGroup.userData.roofMaskKey !== maskKey) {
        record.trimGroup.remove(record.roofTrimGroup);
        this.disposeTrimChildren(record.roofTrimGroup);
        record.roofTrimGroup = buildRoofTrimGroup(mask, this.trimMat);
        record.roofTrimGroup.userData = { roofMaskKey: maskKey };
        record.trimGroup.add(record.roofTrimGroup);
      }
      record.trimGroup.visible = !isEditingThis;

      // Show crisp wireframe outline of the edited roof shape right beneath the flat 2x2 blue edit grid!
      if (record.roofEditOutline) {
        record.roofEditOutline.visible = isEditingThis;
        if (isEditingThis) {
          record.roofEditOutline.geometry = this.getRoofEdgesGeometry(mask);
        }
      }

      // Keep ALL 4 blue edit tiles strictly aligned on ONE flat horizontal base plane (y = 0.14)!
      const flatEditY = 0.14;
      for (let i = 0; i < record.editPanels.length; i++) {
        const editPanel = record.editPanels[i];
        editPanel.visible = isEditingThis;
        if (isEditingThis) {
          const raised = mask[i];
          editPanel.position.y = flatEditY;
          editPanel.material = raised ? this.editCutMat : isValidPattern ? this.editSolidMat : this.editInvalidSolidMat;
        }
      }
      return;
    }

    // Walls with straight diagonal triangle / chamfered arch edits use crisp ExtrudeGeometry + angled timber beam!
    if (record.data.slot.type === 'wall' && record.customWallMesh) {
      const shapeSpec = !isEditingThis ? getWallShapeSpec(mask) : null;

      if (shapeSpec) {
        const maskKey = wallMaskToKey(mask);
        record.customWallMesh.geometry = this.getCustomWallGeometry(maskKey, shapeSpec);
        record.customWallMesh.visible = true;
        record.customWallMesh.castShadow = true;
        record.customWallMesh.receiveShadow = true;

        // Hide individual box panels so there are zero jagged stair-step edges
        for (let i = 0; i < record.solidPanels.length; i++) {
          const solid = record.solidPanels[i];
          solid.visible = false;
          solid.castShadow = false;
          solid.receiveShadow = false;
          record.editPanels[i].visible = false;
        }

        // Rebuild angled timber edge beams along the exact diagonal cut lines
        if (record.customTrimGroup.userData.trimKey !== maskKey) {
          this.disposeTrimChildren(record.customTrimGroup);
          for (const edge of shapeSpec.diagonalEdges) {
            const pA = new THREE.Vector3(edge.a.x, edge.a.y, 0);
            const pB = new THREE.Vector3(edge.b.x, edge.b.y, 0);
            record.customTrimGroup.add(createBeamBetween(pA, pB, PIECE_THICKNESS + 0.06, 0.15, this.trimMat));
          }
          record.customTrimGroup.userData = { trimKey: maskKey };
        }
        record.customTrimGroup.visible = true;

        if (record.leftPost && record.rightPost) {
          const leftIntact = !mask[0] && !mask[3] && !mask[6];
          const rightIntact = !mask[2] && !mask[5] && !mask[8];
          record.leftPost.visible = leftIntact;
          record.leftPost.castShadow = leftIntact;
          record.rightPost.visible = rightIntact;
          record.rightPost.castShadow = rightIntact;
        }
        record.trimGroup.visible = true;
        return;
      }

      // Standard box wall or edit mode
      record.customWallMesh.visible = false;
      record.customWallMesh.castShadow = false;
      record.customWallMesh.receiveShadow = false;
      if (!isEditingThis) {
        const maskKey = wallMaskToKey(mask);
        if (record.customTrimGroup.userData.trimKey !== maskKey) {
          this.rebuildDoorWindowTrim(record.customTrimGroup, mask);
          record.customTrimGroup.userData = { trimKey: maskKey };
        }
        record.customTrimGroup.visible = true;
      } else {
        record.customTrimGroup.visible = false;
      }
    }

    for (let i = 0; i < record.solidPanels.length; i++) {
      const solid = record.solidPanels[i];
      const editPanel = record.editPanels[i];

      if (isEditingThis) {
        solid.visible = false;
        solid.castShadow = false;
        solid.receiveShadow = false;
        editPanel.visible = true;
        editPanel.material = mask[i]
          ? this.editCutMat
          : isValidPattern
            ? this.editSolidMat
            : this.editInvalidSolidMat;
      } else {
        const showSolid = !mask[i];
        solid.visible = showSolid;
        solid.castShadow = showSolid;
        solid.receiveShadow = showSolid;
        editPanel.visible = false;
      }
    }

    if (record.data.slot.type === 'wall' && record.leftPost && record.rightPost) {
      const leftIntact = !mask[0] && !mask[3] && !mask[6];
      const rightIntact = !mask[2] && !mask[5] && !mask[8];
      record.leftPost.visible = !isEditingThis && leftIntact;
      record.leftPost.castShadow = !isEditingThis && leftIntact;
      record.rightPost.visible = !isEditingThis && rightIntact;
      record.rightPost.castShadow = !isEditingThis && rightIntact;
    }

    record.trimGroup.visible = !isEditingThis;
  }

  public applyPreviewStatus(
    pm: { group: THREE.Group; fill: THREE.Mesh; edges: THREE.LineSegments },
    status: PreviewStatus,
  ): void {
    if (status === 'valid') {
      pm.fill.visible = true;
      pm.edges.visible = true;
      pm.fill.material = this.previewValidMat;
      pm.edges.material = this.previewLineValidMat;
    } else if (status === 'occupied') {
      // Never draw a hazy sheet over an already-placed or freshly-edited piece
      pm.fill.visible = false;
      pm.edges.visible = false;
      pm.fill.material = this.previewOccupiedMat;
      pm.edges.material = this.previewLineOccupiedMat;
    } else {
      pm.fill.visible = true;
      pm.edges.visible = true;
      pm.fill.material = this.previewUnsupportedMat;
      pm.edges.material = this.previewLineUnsupportedMat;
    }
  }

  public createPreviewMesh(type: PieceType): { group: THREE.Group; fill: THREE.Mesh; edges: THREE.LineSegments } {
    const group = new THREE.Group();
    let geo: THREE.BufferGeometry;

    if (type === 'wall') {
      geo = new THREE.BoxGeometry(GRID_SIZE, WALL_HEIGHT, PIECE_THICKNESS + 0.02);
      geo.translate(0, WALL_HEIGHT * 0.5, 0);
    } else if (type === 'floor') {
      geo = new THREE.BoxGeometry(GRID_SIZE, PIECE_THICKNESS + 0.02, GRID_SIZE);
    } else if (type === 'roof') {
      geo = createRoofGeometry([false, false, false, false]);
    } else {
      geo = this.createSlopedPanelGeometry(GRID_SIZE, GRID_SIZE, WALL_HEIGHT, PIECE_THICKNESS);
    }

    const fill = new THREE.Mesh(geo, this.previewValidMat);
    const edgesGeo = new THREE.EdgesGeometry(geo, 16);
    const edges = new THREE.LineSegments(edgesGeo, this.previewLineValidMat);
    group.add(fill, edges);
    return { group, fill, edges };
  }

  public dispose(): void {
    this.woodMat.dispose();
    this.roofWoodMat.dispose();
    this.trimMat.dispose();
    this.editSolidMat.dispose();
    this.editCutMat.dispose();
    this.editInvalidSolidMat.dispose();
    this.previewValidMat.dispose();
    this.previewOccupiedMat.dispose();
    this.previewUnsupportedMat.dispose();
    this.previewLineValidMat.dispose();
    this.previewLineOccupiedMat.dispose();
    this.previewLineUnsupportedMat.dispose();
    this.roofEditOutlineMat.dispose();
    this.wallPanelGeo.dispose();
    this.wallPostGeo.dispose();
    this.floorPanelGeo.dispose();
    this.stairPanelGeo.dispose();
    this.editWallPanelGeo.dispose();
    this.editFloorPanelGeo.dispose();
    this.editStairPanelGeo.dispose();
    this.editRoofPanelGeo.dispose();
    this.roofGeoCache.forEach((g) => g.dispose());
    this.roofGeoCache.clear();
    this.roofEdgesCache.forEach((g) => g.dispose());
    this.roofEdgesCache.clear();
    this.customWallGeoCache.forEach((g) => g.dispose());
    this.customWallGeoCache.clear();
  }
}

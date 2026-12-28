import * as THREE from 'three';
import { ONEVONE_WALL } from './onevoneLogic';

export interface OneVOneArenaVisuals {
  group: THREE.Group;
  wallGroup: THREE.Group;
  barrierHitMesh: THREE.Mesh;
  setVisible: (visible: boolean) => void;
  setState: (params: {
    wallActive: boolean;
    playerReady: boolean;
    botReady: boolean;
    elapsed: number;
  }) => void;
  dispose: () => void;
}

function drawBarrierTexture(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  playerReady: boolean,
  botReady: boolean,
): void {
  ctx.clearRect(0, 0, w, h);

  const count = (playerReady ? 1 : 0) + (botReady ? 1 : 0);
  const bg =
    count === 2
      ? 'rgba(16, 185, 129, 0.28)'
      : count === 1
        ? 'rgba(245, 158, 11, 0.24)'
        : 'rgba(14, 165, 233, 0.20)';
  const stripe =
    count === 2
      ? 'rgba(167, 243, 208, 0.22)'
      : count === 1
        ? 'rgba(253, 230, 138, 0.20)'
        : 'rgba(125, 211, 252, 0.16)';
  const border = count === 2 ? '#6ee7b7' : count === 1 ? '#fcd34d' : '#7dd3fc';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Clean diagonal energy lines
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 10;
  for (let d = -h; d < w + h; d += 56) {
    ctx.beginPath();
    ctx.moveTo(d, h);
    ctx.lineTo(d + h * 0.65, 0);
    ctx.stroke();
  }

  // Outer energy perimeter frame
  ctx.strokeStyle = border;
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, w - 24, h - 24);

  // Center horizontal status bar (placed high so sightline to opposing fighter stays clear!)
  ctx.fillStyle = 'rgba(7, 22, 42, 0.78)';
  ctx.fillRect(w * 0.14, h * 0.1, w * 0.72, h * 0.19);
  ctx.strokeStyle = border;
  ctx.lineWidth = 4;
  ctx.strokeRect(w * 0.14, h * 0.1, w * 0.72, h * 0.19);

  ctx.font = 'bold 42px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const title =
    count === 2 ? 'START!' : count === 1 ? 'あと1人が壁へ！' : '壁に張り付け！';
  ctx.fillText(title, w * 0.5, h * 0.175);

  ctx.font = 'bold 26px sans-serif';
  ctx.fillStyle = border;
  ctx.fillText(`${count} / 2 READY`, w * 0.5, h * 0.245);

  // Bottom faint centerline guide arrow pointing straight onto the wall
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.fillRect(w * 0.5 - 3, h * 0.72, 6, h * 0.2);
}

/**
 * Composite multi-part 3D 1v1 Start Wall & Floor Touch Pads.
 * Uses brushed metal framing, translucent energy glass (clear sightline to the opposing fighter),
 * glowing side touch pads, and flanking 1v1 arena pylons.
 */
export function createOneVOneArenaVisuals(): OneVOneArenaVisuals {
  const group = new THREE.Group();
  group.name = 'oneVOneArenaProps';

  const wallGroup = new THREE.Group();
  wallGroup.name = 'oneVOneStartWall';
  wallGroup.position.set(ONEVONE_WALL.x, ONEVONE_WALL.y, ONEVONE_WALL.z);
  group.add(wallGroup);

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.34,
    metalness: 0.72,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.26,
    metalness: 0.8,
  });
  const ledMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 1.0,
    roughness: 0.2,
    metalness: 0.15,
  });

  const w = ONEVONE_WALL.halfWidth * 2; // 4.0m
  const h = ONEVONE_WALL.height; // 3.6m
  const t = ONEVONE_WALL.halfThickness * 2; // ~0.26m

  // Left & Right steel structural pillars
  const pillarGeo = new THREE.BoxGeometry(0.24, h, t + 0.08);
  const leftPillar = new THREE.Mesh(pillarGeo, frameMat);
  leftPillar.position.set(-ONEVONE_WALL.halfWidth + 0.12, h * 0.5, 0);
  leftPillar.castShadow = true;
  leftPillar.receiveShadow = true;
  const rightPillar = new THREE.Mesh(pillarGeo, frameMat);
  rightPillar.position.set(ONEVONE_WALL.halfWidth - 0.12, h * 0.5, 0);
  rightPillar.castShadow = true;
  rightPillar.receiveShadow = true;

  // Top header & bottom floor threshold beam
  const beamGeo = new THREE.BoxGeometry(w + 0.12, 0.24, t + 0.1);
  const topBeam = new THREE.Mesh(beamGeo, frameMat);
  topBeam.position.set(0, h - 0.12, 0);
  topBeam.castShadow = true;
  const botBeam = new THREE.Mesh(beamGeo, frameMat);
  botBeam.position.set(0, 0.1, 0);
  botBeam.receiveShadow = true;

  // 4 brushed metallic corner brackets
  const bracketGeo = new THREE.BoxGeometry(0.38, 0.38, t + 0.14);
  const bracketCoords: [number, number][] = [
    [-ONEVONE_WALL.halfWidth + 0.14, h - 0.14],
    [ONEVONE_WALL.halfWidth - 0.14, h - 0.14],
    [-ONEVONE_WALL.halfWidth + 0.14, 0.14],
    [ONEVONE_WALL.halfWidth - 0.14, 0.14],
  ];
  bracketCoords.forEach(([bx, by]) => {
    const b = new THREE.Mesh(bracketGeo, trimMat);
    b.position.set(bx, by, 0);
    wallGroup.add(b);
  });

  // Glowing top LED status bar
  const ledGeo = new THREE.BoxGeometry(w - 0.44, 0.1, t + 0.16);
  const ledBar = new THREE.Mesh(ledGeo, ledMat);
  ledBar.position.set(0, h - 0.12, 0);

  // Translucent energy barrier pane (procedural canvas texture)
  const paneCanvas = document.createElement('canvas');
  paneCanvas.width = 512;
  paneCanvas.height = 512;
  const paneCtx = paneCanvas.getContext('2d')!;
  drawBarrierTexture(paneCtx, 512, 512, false, false);
  const paneTex = new THREE.CanvasTexture(paneCanvas);
  paneTex.colorSpace = THREE.SRGBColorSpace;

  const paneMat = new THREE.MeshBasicMaterial({
    map: paneTex,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const paneGeo = new THREE.PlaneGeometry(w - 0.48, h - 0.44);
  const paneMesh = new THREE.Mesh(paneGeo, paneMat);
  paneMesh.position.set(0, h * 0.5, 0);
  paneMesh.renderOrder = 2;

  // Invisible solid raycast blocker (stops bullets during waiting_wall phase!)
  const barrierHitGeo = new THREE.BoxGeometry(w, h, t + 0.04);
  const barrierHitMat = new THREE.MeshBasicMaterial({ visible: false });
  const barrierHitMesh = new THREE.Mesh(barrierHitGeo, barrierHitMat);
  barrierHitMesh.position.set(0, h * 0.5, 0);
  barrierHitMesh.userData = { isOneVOneBarrier: true };

  wallGroup.add(leftPillar, rightPillar, topBeam, botBeam, ledBar, paneMesh, barrierHitMesh);

  // Ground touch pads (offset Y=0.025 + polygonOffset so zero Z-fighting)
  const makeTouchPad = (zPos: number, baseColor: number) => {
    const padGroup = new THREE.Group();
    padGroup.position.set(ONEVONE_WALL.x, 0.025, zPos);
    const mat = new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: baseColor,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.55,
      roughness: 0.4,
      metalness: 0.2,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const plate = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, 0.02, 1.25), mat);
    padGroup.add(plate);

    const railMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.38,
      metalness: 0.65,
    });
    const railSide = new THREE.BoxGeometry(0.12, 0.05, 1.32);
    const rl = new THREE.Mesh(railSide, railMat);
    rl.position.set(-ONEVONE_WALL.halfWidth + 0.06, 0.02, 0);
    const rr = new THREE.Mesh(railSide, railMat);
    rr.position.set(ONEVONE_WALL.halfWidth - 0.06, 0.02, 0);
    padGroup.add(rl, rr);
    return { padGroup, mat };
  };

  const playerPad = makeTouchPad(0.76, 0x38bdf8); // South pad (Player)
  const botPad = makeTouchPad(-0.76, 0xf97316); // North pad (Bot)
  group.add(playerPad.padGroup, botPad.padGroup);

  // Subtle floor climb-lane guide strips leading onto the starter ramps
  const playerLaneMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const playerLane = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 8.0), playerLaneMat);
  playerLane.rotation.x = -Math.PI / 2;
  playerLane.position.set(-2, 0.02, -4);
  group.add(playerLane);

  const botLaneMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.28,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const botLane = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 8.0), botLaneMat);
  botLane.rotation.x = -Math.PI / 2;
  botLane.position.set(2, 0.02, 4);
  group.add(botLane);

  // Flanking tall arena landmark pylons at x = ±7.2, z = 0
  const makePylon = (px: number, accentHex: number) => {
    const p = new THREE.Group();
    p.position.set(px, 0, 0);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.45, 1.1), frameMat);
    base.position.y = 0.225;
    base.receiveShadow = true;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.62, 4.6, 0.62), trimMat);
    shaft.position.y = 2.55;
    shaft.castShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.35, 0.88), frameMat);
    cap.position.y = 4.95;
    const ringMat = new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: 0.9,
      roughness: 0.2,
      metalness: 0.1,
    });
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 0.72), ringMat);
    band.position.y = 4.1;
    p.add(base, shaft, band, cap);
    return p;
  };
  group.add(makePylon(-7.2, 0x38bdf8), makePylon(7.2, 0xf97316));

  let lastPlayerReady = false;
  let lastBotReady = false;
  let lastWallActive = true;

  const setVisible = (visible: boolean): void => {
    group.visible = visible;
  };

  const setState = ({
    wallActive,
    playerReady,
    botReady,
    elapsed,
  }: {
    wallActive: boolean;
    playerReady: boolean;
    botReady: boolean;
    elapsed: number;
  }): void => {
    wallGroup.visible = wallActive;
    barrierHitMesh.visible = wallActive;
    playerPad.padGroup.visible = wallActive;
    botPad.padGroup.visible = wallActive;

    if (
      wallActive &&
      (playerReady !== lastPlayerReady ||
        botReady !== lastBotReady ||
        wallActive !== lastWallActive)
    ) {
      drawBarrierTexture(paneCtx, 512, 512, playerReady, botReady);
      paneTex.needsUpdate = true;

      const count = (playerReady ? 1 : 0) + (botReady ? 1 : 0);
      const ledHex = count === 2 ? 0x10b981 : count === 1 ? 0xf59e0b : 0x38bdf8;
      ledMat.color.setHex(ledHex);
      ledMat.emissive.setHex(ledHex);

      playerPad.mat.color.setHex(playerReady ? 0x10b981 : 0x38bdf8);
      playerPad.mat.emissive.setHex(playerReady ? 0x10b981 : 0x38bdf8);
      playerPad.mat.opacity = playerReady ? 0.85 : 0.45;

      botPad.mat.color.setHex(botReady ? 0x10b981 : 0xf97316);
      botPad.mat.emissive.setHex(botReady ? 0x10b981 : 0xf97316);
      botPad.mat.opacity = botReady ? 0.85 : 0.45;

      lastPlayerReady = playerReady;
      lastBotReady = botReady;
      lastWallActive = wallActive;
    } else if (!wallActive && lastWallActive) {
      lastWallActive = false;
    }

    if (wallActive) {
      // Gentle calm energy shimmer without distracting pulse dots
      paneMat.opacity = 0.86 + Math.sin(elapsed * 2.4) * 0.06;
    }
  };

  group.visible = false;

  return {
    group,
    wallGroup,
    barrierHitMesh,
    setVisible,
    setState,
    dispose: () => {
      paneTex.dispose();
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach((m) => m.dispose());
          } else {
            mesh.material?.dispose();
          }
        }
      });
    },
  };
}

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ISLAND_HALF_SIZE, GRID_SIZE } from './gridLogic';
import { ProceduralTextureSet } from './textures';
import { ShadowQuality, TimeOfDay } from './types';

export interface IslandEnvironment {
  sceneGroup: THREE.Group;
  lobbyPedestal: THREE.Group;
  setTimeOfDay: (tod: TimeOfDay) => void;
  setShadowQuality: (quality: ShadowQuality) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function createSkyDome(): THREE.Mesh {
  const skyGeo = new THREE.SphereGeometry(320, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x2d7dd2) },
      midColor: { value: new THREE.Color(0x7cc4fa) },
      horizonColor: { value: new THREE.Color(0xd7efff) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = mix(horizonColor, midColor, smoothstep(-0.02, 0.28, h));
        col = mix(col, topColor, smoothstep(0.24, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(skyGeo, skyMat);
}

/**
 * Sets up the sunlit creative practice island with studio PBR environment lighting,
 * warm directional sun + cool hemisphere sky fill, natural ocean/cliff horizon,
 * stylized multi-part pine trees & rocks, drifting clouds, and a sleek lobby pedestal.
 */
export function buildIslandEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): IslandEnvironment {
  const rand = seededRand(2026);
  const sceneGroup = new THREE.Group();
  sceneGroup.name = 'creativeIslandEnv';
  scene.add(sceneGroup);

  // Studio environment reflections (RoomEnvironment PMREM) on every device
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmremGenerator.dispose();

  // Horizon-matched fog & bright daytime sky
  const horizonHex = 0xcfe8ff;
  scene.background = new THREE.Color(horizonHex);
  const fog = new THREE.Fog(horizonHex, 78, 250);
  scene.fog = fog;
  const skyDome = createSkyDome();
  const skyMat = skyDome.material as THREE.ShaderMaterial;
  sceneGroup.add(skyDome);

  // Warm / Cool lighting contrast (1 shadow-casting directional sun)
  const hemiLight = new THREE.HemisphereLight(0xbbe0ff, 0x5c7a67, 0.92);
  hemiLight.position.set(0, 60, 0);
  sceneGroup.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.05);
  sunLight.position.set(42, 62, 34);
  sunLight.castShadow = !isSoftwareGl;
  if (!isSoftwareGl) {
    sunLight.shadow.mapSize.set(2048, 2048);
    const d = 52;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 160;
    sunLight.shadow.bias = -0.0005;
    sunLight.shadow.normalBias = 0.025;
  }
  sceneGroup.add(sunLight);

  // Soft cool rim light from opposite side for crisp character silhouette
  const rimLight = new THREE.DirectionalLight(0x90cdf4, 0.52);
  rimLight.position.set(-38, 24, -44);
  sceneGroup.add(rimLight);

  // 1. Main Playable Creative Grid Platform (80m x 80m, surface at Y = 0)
  const islandSize = ISLAND_HALF_SIZE * 2;
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.gridColor,
    bumpMap: textures.gridBump,
    bumpScale: 0.015,
    roughnessMap: textures.gridRoughness,
    roughness: 0.85,
    metalness: 0.05,
  });
  const floorGeo = new THREE.BoxGeometry(islandSize, 0.6, islandSize);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.set(0, -0.3, 0);
  floorMesh.receiveShadow = true;
  floorMesh.name = 'islandGridFloor';
  sceneGroup.add(floorMesh);

  // Subtle perimeter safety curb around the 80x80m build pad
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    roughness: 0.5,
    metalness: 0.2,
  });
  const curbH = 0.16;
  const curbW = 0.45;
  const nsCurbGeo = new THREE.BoxGeometry(islandSize + curbW * 2, curbH, curbW);
  const ewCurbGeo = new THREE.BoxGeometry(curbW, curbH, islandSize);
  const curbSpecs: { geo: THREE.BoxGeometry; x: number; y: number; z: number }[] = [
    { geo: nsCurbGeo, x: 0, y: curbH * 0.5, z: -ISLAND_HALF_SIZE - curbW * 0.5 },
    { geo: nsCurbGeo, x: 0, y: curbH * 0.5, z: ISLAND_HALF_SIZE + curbW * 0.5 },
    { geo: ewCurbGeo, x: -ISLAND_HALF_SIZE - curbW * 0.5, y: curbH * 0.5, z: 0 },
    { geo: ewCurbGeo, x: ISLAND_HALF_SIZE + curbW * 0.5, y: curbH * 0.5, z: 0 },
  ];
  curbSpecs.forEach(({ geo, x, y, z }) => {
    const c = new THREE.Mesh(geo, curbMat);
    c.position.set(x, y, z);
    c.receiveShadow = true;
    sceneGroup.add(c);
  });

  // Natural grassy berm & rocky island cliff skirt extending below the grid pad
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0x5ea352,
    roughness: 0.92,
    metalness: 0.0,
  });
  const bermGeo = new THREE.BoxGeometry(islandSize + 18, 2.2, islandSize + 18);
  const bermMesh = new THREE.Mesh(bermGeo, grassMat);
  bermMesh.position.set(0, -1.65, 0);
  bermMesh.receiveShadow = true;
  sceneGroup.add(bermMesh);

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.rockColor,
    roughness: 0.95,
    metalness: 0.02,
  });
  const cliffGeo = new THREE.CylinderGeometry(islandSize * 0.78, islandSize * 0.92, 9.5, 10);
  cliffGeo.rotateY(Math.PI / 10);
  const cliffMesh = new THREE.Mesh(cliffGeo, rockMat);
  cliffMesh.position.set(0, -6.4, 0);
  cliffMesh.receiveShadow = true;
  sceneGroup.add(cliffMesh);

  // Subtle center marker decal (with polygonOffset to avoid Z-fighting)
  const spawnRingMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.55,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const spawnRing = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.85, 32), spawnRingMat);
  spawnRing.rotation.x = -Math.PI / 2;
  spawnRing.position.set(GRID_SIZE * 0.5, 0.025, GRID_SIZE * 0.5);
  spawnRing.receiveShadow = true;
  sceneGroup.add(spawnRing);

  // 2. Surrounding Turquoise Ocean Horizon
  const oceanGeo = new THREE.PlaneGeometry(760, 760, 1, 1);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x0ea5c6,
    roughness: 0.22,
    metalness: 0.35,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = -4.2;
  oceanMesh.receiveShadow = false;
  sceneGroup.add(oceanMesh);

  // Shoreline foam ring
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xe6f7ff,
    transparent: true,
    opacity: 0.45,
  });
  const foamRing = new THREE.Mesh(new THREE.RingGeometry(islandSize * 0.85, islandSize * 0.91, 32), foamMat);
  foamRing.rotation.x = -Math.PI / 2;
  foamRing.position.y = -4.1;
  sceneGroup.add(foamRing);

  // 3. Stylized Perimeter Pine Trees (InstancedMesh trunks + 2-tier foliage outside build pad)
  const treePositions: { x: number; z: number; s: number; rot: number }[] = [];
  const perimeterOffset = ISLAND_HALF_SIZE + 4.8;
  for (let i = -3; i <= 3; i++) {
    const t = i * 11.5;
    if (rand() > 0.15) treePositions.push({ x: t + (rand() - 0.5) * 2, z: -perimeterOffset - rand() * 1.5, s: 0.85 + rand() * 0.35, rot: rand() * Math.PI * 2 });
    if (rand() > 0.15) treePositions.push({ x: t + (rand() - 0.5) * 2, z: perimeterOffset + rand() * 1.5, s: 0.85 + rand() * 0.35, rot: rand() * Math.PI * 2 });
    if (rand() > 0.2) treePositions.push({ x: -perimeterOffset - rand() * 1.5, z: t + (rand() - 0.5) * 2, s: 0.85 + rand() * 0.35, rot: rand() * Math.PI * 2 });
    if (rand() > 0.2) treePositions.push({ x: perimeterOffset + rand() * 1.5, z: t + (rand() - 0.5) * 2, s: 0.85 + rand() * 0.35, rot: rand() * Math.PI * 2 });
  }

  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 2.2, 7);
  trunkGeo.translate(0, 1.1, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.92, metalness: 0.0 });
  const coneLowerGeo = new THREE.ConeGeometry(1.75, 3.3, 7);
  coneLowerGeo.translate(0, 3.3, 0);
  const coneUpperGeo = new THREE.ConeGeometry(1.25, 2.7, 7);
  coneUpperGeo.translate(0, 5.1, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: 0x3a7d44, roughness: 0.85, metalness: 0.0 });

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
  const lowerInst = new THREE.InstancedMesh(coneLowerGeo, foliageMat, treePositions.length);
  const upperInst = new THREE.InstancedMesh(coneUpperGeo, foliageMat, treePositions.length);
  trunkInst.castShadow = !isSoftwareGl;
  lowerInst.castShadow = !isSoftwareGl;
  upperInst.castShadow = !isSoftwareGl;
  lowerInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  treePositions.forEach((tp, idx) => {
    dummy.position.set(tp.x, -0.55, tp.z);
    dummy.rotation.set(0, tp.rot, 0);
    dummy.scale.setScalar(tp.s);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(idx, dummy.matrix);
    lowerInst.setMatrixAt(idx, dummy.matrix);
    upperInst.setMatrixAt(idx, dummy.matrix);

    tint.setHSL(0.32 + (rand() - 0.5) * 0.05, 0.42, 0.38 + (rand() - 0.5) * 0.08);
    lowerInst.setColorAt(idx, tint);
    tint.offsetHSL(0.01, 0.04, 0.07);
    upperInst.setColorAt(idx, tint);
  });
  trunkInst.computeBoundingSphere();
  lowerInst.computeBoundingSphere();
  upperInst.computeBoundingSphere();
  sceneGroup.add(trunkInst, lowerInst, upperInst);

  // 4. Distant Scenic Rocky Islets for horizon depth
  const isletMat = new THREE.MeshStandardMaterial({ color: 0x6f8472, roughness: 0.94, metalness: 0.0 });
  const isletData = [
    { x: -115, z: -120, r: 24, h: 18 },
    { x: 118, z: -135, r: 30, h: 24 },
    { x: 132, z: 45, r: 22, h: 14 },
    { x: -125, z: 68, r: 26, h: 16 },
    { x: 12, z: -158, r: 36, h: 28 },
  ];
  isletData.forEach((d) => {
    const geo = new THREE.ConeGeometry(d.r, d.h, 7);
    const mesh = new THREE.Mesh(geo, isletMat);
    mesh.position.set(d.x, -4.5 + d.h * 0.42, d.z);
    mesh.rotation.y = rand() * Math.PI;
    sceneGroup.add(mesh);
  });

  // 5. Stylized Floating Low-Poly Clouds drifting smoothly
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0.0,
    emissive: 0xdbeafe,
    emissiveIntensity: 0.18,
  });
  const cloudsGroup = new THREE.Group();
  const cloudPuffs: THREE.Group[] = [];
  for (let i = 0; i < 10; i++) {
    const cg = new THREE.Group();
    const angle = (i / 10) * Math.PI * 2 + rand() * 0.4;
    const dist = 62 + rand() * 75;
    cg.position.set(Math.cos(angle) * dist, 28 + rand() * 18, Math.sin(angle) * dist);
    const puffs = 3 + Math.floor(rand() * 2);
    for (let p = 0; p < puffs; p++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(8 + rand() * 6, 3 + rand() * 2.2, 6 + rand() * 4), cloudMat);
      m.position.set((p - puffs * 0.5) * 6, (rand() - 0.5) * 1.4, (rand() - 0.5) * 2.8);
      cg.add(m);
    }
    cloudsGroup.add(cg);
    cloudPuffs.push(cg);
  }
  sceneGroup.add(cloudsGroup);

  // 6. Sleek Lobby Pedestal (visible only on title screen)
  const lobbyPedestal = new THREE.Group();
  lobbyPedestal.name = 'lobbyPedestal';
  const pedBase = new THREE.Mesh(
    new THREE.CylinderGeometry(1.45, 1.72, 0.22, 32),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.55 }),
  );
  pedBase.position.y = 0.11;
  pedBase.receiveShadow = true;
  pedBase.castShadow = true;
  const pedRing = new THREE.Mesh(
    new THREE.CylinderGeometry(1.22, 1.24, 0.05, 32),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.65,
      roughness: 0.22,
      metalness: 0.3,
    }),
  );
  pedRing.position.y = 0.23;
  lobbyPedestal.add(pedBase, pedRing);
  lobbyPedestal.position.set(GRID_SIZE * 0.5, 0, GRID_SIZE * 0.5);
  sceneGroup.add(lobbyPedestal);

  const update = (elapsed: number): void => {
    // Gentle cloud drift & ocean shimmer
    cloudsGroup.rotation.y = elapsed * 0.004;
    foamRing.scale.setScalar(1 + Math.sin(elapsed * 0.9) * 0.008);
    if (lobbyPedestal.visible) {
      pedRing.scale.setScalar(1 + Math.sin(elapsed * 2.0) * 0.008);
    }
  };

  const setTimeOfDay = (tod: TimeOfDay): void => {
    if (tod === 'sunset') {
      skyMat.uniforms.topColor.value.setHex(0x2d3561);
      skyMat.uniforms.midColor.value.setHex(0xd96b52);
      skyMat.uniforms.horizonColor.value.setHex(0xffc98b);
      (scene.background as THREE.Color).setHex(0xf4b982);
      fog.color.setHex(0xf4b982);
      sunLight.color.setHex(0xffc68f);
      sunLight.intensity = 2.15;
      sunLight.position.set(-48, 26, -34);
      hemiLight.color.setHex(0xffd6b0);
      hemiLight.groundColor.setHex(0x4a3f55);
      hemiLight.intensity = 0.72;
      rimLight.color.setHex(0x93c5fd);
      rimLight.intensity = 0.55;
      cloudMat.emissive.setHex(0xfca5a5);
      cloudMat.emissiveIntensity = 0.28;
    } else if (tod === 'night') {
      skyMat.uniforms.topColor.value.setHex(0x061024);
      skyMat.uniforms.midColor.value.setHex(0x112547);
      skyMat.uniforms.horizonColor.value.setHex(0x1d3b66);
      (scene.background as THREE.Color).setHex(0x172d4d);
      fog.color.setHex(0x172d4d);
      sunLight.color.setHex(0xb8d4ff);
      sunLight.intensity = 0.95;
      sunLight.position.set(-34, 54, 28);
      hemiLight.color.setHex(0x5275a8);
      hemiLight.groundColor.setHex(0x172030);
      hemiLight.intensity = 0.52;
      rimLight.color.setHex(0x38bdf8);
      rimLight.intensity = 0.75;
      cloudMat.emissive.setHex(0x1e3a5f);
      cloudMat.emissiveIntensity = 0.25;
    } else {
      skyMat.uniforms.topColor.value.setHex(0x2d7dd2);
      skyMat.uniforms.midColor.value.setHex(0x7cc4fa);
      skyMat.uniforms.horizonColor.value.setHex(0xd7efff);
      (scene.background as THREE.Color).setHex(0xcfe8ff);
      fog.color.setHex(0xcfe8ff);
      sunLight.color.setHex(0xfff1d6);
      sunLight.intensity = 2.05;
      sunLight.position.set(42, 62, 34);
      hemiLight.color.setHex(0xbbe0ff);
      hemiLight.groundColor.setHex(0x5c7a67);
      hemiLight.intensity = 0.92;
      rimLight.color.setHex(0x90cdf4);
      rimLight.intensity = 0.52;
      cloudMat.emissive.setHex(0xdbeafe);
      cloudMat.emissiveIntensity = 0.18;
    }
  };

  const setShadowQuality = (quality: ShadowQuality): void => {
    if (isSoftwareGl || quality === 'off') {
      renderer.shadowMap.enabled = false;
      sunLight.castShadow = false;
      return;
    }
    renderer.shadowMap.enabled = true;
    sunLight.castShadow = true;
    const size = quality === 'low' ? 1024 : 2048;
    if (sunLight.shadow.mapSize.x !== size) {
      sunLight.shadow.mapSize.set(size, size);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }
  };

  return {
    sceneGroup,
    lobbyPedestal,
    setTimeOfDay,
    setShadowQuality,
    update,
    dispose: () => {
      envTex.dispose();
      scene.environment = null;
      sceneGroup.traverse((obj) => {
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
      scene.remove(sceneGroup);
    },
  };
}

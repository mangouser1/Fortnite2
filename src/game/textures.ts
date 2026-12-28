import * as THREE from 'three';

export interface ProceduralTextureSet {
  gridColor: THREE.CanvasTexture;
  gridBump: THREE.CanvasTexture;
  gridRoughness: THREE.CanvasTexture;
  woodColor: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  woodRoughness: THREE.CanvasTexture;
  editSolidMap: THREE.CanvasTexture;
  editCutMap: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  rockColor: THREE.CanvasTexture;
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

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const rand = seededRand(4207);

  // 1. Creative Island Grid Floor (1 texture repeat = 1 exact 4m x 4m build cell)
  const gridSize = 512;
  const [gc, gctx] = makeCanvas(gridSize);
  const [gbc, gbctx] = makeCanvas(gridSize);
  const [grc, grctx] = makeCanvas(gridSize);

  // Clean sunlit architectural concrete tile base
  gctx.fillStyle = '#d8dee6';
  gctx.fillRect(0, 0, gridSize, gridSize);

  gbctx.fillStyle = '#808080';
  gbctx.fillRect(0, 0, gridSize, gridSize);

  grctx.fillStyle = '#c8c8c8'; // ~0.78 roughness
  grctx.fillRect(0, 0, gridSize, gridSize);

  // Subtle concrete aggregate noise
  for (let i = 0; i < 4200; i++) {
    const x = rand() * gridSize;
    const y = rand() * gridSize;
    const r = 0.8 + rand() * 2.2;
    const v = 205 + Math.floor(rand() * 34);
    gctx.fillStyle = `rgba(${v},${v + 3},${v + 7},0.22)`;
    gctx.fillRect(x, y, r, r);

    const bv = 110 + Math.floor(rand() * 36);
    gbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    gbctx.fillRect(x, y, r, r);
  }

  // Subtle inner sub-quadrant hairline (helps 2x2 floor & 3x3 spacing intuition)
  gctx.strokeStyle = 'rgba(100, 126, 155, 0.25)';
  gctx.lineWidth = 2;
  gctx.beginPath();
  gctx.moveTo(gridSize / 2, 10);
  gctx.lineTo(gridSize / 2, gridSize - 10);
  gctx.moveTo(10, gridSize / 2);
  gctx.lineTo(gridSize - 10, gridSize / 2);
  gctx.stroke();

  // Outer cell beveled groove & crisp border
  gctx.strokeStyle = '#73859c';
  gctx.lineWidth = 10;
  gctx.strokeRect(5, 5, gridSize - 10, gridSize - 10);

  gctx.strokeStyle = '#eef3f8';
  gctx.lineWidth = 3;
  gctx.strokeRect(12, 12, gridSize - 24, gridSize - 24);

  // Corner registration ticks (sleek creative training arena detail)
  gctx.fillStyle = '#3b82f6';
  const tick = 16;
  gctx.fillRect(0, 0, tick, 4);
  gctx.fillRect(0, 0, 4, tick);
  gctx.fillRect(gridSize - tick, 0, tick, 4);
  gctx.fillRect(gridSize - 4, 0, 4, tick);
  gctx.fillRect(0, gridSize - 4, tick, 4);
  gctx.fillRect(0, gridSize - tick, 4, tick);
  gctx.fillRect(gridSize - tick, gridSize - 4, tick, 4);
  gctx.fillRect(gridSize - 4, gridSize - tick, 4, tick);

  // Bump groove
  gbctx.strokeStyle = '#303030';
  gbctx.lineWidth = 12;
  gbctx.strokeRect(6, 6, gridSize - 12, gridSize - 12);

  // Smoother grooves, matte interior
  grctx.strokeStyle = '#e0e0e0';
  grctx.lineWidth = 12;
  grctx.strokeRect(6, 6, gridSize - 12, gridSize - 12);

  const gridColor = new THREE.CanvasTexture(gc);
  gridColor.colorSpace = THREE.SRGBColorSpace;
  gridColor.wrapS = gridColor.wrapT = THREE.RepeatWrapping;
  gridColor.repeat.set(20, 20);
  gridColor.anisotropy = maxAnisotropy;

  const gridBump = new THREE.CanvasTexture(gbc);
  gridBump.wrapS = gridBump.wrapT = THREE.RepeatWrapping;
  gridBump.repeat.set(20, 20);
  gridBump.anisotropy = maxAnisotropy;

  const gridRoughness = new THREE.CanvasTexture(grc);
  gridRoughness.wrapS = gridRoughness.wrapT = THREE.RepeatWrapping;
  gridRoughness.repeat.set(20, 20);
  gridRoughness.anisotropy = maxAnisotropy;

  // 2. Stylized Warm Wood Plank Build Material (Fortnite-inspired crisp timber)
  const ws = 512;
  const [wc, wctx] = makeCanvas(ws);
  const [wbc, wbctx] = makeCanvas(ws);
  const [wrc, wrctx] = makeCanvas(ws);

  const planks = 6;
  const plankH = ws / planks;
  for (let p = 0; p < planks; p++) {
    const py = p * plankH;
    const toneShift = Math.floor((rand() - 0.5) * 18);
    wctx.fillStyle = `rgb(${194 + toneShift}, ${134 + Math.floor(toneShift * 0.7)}, ${76 + Math.floor(toneShift * 0.5)})`;
    wctx.fillRect(0, py, ws, plankH);

    wbctx.fillStyle = `rgb(${140 + toneShift}, ${140 + toneShift}, ${140 + toneShift})`;
    wbctx.fillRect(0, py, ws, plankH);

    wrctx.fillStyle = `rgb(${182 + toneShift}, ${182 + toneShift}, ${182 + toneShift})`;
    wrctx.fillRect(0, py, ws, plankH);

    // Wood grain streaks
    for (let g = 0; g < 26; g++) {
      const gy = py + rand() * plankH;
      const gh = 1 + rand() * 3.2;
      const alpha = 0.08 + rand() * 0.14;
      wctx.fillStyle = rand() > 0.45 ? `rgba(110, 62, 26, ${alpha})` : `rgba(235, 190, 130, ${alpha})`;
      wctx.fillRect(0, gy, ws, gh);

      wbctx.fillStyle = rand() > 0.5 ? 'rgba(95,95,95,0.2)' : 'rgba(180,180,180,0.2)';
      wbctx.fillRect(0, gy, ws, gh);
    }

    // Plank seam
    wctx.fillStyle = '#6c3f1d';
    wctx.fillRect(0, py, ws, 4);
    wbctx.fillStyle = '#262626';
    wbctx.fillRect(0, py, ws, 5);
    wrctx.fillStyle = '#dadada';
    wrctx.fillRect(0, py, ws, 5);

    // Occasional cross nailheads (each circle gets its own path so fill() does not connect them across the plank)
    wctx.fillStyle = '#47301e';
    const nx1 = 22;
    const nx2 = ws - 22;
    const nailPoints: [number, number][] = [
      [nx1, py + plankH * 0.35],
      [nx1, py + plankH * 0.72],
      [nx2, py + plankH * 0.35],
      [nx2, py + plankH * 0.72],
    ];
    for (const [nx, ny] of nailPoints) {
      wctx.beginPath();
      wctx.arc(nx, ny, 3.5, 0, Math.PI * 2);
      wctx.fill();
    }
  }

  // Timber frame border
  wctx.strokeStyle = '#7e4d26';
  wctx.lineWidth = 22;
  wctx.strokeRect(11, 11, ws - 22, ws - 22);
  wctx.strokeStyle = '#d99e63';
  wctx.lineWidth = 3;
  wctx.strokeRect(24, 24, ws - 48, ws - 48);

  const woodColor = new THREE.CanvasTexture(wc);
  woodColor.colorSpace = THREE.SRGBColorSpace;
  woodColor.anisotropy = maxAnisotropy;

  const woodBump = new THREE.CanvasTexture(wbc);
  woodBump.anisotropy = maxAnisotropy;

  const woodRoughness = new THREE.CanvasTexture(wrc);
  woodRoughness.anisotropy = maxAnisotropy;

  // 3. Edit Mode Panels (Blue solid vs Gray/Dashed Cutout X)
  const es = 256;
  const [esc, esctx] = makeCanvas(es);
  esctx.fillStyle = 'rgba(14, 165, 233, 0.88)';
  esctx.fillRect(0, 0, es, es);
  // Inner crisp tile bevel
  esctx.fillStyle = 'rgba(56, 189, 248, 0.75)';
  esctx.fillRect(18, 18, es - 36, es - 36);
  // Subtle diagonal architectural hatching
  esctx.strokeStyle = 'rgba(224, 242, 254, 0.25)';
  esctx.lineWidth = 6;
  for (let d = -es; d < es * 2; d += 44) {
    esctx.beginPath();
    esctx.moveTo(d, 0);
    esctx.lineTo(d + es, es);
    esctx.stroke();
  }
  esctx.strokeStyle = '#e0f2fe';
  esctx.lineWidth = 10;
  esctx.strokeRect(10, 10, es - 20, es - 20);
  const editSolidMap = new THREE.CanvasTexture(esc);
  editSolidMap.colorSpace = THREE.SRGBColorSpace;
  editSolidMap.anisotropy = maxAnisotropy;

  const [ecc, ecctx] = makeCanvas(es);
  ecctx.fillStyle = 'rgba(51, 65, 85, 0.62)';
  ecctx.fillRect(0, 0, es, es);
  ecctx.strokeStyle = '#f8fafc';
  ecctx.lineWidth = 10;
  ecctx.setLineDash([22, 14]);
  ecctx.strokeRect(14, 14, es - 28, es - 28);
  ecctx.setLineDash([]);
  // Bold cutout X symbol so cut selection is readable even without color
  ecctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ecctx.lineWidth = 14;
  ecctx.lineCap = 'round';
  ecctx.beginPath();
  ecctx.moveTo(64, 64);
  ecctx.lineTo(es - 64, es - 64);
  ecctx.moveTo(es - 64, 64);
  ecctx.lineTo(64, es - 64);
  ecctx.stroke();
  const editCutMap = new THREE.CanvasTexture(ecc);
  editCutMap.colorSpace = THREE.SRGBColorSpace;
  editCutMap.anisotropy = maxAnisotropy;

  // 4. Soft Radial Contact Shadow Disc
  const [csc, csctx] = makeCanvas(128);
  const grad = csctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, 'rgba(7, 17, 31, 0.55)');
  grad.addColorStop(0.6, 'rgba(7, 17, 31, 0.22)');
  grad.addColorStop(1, 'rgba(7, 17, 31, 0)');
  csctx.fillStyle = grad;
  csctx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(csc);

  // 5. Coastal Cliff Rock Texture
  const [rc, rctx] = makeCanvas(256);
  rctx.fillStyle = '#8b8378';
  rctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 160; i++) {
    const rx = rand() * 256;
    const ry = rand() * 256;
    const rw = 16 + rand() * 48;
    const rh = 10 + rand() * 24;
    const shade = 110 + Math.floor(rand() * 48);
    rctx.fillStyle = `rgba(${shade + 8}, ${shade}, ${shade - 10}, 0.35)`;
    rctx.fillRect(rx, ry, rw, rh);
  }
  const rockColor = new THREE.CanvasTexture(rc);
  rockColor.colorSpace = THREE.SRGBColorSpace;
  rockColor.wrapS = rockColor.wrapT = THREE.RepeatWrapping;
  rockColor.repeat.set(6, 2);

  return {
    gridColor,
    gridBump,
    gridRoughness,
    woodColor,
    woodBump,
    woodRoughness,
    editSolidMap,
    editCutMap,
    contactShadow,
    rockColor,
    dispose: () => {
      gridColor.dispose();
      gridBump.dispose();
      gridRoughness.dispose();
      woodColor.dispose();
      woodBump.dispose();
      woodRoughness.dispose();
      editSolidMap.dispose();
      editCutMap.dispose();
      contactShadow.dispose();
      rockColor.dispose();
    },
  };
}

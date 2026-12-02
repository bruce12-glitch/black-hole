import * as THREE from 'three';

function hash2D(x: number, y: number, seed: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * valueNoise(x * freq, y * freq, seed + i * 19.3);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  wrapRepeat = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(maxAnisotropy, 8);
  if (wrapRepeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export interface PlanetaryTextureSet {
  map: THREE.CanvasTexture;
  bumpMap?: THREE.CanvasTexture;
  emissiveMap?: THREE.CanvasTexture;
  cloudsMap?: THREE.CanvasTexture;
}

export function createMagmaTextures(maxAniso: number): PlanetaryTextureSet {
  const w = 512;
  const h = 256;
  const colorCanvas = document.createElement('canvas');
  const emissiveCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colorCanvas.width = emissiveCanvas.width = bumpCanvas.width = w;
  colorCanvas.height = emissiveCanvas.height = bumpCanvas.height = h;

  const cCtx = colorCanvas.getContext('2d')!;
  const eCtx = emissiveCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(w, h);
  const eImg = eCtx.createImageData(w, h);
  const bImg = bCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const angle = u * Math.PI * 2;
      const sx = Math.cos(angle) * 2.5 + 4;
      const sz = Math.sin(angle) * 2.5 + 4;
      const sy = v * 4.5;

      const base = fbm(sx + sy * 0.4, sz - sy * 0.3, 11, 4);
      const ridge = Math.abs(fbm(sx * 1.9, sz * 1.9 + sy * 1.6, 27, 4) - 0.5) * 2;
      const lavaCrack = Math.max(0, 1 - ridge * 6.5);
      const lavaGlow = Math.pow(lavaCrack, 1.8);

      const idx = (y * w + x) * 4;
      // Dark charred basalt crust + molten cracks
      const crust = 24 + base * 42;
      cImg.data[idx] = Math.min(255, crust * 1.15 + lavaGlow * 235);
      cImg.data[idx + 1] = Math.min(255, crust * 0.85 + lavaGlow * 105);
      cImg.data[idx + 2] = Math.min(255, crust * 0.78 + lavaGlow * 20);
      cImg.data[idx + 3] = 255;

      eImg.data[idx] = Math.min(255, lavaGlow * 255);
      eImg.data[idx + 1] = Math.min(255, Math.pow(lavaGlow, 1.35) * 185);
      eImg.data[idx + 2] = Math.min(255, Math.pow(lavaGlow, 2.4) * 90);
      eImg.data[idx + 3] = 255;

      const bump = Math.floor((1 - lavaGlow) * (90 + base * 150));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  eCtx.putImageData(eImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, maxAniso),
    emissiveMap: configureTexture(emissiveCanvas, true, maxAniso),
    bumpMap: configureTexture(bumpCanvas, false, maxAniso),
  };
}

export function createOceanWorldTextures(maxAniso: number): PlanetaryTextureSet {
  const w = 512;
  const h = 256;
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const cloudCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = cloudCanvas.width = w;
  colorCanvas.height = bumpCanvas.height = cloudCanvas.height = h;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const clCtx = cloudCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(w, h);
  const bImg = bCtx.createImageData(w, h);
  const clImg = clCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const lat = Math.abs(v - 0.5) * 2;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const angle = u * Math.PI * 2;
      const sx = Math.cos(angle) * 2.1 + 6;
      const sz = Math.sin(angle) * 2.1 + 6;
      const sy = v * 3.8;

      const elev = fbm(sx + sy * 0.2, sz + sy * 0.6, 42, 5);
      const detail = fbm(sx * 3.1, sz * 3.1 + sy * 2.2, 88, 3);
      const idx = (y * w + x) * 4;

      let r = 14;
      let g = 46;
      let b = 96;
      let bump = 35;

      if (lat > 0.84 - detail * 0.1) {
        // Polar ice cap
        r = 224;
        g = 232;
        b = 240;
        bump = 165;
      } else if (elev > 0.54) {
        // Continents: emerald lowlands -> ochre highlands -> snow ridges
        const landT = (elev - 0.54) / 0.46;
        if (landT < 0.45) {
          r = 42 + landT * 95;
          g = 94 + detail * 40;
          b = 64 + detail * 20;
        } else if (landT < 0.78) {
          r = 122 + detail * 48;
          g = 112 + detail * 35;
          b = 88 + detail * 20;
        } else {
          r = 205;
          g = 208;
          b = 212;
        }
        bump = Math.min(255, 115 + landT * 140);
      } else if (elev > 0.49) {
        // Shallow turquoise coastal shelves
        const shelf = (elev - 0.49) / 0.05;
        r = 18 + shelf * 28;
        g = 86 + shelf * 68;
        b = 132 + shelf * 46;
        bump = 45;
      } else {
        // Deep sapphire ocean
        const depth = elev / 0.49;
        r = 9 + depth * 12;
        g = 30 + depth * 42;
        b = 76 + depth * 56;
      }

      cImg.data[idx] = r;
      cImg.data[idx + 1] = g;
      cImg.data[idx + 2] = b;
      cImg.data[idx + 3] = 255;

      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      // Swirling atmospheric clouds
      const swirl = fbm(sx * 1.8 + Math.sin(v * 9) * 0.45, sz * 1.8 + sy * 1.7, 131, 4);
      const cloudAlpha = Math.max(0, Math.min(1, (swirl - 0.47) * 3.1));
      clImg.data[idx] = 242;
      clImg.data[idx + 1] = 246;
      clImg.data[idx + 2] = 252;
      clImg.data[idx + 3] = Math.floor(cloudAlpha * 230);
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  clCtx.putImageData(clImg, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, maxAniso),
    bumpMap: configureTexture(bumpCanvas, false, maxAniso),
    cloudsMap: configureTexture(cloudCanvas, true, maxAniso),
  };
}

export function createCrateredMoonTextures(maxAniso: number): PlanetaryTextureSet {
  const w = 256;
  const h = 128;
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = w;
  colorCanvas.height = bumpCanvas.height = h;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  cCtx.fillStyle = '#8b8e96';
  cCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Subtle maria patches
  for (let i = 0; i < 35; i++) {
    const cx = hash2D(i, 1, 7) * w;
    const cy = hash2D(i, 2, 7) * h;
    const rad = 10 + hash2D(i, 3, 7) * 28;
    const grad = cCtx.createRadialGradient(cx, cy, 1, cx, cy, rad);
    grad.addColorStop(0, 'rgba(65, 68, 76, 0.45)');
    grad.addColorStop(1, 'rgba(65, 68, 76, 0)');
    cCtx.fillStyle = grad;
    cCtx.beginPath();
    cCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Multi-scale craters with bright rims and dark bowls
  for (let i = 0; i < 90; i++) {
    const cx = hash2D(i, 4, 21) * w;
    const cy = 12 + hash2D(i, 5, 21) * (h - 24);
    const rad = 2 + Math.pow(hash2D(i, 6, 21), 2) * 14;

    const rimGrad = cCtx.createRadialGradient(cx, cy, rad * 0.65, cx, cy, rad * 1.2);
    rimGrad.addColorStop(0, 'rgba(55, 57, 63, 0.72)');
    rimGrad.addColorStop(0.7, 'rgba(182, 184, 190, 0.55)');
    rimGrad.addColorStop(1, 'rgba(140, 142, 148, 0)');
    cCtx.fillStyle = rimGrad;
    cCtx.beginPath();
    cCtx.arc(cx, cy, rad * 1.2, 0, Math.PI * 2);
    cCtx.fill();

    const bumpGrad = bCtx.createRadialGradient(cx, cy, rad * 0.2, cx, cy, rad * 1.15);
    bumpGrad.addColorStop(0, 'rgba(30, 30, 30, 0.85)');
    bumpGrad.addColorStop(0.8, 'rgba(235, 235, 235, 0.8)');
    bumpGrad.addColorStop(1, 'rgba(128, 128, 128, 0)');
    bCtx.fillStyle = bumpGrad;
    bCtx.beginPath();
    bCtx.arc(cx, cy, rad * 1.15, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: configureTexture(colorCanvas, true, maxAniso),
    bumpMap: configureTexture(bumpCanvas, false, maxAniso),
  };
}

export function createCanyonWorldTextures(maxAniso: number): PlanetaryTextureSet {
  const w = 512;
  const h = 256;
  const colorCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const dustCanvas = document.createElement('canvas');
  colorCanvas.width = bumpCanvas.width = dustCanvas.width = w;
  colorCanvas.height = bumpCanvas.height = dustCanvas.height = h;

  const cCtx = colorCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const dCtx = dustCanvas.getContext('2d')!;

  const cImg = cCtx.createImageData(w, h);
  const bImg = bCtx.createImageData(w, h);
  const dImg = dCtx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const angle = u * Math.PI * 2;
      const sx = Math.cos(angle) * 2.4 + 10;
      const sz = Math.sin(angle) * 2.4 + 10;
      const sy = v * 4.2;

      const terrain = fbm(sx, sz + sy * 0.8, 55, 4);
      const canyonRift = Math.abs(fbm(sx * 2.2, sz * 2.2 + sy * 1.2, 77, 4) - 0.5) * 2;
      const canyonCut = canyonRift < 0.14 ? 1 - canyonRift / 0.14 : 0;

      const idx = (y * w + x) * 4;
      const baseR = 152 + terrain * 64 - canyonCut * 68;
      const baseG = 74 + terrain * 36 - canyonCut * 38;
      const baseB = 46 + terrain * 22 - canyonCut * 22;

      cImg.data[idx] = Math.max(25, Math.min(255, baseR));
      cImg.data[idx + 1] = Math.max(18, Math.min(255, baseG));
      cImg.data[idx + 2] = Math.max(14, Math.min(255, baseB));
      cImg.data[idx + 3] = 255;

      const bump = Math.max(0, Math.min(255, 130 + terrain * 95 - canyonCut * 125));
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bump;
      bImg.data[idx + 3] = 255;

      // Thin amber dust storm ribbons
      const dustNoise = fbm(sx * 2.4 + v * 3.2, sz * 1.2 + sy * 0.7, 94, 3);
      const dustAlpha = Math.max(0, Math.min(1, (dustNoise - 0.52) * 2.8));
      dImg.data[idx] = 232;
      dImg.data[idx + 1] = 162;
      dImg.data[idx + 2] = 92;
      dImg.data[idx + 3] = Math.floor(dustAlpha * 145);
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  dCtx.putImageData(dImg, 0, 0);

  return {
    map: configureTexture(colorCanvas, true, maxAniso),
    bumpMap: configureTexture(bumpCanvas, false, maxAniso),
    cloudsMap: configureTexture(dustCanvas, true, maxAniso),
  };
}

export function createGasGiantTextures(maxAniso: number): PlanetaryTextureSet {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const angle = u * Math.PI * 2;
      const sx = Math.cos(angle) * 2.2 + 3;
      const sz = Math.sin(angle) * 2.2 + 3;

      const turbulence = fbm(sx * 2.4, sz * 2.4 + v * 9.5, 144, 4);
      const bandCoord = v * 15 + (turbulence - 0.5) * 1.35;
      const bandA = Math.sin(bandCoord * Math.PI) * 0.5 + 0.5;
      const bandB = Math.sin(bandCoord * 2.4 + 1.1) * 0.5 + 0.5;

      // Subtle golden-ochre, cream, and deep slate-amber atmospheric bands
      const r = 118 + bandA * 96 + bandB * 22;
      const g = 96 + bandA * 82 + bandB * 18;
      const b = 76 + bandA * 56 + (1 - bandB) * 22;

      const polarDarken = 1 - Math.pow(Math.abs(v - 0.5) * 2, 3.2) * 0.45;
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.min(255, r * polarDarken);
      img.data[idx + 1] = Math.min(255, g * polarDarken);
      img.data[idx + 2] = Math.min(255, b * polarDarken);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return {
    map: configureTexture(canvas, true, maxAniso),
  };
}

export function createGasGiantRingTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 512;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(w, h);

  for (let x = 0; x < w; x++) {
    const t = x / (w - 1); // 0 = inner edge, 1 = outer edge
    const edgeFade = Math.sin(t * Math.PI);
    const fineBand =
      0.55 +
      0.25 * Math.sin(t * 74) +
      0.14 * Math.sin(t * 195) +
      0.08 * Math.cos(t * 360);

    // Cassini-like division gap around 0.58..0.64
    const gap = t > 0.57 && t < 0.635 ? 0.08 : 1.0;
    const innerDust = t < 0.14 ? t / 0.14 : 1.0;

    const alpha = Math.max(0, Math.min(1, edgeFade * fineBand * gap * innerDust * 0.92));

    // Shimmering ice-white to dusty warm gold-taupe
    const warmMix = 0.35 + 0.45 * Math.sin(t * 22 + 0.5);
    const r = Math.floor(195 + warmMix * 45);
    const g = Math.floor(188 + warmMix * 34);
    const b = Math.floor(178 + (1 - warmMix) * 52);

    for (let y = 0; y < h; y++) {
      const idx = (y * w + x) * 4;
      img.data[idx] = r;
      img.data[idx + 1] = g;
      img.data[idx + 2] = b;
      img.data[idx + 3] = Math.floor(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = configureTexture(canvas, true, maxAniso, false);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function createShipHullTextures(maxAniso: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const cCanvas = document.createElement('canvas');
  const bCanvas = document.createElement('canvas');
  cCanvas.width = cCanvas.height = bCanvas.width = bCanvas.height = size;

  const cCtx = cCanvas.getContext('2d')!;
  const bCtx = bCanvas.getContext('2d')!;

  // Weathered ceramic-white base
  cCtx.fillStyle = '#dde2e8';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  // Subtle thermal tile variation & weathering smudges
  for (let y = 0; y < size; y += 32) {
    for (let x = 0; x < size; x += 32) {
      const shade = 212 + Math.floor(hash2D(x, y, 5) * 26);
      cCtx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
      cCtx.fillRect(x + 1, y + 1, 30, 30);

      // Panel seam lines
      cCtx.strokeStyle = 'rgba(72, 80, 94, 0.42)';
      cCtx.lineWidth = 1;
      cCtx.strokeRect(x + 0.5, y + 0.5, 31, 31);

      bCtx.strokeStyle = '#383838';
      bCtx.lineWidth = 1.5;
      bCtx.strokeRect(x + 0.5, y + 0.5, 31, 31);
    }
  }

  // Micro-wear streaks (space dust & atmospheric reentry)
  for (let i = 0; i < 65; i++) {
    const sx = hash2D(i, 1, 91) * size;
    const sy = hash2D(i, 2, 91) * size;
    const len = 8 + hash2D(i, 3, 91) * 28;
    cCtx.fillStyle = 'rgba(92, 98, 108, 0.14)';
    cCtx.fillRect(sx, sy, 2, len);
  }

  const map = configureTexture(cCanvas, true, maxAniso);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);

  const bumpMap = configureTexture(bCanvas, false, maxAniso);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);

  return { map, bumpMap };
}

export function createDeepSpaceSkyTexture(maxAniso: number): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Deep obsidian space base
  ctx.fillStyle = '#030408';
  ctx.fillRect(0, 0, w, h);

  // Subtle cosmic dust lanes & galactic band
  for (let i = 0; i < 70; i++) {
    const x = hash2D(i, 1, 303) * w;
    const bandY = h * 0.52 + Math.sin((x / w) * Math.PI * 2) * h * 0.16;
    const y = bandY + (hash2D(i, 2, 303) - 0.5) * h * 0.28;
    const rad = 35 + hash2D(i, 3, 303) * 95;
    const warm = hash2D(i, 4, 303) > 0.55;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, rad);
    if (warm) {
      grad.addColorStop(0, 'rgba(64, 42, 26, 0.12)');
      grad.addColorStop(0.5, 'rgba(26, 20, 28, 0.05)');
      grad.addColorStop(1, 'rgba(3, 4, 8, 0)');
    } else {
      grad.addColorStop(0, 'rgba(28, 42, 68, 0.14)');
      grad.addColorStop(0.5, 'rgba(14, 22, 38, 0.06)');
      grad.addColorStop(1, 'rgba(3, 4, 8, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp star clusters
  for (let i = 0; i < 1600; i++) {
    const x = hash2D(i, 1, 505) * w;
    const y = hash2D(i, 2, 505) * h;
    const brightness = Math.pow(hash2D(i, 3, 505), 2.8);
    const size = brightness > 0.72 ? 1.8 : 0.9 + brightness * 0.8;
    const tint = hash2D(i, 4, 505);
    const r = tint > 0.7 ? 255 : tint < 0.25 ? 200 : 238;
    const g = tint > 0.7 ? 228 : tint < 0.25 ? 222 : 242;
    const b = tint > 0.7 ? 190 : 255;
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${0.28 + brightness * 0.72})`;
    ctx.fillRect(x, y, size, size);
  }

  return configureTexture(canvas, true, maxAniso);
}

export function createStarSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(245, 250, 255, 0.92)');
  grad.addColorStop(0.55, 'rgba(180, 210, 255, 0.26)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}


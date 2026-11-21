import * as THREE from 'three';

// Texture Cache and Reference Counting Lifecycle Manager (GRAPH-002)
const textureCache = new Map<string, THREE.CanvasTexture>();
const refCounts = new Map<string, number>();

export function getTextureRefCount(key: string): number {
  return refCounts.get(key) || 0;
}

export function acquireTexture(key: string, factory: () => THREE.CanvasTexture): THREE.CanvasTexture {
  const currentRefs = refCounts.get(key) || 0;
  refCounts.set(key, currentRefs + 1);

  let texture = textureCache.get(key);
  // Recreate if not cached or if previously disposed by WebGL
  if (!texture || (texture as any).disposed || !texture.image) {
    texture = factory();
    texture.needsUpdate = true;
    textureCache.set(key, texture);
  }
  return texture;
}

export function releaseTexture(key: string): void {
  const currentRefs = refCounts.get(key) || 0;
  if (currentRefs <= 1) {
    refCounts.delete(key);
    const texture = textureCache.get(key);
    if (texture) {
      (texture as any).disposed = true;
      texture.dispose();
      textureCache.delete(key);
    }
  } else {
    refCounts.set(key, currentRefs - 1);
  }
}

export function disposeTextures(): void {
  for (const texture of textureCache.values()) {
    texture.dispose();
  }
  textureCache.clear();
  refCounts.clear();
}

// Procedural vast sandy playground texture builder (Rich organic desert earth without repetitive spots)
function buildSandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const size = 512;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;

    // Organic continuous harmonic noise function with seamless toroidal wrapping
    const harmonicNoise = (x: number, y: number): number => {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      // Multi-octave seamless harmonic waves
      const n1 = Math.sin(u * 2 + Math.cos(v * 2)) * 0.5 + 0.5;
      const n2 = Math.sin(u * 5 - v * 4) * 0.25 + 0.25;
      const n3 = Math.cos(u * 9 + v * 7) * 0.125 + 0.125;
      const ripple = Math.sin(v * 28 + Math.cos(u * 6) * 2.2) * 0.08;
      return (n1 + n2 + n3 + ripple) / 1.45;
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const n = harmonicNoise(x, y);

        // Micro-grain mineral jitter
        const jitter = (Math.random() - 0.5) * 14;

        // Warm golden desert sand palette: base #dfc79b with smooth tonal shifts
        const r = Math.min(255, Math.max(0, 222 + (n - 0.5) * 36 + jitter));
        const g = Math.min(255, Math.max(0, 198 + (n - 0.5) * 32 + jitter * 0.85));
        const b = Math.min(255, Math.max(0, 154 + (n - 0.5) * 28 + jitter * 0.65));

        data[idx] = Math.round(r);
        data[idx + 1] = Math.round(g);
        data[idx + 2] = Math.round(b);
        data[idx + 3] = 255;
      }
    }

    ctx.putImageData(imgData, 0, 0);

    // Subtle fine quartz granules
    ctx.fillStyle = 'rgba(255, 252, 245, 0.22)';
    for (let i = 0; i < 4000; i++) {
      const qx = Math.random() * size;
      const qy = Math.random() * size;
      ctx.fillRect(qx, qy, 1, 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // Seamless density across 68m breadth and 214m length
  texture.repeat.set(18, 48);
  return texture;
}

export function createSandTexture(): THREE.CanvasTexture {
  return acquireTexture('sand', buildSandTexture);
}

export function releaseSandTexture(): void {
  releaseTexture('sand');
}

// Procedural arena wall painted countryside mural (Squid Game soundstage wall mural)
function buildWheatMuralTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // 1. Upper Painted Summer Sky Gradient (Y: 0 to 330)
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 330);
    skyGrad.addColorStop(0, '#629fd6');   // Natural summer blue
    skyGrad.addColorStop(0.5, '#99c7ea'); // Soft mid blue
    skyGrad.addColorStop(0.85, '#cae4f7'); // Atmospheric horizon tint
    skyGrad.addColorStop(1.0, '#eaf2d7');  // Warm distant ground glow
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 1024, 330);

    // 2. Soft, Painterly White Cumulus Clouds (Reference Panels 2, 4, 5)
    const clouds = [
      { x: 180, y: 110, w: 220, h: 65 },
      { x: 420, y: 70,  w: 280, h: 80 },
      { x: 780, y: 120, w: 250, h: 70 },
      { x: 960, y: 60,  w: 190, h: 55 },
      { x: 80,  y: 60,  w: 160, h: 50 },
    ];

    clouds.forEach((c) => {
      // Cloud body base
      ctx.fillStyle = 'rgba(235, 245, 255, 0.45)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y + 10, c.w * 0.5, c.h * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cloud sunlit fluffy top puffs
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, c.w * 0.35, c.h * 0.45, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x - c.w * 0.22, c.y + 6, c.w * 0.25, c.h * 0.35, 0, 0, Math.PI * 2);
      ctx.ellipse(c.x + c.w * 0.22, c.y + 8, c.w * 0.26, c.h * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
    });

    // 3. Distant Rolling Green Countryside Hills & Horizon Tree Line
    ctx.fillStyle = '#678d58';
    ctx.beginPath();
    ctx.ellipse(280, 335, 340, 45, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#567a48';
    ctx.beginPath();
    ctx.ellipse(750, 338, 380, 50, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft tree silhouettes along the horizon
    ctx.fillStyle = '#395332';
    for (let x = 0; x < 1024; x += 14) {
      const h = 18 + Math.sin(x * 0.1) * 8 + (Math.random() * 8);
      ctx.beginPath();
      ctx.arc(x, 330 - h * 0.4, h * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Golden Painted Corn/Wheat Field (Bottom 35%, Y: 330 to 512)
    const fieldGrad = ctx.createLinearGradient(0, 325, 0, 512);
    fieldGrad.addColorStop(0, '#cca038');
    fieldGrad.addColorStop(0.35, '#dbae44');
    fieldGrad.addColorStop(0.7, '#caa034');
    fieldGrad.addColorStop(1.0, '#a87f22');
    ctx.fillStyle = fieldGrad;
    ctx.fillRect(0, 325, 1024, 187);

    // Painterly blended rolling field waves & organic brush textures (No vertical slats)
    for (let i = 0; i < 400; i++) {
      const x = Math.random() * 1024;
      const y = 330 + Math.random() * 180;
      const rx = 30 + Math.random() * 80;
      const ry = 8 + Math.random() * 20;
      const shades = ['#e6be50', '#c99a2c', '#dfb242', '#b38420', '#f0cd66'];
      ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)];
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0.05, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Soundstage Modular Panel Seams (Faint vertical seams every 256px)
    ctx.strokeStyle = 'rgba(30, 40, 50, 0.12)';
    ctx.lineWidth = 1.5;
    for (let x = 256; x < 1024; x += 256) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(2, 1);
  return texture;
}

export function createWheatMuralTexture(): THREE.CanvasTexture {
  return acquireTexture('wheatMural', buildWheatMuralTexture);
}

export function releaseWheatMuralTexture(): void {
  releaseTexture('wheatMural');
}

// Procedural terracotta roof tile texture builder (for the cottages flanking the doll)
function buildTerracottaTileTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#b84c20'; // Warm terracotta base
    ctx.fillRect(0, 0, 256, 256);

    const tileH = 32;
    const tileW = 32;
    for (let row = 0; row < 8; row++) {
      const y = row * tileH;
      const offset = (row % 2) * (tileW / 2);
      for (let col = -1; col < 9; col++) {
        const x = col * tileW + offset;
        const shade = ['#c85a28', '#bd5222', '#a84118', '#d46532', '#9c3814'][Math.floor(Math.random() * 5)];
        ctx.fillStyle = shade;
        ctx.fillRect(x + 1, y + 1, tileW - 2, tileH - 2);

        // Tile shadow and ridge highlight
        ctx.fillStyle = 'rgba(60, 20, 5, 0.4)';
        ctx.fillRect(x, y + tileH - 4, tileW, 4);
        ctx.fillStyle = 'rgba(255, 180, 130, 0.3)';
        ctx.fillRect(x, y, tileW, 2);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
  return texture;
}

export function createTerracottaTileTexture(): THREE.CanvasTexture {
  return acquireTexture('terracotta', buildTerracottaTileTexture);
}

export function releaseTerracottaTileTexture(): void {
  releaseTexture('terracotta');
}

// Procedural weathered wood plank texture builder (for wooden cover crates)
function buildWoodPlankTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#805a36'; // Warm timber base
    ctx.fillRect(0, 0, 256, 256);

    // 4 vertical planks
    for (let p = 0; p < 4; p++) {
      const x = p * 64;
      ctx.fillStyle = p % 2 === 0 ? '#8c633c' : '#785330';
      ctx.fillRect(x, 0, 64, 256);

      // Wood grain lines
      for (let g = 0; g < 30; g++) {
        ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(50, 30, 15, 0.25)' : 'rgba(180, 140, 95, 0.2)';
        ctx.lineWidth = Math.random() * 2 + 0.5;
        ctx.beginPath();
        const gx = x + Math.random() * 64;
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx + (Math.random() - 0.5) * 8, 256);
        ctx.stroke();
      }

      // Plank seam line
      ctx.strokeStyle = '#2b1b0e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  return texture;
}

export function createWoodPlankTexture(): THREE.CanvasTexture {
  return acquireTexture('woodPlank', buildWoodPlankTexture);
}

export function releaseWoodPlankTexture(): void {
  releaseTexture('woodPlank');
}

// Procedural grass texture builder
function buildGrassTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Base grass green
    ctx.fillStyle = '#2f5223';
    ctx.fillRect(0, 0, 512, 512);

    // Varied patches
    for (let i = 0; i < 2000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const radius = Math.random() * 8 + 2;
      const shades = ['#3b662a', '#29481e', '#487a32', '#213a17', '#345724'];
      ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)];
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dirt/wear specks
    for (let i = 0; i < 600; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      ctx.fillStyle = 'rgba(70, 55, 35, 0.25)';
      ctx.fillRect(x, y, Math.random() * 4 + 1, Math.random() * 4 + 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // Scaled for extended 164m playing field to maintain natural blade density without stretching
  texture.repeat.set(16, 64);
  return texture;
}

export function createGrassTexture(): THREE.CanvasTexture {
  return acquireTexture('grass', buildGrassTexture);
}

export function releaseGrassTexture(): void {
  releaseTexture('grass');
}

// Concrete wall texture builder
function buildConcreteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#686b73';
    ctx.fillRect(0, 0, 512, 512);

    // Concrete panel seams
    ctx.strokeStyle = '#484a4f';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, 504, 504);
    ctx.beginPath();
    ctx.moveTo(0, 256);
    ctx.lineTo(512, 256);
    ctx.moveTo(256, 0);
    ctx.lineTo(256, 512);
    ctx.stroke();

    // Noise/grit
    for (let i = 0; i < 3000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const gray = Math.floor(Math.random() * 50) + 80;
      ctx.fillStyle = `rgba(${gray}, ${gray}, ${gray}, 0.15)`;
      ctx.fillRect(x, y, Math.random() * 3 + 1, Math.random() * 3 + 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 2);
  return texture;
}

export function createConcreteTexture(): THREE.CanvasTexture {
  return acquireTexture('concrete', buildConcreteTexture);
}

export function releaseConcreteTexture(): void {
  releaseTexture('concrete');
}

// Hazard striping texture builder
function buildHazardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#eab308'; // Safety yellow
    ctx.fillRect(0, 0, 256, 64);

    ctx.fillStyle = '#171717'; // Black stripes
    for (let i = -64; i < 320; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 16, 0);
      ctx.lineTo(i + 16 + 64, 64);
      ctx.lineTo(i + 64, 64);
      ctx.closePath();
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 1);
  return texture;
}

export function createHazardTexture(): THREE.CanvasTexture {
  return acquireTexture('hazard', buildHazardTexture);
}

export function releaseHazardTexture(): void {
  releaseTexture('hazard');
}

// Authentic Squid Game arena finish line ribbon texture builder
function buildFinishLineTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Clean chalky white boundary backdrop
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 256, 64);

    // Iconic scarlet red finish stripe (center)
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(0, 14, 256, 36);

    // Subtle edge borders
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, 14, 256, 3);
    ctx.fillRect(0, 47, 256, 3);

    // Weathered sand grain specks on paint
    for (let i = 0; i < 200; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 64;
      ctx.fillStyle = 'rgba(215, 185, 140, 0.35)';
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 1);
  return texture;
}

export function createFinishLineTexture(): THREE.CanvasTexture {
  return acquireTexture('finishLine', buildFinishLineTexture);
}

export function releaseFinishLineTexture(): void {
  releaseTexture('finishLine');
}

// ---------------------------------------------------------------------------
// AAA PBR PROCEDURAL TEXTURES & NORMAL MAP GENERATORS
// ---------------------------------------------------------------------------

function buildNormalMapFromCanvas(srcCanvas: HTMLCanvasElement, strength: number = 2.5): THREE.CanvasTexture {
  const width = srcCanvas.width;
  const height = srcCanvas.height;
  const srcCtx = srcCanvas.getContext('2d');
  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = width;
  dstCanvas.height = height;
  const dstCtx = dstCanvas.getContext('2d');

  if (srcCtx && dstCtx) {
    const srcData = srcCtx.getImageData(0, 0, width, height).data;
    const dstImg = dstCtx.createImageData(width, height);
    const dstData = dstImg.data;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = (y * width + x) * 4;
        const xLeft = (x - 1 + width) % width;
        const xRight = (x + 1) % width;
        const yUp = (y - 1 + height) % height;
        const yDown = (y + 1) % height;

        const hL = srcData[(y * width + xLeft) * 4];
        const hR = srcData[(y * width + xRight) * 4];
        const hU = srcData[(yUp * width + x) * 4];
        const hD = srcData[(yDown * width + x) * 4];

        const dx = ((hL - hR) / 255.0) * strength;
        const dy = ((hU - hD) / 255.0) * strength;
        const dz = 1.0;
        const len = Math.sqrt(dx * dx + dy * dy + dz * dz);

        dstData[idx] = Math.floor(((dx / len) * 0.5 + 0.5) * 255);
        dstData[idx + 1] = Math.floor(((dy / len) * 0.5 + 0.5) * 255);
        dstData[idx + 2] = Math.floor(((dz / len) * 0.5 + 0.5) * 255);
        dstData[idx + 3] = 255;
      }
    }
    dstCtx.putImageData(dstImg, 0, 0);
  }

  const texture = new THREE.CanvasTexture(dstCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

// 1. Sand Micro-Relief Normal Map
function buildSandNormalMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  const size = 512;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;

    for (let y = 0; y < size; y++) {
      const v = (y / size) * Math.PI * 2;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const idx = (y * size + x) * 4;

        // Multi-frequency dune heightfield
        const h1 = Math.sin(v * 28 + Math.cos(u * 6) * 2.0) * 22;
        const h2 = Math.sin(u * 5 - v * 4) * 12;
        const grain = (Math.random() - 0.5) * 8;
        const h = Math.min(255, Math.max(0, Math.floor(128 + h1 + h2 + grain)));

        data[idx] = h;
        data[idx + 1] = h;
        data[idx + 2] = h;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  const normalTex = buildNormalMapFromCanvas(canvas, 2.6);
  normalTex.repeat.set(18, 48);
  return normalTex;
}

export function createSandNormalMap(): THREE.CanvasTexture {
  return acquireTexture('sandNormal', buildSandNormalMap);
}

export function releaseSandNormalMap(): void {
  releaseTexture('sandNormal');
}

// 1.1 Soft Sunlit Atmospheric Particle Texture
function buildSoftParticleTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.25, 'rgba(255, 245, 210, 0.85)');
    grad.addColorStop(0.55, 'rgba(255, 230, 160, 0.35)');
    grad.addColorStop(0.85, 'rgba(255, 215, 120, 0.08)');
    grad.addColorStop(1, 'rgba(255, 200, 100, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export function createSoftParticleTexture(): THREE.CanvasTexture {
  return acquireTexture('softParticle', buildSoftParticleTexture);
}

export function releaseSoftParticleTexture(): void {
  releaseTexture('softParticle');
}

// 2. Authentic Contestant Tracksuit Fabric Texture (Neutral PBR Textile Weave)
function buildTracksuitTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Neutral base for accurate PBR material tinting
    ctx.fillStyle = '#f0f3f2';
    ctx.fillRect(0, 0, 256, 256);

    // Fine textile weave pattern (interlocking yarn threads)
    for (let y = 0; y < 256; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        const isWarp = (x + y) % 4 === 0;
        ctx.fillStyle = isWarp ? '#ffffff' : '#d8dedb';
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    // Subtle fabric thread noise and depth
    for (let i = 0; i < 800; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.08)';
      ctx.fillRect(x, y, Math.random() * 3 + 1, Math.random() * 2 + 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 6);
  texture.needsUpdate = true;
  return texture;
}

export function createTracksuitTexture(): THREE.CanvasTexture {
  return acquireTexture('tracksuit', buildTracksuitTexture);
}

export function releaseTracksuitTexture(): void {
  releaseTexture('tracksuit');
}

// 3. Ancient Tree Bark Texture & Normal Map
function buildTreeBarkTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#261b12';
    ctx.fillRect(0, 0, 256, 512);

    // Vertical bark ridges and fissures
    for (let x = 0; x < 256; x += 8) {
      const ridgeW = 6 + Math.sin(x * 0.2) * 2;
      ctx.fillStyle = x % 16 === 0 ? '#38281b' : '#1e140d';
      ctx.fillRect(x, 0, ridgeW, 512);

      // Organic wavy fissures
      for (let y = 0; y < 512; y += 3) {
        const offset = Math.sin(y * 0.04 + x) * 4;
        ctx.fillStyle = '#110a06';
        ctx.fillRect(x + offset, y, 2.5, 3);
      }
    }

    // Moss / lichen dry weathered flecks
    for (let i = 0; i < 400; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 512;
      ctx.fillStyle = Math.random() > 0.7 ? '#4a4625' : '#140d08';
      ctx.fillRect(x, y, Math.random() * 4 + 2, Math.random() * 3 + 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 4);
  return texture;
}

export function createTreeBarkTexture(): THREE.CanvasTexture {
  return acquireTexture('treeBark', buildTreeBarkTexture);
}

export function releaseTreeBarkTexture(): void {
  releaseTexture('treeBark');
}

function buildTreeBarkNormalMap(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 256, 512);

    for (let x = 0; x < 256; x += 8) {
      for (let y = 0; y < 512; y += 4) {
        const ridge = Math.floor(128 + Math.sin(x * 0.4 + Math.sin(y * 0.05) * 3) * 60);
        ctx.fillStyle = `rgb(${ridge}, ${ridge}, ${ridge})`;
        ctx.fillRect(x, y, 8, 4);
      }
    }
  }

  const normalTex = buildNormalMapFromCanvas(canvas, 4.0);
  normalTex.repeat.set(2, 4);
  return normalTex;
}

export function createTreeBarkNormalMap(): THREE.CanvasTexture {
  return acquireTexture('treeBarkNormal', buildTreeBarkNormalMap);
}

export function releaseTreeBarkNormalMap(): void {
  releaseTexture('treeBarkNormal');
}

// 4. Photorealistic Blood Splatter Decal (Panel 8 Reference)
function buildBloodSplatterTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);

    const cx = 128;
    const cy = 128;

    // Organic coagulated core
    const radGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 75);
    radGrad.addColorStop(0, 'rgba(100, 10, 10, 0.95)');
    radGrad.addColorStop(0.5, 'rgba(135, 18, 18, 0.88)');
    radGrad.addColorStop(0.85, 'rgba(160, 22, 22, 0.75)');
    radGrad.addColorStop(1.0, 'rgba(120, 15, 15, 0.0)');
    ctx.fillStyle = radGrad;

    ctx.beginPath();
    for (let angle = 0; angle < Math.PI * 2; angle += 0.2) {
      const r = 55 + Math.sin(angle * 5) * 14 + Math.cos(angle * 7) * 9;
      const px = cx + Math.cos(angle) * r;
      const py = cy + Math.sin(angle) * r;
      if (angle === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Spattered blood droplets radiating outwards
    for (let i = 0; i < 45; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = 60 + Math.random() * 55;
      const dropRadius = Math.random() * 4 + 1.2;
      const px = cx + Math.cos(angle) * dist;
      const py = cy + Math.sin(angle) * dist;

      ctx.fillStyle = `rgba(${Math.floor(120 + Math.random() * 40)}, 14, 14, ${0.7 + Math.random() * 0.25})`;
      ctx.beginPath();
      ctx.arc(px, py, dropRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

export function createBloodSplatterTexture(): THREE.CanvasTexture {
  return acquireTexture('bloodSplatter', buildBloodSplatterTexture);
}

export function releaseBloodSplatterTexture(): void {
  releaseTexture('bloodSplatter');
}

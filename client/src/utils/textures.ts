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
  if (!texture) {
    texture = factory();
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

// Procedural vast sandy playground texture builder
function buildSandTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Base warm golden playground sand
    ctx.fillStyle = '#cca065';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle gentle sand wind ripples
    for (let y = 0; y < 512; y += 4) {
      const alpha = (Math.sin(y * 0.08) * 0.5 + 0.5) * 0.07;
      ctx.fillStyle = `rgba(180, 130, 70, ${alpha.toFixed(3)})`;
      ctx.fillRect(0, y, 512, 4);
    }

    // Varied subtle tonal sand patches
    for (let i = 0; i < 1500; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const radius = Math.random() * 12 + 3;
      const shades = ['#d5a86d', '#bf9357', '#deb378', '#b8894d', '#e5be85', '#c4965c'];
      ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)];
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Fine mineral grit and granular sand specks
    for (let i = 0; i < 6000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const tones = [
        'rgba(240, 210, 160, 0.45)', // Pale quartz speck
        'rgba(140, 95, 45, 0.35)',   // Dark mineral grain
        'rgba(215, 170, 110, 0.4)',  // Golden granule
        'rgba(100, 70, 35, 0.25)',   // Pebble grit
      ];
      ctx.fillStyle = tones[Math.floor(Math.random() * tones.length)];
      ctx.fillRect(x, y, Math.random() * 2 + 1, Math.random() * 2 + 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  // Scaled for the extended 164m playing field: dense fine grain without stretching
  texture.repeat.set(20, 80);
  return texture;
}

export function createSandTexture(): THREE.CanvasTexture {
  return acquireTexture('sand', buildSandTexture);
}

export function releaseSandTexture(): void {
  releaseTexture('sand');
}

// Procedural arena wall wheat field mural texture builder (Squid Game arena wall design)
function buildWheatMuralTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Upper pale sky/wall
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 300);
    skyGrad.addColorStop(0, '#98c5e8'); // Clear blue sky
    skyGrad.addColorStop(0.7, '#d2e7f7');
    skyGrad.addColorStop(1.0, '#eaf2d7'); // Distant horizon haze
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 512, 512);

    // Distant soft rolling hills
    ctx.fillStyle = '#b8cf8a';
    ctx.beginPath();
    ctx.ellipse(150, 340, 220, 70, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(400, 350, 240, 80, 0, 0, Math.PI * 2);
    ctx.fill();

    // Golden reed/wheat field background layer
    const wheatGrad = ctx.createLinearGradient(0, 320, 0, 512);
    wheatGrad.addColorStop(0, '#c79b38');
    wheatGrad.addColorStop(0.5, '#deb34a');
    wheatGrad.addColorStop(1.0, '#a87b22');
    ctx.fillStyle = wheatGrad;
    ctx.fillRect(0, 320, 512, 192);

    // Individual dense wheat stalks and heads
    const stalkColors = ['#e6bf55', '#d4a838', '#f2d06b', '#ba8a24', '#fce28a'];
    for (let x = 0; x < 512; x += 3) {
      const stalkHeight = 120 + Math.sin(x * 0.15) * 35 + Math.random() * 25;
      const startY = 512;
      const endY = startY - stalkHeight;
      const sway = Math.sin(x * 0.08) * 8 + (Math.random() - 0.5) * 6;

      ctx.strokeStyle = stalkColors[Math.floor(Math.random() * stalkColors.length)];
      ctx.lineWidth = 1.5 + Math.random();
      ctx.beginPath();
      ctx.moveTo(x, startY);
      ctx.quadraticCurveTo(x + sway * 0.5, startY - stalkHeight * 0.5, x + sway, endY);
      ctx.stroke();

      // Wheat ear head
      ctx.fillStyle = '#fce28a';
      ctx.beginPath();
      ctx.ellipse(x + sway, endY - 6, 2.5, 8, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(6, 1);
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

// Safe zone checkered finish line texture builder
function buildFinishLineTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    const size = 16;
    for (let x = 0; x < 256; x += size) {
      for (let y = 0; y < 64; y += size) {
        const isWhite = ((x / size) + (y / size)) % 2 === 0;
        ctx.fillStyle = isWhite ? '#ffffff' : '#10b981'; // Green checkered
        ctx.fillRect(x, y, size, size);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 1);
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
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, 512, 512);

    // Wind ripples height variation
    for (let y = 0; y < 512; y += 4) {
      const val = Math.floor(128 + Math.sin(y * 0.12) * 28 + Math.cos(y * 0.05) * 15);
      ctx.fillStyle = `rgb(${val}, ${val}, ${val})`;
      ctx.fillRect(0, y, 512, 4);
    }

    // Granular sand grain noise
    for (let i = 0; i < 8000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const brightness = Math.floor(Math.random() * 80) + 90;
      ctx.fillStyle = `rgb(${brightness}, ${brightness}, ${brightness})`;
      ctx.fillRect(x, y, Math.random() * 2 + 1, Math.random() * 2 + 1);
    }
  }

  const normalTex = buildNormalMapFromCanvas(canvas, 3.2);
  normalTex.repeat.set(20, 80);
  return normalTex;
}

export function createSandNormalMap(): THREE.CanvasTexture {
  return acquireTexture('sandNormal', buildSandNormalMap);
}

export function releaseSandNormalMap(): void {
  releaseTexture('sandNormal');
}

// 2. Authentic Contestant Tracksuit Fabric Texture (Teal Textile Weave)
function buildTracksuitTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Rich dark teal polyester/cotton tracksuit base
    ctx.fillStyle = '#0f4d3e';
    ctx.fillRect(0, 0, 256, 256);

    // Fine textile weave pattern (interlocking yarn threads)
    for (let y = 0; y < 256; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        const isWarp = (x + y) % 4 === 0;
        const shade = isWarp ? '#145c4b' : '#0c3d31';
        ctx.fillStyle = shade;
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }

    // Subtle fabric creasing & thread noise
    for (let i = 0; i < 600; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255, 255, 255, 0.04)' : 'rgba(0, 0, 0, 0.07)';
      ctx.fillRect(x, y, Math.random() * 3 + 1, Math.random() * 2 + 1);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(4, 4);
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

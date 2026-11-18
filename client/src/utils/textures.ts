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

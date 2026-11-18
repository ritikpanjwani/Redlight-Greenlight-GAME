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

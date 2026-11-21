import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_ROOT = path.resolve(__dirname, '..');

test('1. WinnersPodium: Explicit WebGL shader pre-warming on mount', () => {
  const filePath = path.join(CLIENT_ROOT, 'components', 'game', 'WinnersPodium.tsx');
  const code = fs.readFileSync(filePath, 'utf-8');

  // Must call gl.compile on mount to prepare all podium materials before results screen
  assert.ok(
    code.includes('gl.compile(scene, camera, podiumRootRef.current'),
    'WinnersPodium must invoke gl.compile on mount to prepare shaders'
  );

  // Must maintain root ref for targeted compilation
  assert.ok(
    code.includes('const podiumRootRef = useRef<THREE.Group>(null);'),
    'WinnersPodium must declare podiumRootRef'
  );

  // Must keep visible={isPodiumActive} so Three.js renders 0 draw calls during active gameplay
  assert.ok(
    code.includes('visible={isPodiumActive}'),
    'WinnersPodium must be hidden with visible={isPodiumActive} during gameplay'
  );
});

test('2. ScenePerformanceMonitor: WebGL shader compilation instrumentation and metrics tracking', () => {
  const filePath = path.join(CLIENT_ROOT, 'components', 'game', 'ScenePerformanceMonitor.tsx');
  const code = fs.readFileSync(filePath, 'utf-8');

  // Must hook WebGLRenderingContext.prototype.compileShader
  assert.ok(
    code.includes('WebGLRenderingContext.prototype.compileShader'),
    'ScenePerformanceMonitor must instrument compileShader'
  );

  // Must hook WebGLRenderingContext.prototype.linkProgram
  assert.ok(
    code.includes('WebGLRenderingContext.prototype.linkProgram'),
    'ScenePerformanceMonitor must instrument linkProgram'
  );

  // Must expose window.__LAST_STEP_PERF__
  assert.ok(
    code.includes('window.__LAST_STEP_PERF__'),
    'ScenePerformanceMonitor must expose global performance telemetry'
  );
});

test('3. Mobile GPU Memory Footprint: Podium geometry and texture analysis', () => {
  const filePath = path.join(CLIENT_ROOT, 'components', 'game', 'WinnersPodium.tsx');
  const code = fs.readFileSync(filePath, 'utf-8');

  // Must not instantiate uncompressed unique raster textures (e.g., 2K/4K maps)
  assert.ok(
    !code.includes('TextureLoader'),
    'WinnersPodium must not load uncompressed external raster textures'
  );

  // Podium slots must use shared procedural standard materials
  assert.ok(
    code.includes('meshStandardMaterial'),
    'WinnersPodium must utilize standard Three.js materials'
  );

  // Confetti must be instanced (1 draw call for 140 particles)
  assert.ok(
    code.includes('<instancedMesh ref={confettiMeshRef}'),
    'Confetti must use instancedMesh for zero draw call overhead'
  );
});

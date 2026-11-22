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

test('4. Scene graph isolation: Arena and Doll zero re-render subscriptions to gamePhase', () => {
  const arenaPath = path.join(CLIENT_ROOT, 'components', 'game', 'Arena.tsx');
  const arenaCode = fs.readFileSync(arenaPath, 'utf-8');
  assert.ok(
    arenaCode.includes('ArenaTrafficLightUnit'),
    'Arena must isolate traffic lights into a memoized unit'
  );
  assert.ok(
    !arenaCode.includes('export const Arena: React.FC = () => {\n  const gamePhase = useGameStore'),
    'Arena main component must not directly subscribe to gamePhase'
  );

  const dollPath = path.join(CLIENT_ROOT, 'components', 'game', 'Doll.tsx');
  const dollCode = fs.readFileSync(dollPath, 'utf-8');
  assert.ok(
    !dollCode.includes('export const Doll: React.FC = () => {\n  const gamePhase = useGameStore'),
    'Doll must not reactively subscribe to gamePhase in component body'
  );
  assert.ok(
    dollCode.includes('useGameStore.getState()'),
    'Doll must read gamePhase directly inside useFrame'
  );
});

test('5. Pre-allocated geometries: EliminationShootingEffects and Player blood pool', () => {
  const shootingPath = path.join(CLIENT_ROOT, 'components', 'game', 'EliminationShootingEffects.tsx');
  const shootingCode = fs.readFileSync(shootingPath, 'utf-8');
  assert.ok(
    shootingCode.includes('SHARED_MUZZLE_GEOM') && shootingCode.includes('SHARED_TRACER_GEOM'),
    'EliminationShootingEffects must use pre-allocated shared geometries'
  );

  const playerPath = path.join(CLIENT_ROOT, 'components', 'game', 'Player.tsx');
  const playerCode = fs.readFileSync(playerPath, 'utf-8');
  assert.ok(
    playerCode.includes('bloodPoolGroupRef'),
    'Player must maintain pre-mounted bloodPoolGroupRef'
  );
});

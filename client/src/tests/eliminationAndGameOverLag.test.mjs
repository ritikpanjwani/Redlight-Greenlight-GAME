import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_ROOT = path.resolve(__dirname, '..');

test('1. EliminationShootingEffects: Zero dynamic point lights and zero per-frame vector allocations', () => {
  const filePath = path.join(CLIENT_ROOT, 'components', 'game', 'EliminationShootingEffects.tsx');
  const code = fs.readFileSync(filePath, 'utf-8');

  // Must not mount dynamic point lights (which trigger scene-wide WebGLProgram recompilations)
  assert.ok(
    !code.includes('<pointLight'),
    'EliminationShootingEffects must not contain any <pointLight> components'
  );

  // Must use persistent Vector3 scratch refs to eliminate GC allocations in useFrame
  assert.ok(
    code.includes('headPosRef = useRef('),
    'EliminationShootingEffects must maintain headPosRef scratch vector'
  );
  assert.ok(
    code.includes('tailPosRef = useRef('),
    'EliminationShootingEffects must maintain tailPosRef scratch vector'
  );
  assert.ok(
    code.includes('midPosRef = useRef('),
    'EliminationShootingEffects must maintain midPosRef scratch vector'
  );

  // Must use emissive impact flash sphere instead of dynamic light
  assert.ok(
    code.includes('impactFlashRef'),
    'EliminationShootingEffects must utilize impactFlashRef for emissive impact burst'
  );
});

test('2. WinnersPodium: Scene pre-warming, zero spot lights, and zero per-frame Object3D allocations', () => {
  const filePath = path.join(CLIENT_ROOT, 'components', 'game', 'WinnersPodium.tsx');
  const code = fs.readFileSync(filePath, 'utf-8');

  // Must not mount dynamic spot lights (which trigger scene-wide WebGLProgram recompilations on match over)
  assert.ok(
    !code.includes('<spotLight'),
    'WinnersPodium must not contain any dynamic <spotLight> components'
  );

  // Must use visible={isPodiumActive} rather than returning null to pre-warm GPU meshes and shaders
  assert.ok(
    code.includes('visible={isPodiumActive}'),
    'WinnersPodium must remain pre-mounted with visible={isPodiumActive}'
  );
  assert.ok(
    !code.includes('if (!isPodiumActive) {\n    return null;'),
    'WinnersPodium must not conditionally return null'
  );

  // Must reuse dummyRef in useFrame to prevent allocating new THREE.Object3D() every frame
  assert.ok(
    code.includes('dummyRef = useRef('),
    'WinnersPodium must maintain dummyRef for confetti instance matrix calculations'
  );
  assert.ok(
    !code.includes('const dummy = new THREE.Object3D()'),
    'WinnersPodium must not instantiate new THREE.Object3D() inside useFrame'
  );
});

test('3. AudioManager: Cached white noise buffer avoids per-gunshot main-thread allocations', () => {
  const filePath = path.join(CLIENT_ROOT, 'game-logic', 'audioManager.ts');
  const code = fs.readFileSync(filePath, 'utf-8');

  // Must cache white noise buffer on class instance
  assert.ok(
    code.includes('private cachedNoiseBuffer: AudioBuffer | null = null;'),
    'AudioManager must declare cachedNoiseBuffer'
  );
  assert.ok(
    code.includes('this.cachedNoiseBuffer = this.ctx.createBuffer'),
    'AudioManager must create noise buffer once and store it in this.cachedNoiseBuffer'
  );
  assert.ok(
    code.includes('whiteNoise.buffer = this.cachedNoiseBuffer'),
    'AudioManager must reuse this.cachedNoiseBuffer for gunshot playback'
  );
});

test('4. Player & RemotePlayer: Consistent transparency avoids shader re-linking on Ghost Mode', () => {
  const playerFile = path.join(CLIENT_ROOT, 'components', 'game', 'Player.tsx');
  const remoteFile = path.join(CLIENT_ROOT, 'components', 'game', 'RemotePlayer.tsx');
  const playerCode = fs.readFileSync(playerFile, 'utf-8');
  const remoteCode = fs.readFileSync(remoteFile, 'utf-8');

  // Player ghostMatProps must keep transparent: true consistently
  assert.ok(
    playerCode.includes("transparent: true, opacity: 1.0, emissive: '#000000'"),
    'Player.tsx must maintain transparent: true for living state to pre-compile transparency shaders'
  );

  // RemotePlayer ghostMatProps must keep transparent: true consistently
  assert.ok(
    remoteCode.includes("transparent: true, opacity: 1.0, emissive: '#000000'"),
    'RemotePlayer.tsx must maintain transparent: true for living state to pre-compile transparency shaders'
  );
});

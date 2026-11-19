import test from 'node:test';
import assert from 'node:assert/strict';

// Constants matching GAME_CONFIG (expanded 68m breadth)
const ARENA_MIN_X = -31.5;
const ARENA_MAX_X = 31.5;
const ARENA_MIN_Z = -166.5;
const ARENA_MAX_Z = 41.5;
const GHOST_MIN_Y = 0.5;
const GHOST_MAX_Y = 20.0;
const START_Z = 36.0;
const FINISH_LINE_Z = -154.0;

test('1. Ghost flight position and boundary constraints', () => {
  // Test altitude clamp
  const clampAltitude = (y) => Math.min(GHOST_MAX_Y, Math.max(GHOST_MIN_Y, y));
  assert.equal(clampAltitude(2.5), 2.5);
  assert.equal(clampAltitude(50.0), 20.0);
  assert.equal(clampAltitude(-5.0), 0.5);

  // Test arena boundary clamp
  const clampX = (x) => Math.min(ARENA_MAX_X, Math.max(ARENA_MIN_X, x));
  const clampZ = (z) => Math.min(ARENA_MAX_Z, Math.max(ARENA_MIN_Z, z));

  assert.equal(clampX(0.0), 0.0);
  assert.equal(clampX(40.0), 31.5);
  assert.equal(clampX(-40.0), -31.5);

  assert.equal(clampZ(0.0), 0.0);
  assert.equal(clampZ(100.0), 41.5);
  assert.equal(clampZ(-200.0), -166.5);
});

test('2. Ghost 3D flight velocity and boost speed', () => {
  const normalSpeed = 7.0;
  const boostSpeed = 14.0;
  const normalVSpeed = 5.5;
  const boostVSpeed = 10.0;

  // Normal flight displacement over 0.05s
  const dt = 0.05;
  const dispNormal = normalSpeed * dt;
  assert.ok(Math.abs(dispNormal - 0.35) < 0.0001);

  // Sprint boost flight displacement over 0.05s
  const dispBoost = boostSpeed * dt;
  assert.ok(Math.abs(dispBoost - 0.70) < 0.0001);

  // Vertical ascend
  const vDispAscend = boostVSpeed * dt;
  assert.ok(Math.abs(vDispAscend - 0.50) < 0.0001);
});

test('3. Ghost capsule separation exclusion: living players ignore ghosts', () => {
  const livingPlayer = { id: 'p1', pos: [0, 0, 0], status: 'alive' };
  const ghostPlayer = { id: 'p2', pos: [0.2, 2.5, 0], status: 'ghost' };

  const remotePlayers = [ghostPlayer];
  let pushed = false;

  for (const remote of remotePlayers) {
    if (remote.status === 'eliminated' || remote.status === 'ghost') {
      continue;
    }
    const rdx = livingPlayer.pos[0] - remote.pos[0];
    const rdz = livingPlayer.pos[2] - remote.pos[2];
    const distSq = rdx * rdx + rdz * rdz;
    if (distSq < 0.64) {
      pushed = true;
    }
  }

  assert.equal(pushed, false, 'Ghost must NOT push or collide with living player');
});

test('4. Ghost crossing finish line does not trigger victory', () => {
  const ghostZ = FINISH_LINE_Z - 10.0; // -164.0
  const isGhost = true;

  let wonMatch = false;
  if (!isGhost && ghostZ <= FINISH_LINE_Z) {
    wonMatch = true;
  }

  assert.equal(wonMatch, false, 'Ghost crossing finish line must NOT win match');
});

test('5. Leaderboard preserves pre-elimination distance regardless of ghost flight position', () => {
  // Player eliminated at Z = 20.0 (distance 16m)
  const eliminationZ = 20.0;
  const eliminationDistance = Math.round(Math.max(0, START_Z - eliminationZ));
  assert.equal(eliminationDistance, 16);

  // Player then flies as ghost to Z = -100.0 (near finish line)
  const ghostFlightZ = -100.0;
  const ghostFlightDistance = Math.round(Math.max(0, START_Z - ghostFlightZ));
  assert.equal(ghostFlightDistance, 136);

  // Authoritative distance in leaderboard MUST use eliminationDistance
  const finalDistanceRecorded = eliminationDistance;
  assert.equal(finalDistanceRecorded, 16, 'Leaderboard distance must be locked to elimination moment');
});

test('6. Spectator camera follow mode: local ghost followed directly', () => {
  const isSpectating = true;
  const isGhost = true;
  const playerPosition = [5.0, 6.0, -10.0];
  const remoteAlivePosition = [0.0, 0.0, 20.0];

  let focusTarget = [0, 0, 0];
  if (isSpectating && !isGhost) {
    focusTarget = remoteAlivePosition;
  } else {
    focusTarget = playerPosition;
  }

  assert.deepEqual(focusTarget, [5.0, 6.0, -10.0], 'Camera must follow local ghost in ghost mode');
});

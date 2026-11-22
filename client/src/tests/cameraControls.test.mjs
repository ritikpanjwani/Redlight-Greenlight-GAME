import test from 'node:test';
import assert from 'node:assert/strict';

// Reusable math constants & functions mirroring ThirdPersonCamera.tsx (68m breadth)
const ARENA_INTERIOR = {
  minX: -32.6,
  maxX: 32.6,
  minY: 0.35,
  maxY: 13.5,
  minZ: -167.5,
  maxZ: 41.5,
};

const OBSTACLE_BOXES = [
  { minX: -23.5, maxX: -16.5, minY: 0, maxY: 6.5, minZ: -166.2, maxZ: -159.8 },
  { minX: 16.5, maxX: 23.5, minY: 0, maxY: 6.5, minZ: -166.2, maxZ: -159.8 },
];

const TREE_CYLINDER = {
  x: 0.6,
  z: -166.6,
  radius: 2.8,
  maxY: 14.0,
};

function computeCameraObstacleDistance(target, dir, maxDistance) {
  let allowedDist = maxDistance;

  // 1. Ground Plane collision
  if (dir.y < -0.001) {
    const dGround = (ARENA_INTERIOR.minY - target.y) / dir.y;
    if (dGround > 0 && dGround < allowedDist) {
      allowedDist = Math.max(1.8, dGround - 0.15);
    }
  }

  // 2. Arena Boundary Wall collisions
  if (dir.x < -0.001) {
    const d = (ARENA_INTERIOR.minX - target.x) / dir.x;
    if (d > 0 && d < allowedDist) allowedDist = Math.max(1.8, d - 0.25);
  } else if (dir.x > 0.001) {
    const d = (ARENA_INTERIOR.maxX - target.x) / dir.x;
    if (d > 0 && d < allowedDist) allowedDist = Math.max(1.8, d - 0.25);
  }

  if (dir.z < -0.001) {
    const d = (ARENA_INTERIOR.minZ - target.z) / dir.z;
    if (d > 0 && d < allowedDist) allowedDist = Math.max(1.8, d - 0.25);
  } else if (dir.z > 0.001) {
    const d = (ARENA_INTERIOR.maxZ - target.z) / dir.z;
    if (d > 0 && d < allowedDist) allowedDist = Math.max(1.8, d - 0.25);
  }

  // 3. Obstacle Boxes (Cottages)
  for (const box of OBSTACLE_BOXES) {
    const invDx = dir.x !== 0 ? 1.0 / dir.x : 1e9;
    const invDy = dir.y !== 0 ? 1.0 / dir.y : 1e9;
    const invDz = dir.z !== 0 ? 1.0 / dir.z : 1e9;

    const t1x = (box.minX - target.x) * invDx;
    const t2x = (box.maxX - target.x) * invDx;
    const tminX = Math.min(t1x, t2x);
    const tmaxX = Math.max(t1x, t2x);

    const t1y = (box.minY - target.y) * invDy;
    const t2y = (box.maxY - target.y) * invDy;
    const tminY = Math.min(t1y, t2y);
    const tmaxY = Math.max(t1y, t2y);

    const t1z = (box.minZ - target.z) * invDz;
    const t2z = (box.maxZ - target.z) * invDz;
    const tminZ = Math.min(t1z, t2z);
    const tmaxZ = Math.max(t1z, t2z);

    const tEnter = Math.max(Math.max(tminX, tminY), tminZ);
    const tExit = Math.min(Math.min(tmaxX, tmaxY), tmaxZ);

    if (tExit >= tEnter && tExit > 0 && tEnter < allowedDist) {
      if (tEnter > 0) {
        allowedDist = Math.max(1.8, tEnter - 0.3);
      }
    }
  }

  // 4. Tree Cylinder collision
  const ox = target.x - TREE_CYLINDER.x;
  const oz = target.z - TREE_CYLINDER.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a > 0.0001) {
    const b = 2 * (ox * dir.x + oz * dir.z);
    const c = ox * ox + oz * oz - TREE_CYLINDER.radius * TREE_CYLINDER.radius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtDisc = Math.sqrt(disc);
      const t1 = (-b - sqrtDisc) / (2 * a);
      if (t1 > 0 && t1 < allowedDist) {
        const hitY = target.y + dir.y * t1;
        if (hitY >= 0 && hitY <= TREE_CYLINDER.maxY) {
          allowedDist = Math.max(1.8, t1 - 0.3);
        }
      }
    }
  }

  return allowedDist;
}

test('1. Mouse sensitivity scaling and delta conversion', () => {
  const baseSens = 0.0022;
  const mouseSensitivity = 1.5;
  const deltaX = 100;
  const deltaY = 50;

  const sens = baseSens * mouseSensitivity;
  const yawChange = deltaX * sens;
  const pitchChange = deltaY * sens;

  assert.equal(sens, 0.0033);
  assert.equal(yawChange, 0.33);
  assert.equal(pitchChange, 0.165);
});

test('2. Pitch clamping strictly preserves vertical limits (-0.22 to 1.15 rad)', () => {
  const clamp = (val, min, max) => Math.min(Math.max(val, min), max);

  const extremeHigh = 2.5; // looking straight into the sky
  const extremeLow = -1.5; // dipping under the floor

  const clampedHigh = clamp(extremeHigh, -0.22, 1.15);
  const clampedLow = clamp(extremeLow, -0.22, 1.15);

  assert.equal(clampedHigh, 1.15);
  assert.equal(clampedLow, -0.22);
});

test('3. Shortest-arc yaw interpolation wraps seamlessly around 2*PI', () => {
  const targetYaw = 0.1;
  const currentYaw = Math.PI * 2 - 0.1; // ~6.18 rad (just across boundary)

  let diff = targetYaw - currentYaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  // The direct distance should be +0.2 rad, NOT -6.08 rad!
  assert.ok(Math.abs(diff - 0.2) < 0.0001);
});

test('4. Invert Y option reverses pitch direction', () => {
  const deltaY = 40;
  const sens = 0.0022;

  const normalPitchDelta = deltaY * sens;
  const invertedPitchDelta = -deltaY * sens;

  assert.ok(Math.abs(normalPitchDelta - 0.088) < 1e-6);
  assert.ok(Math.abs(invertedPitchDelta - (-0.088)) < 1e-6);
  assert.ok(Math.abs(normalPitchDelta + invertedPitchDelta) < 1e-6);
});

test('5. Scroll wheel zoom clamps distance between 2.0m and 8.5m', () => {
  const clamp = (val, min, max) => Math.min(Math.max(val, min), max);

  let currentDist = 4.6;
  // Zoom out heavily
  for (let i = 0; i < 20; i++) {
    currentDist = clamp(currentDist + 0.4, 2.0, 8.5);
  }
  assert.equal(currentDist, 8.5);

  // Zoom in heavily
  for (let i = 0; i < 30; i++) {
    currentDist = clamp(currentDist - 0.4, 2.0, 8.5);
  }
  assert.equal(currentDist, 2.0);
});

test('6. Open running track is completely unobstructed for camera at preferred distance', () => {
  // Test positions along running track
  const testPoints = [
    { x: 0, y: 1.35, z: 30 },
    { x: 0, y: 1.35, z: 0 },
    { x: 0, y: 1.35, z: -30 },
    { x: 0, y: 1.35, z: -60 },
    { x: 0, y: 1.35, z: -85 },
    { x: 0, y: 1.35, z: -140 },
  ];

  // Looking forward (-Z), camera is at +Z
  const dir = { x: 0, y: 0.2, z: 0.98 }; // Normalized direction from player to camera
  const preferredDist = 4.6;

  for (const pt of testPoints) {
    const allowed = computeCameraObstacleDistance(pt, dir, preferredDist);
    assert.equal(allowed, preferredDist, `Position (${pt.x}, ${pt.z}) should not be obstructed`);
  }
});

test('7. Camera ray collision against South boundary wall smoothly limits distance', () => {
  // Player standing close to South wall (Z = 39.5, wall is at 41.5)
  const playerTarget = { x: 0, y: 1.35, z: 39.5 };
  const dir = { x: 0, y: 0, z: 1.0 }; // camera directly behind player towards South wall
  const preferredDist = 4.6;

  const allowed = computeCameraObstacleDistance(playerTarget, dir, preferredDist);
  // Distance to wall is (41.5 - 39.5) = 2.0m; with 0.25 margin, allowed is 1.8m min
  assert.ok(allowed < preferredDist, 'Allowed distance must be constricted near wall');
  assert.ok(allowed >= 1.8, 'Allowed distance should not drop below min camera limit');
});

test('8. Camera ray collision against West/East side walls limits distance', () => {
  // Player standing close to East wall (X = 31.5, wall interior at 32.6)
  const playerTarget = { x: 31.5, y: 1.35, z: 0 };
  const dir = { x: 1.0, y: 0, z: 0 }; // camera looking from East wall toward player
  const preferredDist = 4.6;

  const allowed = computeCameraObstacleDistance(playerTarget, dir, preferredDist);
  assert.ok(allowed < preferredDist, 'Allowed distance must be constricted near East wall');
  assert.ok(allowed <= 1.85);
});

test('9. World movement vectors W/S/A/D relative to camera yaw', () => {
  // When yaw = 0 (looking North -Z):
  // Forward: -sin(0)=0, -cos(0)=-1 (moves -Z)
  // Right: cos(0)=1, -sin(0)=0 (moves +X)
  const yaw0 = 0;
  const fwdX0 = -Math.sin(yaw0);
  const fwdZ0 = -Math.cos(yaw0);
  const rgtX0 = Math.cos(yaw0);
  const rgtZ0 = -Math.sin(yaw0);

  assert.equal(Math.abs(Math.round(fwdX0)), 0);
  assert.equal(Math.round(fwdZ0), -1);
  assert.equal(Math.round(rgtX0), 1);
  assert.equal(Math.abs(Math.round(rgtZ0)), 0);

  // When yaw = PI/2 (looking West -X):
  // Forward: -sin(PI/2)=-1, -cos(PI/2)=0 (moves -X)
  const yaw90 = Math.PI / 2;
  const fwdX90 = -Math.sin(yaw90);
  const fwdZ90 = -Math.cos(yaw90);
  assert.equal(Math.round(fwdX90), -1);
  assert.equal(Math.abs(Math.round(fwdZ90)), 0);
});

test('10. Desktop Touchpad: double-click-and-hold interaction state machine', () => {
  // Simulating pointer-event state machine from ThirdPersonCamera.tsx
  let isRotating = false;
  let isPrimed = false;
  let lastClickTime = 0;

  const onPointerDown = (button, now, isUIElement = false, detail = 1) => {
    if (isUIElement) return;
    if (button === 2) {
      isRotating = true;
      isPrimed = false;
      return;
    }
    if (button === 0) {
      const diff = now - lastClickTime;
      const isSecondClick =
        isPrimed ||
        (lastClickTime > 0 && diff > 0 && diff < 650) ||
        detail >= 2;

      if (isSecondClick) {
        isRotating = true;
        isPrimed = false;
        lastClickTime = 0;
      } else {
        isPrimed = true;
        lastClickTime = now;
      }
    }
  };

  const onPointerUp = () => {
    if (isRotating) {
      isRotating = false;
      isPrimed = false;
    }
  };

  // 1. Initial State: Normal cursor mode
  assert.equal(isRotating, false, 'Initial state: cursor freely movable, not rotating');

  // 2. First Click at t = 1000ms: Primes camera interaction without locking
  onPointerDown(0, 1000);
  assert.equal(isRotating, false, 'First click primes without rotating');
  assert.equal(isPrimed, true, 'Prime state is active');

  // Release first click at t = 1050ms (keeps isPrimed true until second click or timeout)
  onPointerUp();
  assert.equal(isRotating, false);
  assert.equal(isPrimed, true, 'Releasing first click preserves primed state for second click');

  // 3. Second Click held at t = 1250ms (diff = 250ms <= 650ms)
  onPointerDown(0, 1250);
  assert.equal(isRotating, true, 'Second click within 650ms held activates camera rotation');
  assert.equal(isPrimed, false);

  // 4. Release Second Click hold at t = 1800ms
  onPointerUp();
  assert.equal(isRotating, false, 'Releasing hold immediately stops camera rotation');
  assert.equal(isPrimed, false);

  // 5. Fast touchpad tap-and-drag (diff = 25ms, which previously failed with diff > 40)
  onPointerDown(0, 2000); // tap 1
  onPointerUp();
  onPointerDown(0, 2025); // tap 2 (25ms later)
  assert.equal(isRotating, true, 'Fast touchpad tap-to-click immediately activates rotation without requiring a 3rd click');
  onPointerUp();
  assert.equal(isRotating, false);

  // 6. Slow separated clicks (diff = 800ms > 650ms) resets to prime
  isPrimed = false;
  lastClickTime = 0;
  onPointerDown(0, 3000);
  onPointerUp();
  // Simulate prime timeout expiring after 650ms
  isPrimed = false;
  onPointerDown(0, 3800); // 800ms later
  assert.equal(isRotating, false, 'Clicks separated by > 650ms do not trigger rotation on slow second click');
  onPointerUp();

  // 7. Right-click drag immediately activates rotation
  onPointerDown(2, 4000);
  assert.equal(isRotating, true, 'Right click enables immediate drag rotation');
  onPointerUp();
  assert.equal(isRotating, false);

  // 8. Clicking UI button is ignored
  onPointerDown(0, 5000, true);
  assert.equal(isRotating, false, 'Clicking UI buttons must never trigger camera rotation');
});


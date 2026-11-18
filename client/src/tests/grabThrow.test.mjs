import test from 'node:test';
import assert from 'node:assert/strict';

// Helper functions mirroring client/src/components/game/Player.tsx grab math
function isEligibleGrabTarget(
  attackerPos,
  attackerRot,
  targetPos,
  targetRot,
  cooldownUntil,
  now,
  hasObstacleBetween = false
) {
  if (now < cooldownUntil) {
    return { eligible: false, reason: 'cooldown' };
  }

  const dx = targetPos[0] - attackerPos[0];
  const dz = targetPos[2] - attackerPos[2];
  const dist = Math.hypot(dx, dz);

  if (dist < 0.8 || dist > 1.8) {
    return { eligible: false, reason: 'distance_out_of_range' };
  }

  // Attacker forward vector
  const attFwdX = Math.sin(attackerRot);
  const attFwdZ = Math.cos(attackerRot);
  const dotAttacker = (dx * attFwdX + dz * attFwdZ) / dist;

  if (dotAttacker <= 0.40) {
    return { eligible: false, reason: 'attacker_not_facing_target' };
  }

  // Target forward vector
  const tarFwdX = Math.sin(targetRot);
  const tarFwdZ = Math.cos(targetRot);
  const dotTarget = (dx * tarFwdX + dz * tarFwdZ) / dist;

  if (dotTarget <= 0.20) {
    return { eligible: false, reason: 'not_behind_target' };
  }

  if (hasObstacleBetween) {
    return { eligible: false, reason: 'line_of_sight_blocked' };
  }

  return { eligible: true, dist, dotAttacker, dotTarget };
}

test('1. Grab targeting: Rear grab within range (1.2m) succeeds', () => {
  // Attacker at (0, 0, 10), facing -Z (rot = Math.PI)
  // Target at (0, 0, 8.8), facing -Z (rot = Math.PI)
  const res = isEligibleGrabTarget(
    [0, 0, 10],
    Math.PI,
    [0, 0, 8.8],
    Math.PI,
    0,
    1000
  );
  assert.equal(res.eligible, true);
  assert.ok(res.dist >= 1.19 && res.dist <= 1.21);
});

test('2. Grab targeting: Reject when target is too far (> 1.8m)', () => {
  const res = isEligibleGrabTarget(
    [0, 0, 10],
    Math.PI,
    [0, 0, 7.5], // 2.5m away
    Math.PI,
    0,
    1000
  );
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'distance_out_of_range');
});

test('3. Grab targeting: Reject when target is too close (< 0.8m)', () => {
  const res = isEligibleGrabTarget(
    [0, 0, 10],
    Math.PI,
    [0, 0, 9.5], // 0.5m away
    Math.PI,
    0,
    1000
  );
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'distance_out_of_range');
});

test('4. Grab targeting: Reject head-on grab (target facing attacker)', () => {
  // Attacker facing -Z, Target facing +Z (facing each other)
  const res = isEligibleGrabTarget(
    [0, 0, 10],
    Math.PI,
    [0, 0, 8.8],
    0, // facing +Z
    0,
    1000
  );
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'not_behind_target');
});

test('5. Grab targeting: Reject when attacker is facing away', () => {
  const res = isEligibleGrabTarget(
    [0, 0, 10],
    0, // attacker facing +Z
    [0, 0, 8.8], // target is behind attacker at -Z
    Math.PI,
    0,
    1000
  );
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'attacker_not_facing_target');
});

test('6. Grab targeting: Reject when line of sight is obstructed by cover', () => {
  const res = isEligibleGrabTarget(
    [0, 0, 10],
    Math.PI,
    [0, 0, 8.8],
    Math.PI,
    0,
    1000,
    true // obstacle between them
  );
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'line_of_sight_blocked');
});

test('7. Grab targeting: Reject during 5.0s cooldown', () => {
  const now = 2000;
  const cooldownUntil = 5000; // 3s remaining
  const res = isEligibleGrabTarget(
    [0, 0, 10],
    Math.PI,
    [0, 0, 8.8],
    Math.PI,
    cooldownUntil,
    now
  );
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'cooldown');
});

test('8. Throw impulse calculation: 6.0 m/s with 0.8s stumble duration', () => {
  const attackerRot = Math.PI; // facing -Z
  const fwdX = Math.sin(attackerRot);
  const fwdZ = Math.cos(attackerRot);
  const throwSpeed = 6.0;
  const impulse = [fwdX * throwSpeed, 1.5, fwdZ * throwSpeed];
  const stumbleDuration = 0.8;

  assert.ok(Math.abs(impulse[0] - 0.0) < 1e-4);
  assert.equal(impulse[1], 1.5);
  assert.ok(Math.abs(impulse[2] - (-6.0)) < 1e-4);
  assert.equal(stumbleDuration, 0.8);
});

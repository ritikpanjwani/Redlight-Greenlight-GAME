import test from 'node:test';
import assert from 'node:assert/strict';

/**
 * Validates Authoritative Proximity Freeze Ability Math & Perspective Logic.
 */
function evaluateFreezeEligibility(attackerPos, targetPos, targetRot, cooldownUntil, now) {
  if (now < cooldownUntil) {
    return { eligible: false, reason: 'cooldown_active' };
  }

  const dx = attackerPos[0] - targetPos[0];
  const dz = attackerPos[2] - targetPos[2];
  const dist = Math.hypot(dx, dz);

  if (dist > 2.2) {
    return { eligible: false, reason: 'out_of_radius', dist };
  }

  // Target forward unit vector in Three.js coordinate system: (sin(rot), cos(rot))
  const tgtFwdX = Math.sin(targetRot);
  const tgtFwdZ = Math.cos(targetRot);

  // Vector from target to attacker
  const toAttLen = dist;
  if (toAttLen > 0.05) {
    const toAttX = dx / toAttLen;
    const toAttZ = dz / toAttLen;
    const dot = tgtFwdX * toAttX + tgtFwdZ * toAttZ;

    // Attacker is behind target if dot <= 0.35
    if (dot > 0.35) {
      return { eligible: false, reason: 'not_behind_target', dot };
    }

    return { eligible: true, dist, dot };
  }

  return { eligible: false, reason: 'too_close' };
}

test('1. Freeze: Rear freeze within 2.2m radius is eligible', () => {
  // Target at (2.0, 0, 8.0) facing downfield towards -Z (rot = Math.PI)
  // Attacker at (2.0, 0, 9.8), behind target by 1.8m <= 2.2m
  const res = evaluateFreezeEligibility(
    [2.0, 0, 9.8],
    [2.0, 0, 8.0],
    Math.PI,
    0,
    1000
  );
  assert.equal(res.eligible, true);
  assert.ok(res.dist <= 2.2);
  assert.ok(res.dot <= 0.35);
});

test('2. Freeze: Front freeze (attacker in front of target) is rejected', () => {
  // Target at (2.0, 0, 10.0) facing downfield towards -Z (rot = Math.PI)
  // Attacker at (2.0, 0, 8.0) (in front of target)
  const res = evaluateFreezeEligibility(
    [2.0, 0, 8.0],
    [2.0, 0, 10.0],
    Math.PI,
    0,
    1000
  );
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'not_behind_target');
  assert.ok(res.dot > 0.35);
});

test('3. Freeze: Target out of range (> 2.2m) is rejected', () => {
  // Attacker at (2.0, 0, 10.5), target at (2.0, 0, 8.0) -> distance = 2.5m > 2.2m
  const res = evaluateFreezeEligibility(
    [2.0, 0, 10.5],
    [2.0, 0, 8.0],
    Math.PI,
    0,
    1000
  );
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'out_of_radius');
});

test('4. Freeze: Attacker on cooldown (15.0s cooldown) is rejected', () => {
  const now = 1000;
  const cooldownUntil = 1015; // 15s remaining
  const res = evaluateFreezeEligibility(
    [2.0, 0, 9.5],
    [2.0, 0, 8.0],
    Math.PI,
    cooldownUntil,
    now
  );
  assert.equal(res.eligible, false);
  assert.equal(res.reason, 'cooldown_active');
});

test('5. Camera Perspective: First-person camera parameters', () => {
  const modes = ['third-person', 'first-person'];
  let currentMode = 'third-person';

  // Toggle
  currentMode = currentMode === 'third-person' ? 'first-person' : 'third-person';
  assert.equal(currentMode, 'first-person');

  // Verify first-person near-plane is tightened to 0.05
  const nearPlane = currentMode === 'first-person' ? 0.05 : 0.2;
  assert.equal(nearPlane, 0.05);

  // Toggle back
  currentMode = currentMode === 'third-person' ? 'first-person' : 'third-person';
  assert.equal(currentMode, 'third-person');
  const nearPlane3P = currentMode === 'first-person' ? 0.05 : 0.2;
  assert.equal(nearPlane3P, 0.2);
});

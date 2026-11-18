import test from 'node:test';
import assert from 'node:assert/strict';

import {
  STATIC_OBSTACLES,
  ENVIRONMENTAL_OBSTACLES,
  resolveObstacleCollision,
  intersectSegmentAABB,
  intersectSegmentCylinder,
  isGroundPointInObstacleShadow,
  evaluatePlayerVisibility,
} from '../game-logic/coverSystem.ts';

test('1. Environmental cover obstacles layout configuration', () => {
  assert.equal(ENVIRONMENTAL_OBSTACLES.length, 15, 'Exactly 15 tactical obstacles defined');
  assert.equal(STATIC_OBSTACLES.length, 15, 'Static AABBs match obstacle definitions');

  for (const box of STATIC_OBSTACLES) {
    assert.ok(box.width > 0, `Box ${box.id} must have positive width`);
    assert.ok(box.height > 0, `Box ${box.id} must have positive height`);
    assert.ok(box.depth > 0, `Box ${box.id} must have positive depth`);
    assert.equal(box.yMin, 0.0, `Box ${box.id} rests on ground y=0`);
    assert.ok(box.zMin >= -104.0 && box.zMax <= 36.0, `Box ${box.id} must be within arena track`);
  }
});

test('2. Physical collision pushes player capsule out of obstacle boundaries', () => {
  const box = STATIC_OBSTACLES.find((b) => b.id === 'wall_defensive_2');
  assert.ok(box, 'wall_defensive_2 exists');

  // Attempt to place player inside the wall
  const insideX = box.centerX;
  const insideZ = box.centerZ;
  const resolved = resolveObstacleCollision(insideX, insideZ, 0.45);

  assert.equal(resolved.collided, true, 'Must detect collision');
  // Resolved position must be outside or on the boundary
  const insideAfter =
    resolved.x > box.xMin + 0.01 &&
    resolved.x < box.xMax - 0.01 &&
    resolved.z > box.zMin + 0.01 &&
    resolved.z < box.zMax - 0.01;
  assert.equal(insideAfter, false, 'Player must be pushed outside box boundary');
});

test('3. Ray segment vs AABB intersection test', () => {
  const box = STATIC_OBSTACLES.find((b) => b.id === 'wall_defensive_2');
  assert.ok(box);

  // Ray passing straight through the box center from doll eye (0, 4, -114) to (5.5, 1.0, -85.0)
  const hit = intersectSegmentAABB([0, 4, -114], [box.centerX, 1.0, box.centerZ + 5.0], box);
  assert.equal(hit, true, 'Ray passing through box center must intersect');

  // Ray passing far away in open corridor at X=2.5
  const miss = intersectSegmentAABB([0, 4, -114], [2.5, 1.0, 0.0], box);
  assert.equal(miss, false, 'Ray in open corridor must not intersect box');
});

test('4. Exact analytical shadow footprint containment test', () => {
  const wall = STATIC_OBSTACLES.find((b) => b.id === 'wall_defensive_2');
  assert.ok(wall);

  // Directly under wall
  assert.equal(isGroundPointInObstacleShadow(wall.centerX, wall.centerZ, wall), true);

  // Far west outside wall's cast shadow
  assert.equal(isGroundPointInObstacleShadow(-15.0, wall.centerZ, wall), false);
});

test('5. Complete visibility classification: Open corridor is DIRECTLY_VISIBLE', () => {
  const vis = evaluatePlayerVisibility([2.5, 0.0, 0.0], [], true);
  assert.equal(vis.visibility, 'DIRECTLY_VISIBLE');
  assert.equal(vis.isBodyOccluded, false);
});

test('6. Complete visibility classification: Tucked behind wall is FULLY_CONCEALED', () => {
  const wall = STATIC_OBSTACLES.find((b) => b.id === 'wall_defensive_2');
  assert.ok(wall);
  const pos = [wall.centerX, 0.0, wall.zMax + 0.5];
  const vis = evaluatePlayerVisibility(pos, [], true);
  assert.equal(vis.visibility, 'FULLY_CONCEALED');
  assert.equal(vis.isBodyOccluded, true);
  assert.equal(vis.isShadowVisible, false);
});

test('7. Complete visibility classification: Behind wall with shadow exposed is SHADOW_EXPOSED', () => {
  const pos = [4.0, 0.0, -90.0];
  const vis = evaluatePlayerVisibility(pos, [], true);
  assert.equal(vis.visibility, 'SHADOW_EXPOSED');
  assert.equal(vis.isBodyOccluded, true);
  assert.equal(vis.isShadowVisible, true);
});

test('8. Complete visibility classification: Player-on-player occlusion', () => {
  const leaderPos = [2.5, 0.0, -10.0];
  const followerPos = [2.5, 0.0, -8.0];
  const otherPlayers = [{ id: 'leader', pos: leaderPos }];

  const vis = evaluatePlayerVisibility(followerPos, otherPlayers, true);
  assert.equal(vis.isBodyOccluded, true);
  assert.equal(vis.isPlayerOccluded, true);
});

test('9. Complete visibility classification: Doll looking away is FULLY_CONCEALED', () => {
  const openPos = [2.5, 0.0, 10.0];
  const vis = evaluatePlayerVisibility(openPos, [], false);
  assert.equal(vis.visibility, 'FULLY_CONCEALED');
});

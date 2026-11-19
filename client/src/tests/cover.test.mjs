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

test('1. Arena obstacles removed: zero obstacles and empty static layout', () => {
  assert.equal(ENVIRONMENTAL_OBSTACLES.length, 0, 'Zero tactical obstacles defined in arena');
  assert.equal(STATIC_OBSTACLES.length, 0, 'Static AABBs list is empty');
});

test('2. Unobstructed physical movement: zero collisions across entire running track', () => {
  // Test multiple key checkpoints along running path from start line to finish line
  const checkpoints = [
    [0.0, 36.0],   // Starting line
    [-6.0, 20.0],  // Former crate cluster 1
    [7.5, -8.0],   // Former container cluster 2
    [0.0, -34.0],  // Former midfield cluster 3
    [-6.0, -64.0], // Former playground cluster 4
    [5.5, -91.0],  // Former defensive wall cluster 5
    [0.0, -154.0], // Finish line
  ];

  for (const [x, z] of checkpoints) {
    const resolved = resolveObstacleCollision(x, z, 0.45);
    assert.equal(resolved.collided, false, `Must have zero collisions at (${x}, ${z})`);
    assert.equal(resolved.x, x, `X must remain unblocked at (${x}, ${z})`);
    assert.equal(resolved.z, z, `Z must remain unblocked at (${x}, ${z})`);
  }
});

test('3. Ray segment vs AABB intersection math verification', () => {
  // Analytical test with a mock bounding box
  const mockBox = {
    id: 'mock_test_box',
    type: 'box',
    xMin: 4.0,
    xMax: 6.0,
    yMin: 0.0,
    yMax: 2.0,
    zMin: -92.0,
    zMax: -90.0,
    centerX: 5.0,
    centerY: 1.0,
    centerZ: -91.0,
    width: 2.0,
    height: 2.0,
    depth: 2.0,
  };

  // Ray passing straight through the box center from doll eye (0, 4, -114) to (5.0, 1.0, -85.0)
  const hit = intersectSegmentAABB([0, 4, -114], [5.0, 1.0, -85.0], mockBox);
  assert.equal(hit, true, 'Ray passing through box center must intersect');

  // Ray passing far away in open corridor at X=2.5
  const miss = intersectSegmentAABB([0, 4, -114], [2.5, 1.0, 0.0], mockBox);
  assert.equal(miss, false, 'Ray in open corridor must not intersect box');
});

test('4. Exact analytical shadow footprint containment test', () => {
  const mockWall = {
    id: 'mock_wall',
    type: 'wall',
    xMin: 3.5,
    xMax: 7.5,
    yMin: 0.0,
    yMax: 2.2,
    zMin: -91.4,
    zMax: -90.6,
    centerX: 5.5,
    centerY: 1.1,
    centerZ: -91.0,
    width: 4.0,
    height: 2.2,
    depth: 0.8,
  };

  // Directly under mock wall
  assert.equal(isGroundPointInObstacleShadow(mockWall.centerX, mockWall.centerZ, mockWall), true);

  // Far west outside mock wall's cast shadow
  assert.equal(isGroundPointInObstacleShadow(-15.0, mockWall.centerZ, mockWall), false);
});

test('5. Entire arena running track is DIRECTLY_VISIBLE to doll', () => {
  // Test starting line, midfield, and final stretch
  const positions = [
    [0.0, 0.0, 36.0],
    [-5.0, 0.0, 0.0],
    [5.0, 0.0, -50.0],
    [0.0, 0.0, -90.0],
  ];

  for (const pos of positions) {
    const vis = evaluatePlayerVisibility(pos, [], true);
    assert.equal(vis.visibility, 'DIRECTLY_VISIBLE', `Player at Z=${pos[2]} must be directly visible`);
    assert.equal(vis.isBodyOccluded, false, 'No obstacle occludes the body');
  }
});

test('6. Complete visibility classification: Player-on-player occlusion', () => {
  const leaderPos = [2.5, 0.0, -10.0];
  const followerPos = [2.5, 0.0, -8.0];
  const otherPlayers = [{ id: 'leader', pos: leaderPos }];

  const vis = evaluatePlayerVisibility(followerPos, otherPlayers, true);
  assert.equal(vis.isBodyOccluded, true);
  assert.equal(vis.isPlayerOccluded, true);
});

test('7. Complete visibility classification: Doll looking away is FULLY_CONCEALED', () => {
  const openPos = [2.5, 0.0, 10.0];
  const vis = evaluatePlayerVisibility(openPos, [], false);
  assert.equal(vis.visibility, 'FULLY_CONCEALED');
});

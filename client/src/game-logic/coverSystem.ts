/**
 * Environmental Cover & Shadow Visibility System (Client-Side Mirror)
 * Provides authoritative-matching visibility calculations and physical collision boundaries.
 */

export type VisibilityState =
  | 'DIRECTLY_VISIBLE'
  | 'PLAYER_OCCLUDED'
  | 'BEHIND_ENVIRONMENTAL_COVER'
  | 'SHADOW_EXPOSED'
  | 'FULLY_CONCEALED'
  | 'EXPOSED';

export interface ObstacleData {
  id: string;
  type: 'crate' | 'barrier' | 'container' | 'playground' | 'wall';
  pos: [number, number, number];
  size: [number, number, number];
  color?: string;
}

export interface ObstacleAABB {
  id: string;
  type: string;
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  zMin: number;
  zMax: number;
  centerX: number;
  centerY: number;
  centerZ: number;
  width: number;
  height: number;
  depth: number;
}

export interface VisibilityResult {
  visibility: VisibilityState;
  isBodyOccluded: boolean;
  isShadowVisible: boolean;
  isPlayerOccluded: boolean;
  occludingObstacleId?: string;
  occludingPlayerId?: string;
  shadowExposedReason?: string;
}

// Doll Eye Position in World Space
export const DOLL_EYE_POSITION: [number, number, number] = [0.0, 4.0, -114.0];
export const DOLL_MAX_VIEW_DISTANCE = 220.0;
export const DOLL_FOV_DEGREES = 150.0;

// Sunlight Projection ratios matching LightingAndSky position [60, 45, 30]
export const SHADOW_PROJ_X = 60.0 / 45.0; // 1.33333
export const SHADOW_PROJ_Z = 30.0 / 45.0; // 0.66667

// 15 Strategic Tactical Covers along 140m Course
export const ENVIRONMENTAL_OBSTACLES: ObstacleData[] = [
  // Cluster 1: Z in [10, 22] (Near start line Z=36)
  { id: 'crate_stack_1', type: 'crate', pos: [-6.0, 0.9, 20.0], size: [1.8, 1.8, 1.8] },
  { id: 'barrier_low_1', type: 'barrier', pos: [5.0, 0.7, 16.0], size: [3.2, 1.4, 0.7] },
  { id: 'crate_pair_1', type: 'crate', pos: [-1.0, 0.8, 11.0], size: [2.2, 1.6, 2.0] },
  // Cluster 2: Z in [-18, -6] (~45m downfield)
  { id: 'container_large_1', type: 'container', pos: [7.5, 1.25, -8.0], size: [2.6, 2.5, 4.2] },
  { id: 'barrier_med_1', type: 'barrier', pos: [-7.0, 0.9, -12.0], size: [3.4, 1.8, 0.8] },
  { id: 'playground_block_1', type: 'playground', pos: [0.0, 1.0, -17.0], size: [2.8, 2.0, 2.0] },
  // Cluster 3: Z in [-45, -30] (Midfield ~70m downfield)
  { id: 'wall_defensive_1', type: 'wall', pos: [-8.0, 1.1, -34.0], size: [4.2, 2.2, 0.8] },
  { id: 'crate_stack_2', type: 'crate', pos: [6.5, 1.0, -32.0], size: [2.4, 2.0, 2.4] },
  { id: 'barrier_low_2', type: 'barrier', pos: [-1.5, 0.7, -42.0], size: [3.2, 1.4, 0.7] },
  // Cluster 4: Z in [-76, -62] (~100m downfield)
  { id: 'playground_structure_1', type: 'playground', pos: [-6.0, 1.1, -64.0], size: [3.8, 2.2, 1.4] },
  { id: 'container_large_2', type: 'container', pos: [8.0, 1.25, -68.0], size: [2.6, 2.5, 4.2] },
  { id: 'crate_pair_2', type: 'crate', pos: [-0.5, 0.85, -74.0], size: [2.2, 1.7, 2.2] },
  // Cluster 5: Z in [-98, -84] (Final stretch before finish line Z=-104)
  { id: 'barrier_low_3', type: 'barrier', pos: [-6.5, 0.7, -86.0], size: [3.2, 1.4, 0.7] },
  { id: 'wall_defensive_2', type: 'wall', pos: [5.5, 1.1, -91.0], size: [4.0, 2.2, 0.8] },
  { id: 'crate_stack_3', type: 'crate', pos: [-1.0, 0.8, -97.0], size: [2.4, 1.6, 2.2] },
];

export const STATIC_OBSTACLES: ObstacleAABB[] = ENVIRONMENTAL_OBSTACLES.map((item) => {
  const [px, py, pz] = item.pos;
  const [sx, sy, sz] = item.size;
  return {
    id: item.id,
    type: item.type,
    xMin: px - sx * 0.5,
    xMax: px + sx * 0.5,
    yMin: 0.0,
    yMax: sy,
    zMin: pz - sz * 0.5,
    zMax: pz + sz * 0.5,
    centerX: px,
    centerY: py,
    centerZ: pz,
    width: sx,
    height: sy,
    depth: sz,
  };
});

/**
 * Circle vs AABB collision resolution in XZ plane.
 * Prevents player capsule from penetrating obstacle boundaries.
 */
export function resolveObstacleCollision(
  px: number,
  pz: number,
  radius: number = 0.45
): { x: number; z: number; collided: boolean } {
  let newX = px;
  let newZ = pz;
  let collided = false;

  for (const box of STATIC_OBSTACLES) {
    // Broad phase check
    if (
      newX + radius < box.xMin ||
      newX - radius > box.xMax ||
      newZ + radius < box.zMin ||
      newZ - radius > box.zMax
    ) {
      continue;
    }

    // Closest point on AABB to circle center
    const closestX = Math.max(box.xMin, Math.min(newX, box.xMax));
    const closestZ = Math.max(box.zMin, Math.min(newZ, box.zMax));

    const dx = newX - closestX;
    const dz = newZ - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      collided = true;
      const dist = Math.sqrt(distSq);
      if (dist > 1e-5) {
        const overlap = radius - dist;
        newX += (dx / dist) * overlap;
        newZ += (dz / dist) * overlap;
      } else {
        // Deep penetration inside box center: push out along shortest axis
        const penLeft = Math.abs(newX - box.xMin);
        const penRight = Math.abs(box.xMax - newX);
        const penBack = Math.abs(newZ - box.zMin);
        const penFront = Math.abs(box.zMax - newZ);
        const minPen = Math.min(penLeft, penRight, penBack, penFront);

        if (minPen === penLeft) newX = box.xMin - radius;
        else if (minPen === penRight) newX = box.xMax + radius;
        else if (minPen === penBack) newZ = box.zMin - radius;
        else newZ = box.zMax + radius;
      }
    }
  }

  return { x: newX, z: newZ, collided };
}

/**
 * Line segment [p0, p1] vs AABB slab intersection test.
 */
export function intersectSegmentAABB(
  p0: [number, number, number],
  p1: [number, number, number],
  box: ObstacleAABB
): boolean {
  const [x0, y0, z0] = p0;
  const [x1, y1, z1] = p1;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dz = z1 - z0;

  let tMin = 0.0;
  let tMax = 1.0;

  // X slab
  if (Math.abs(dx) < 1e-9) {
    if (x0 < box.xMin || x0 > box.xMax) return false;
  } else {
    const invD = 1.0 / dx;
    let t1 = (box.xMin - x0) * invD;
    let t2 = (box.xMax - x0) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  // Y slab
  if (Math.abs(dy) < 1e-9) {
    if (y0 < box.yMin || y0 > box.yMax) return false;
  } else {
    const invD = 1.0 / dy;
    let t1 = (box.yMin - y0) * invD;
    let t2 = (box.yMax - y0) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  // Z slab
  if (Math.abs(dz) < 1e-9) {
    if (z0 < box.zMin || z0 > box.zMax) return false;
  } else {
    const invD = 1.0 / dz;
    let t1 = (box.zMin - z0) * invD;
    let t2 = (box.zMax - z0) * invD;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMin <= tMax && tMax >= 0.0 && tMin <= 1.0;
}

/**
 * Line segment [p0, p1] vs player vertical cylinder test.
 */
export function intersectSegmentCylinder(
  p0: [number, number, number],
  p1: [number, number, number],
  cylPos: [number, number, number],
  radius: number = 0.40,
  height: number = 1.80
): boolean {
  const [cx, cy, cz] = cylPos;
  const [x0, y0, z0] = p0;
  const [x1, y1, z1] = p1;

  const minZ = Math.min(z0, z1);
  const maxZ = Math.max(z0, z1);
  if (cz < minZ - radius || cz > maxZ + radius) return false;

  const dx = x1 - x0;
  const dz = z1 - z0;
  const segLenSq = dx * dx + dz * dz;
  if (segLenSq < 1e-6) {
    const distToCenter = Math.hypot(x0 - cx, z0 - cz);
    return distToCenter <= radius && y0 >= 0.0 && y0 <= height;
  }

  const t = ((cx - x0) * dx + (cz - z0) * dz) / segLenSq;
  if (t < 0.0 || t > 1.0) return false;

  const closestX = x0 + t * dx;
  const closestZ = z0 + t * dz;
  const distSq = (closestX - cx) ** 2 + (closestZ - cz) ** 2;
  if (distSq > radius * radius) return false;

  const yAtT = y0 + t * (y1 - y0);
  return yAtT >= 0.0 && yAtT <= cy + height;
}

/**
 * Exact analytical point-in-extruded-shadow-polyhedron test on ground plane y = 0.
 */
export function isGroundPointInObstacleShadow(
  sx: number,
  sz: number,
  box: ObstacleAABB
): boolean {
  const k = SHADOW_PROJ_X / SHADOW_PROJ_Z;
  const zbMin = Math.max(box.zMin, sz);
  const zbMax = Math.min(box.zMax, sz + box.yMax * SHADOW_PROJ_Z);
  if (zbMin > zbMax) return false;
  const xbMin = sx + k * (zbMin - sz);
  const xbMax = sx + k * (zbMax - sz);
  return xbMin <= box.xMax && xbMax >= box.xMin;
}

/**
 * Evaluates visibility state of player with respect to doll and obstacles/players.
 */
export function evaluatePlayerVisibility(
  playerPos: [number, number, number],
  otherAlivePlayers: Array<{ id: string; pos: [number, number, number] }> = [],
  dollFacingPlayers: boolean = true
): VisibilityResult {
  const [px, py, pz] = playerPos;
  const [eyeX, , eyeZ] = DOLL_EYE_POSITION;

  if (!dollFacingPlayers) {
    return {
      visibility: 'FULLY_CONCEALED',
      isBodyOccluded: true,
      isShadowVisible: false,
      isPlayerOccluded: false,
    };
  }

  const relX = px - eyeX;
  const relZ = pz - eyeZ;
  const distToDoll = Math.hypot(relX, relZ);

  if (distToDoll > DOLL_MAX_VIEW_DISTANCE || pz <= eyeZ) {
    return {
      visibility: 'FULLY_CONCEALED',
      isBodyOccluded: true,
      isShadowVisible: false,
      isPlayerOccluded: false,
    };
  }

  const cosAngle = relZ / distToDoll;
  const minCos = Math.cos((DOLL_FOV_DEGREES * 0.5 * Math.PI) / 180);
  if (cosAngle < minCos) {
    return {
      visibility: 'FULLY_CONCEALED',
      isBodyOccluded: true,
      isShadowVisible: false,
      isPlayerOccluded: false,
    };
  }

  // 4 Body test points
  const bodyPoints: [number, number, number][] = [
    [px, py + 1.6, pz],        // Head
    [px, py + 0.9, pz],        // Chest
    [px - 0.28, py + 1.25, pz], // Left shoulder
    [px + 0.28, py + 1.25, pz], // Right shoulder
  ];

  const relevantObstacles = STATIC_OBSTACLES.filter(
    (b) => b.zMax >= eyeZ && b.zMin <= pz + 5.0
  );

  const blockedByObstacle: Array<string | null> = [null, null, null, null];
  const blockedByPlayer: Array<string | null> = [null, null, null, null];

  for (let i = 0; i < bodyPoints.length; i++) {
    const pt = bodyPoints[i];
    for (const box of relevantObstacles) {
      if (intersectSegmentAABB(DOLL_EYE_POSITION, pt, box)) {
        blockedByObstacle[i] = box.id;
        break;
      }
    }
    if (blockedByObstacle[i] === null) {
      for (const other of otherAlivePlayers) {
        if (eyeZ < other.pos[2] && other.pos[2] < pz) {
          if (intersectSegmentCylinder(DOLL_EYE_POSITION, pt, other.pos, 0.4, 1.8)) {
            blockedByPlayer[i] = other.id;
            break;
          }
        }
      }
    }
  }

  const allBlockedByObstacle = blockedByObstacle.every((id) => id !== null);
  const allBlockedByPlayer = blockedByPlayer.every((id) => id !== null);
  const allBodyBlocked = bodyPoints.every(
    (_, i) => blockedByObstacle[i] !== null || blockedByPlayer[i] !== null
  );

  const occludingObstacleId = blockedByObstacle[0] || blockedByObstacle[1] || undefined;
  const occludingPlayerId = blockedByPlayer[0] || blockedByPlayer[1] || undefined;

  // Ground shadow point
  const shadowEffectiveY = py + 1.6;
  const sx = px - shadowEffectiveY * SHADOW_PROJ_X;
  const sz = pz - shadowEffectiveY * SHADOW_PROJ_Z;
  const shadowPt: [number, number, number] = [sx, 0.05, sz];

  let shadowInObstacleShadow = false;
  for (const box of relevantObstacles) {
    if (isGroundPointInObstacleShadow(sx, sz, box)) {
      shadowInObstacleShadow = true;
      break;
    }
  }

  let shadowLosBlocked = false;
  if (!shadowInObstacleShadow) {
    for (const box of relevantObstacles) {
      if (intersectSegmentAABB(DOLL_EYE_POSITION, shadowPt, box)) {
        shadowLosBlocked = true;
        break;
      }
    }
    if (!shadowLosBlocked) {
      for (const other of otherAlivePlayers) {
        if (eyeZ < other.pos[2] && other.pos[2] < sz) {
          if (intersectSegmentCylinder(DOLL_EYE_POSITION, shadowPt, other.pos, 0.4, 1.8)) {
            shadowLosBlocked = true;
            break;
          }
        }
      }
    }
  }

  const isShadowVisible = !shadowInObstacleShadow && !shadowLosBlocked;

  if (!allBodyBlocked) {
    return {
      visibility: 'DIRECTLY_VISIBLE',
      isBodyOccluded: false,
      isShadowVisible,
      isPlayerOccluded: false,
    };
  }

  if (allBlockedByObstacle) {
    if (isShadowVisible) {
      return {
        visibility: 'SHADOW_EXPOSED',
        isBodyOccluded: true,
        isShadowVisible: true,
        isPlayerOccluded: false,
        occludingObstacleId,
        shadowExposedReason: 'Body occluded by obstacle, but ground shadow is exposed to surveillance',
      };
    } else {
      return {
        visibility: 'FULLY_CONCEALED',
        isBodyOccluded: true,
        isShadowVisible: false,
        isPlayerOccluded: false,
        occludingObstacleId,
      };
    }
  }

  if (allBlockedByPlayer) {
    if (isShadowVisible) {
      return {
        visibility: 'SHADOW_EXPOSED',
        isBodyOccluded: true,
        isShadowVisible: true,
        isPlayerOccluded: true,
        occludingPlayerId,
        shadowExposedReason: 'Body occluded by contestant, but ground shadow peeks out into surveillance view',
      };
    } else {
      return {
        visibility: 'PLAYER_OCCLUDED',
        isBodyOccluded: true,
        isShadowVisible: false,
        isPlayerOccluded: true,
        occludingPlayerId,
      };
    }
  }

  if (isShadowVisible) {
    return {
      visibility: 'SHADOW_EXPOSED',
      isBodyOccluded: true,
      isShadowVisible: true,
      isPlayerOccluded: !!occludingPlayerId,
      occludingObstacleId,
      occludingPlayerId,
      shadowExposedReason: 'Body occluded, but ground shadow is exposed to surveillance',
    };
  }

  return {
    visibility: 'FULLY_CONCEALED',
    isBodyOccluded: true,
    isShadowVisible: false,
    isPlayerOccluded: !!occludingPlayerId,
    occludingObstacleId,
    occludingPlayerId,
  };
}

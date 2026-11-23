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

// Doll Eye Position in World Space (190m arena)
export const DOLL_EYE_POSITION: [number, number, number] = [0.0, 4.0, -164.0];
export const DOLL_MAX_VIEW_DISTANCE = 250.0;
export const DOLL_FOV_DEGREES = 150.0;

// Sunlight Projection ratios matching LightingAndSky position [60, 45, 30]
export const SHADOW_PROJ_X = 60.0 / 45.0; // 1.33333
export const SHADOW_PROJ_Z = 30.0 / 45.0; // 0.66667

// Arena Obstacles: All obstacles completely removed for unobstructed Squid Game playground
export const ENVIRONMENTAL_OBSTACLES: ObstacleData[] = [];

export const STATIC_OBSTACLES: ObstacleAABB[] = [];

/**
 * Circle vs AABB collision resolution in XZ plane.
 * With all obstacles removed, player moves freely with zero obstacle collisions.
 */
export function resolveObstacleCollision(
  px: number,
  pz: number,
  _radius: number = 0.45
): { x: number; z: number; collided: boolean } {
  return { x: px, z: pz, collided: false };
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
        if (!other || !Array.isArray(other.pos) || other.pos.length < 3) continue;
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

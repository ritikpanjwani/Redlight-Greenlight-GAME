"""
Environmental Cover & Shadow Visibility System (Server Authoritative)
Calculates line-of-sight occlusion and projected shadow coverage against the doll.
"""

from dataclasses import dataclass
from enum import Enum
from typing import List, Tuple, Optional, Dict, Any
import math


class VisibilityState(str, Enum):
    DIRECTLY_VISIBLE = "DIRECTLY_VISIBLE"
    PLAYER_OCCLUDED = "PLAYER_OCCLUDED"
    BEHIND_ENVIRONMENTAL_COVER = "BEHIND_ENVIRONMENTAL_COVER"
    SHADOW_EXPOSED = "SHADOW_EXPOSED"
    FULLY_CONCEALED = "FULLY_CONCEALED"
    EXPOSED = "EXPOSED"


# Doll Eye Position in World Space
DOLL_EYE_POSITION = (0.0, 4.0, -114.0)
DOLL_FACING_DIRECTION = (0.0, 0.0, 1.0)  # Downfield towards players (+Z) during Red Light surveillance
DOLL_MAX_VIEW_DISTANCE = 220.0
DOLL_FOV_DEGREES = 150.0  # Wide peripheral surveillance covering entire arena width

# Sunlight Direction Vector (based on LightingAndSky position [60, 45, 30] pointing to origin)
# Light ray direction: dx = -60, dy = -45, dz = -30
SUN_DIR_X = -60.0
SUN_DIR_Y = -45.0
SUN_DIR_Z = -30.0

# Shadow ground projection ratios: dx/dy and dz/dy for ground plane y = 0
# Point (x, y, z) casts shadow at (x - y * SHADOW_PROJ_X, 0, z - y * SHADOW_PROJ_Z)
SHADOW_PROJ_X = SUN_DIR_X / SUN_DIR_Y  # (-60 / -45) = 4/3 = 1.33333
SHADOW_PROJ_Z = SUN_DIR_Z / SUN_DIR_Y  # (-30 / -45) = 2/3 = 0.66667


@dataclass(frozen=True)
class ObstacleAABB:
    id: str
    type: str
    x_min: float
    x_max: float
    y_min: float
    y_max: float
    z_min: float
    z_max: float
    center_x: float
    center_y: float
    center_z: float
    width: float
    height: float
    depth: float


# Shared Static Obstacles Layout (15 Strategic Tactical Covers along 140m Course)
ENVIRONMENTAL_OBSTACLES_DATA = [
    # Cluster 1: Z in [10, 22] (Near start line Z=36)
    {"id": "crate_stack_1", "type": "crate", "pos": (-6.0, 0.9, 20.0), "size": (1.8, 1.8, 1.8)},
    {"id": "barrier_low_1", "type": "barrier", "pos": (5.0, 0.7, 16.0), "size": (3.2, 1.4, 0.7)},
    {"id": "crate_pair_1", "type": "crate", "pos": (-1.0, 0.8, 11.0), "size": (2.2, 1.6, 2.0)},
    # Cluster 2: Z in [-18, -6] (~45m downfield)
    {"id": "container_large_1", "type": "container", "pos": (7.5, 1.25, -8.0), "size": (2.6, 2.5, 4.2)},
    {"id": "barrier_med_1", "type": "barrier", "pos": (-7.0, 0.9, -12.0), "size": (3.4, 1.8, 0.8)},
    {"id": "playground_block_1", "type": "playground", "pos": (0.0, 1.0, -17.0), "size": (2.8, 2.0, 2.0)},
    # Cluster 3: Z in [-45, -30] (Midfield ~70m downfield)
    {"id": "wall_defensive_1", "type": "wall", "pos": (-8.0, 1.1, -34.0), "size": (4.2, 2.2, 0.8)},
    {"id": "crate_stack_2", "type": "crate", "pos": (6.5, 1.0, -32.0), "size": (2.4, 2.0, 2.4)},
    {"id": "barrier_low_2", "type": "barrier", "pos": (-1.5, 0.7, -42.0), "size": (3.2, 1.4, 0.7)},
    # Cluster 4: Z in [-76, -62] (~100m downfield)
    {"id": "playground_structure_1", "type": "playground", "pos": (-6.0, 1.1, -64.0), "size": (3.8, 2.2, 1.4)},
    {"id": "container_large_2", "type": "container", "pos": (8.0, 1.25, -68.0), "size": (2.6, 2.5, 4.2)},
    {"id": "crate_pair_2", "type": "crate", "pos": (-0.5, 0.85, -74.0), "size": (2.2, 1.7, 2.2)},
    # Cluster 5: Z in [-98, -84] (Final stretch before finish line Z=-104)
    {"id": "barrier_low_3", "type": "barrier", "pos": (-6.5, 0.7, -86.0), "size": (3.2, 1.4, 0.7)},
    {"id": "wall_defensive_2", "type": "wall", "pos": (5.5, 1.1, -91.0), "size": (4.0, 2.2, 0.8)},
    {"id": "crate_stack_3", "type": "crate", "pos": (-1.0, 0.8, -97.0), "size": (2.4, 1.6, 2.2)},
]


def build_obstacle_aabbs() -> List[ObstacleAABB]:
    aabbs = []
    for item in ENVIRONMENTAL_OBSTACLES_DATA:
        px, py, pz = item["pos"]
        sx, sy, sz = item["size"]
        x_min = px - sx * 0.5
        x_max = px + sx * 0.5
        y_min = 0.0
        y_max = sy
        z_min = pz - sz * 0.5
        z_max = pz + sz * 0.5
        aabbs.append(
            ObstacleAABB(
                id=item["id"],
                type=item["type"],
                x_min=x_min,
                x_max=x_max,
                y_min=y_min,
                y_max=y_max,
                z_min=z_min,
                z_max=z_max,
                center_x=px,
                center_y=py,
                center_z=pz,
                width=sx,
                height=sy,
                depth=sz,
            )
        )
    return aabbs


STATIC_OBSTACLES: List[ObstacleAABB] = build_obstacle_aabbs()


def intersect_segment_aabb(
    p0: Tuple[float, float, float],
    p1: Tuple[float, float, float],
    box: ObstacleAABB,
) -> bool:
    """
    Kay-Kajiya / Smits slab test for line segment [p0, p1] vs AABB.
    Returns True if the segment intersects the box.
    """
    x0, y0, z0 = p0
    x1, y1, z1 = p1
    dx = x1 - x0
    dy = y1 - y0
    dz = z1 - z0

    t_min = 0.0
    t_max = 1.0

    # X slab
    if abs(dx) < 1e-9:
        if x0 < box.x_min or x0 > box.x_max:
            return False
    else:
        inv_d = 1.0 / dx
        t1 = (box.x_min - x0) * inv_d
        t2 = (box.x_max - x0) * inv_d
        if t1 > t2:
            t1, t2 = t2, t1
        t_min = max(t_min, t1)
        t_max = min(t_max, t2)
        if t_min > t_max:
            return False

    # Y slab
    if abs(dy) < 1e-9:
        if y0 < box.y_min or y0 > box.y_max:
            return False
    else:
        inv_d = 1.0 / dy
        t1 = (box.y_min - y0) * inv_d
        t2 = (box.y_max - y0) * inv_d
        if t1 > t2:
            t1, t2 = t2, t1
        t_min = max(t_min, t1)
        t_max = min(t_max, t2)
        if t_min > t_max:
            return False

    # Z slab
    if abs(dz) < 1e-9:
        if z0 < box.z_min or z0 > box.z_max:
            return False
    else:
        inv_d = 1.0 / dz
        t1 = (box.z_min - z0) * inv_d
        t2 = (box.z_max - z0) * inv_d
        if t1 > t2:
            t1, t2 = t2, t1
        t_min = max(t_min, t1)
        t_max = min(t_max, t2)
        if t_min > t_max:
            return False

    return t_min <= t_max and t_max >= 0.0 and t_min <= 1.0


def intersect_segment_cylinder(
    p0: Tuple[float, float, float],
    p1: Tuple[float, float, float],
    cyl_pos: Tuple[float, float, float],
    radius: float = 0.40,
    height: float = 1.80,
) -> bool:
    """
    2D circle + height test for vertical player cylinder.
    """
    cx, cy, cz = cyl_pos
    x0, y0, z0 = p0
    x1, y1, z1 = p1

    # Check Z range: cylinder must be strictly between p0 and p1 along Z
    min_z = min(z0, z1)
    max_z = max(z0, z1)
    if cz < min_z - radius or cz > max_z + radius:
        return False

    # Vector in XZ plane
    dx = x1 - x0
    dz = z1 - z0
    seg_len_sq = dx * dx + dz * dz
    if seg_len_sq < 1e-6:
        dist_to_center = math.hypot(x0 - cx, z0 - cz)
        return dist_to_center <= radius and 0.0 <= y0 <= height

    # Project cylinder center onto segment
    t = ((cx - x0) * dx + (cz - z0) * dz) / seg_len_sq
    if t < 0.0 or t > 1.0:
        return False

    closest_x = x0 + t * dx
    closest_z = z0 + t * dz
    dist_sq = (closest_x - cx) ** 2 + (closest_z - cz) ** 2
    if dist_sq > radius * radius:
        return False

    # Check Y height at closest approach
    y_at_t = y0 + t * (y1 - y0)
    return 0.0 <= y_at_t <= (cy + height)


def is_ground_point_in_obstacle_shadow(
    sx: float,
    sz: float,
    box: ObstacleAABB,
) -> bool:
    """
    Exact analytical point-in-extruded-shadow-polyhedron test on ground plane y = 0.
    A point (sx, 0, sz) is in the shadow if there exists a point (x_b, y, z_b) on or inside the box
    such that light ray from sun passes through (x_b, y, z_b) and reaches (sx, 0, sz).
    Light ray: dx/dy = SHADOW_PROJ_X, dz/dy = SHADOW_PROJ_Z.
    """
    k = SHADOW_PROJ_X / SHADOW_PROJ_Z
    z_b_min = max(box.z_min, sz)
    z_b_max = min(box.z_max, sz + box.y_max * SHADOW_PROJ_Z)
    if z_b_min > z_b_max:
        return False
    x_b_min = sx + k * (z_b_min - sz)
    x_b_max = sx + k * (z_b_max - sz)
    return (x_b_min <= box.x_max) and (x_b_max >= box.x_min)


def get_player_ground_shadow_sample(
    player_pos: Tuple[float, float, float],
    head_height: float = 1.65,
) -> Tuple[float, float, float]:
    """
    Calculates the ground shadow point of the player's head/chest on y = 0.
    """
    px, py, pz = player_pos
    effective_y = py + head_height
    sx = px - effective_y * SHADOW_PROJ_X
    sz = pz - effective_y * SHADOW_PROJ_Z
    return (sx, 0.05, sz)


@dataclass
class VisibilityResult:
    visibility: VisibilityState
    is_body_occluded: bool
    is_shadow_visible: bool
    is_player_occluded: bool
    occluding_obstacle_id: Optional[str] = None
    occluding_player_id: Optional[str] = None
    shadow_exposed_reason: Optional[str] = None


def evaluate_player_visibility(
    player_pos: Tuple[float, float, float],
    other_alive_players: List[Tuple[str, Tuple[float, float, float]]],
    doll_facing_players: bool = True,
    obstacles: Optional[List[ObstacleAABB]] = None,
) -> VisibilityResult:
    """
    Authoritative visibility evaluation.
    1. Check Doll viewing direction & FOV.
    2. Raycast from doll eyes to player body points (Head, Chest, Left, Right shoulders).
    3. If body points blocked by obstacle: body is occluded by environmental cover.
    4. If body points blocked by another player: body is player-occluded.
    5. Raycast to player's ground shadow:
       - Check if shadow point is inside any obstacle shadow (if yes -> dark shadow, not visible).
       - Check if line of sight from doll to player shadow is blocked by an obstacle or player.
       - If shadow is visible to doll and outside obstacle shadow: shadow is EXPOSED!
    6. Combine body & shadow status into exact VisibilityState.
    """
    if obstacles is None:
        obstacles = STATIC_OBSTACLES

    px, py, pz = player_pos
    eye_x, eye_y, eye_z = DOLL_EYE_POSITION

    # If doll is turned away (looking North away from track)
    if not doll_facing_players:
        return VisibilityResult(
            visibility=VisibilityState.FULLY_CONCEALED,
            is_body_occluded=True,
            is_shadow_visible=False,
            is_player_occluded=False,
        )

    # 1. FOV and Distance Check
    rel_x = px - eye_x
    rel_z = pz - eye_z
    dist_to_doll = math.hypot(rel_x, rel_z)

    if dist_to_doll > DOLL_MAX_VIEW_DISTANCE:
        return VisibilityResult(
            visibility=VisibilityState.FULLY_CONCEALED,
            is_body_occluded=True,
            is_shadow_visible=False,
            is_player_occluded=False,
        )

    # Player must be in front of doll (+Z)
    if pz <= eye_z:
        return VisibilityResult(
            visibility=VisibilityState.FULLY_CONCEALED,
            is_body_occluded=True,
            is_shadow_visible=False,
            is_player_occluded=False,
        )

    # Angle relative to forward vector (0, 0, 1)
    cos_angle = rel_z / dist_to_doll
    min_cos = math.cos(math.radians(DOLL_FOV_DEGREES * 0.5))
    if cos_angle < min_cos:
        return VisibilityResult(
            visibility=VisibilityState.FULLY_CONCEALED,
            is_body_occluded=True,
            is_shadow_visible=False,
            is_player_occluded=False,
        )

    # 2. Player Body Test Points
    body_points = [
        (px, py + 1.60, pz),         # Head
        (px, py + 0.90, pz),         # Center / Chest
        (px - 0.28, py + 1.25, pz),  # Left shoulder
        (px + 0.28, py + 1.25, pz),  # Right shoulder
    ]

    # Spatial filter obstacles: only check obstacles between doll and player (z in [eye_z, pz + 5])
    relevant_obstacles = [
        box for box in obstacles
        if box.z_max >= eye_z and box.z_min <= pz + 5.0
    ]

    # Test line of sight for each body point
    body_blocked_by_obstacle: List[Optional[str]] = [None] * len(body_points)
    body_blocked_by_player: List[Optional[str]] = [None] * len(body_points)

    for i, pt in enumerate(body_points):
        # Check obstacles first
        for box in relevant_obstacles:
            if intersect_segment_aabb(DOLL_EYE_POSITION, pt, box):
                body_blocked_by_obstacle[i] = box.id
                break

        # If not blocked by obstacle, check other alive players
        if body_blocked_by_obstacle[i] is None:
            for other_id, other_pos in other_alive_players:
                # Other player must be between doll and this player
                if eye_z < other_pos[2] < pz:
                    if intersect_segment_cylinder(DOLL_EYE_POSITION, pt, other_pos, radius=0.40, height=1.80):
                        body_blocked_by_player[i] = other_id
                        break

    all_blocked_by_obstacle = all(o is not None for o in body_blocked_by_obstacle)
    all_blocked_by_player = all(p is not None for p in body_blocked_by_player)
    all_body_blocked = all(
        (body_blocked_by_obstacle[i] is not None or body_blocked_by_player[i] is not None)
        for i in range(len(body_points))
    )

    occluding_obstacle_id = body_blocked_by_obstacle[0] or body_blocked_by_obstacle[1]
    occluding_player_id = body_blocked_by_player[0] or body_blocked_by_player[1]

    # 3. Projected Shadow Exposure Test
    # Calculate player ground shadow point
    shadow_pt = get_player_ground_shadow_sample(player_pos, head_height=1.60)
    sx, sy, sz = shadow_pt

    # Is the player's shadow inside any obstacle's shadow footprint?
    shadow_in_obstacle_shadow = False
    for box in relevant_obstacles:
        if is_ground_point_in_obstacle_shadow(sx, sz, box):
            shadow_in_obstacle_shadow = True
            break

    # If not inside an obstacle shadow, does doll have line-of-sight to the shadow patch?
    shadow_los_blocked = False
    if not shadow_in_obstacle_shadow:
        for box in relevant_obstacles:
            if intersect_segment_aabb(DOLL_EYE_POSITION, shadow_pt, box):
                shadow_los_blocked = True
                break
        if not shadow_los_blocked:
            for other_id, other_pos in other_alive_players:
                if eye_z < other_pos[2] < sz:
                    if intersect_segment_cylinder(DOLL_EYE_POSITION, shadow_pt, other_pos, radius=0.40, height=1.80):
                        shadow_los_blocked = True
                        break

    # Shadow is exposed if it's not inside an obstacle shadow AND doll has line of sight to it
    is_shadow_visible = (not shadow_in_obstacle_shadow) and (not shadow_los_blocked)

    # 4. Classify exact VisibilityState
    if not all_body_blocked:
        # Direct view of body exists
        return VisibilityResult(
            visibility=VisibilityState.DIRECTLY_VISIBLE,
            is_body_occluded=False,
            is_shadow_visible=is_shadow_visible,
            is_player_occluded=False,
        )

    # Body IS occluded
    if all_blocked_by_obstacle:
        if is_shadow_visible:
            return VisibilityResult(
                visibility=VisibilityState.SHADOW_EXPOSED,
                is_body_occluded=True,
                is_shadow_visible=True,
                is_player_occluded=False,
                occluding_obstacle_id=occluding_obstacle_id,
                shadow_exposed_reason="Body occluded by obstacle, but ground shadow projected into open surveillance view",
            )
        else:
            return VisibilityResult(
                visibility=VisibilityState.FULLY_CONCEALED,
                is_body_occluded=True,
                is_shadow_visible=False,
                is_player_occluded=False,
                occluding_obstacle_id=occluding_obstacle_id,
            )

    if all_blocked_by_player:
        if is_shadow_visible:
            return VisibilityResult(
                visibility=VisibilityState.SHADOW_EXPOSED,
                is_body_occluded=True,
                is_shadow_visible=True,
                is_player_occluded=True,
                occluding_player_id=occluding_player_id,
                shadow_exposed_reason="Body blocked by contestant, but ground shadow peeks out into surveillance view",
            )
        else:
            return VisibilityResult(
                visibility=VisibilityState.PLAYER_OCCLUDED,
                is_body_occluded=True,
                is_shadow_visible=False,
                is_player_occluded=True,
                occluding_player_id=occluding_player_id,
            )

    # Mixed occlusion (partially obstacle, partially player)
    if is_shadow_visible:
        return VisibilityResult(
            visibility=VisibilityState.SHADOW_EXPOSED,
            is_body_occluded=True,
            is_shadow_visible=True,
            is_player_occluded=bool(occluding_player_id),
            occluding_obstacle_id=occluding_obstacle_id,
            occluding_player_id=occluding_player_id,
            shadow_exposed_reason="Body occluded, but ground shadow is exposed to surveillance",
        )
    else:
        return VisibilityResult(
            visibility=VisibilityState.FULLY_CONCEALED,
            is_body_occluded=True,
            is_shadow_visible=False,
            is_player_occluded=bool(occluding_player_id),
            occluding_obstacle_id=occluding_obstacle_id,
            occluding_player_id=occluding_player_id,
        )

"""
Comprehensive Test Suite for Unobstructed Arena and Visibility System
Tests authoritative line-of-sight across clear track, player-on-player shielding,
and Red Light surveillance elimination.
"""

import asyncio
import math
import time
import pytest
from server.app.game.cover import (
    evaluate_player_visibility,
    VisibilityState,
    STATIC_OBSTACLES,
    DOLL_EYE_POSITION,
    get_player_ground_shadow_sample,
    is_ground_point_in_obstacle_shadow,
    intersect_segment_aabb,
    ObstacleAABB,
)
from server.app.game.room import GameRoom, RoomPlayer
from server.app.schemas.protocol import (
    PlayerStatus,
    PlayerTransformPayload,
)


def test_01_arena_obstacles_empty():
    """All gameplay obstacles have been removed from the arena."""
    assert len(STATIC_OBSTACLES) == 0


def test_02_directly_visible_player_in_open_track():
    """Players across running track from start to finish line are DIRECTLY_VISIBLE to doll."""
    checkpoints = [
        (0.0, 0.0, 36.0),    # Starting line
        (-6.0, 0.0, 20.0),   # Former crate cluster 1
        (7.5, 0.0, -8.0),    # Former container cluster 2
        (0.0, 0.0, -34.0),   # Former midfield cluster 3
        (-6.0, 0.0, -64.0),  # Former playground cluster 4
        (5.5, 0.0, -91.0),   # Former defensive wall cluster 5
        (0.0, 0.0, -154.0),  # Finish line
    ]
    for pos in checkpoints:
        vis = evaluate_player_visibility(pos, other_alive_players=[], doll_facing_players=True)
        assert vis.visibility == VisibilityState.DIRECTLY_VISIBLE, f"Player at Z={pos[2]} must be directly visible"
        assert vis.is_body_occluded is False


def test_03_custom_obstacle_aabb_occlusion():
    """Analytical ray vs AABB test when an obstacle is explicitly passed."""
    mock_obs = ObstacleAABB(
        id="mock_container",
        type="container",
        x_min=6.2,
        x_max=8.8,
        y_min=0.0,
        y_max=2.5,
        z_min=-10.1,
        z_max=-5.9,
        center_x=7.5,
        center_y=1.25,
        center_z=-8.0,
        width=2.6,
        height=2.5,
        depth=4.2,
    )
    player_behind = (mock_obs.center_x, 0.0, mock_obs.z_max + 1.0)
    vis = evaluate_player_visibility(player_behind, other_alive_players=[], doll_facing_players=True, obstacles=[mock_obs])
    assert vis.is_body_occluded is True
    assert vis.occluding_obstacle_id == "mock_container"


def test_04_custom_shadow_exposed_behind_cover():
    """Analytical test when ground shadow peeks out from a test obstacle."""
    mock_wall = ObstacleAABB(
        id="mock_wall",
        type="wall",
        x_min=3.5,
        x_max=7.5,
        y_min=0.0,
        y_max=2.2,
        z_min=-91.4,
        z_max=-90.6,
        center_x=5.5,
        center_y=1.1,
        center_z=-91.0,
        width=4.0,
        height=2.2,
        depth=0.8,
    )
    player_pos = (4.0, 0.0, -90.0)
    vis = evaluate_player_visibility(player_pos, other_alive_players=[], doll_facing_players=True, obstacles=[mock_wall])
    assert vis.is_body_occluded is True
    assert vis.visibility == VisibilityState.SHADOW_EXPOSED
    assert vis.is_shadow_visible is True


def test_05_player_on_player_shielding():
    """A player directly behind another contestant in open corridor receives player-occlusion."""
    leader_pos = (2.5, 0.0, -10.0)
    follower_pos = (2.5, 0.0, -8.0)
    other_players = [("leader_p1", leader_pos)]

    vis = evaluate_player_visibility(follower_pos, other_alive_players=other_players, doll_facing_players=True)
    assert vis.is_body_occluded is True
    assert vis.is_player_occluded is True


def test_06_doll_turned_away_all_concealed():
    """When doll is turned away (doll_facing_players=False), all players are FULLY_CONCEALED."""
    pos_in_open = (2.5, 0.0, 10.0)
    vis = evaluate_player_visibility(pos_in_open, other_alive_players=[], doll_facing_players=False)
    assert vis.visibility == VisibilityState.FULLY_CONCEALED
    assert vis.is_shadow_visible is False


def test_07_red_light_movement_in_open_eliminated():
    """Player moving in open arena during Red Light surveillance IS eliminated by the doll."""
    async def run():
        room = GameRoom("ROOM_OPEN_1", "host_1")
        player = RoomPlayer(player_id="p1", name="OpenRunner", number=1, websocket=None, is_host=True)
        room.players["p1"] = player
        player.status = PlayerStatus.ALIVE

        player.position = [0.0, 0.0, 0.0]
        player.red_armed_position = [0.0, 0.0, 0.0]

        now = time.time()
        room.game_phase = "RED_LIGHT"
        room.detection_armed = True
        room.detection_armed_time = now - 0.5
        room.surveillance_end_time = now + 5.0

        payload = PlayerTransformPayload(
            position=(0.0, 0.0, -0.3),
            rotation=math.pi,
            speed=4.0,
            is_moving=True,
            is_running=False,
            is_jumping=False,
            is_grounded=True,
            timestamp=now,
            sequence=1,
        )

        await room.handle_player_transform("p1", payload)
        assert player.status == PlayerStatus.ELIMINATED
        assert "Movement detected during surveillance" in player.elimination_reason

    asyncio.run(run())


def test_08_standing_still_in_open_arena_spared():
    """Player standing still in open arena is NOT eliminated during Red Light surveillance."""
    async def run():
        room = GameRoom("ROOM_OPEN_2", "host_2")
        player = RoomPlayer(player_id="p2", name="StillStatue", number=2, websocket=None, is_host=True)
        room.players["p2"] = player
        player.status = PlayerStatus.ALIVE

        player.position = [5.0, 0.0, -20.0]
        player.red_armed_position = [5.0, 0.0, -20.0]

        now = time.time()
        room.game_phase = "RED_LIGHT"
        room.detection_armed = True
        room.detection_armed_time = now - 0.5
        room.surveillance_end_time = now + 5.0

        payload = PlayerTransformPayload(
            position=(5.0, 0.0, -20.0),
            rotation=math.pi,
            speed=0.0,
            is_moving=False,
            is_running=False,
            is_jumping=False,
            is_grounded=True,
            timestamp=now,
            sequence=1,
        )

        await room.handle_player_transform("p2", payload)
        assert player.status == PlayerStatus.ALIVE
        assert player.elimination_reason is None

    asyncio.run(run())


def test_09_multiplayer_all_clear_track():
    """Multiple contestants at varied coordinates across arena are all directly visible with 0 obstacle blocks."""
    positions = [
        (-10.0, 0.0, 15.0),
        (-3.0, 0.0, -10.0),
        (4.0, 0.0, -50.0),
        (12.0, 0.0, -85.0),
    ]
    for pos in positions:
        vis = evaluate_player_visibility(pos, other_alive_players=[], doll_facing_players=True)
        assert vis.visibility == VisibilityState.DIRECTLY_VISIBLE
        assert vis.occluding_obstacle_id is None

"""
Comprehensive Test Suite for Phase 2: Environmental Cover and Shadow System
Tests authoritative line-of-sight occlusion, projected shadow exposure,
player-on-player shielding, and Red Light surveillance elimination/protection.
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


def test_01_directly_visible_player_in_open():
    """Players in open running corridor with clear line of sight are DIRECTLY_VISIBLE."""
    # Open corridor at X=2.5 has zero obstacles from Z=36 to Z=-104
    pos = (2.5, 0.0, 0.0)
    vis = evaluate_player_visibility(pos, other_alive_players=[], doll_facing_players=True)
    assert vis.visibility == VisibilityState.DIRECTLY_VISIBLE
    assert vis.is_body_occluded is False


def test_02_environmental_cover_body_occlusion():
    """Player stationed directly behind an obstacle has their body occluded."""
    target_obs = next(b for b in STATIC_OBSTACLES if b.id == "container_large_1")
    player_behind_container = (target_obs.center_x, 0.0, target_obs.z_max + 1.0)

    vis = evaluate_player_visibility(player_behind_container, other_alive_players=[], doll_facing_players=True)
    assert vis.is_body_occluded is True
    assert vis.occluding_obstacle_id == "container_large_1"


def test_03_fully_concealed_protection():
    """When both player body and projected shadow are occluded, player is FULLY_CONCEALED."""
    # Behind center of wall_defensive_2 at (5.5, 1.1, -91.0)
    target_wall = next(b for b in STATIC_OBSTACLES if b.id == "wall_defensive_2")
    player_pos = (target_wall.center_x, 0.0, target_wall.z_max + 0.5)
    vis = evaluate_player_visibility(player_pos, other_alive_players=[], doll_facing_players=True)
    assert vis.is_body_occluded is True
    assert vis.visibility == VisibilityState.FULLY_CONCEALED
    assert vis.is_shadow_visible is False


def test_04_shadow_exposed_behind_cover():
    """Body occluded by wall_defensive_2, but ground shadow peeks out west past the edge into direct sunlight."""
    # Behind west edge of wall_defensive_2: pos = (4.0, 0.0, -90.0)
    # Body is occluded by the 2.2m tall wall, but head shadow falls at x=1.87 in direct sunlight
    player_pos = (4.0, 0.0, -90.0)
    vis = evaluate_player_visibility(player_pos, other_alive_players=[], doll_facing_players=True)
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


def test_07_red_light_movement_fully_concealed_spared():
    """Player moving while FULLY_CONCEALED behind cover is NOT eliminated during Red Light surveillance."""
    async def run():
        room = GameRoom("ROOM_COVER_1", "host_1")
        player = RoomPlayer(player_id="p1", name="CoverNinja", number=1, websocket=None, is_host=True)
        room.players["p1"] = player
        player.status = PlayerStatus.ALIVE

        target_wall = next(b for b in STATIC_OBSTACLES if b.id == "wall_defensive_2")
        tucked_x = target_wall.center_x
        tucked_z = target_wall.z_max + 0.5

        player.position = [tucked_x, 0.0, tucked_z]
        player.red_armed_position = [tucked_x, 0.0, tucked_z]

        now = time.time()
        room.game_phase = "RED_LIGHT"
        room.detection_armed = True
        room.detection_armed_time = now - 0.5
        room.surveillance_end_time = now + 5.0

        payload = PlayerTransformPayload(
            position=(tucked_x + 0.15, 0.0, tucked_z + 0.15),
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
        assert player.status == PlayerStatus.ALIVE
        assert player.elimination_reason is None

    asyncio.run(run())


def test_08_red_light_movement_shadow_exposed_eliminated():
    """Player moving with SHADOW_EXPOSED during surveillance IS eliminated by the doll."""
    async def run():
        room = GameRoom("ROOM_COVER_2", "host_2")
        player = RoomPlayer(player_id="p2", name="CarelessShadow", number=2, websocket=None, is_host=True)
        room.players["p2"] = player
        player.status = PlayerStatus.ALIVE

        edge_x = 4.0
        edge_z = -90.0

        player.position = [edge_x, 0.0, edge_z]
        player.red_armed_position = [edge_x, 0.0, edge_z]

        now = time.time()
        room.game_phase = "RED_LIGHT"
        room.detection_armed = True
        room.detection_armed_time = now - 0.5
        room.surveillance_end_time = now + 5.0

        payload = PlayerTransformPayload(
            position=(edge_x, 0.0, edge_z + 0.2),
            rotation=math.pi,
            speed=3.5,
            is_moving=True,
            is_running=False,
            is_jumping=False,
            is_grounded=True,
            timestamp=now,
            sequence=1,
        )

        await room.handle_player_transform("p2", payload)
        assert player.status == PlayerStatus.ELIMINATED
        assert "Moving shadow detected by surveillance" in player.elimination_reason

    asyncio.run(run())


def test_09_moving_outside_cover_triggers_elimination():
    """Player stepping out from behind cover into open line of sight is immediately eliminated."""
    async def run():
        room = GameRoom("ROOM_COVER_3", "host_3")
        player = RoomPlayer(player_id="p3", name="Runner", number=3, websocket=None, is_host=True)
        room.players["p3"] = player
        player.status = PlayerStatus.ALIVE

        # Open corridor at X=2.5
        player.position = [2.5, 0.0, -30.0]
        player.red_armed_position = [2.5, 0.0, -30.0]

        now = time.time()
        room.game_phase = "RED_LIGHT"
        room.detection_armed = True
        room.detection_armed_time = now - 0.5
        room.surveillance_end_time = now + 5.0

        payload = PlayerTransformPayload(
            position=(2.5, 0.0, -30.2),
            rotation=math.pi,
            speed=5.0,
            is_moving=True,
            is_running=True,
            is_jumping=False,
            is_grounded=True,
            timestamp=now,
            sequence=1,
        )

        await room.handle_player_transform("p3", payload)
        assert player.status == PlayerStatus.ELIMINATED
        assert "Movement detected during surveillance" in player.elimination_reason

    asyncio.run(run())

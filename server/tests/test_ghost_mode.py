import asyncio
import math
import time
from fastapi.testclient import TestClient

from server.app.main import app
from server.app.game.room import GameRoom, RoomPlayer, START_Z, FINISH_LINE_Z, MATCH_DURATION_SECONDS
from server.app.schemas.protocol import (
    WebSocketAction,
    PlayerStatus,
    RoomStatus,
    PlayerTransformPayload,
)

client = TestClient(app)


def test_ghost_mode_activation_on_elimination():
    """1. Player gets eliminated and transitions into ghost mode with initial 2.5m elevation."""
    async def run():
        room = GameRoom("ROOM_GHOST_1", "host_1")
        player = RoomPlayer(player_id="p1", name="RunnerGhost", number=1, websocket=None, is_host=True)
        room.players["p1"] = player
        player.status = PlayerStatus.ALIVE
        player.position = [0.0, 0.0, 20.0]

        now = time.time()
        room.game_phase = "RED_LIGHT"
        room.detection_armed = True
        room.detection_armed_time = now - 0.5
        room.surveillance_end_time = now + 5.0

        # Eliminate player
        await room._eliminate_player(player, "Movement detected during surveillance")

        assert player.status == PlayerStatus.ELIMINATED
        assert player.is_ghost is False
        assert player.elimination_position == [0.0, 0.0, 20.0]
        assert player.elimination_distance == round(START_Z - 20.0, 1)

        # Allow collapse delay (1.4s) to complete and trigger ghost mode
        await asyncio.sleep(1.5)
        assert player.is_ghost is True
        assert player.position[1] == 2.5

        # Snapshot should report status as GHOST
        snap = player.to_snapshot()
        assert snap.status == PlayerStatus.GHOST
        assert snap.position[1] == 2.5

    asyncio.run(run())


def test_ghost_flight_movement_and_altitude_limits():
    """2. Ghost player can fly freely in 3D within arena boundaries and altitude [0.5, 20.0]."""
    async def run():
        room = GameRoom("ROOM_GHOST_2", "host_1")
        player = RoomPlayer(player_id="p1", name="SkySpectator", number=1, websocket=None, is_host=True)
        player.last_transform_server_time = 0.0
        room.players["p1"] = player
        player.status = PlayerStatus.ELIMINATED
        player.is_ghost = True
        player.position = [0.0, 2.5, 20.0]

        now = time.time()

        # Ghost flies up to 10.0m altitude
        payload1 = PlayerTransformPayload(
            position=(5.0, 10.0, 0.0),
            rotation=0.0,
            speed=8.0,
            is_moving=True,
            is_running=True,
            is_jumping=False,
            is_grounded=False,
            timestamp=now,
            sequence=1,
        )
        await room.handle_player_transform("p1", payload1)
        assert player.position == [5.0, 10.0, 0.0]

        await asyncio.sleep(0.03)

        # Ghost tries to exceed upper altitude limit (e.g. 50m) -> clamped to 20.0m
        payload2 = PlayerTransformPayload(
            position=(5.0, 50.0, 0.0),
            rotation=0.0,
            speed=8.0,
            is_moving=True,
            is_running=True,
            is_jumping=False,
            is_grounded=False,
            timestamp=time.time(),
            sequence=2,
        )
        await room.handle_player_transform("p1", payload2)
        assert player.position[1] == 20.0

        await asyncio.sleep(0.03)

        # Ghost tries to go below minimum altitude (e.g. -5m) -> clamped to 0.5m
        payload3 = PlayerTransformPayload(
            position=(5.0, -5.0, 0.0),
            rotation=0.0,
            speed=8.0,
            is_moving=True,
            is_running=True,
            is_jumping=False,
            is_grounded=False,
            timestamp=time.time(),
            sequence=3,
        )
        await room.handle_player_transform("p1", payload3)
        assert player.position[1] == 0.5

    asyncio.run(run())


def test_ghost_flying_during_red_light_no_elimination():
    """3. Ghost flying during Red Light surveillance does NOT trigger red light detection or duplicate elimination."""
    async def run():
        room = GameRoom("ROOM_GHOST_3", "host_1")
        player = RoomPlayer(player_id="p1", name="GhostRedFlyer", number=1, websocket=None, is_host=True)
        player.last_transform_server_time = 0.0
        room.players["p1"] = player
        player.status = PlayerStatus.ELIMINATED
        player.is_ghost = True
        player.position = [0.0, 5.0, 10.0]

        now = time.time()
        room.game_phase = "RED_LIGHT"
        room.detection_armed = True
        room.detection_armed_time = now - 0.5
        room.surveillance_end_time = now + 5.0

        # Fast erratic flying directly in front of the doll
        payload = PlayerTransformPayload(
            position=(2.0, 7.5, -50.0),
            rotation=math.pi,
            speed=12.0,
            is_moving=True,
            is_running=True,
            is_jumping=False,
            is_grounded=False,
            timestamp=now,
            sequence=1,
        )
        await room.handle_player_transform("p1", payload)
        # Position updated smoothly
        assert player.position == [2.0, 7.5, -50.0]
        # Status remains unchanged, no crash or error
        assert player.status == PlayerStatus.ELIMINATED
        assert player.is_ghost is True

    asyncio.run(run())


def test_ghost_crossing_finish_line_no_finish():
    """4. Ghost flying past the finish line does NOT win or finish the match."""
    async def run():
        room = GameRoom("ROOM_GHOST_4", "host_1")
        player = RoomPlayer(player_id="p1", name="GhostFinisherAttempt", number=1, websocket=None, is_host=True)
        player.last_transform_server_time = 0.0
        room.players["p1"] = player
        player.status = PlayerStatus.ELIMINATED
        player.is_ghost = True
        player.position = [0.0, 5.0, 0.0]

        now = time.time()
        # Ghost flies past finish line (Z <= -154.0)
        payload = PlayerTransformPayload(
            position=(0.0, 4.0, FINISH_LINE_Z - 5.0),
            rotation=math.pi,
            speed=6.0,
            is_moving=True,
            is_running=False,
            is_jumping=False,
            is_grounded=False,
            timestamp=now,
            sequence=1,
        )
        await room.handle_player_transform("p1", payload)
        assert room.finished_count == 0
        assert player.status == PlayerStatus.ELIMINATED
        assert player.finish_rank is None
        assert player.finish_time is None

    asyncio.run(run())


def test_ghost_frozen_distance_preserved_on_match_end():
    """5. Ghost flying does NOT alter pre-elimination distance in final match leaderboard."""
    room = GameRoom("ROOM_GHOST_5", "host_1")
    p1 = RoomPlayer(player_id="p1", name="Finisher1", number=1, websocket=None)
    p2 = RoomPlayer(player_id="p2", name="GhostFarFlyer", number=2, websocket=None)
    p3 = RoomPlayer(player_id="p3", name="EliminatedNearStart", number=3, websocket=None)

    room.players = {"p1": p1, "p2": p2, "p3": p3}

    # P1 finishes
    p1.status = PlayerStatus.FINISHED
    p1.finish_rank = 1
    p1.finish_time = 45.2
    p1.position = [0.0, 0.0, -155.0]

    # P2 eliminated at Z = 20.0 (distance = 16.0m), then flew to Z = -160.0 as ghost
    p2.status = PlayerStatus.ELIMINATED
    p2.is_ghost = True
    p2.elimination_position = [0.0, 0.0, 20.0]
    p2.elimination_distance = 16.0
    p2.position = [0.0, 8.0, -160.0]  # ghost flight position!

    # P3 eliminated at Z = 10.0 (distance = 26.0m), stayed at Z = 10.0
    p3.status = PlayerStatus.ELIMINATED
    p3.is_ghost = True
    p3.elimination_position = [0.0, 0.0, 10.0]
    p3.elimination_distance = 26.0
    p3.position = [0.0, 2.5, 10.0]

    room._end_match("TEST_END")

    # In leaderboard:
    # Rank 1: Finisher P1
    # Rank 2: P3 (eliminated distance 26.0m > P2 16.0m, even though P2's ghost flew further!)
    # Rank 3: P2 (eliminated distance 16.0m)
    p2_entry = next(e for e in room.leaderboard if e.player_id == "p2")
    p3_entry = next(e for e in room.leaderboard if e.player_id == "p3")

    assert p3_entry.rank == 2
    assert p3_entry.distance_traveled == 26.0
    assert p2_entry.rank == 3
    assert p2_entry.distance_traveled == 16.0


def test_ghost_cannot_grab_or_be_grabbed():
    """6. Ghosts cannot initiate grabs and living players cannot grab ghosts."""
    async def run():
        room = GameRoom("ROOM_GHOST_6", "host_1")
        p_alive = RoomPlayer(player_id="alive1", name="AlivePlayer", number=1, websocket=None)
        p_ghost = RoomPlayer(player_id="ghost1", name="GhostPlayer", number=2, websocket=None)

        room.players = {"alive1": p_alive, "ghost1": p_ghost}
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p_alive.status = PlayerStatus.ALIVE
        p_alive.position = [0.0, 0.0, 10.0]

        p_ghost.status = PlayerStatus.ELIMINATED
        p_ghost.is_ghost = True
        p_ghost.position = [0.0, 2.5, 9.0]

        # 1. Ghost tries to grab alive player -> rejected
        await room.handle_grab_request("ghost1", "alive1")
        assert len(room.active_interactions) == 0

        # 2. Alive player tries to grab ghost -> rejected
        await room.handle_grab_request("alive1", "ghost1")
        assert len(room.active_interactions) == 0

    asyncio.run(run())

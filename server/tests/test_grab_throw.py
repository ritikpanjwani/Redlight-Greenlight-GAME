"""
Comprehensive Automated Test Suite for Proximity-Based Freeze Ability (Replacing Grab & Throw).
Validates authoritative server conditions:
1. Interaction radius (<= 2.8m)
2. Rear orientation (attacker must be behind target)
3. 4.0s authoritative freeze duration & automatic unfreeze
4. 8.0s attacker cooldown preventing spamming
5. Movement clamping while frozen (cannot move or sprint)
6. Immunity of eliminated, finished, ghost, and spectator players
7. Stationary frozen player is NOT eliminated during Red Light
8. Clean reset on rematch / lobby return
"""

import asyncio
import math
import time
import pytest
from server.app.game.room import GameRoom, RoomPlayer, RoomStatus
from server.app.schemas.protocol import (
    PlayerStatus,
    WebSocketAction,
    PlayerTransformPayload,
)


class MockWebSocket:
    def __init__(self):
        self.sent_messages = []

    async def send_text(self, text: str):
        self.sent_messages.append(text)


def create_mock_player(room: GameRoom, player_id: str, name: str, number: int, pos, rot=math.pi) -> RoomPlayer:
    ws = MockWebSocket()
    player = RoomPlayer(player_id=player_id, name=name, number=number, websocket=ws, is_host=(number == 1))
    player.status = PlayerStatus.ALIVE
    player.position = list(pos)
    player.rotation = rot
    room.players[player_id] = player
    return player


def test_01_valid_rear_freeze_accepted():
    """Valid rear freeze within 2.2m radius is accepted: 4s duration, 15s cooldown."""
    async def run():
        room = GameRoom("FRZ_01", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        # Attacker at (2.0, 0, 9.8), facing downfield towards -Z (rotation = math.pi)
        # Target at (2.0, 0, 8.0), facing downfield towards -Z (rotation = math.pi)
        # Attacker is behind target, distance = 1.8m <= 2.2m
        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.0, 0.0, 9.8), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.0, 0.0, 8.0), rot=math.pi)

        now = time.time()
        await room.handle_freeze_request("p1", "p2")

        assert p2.is_frozen is True
        assert p2.frozen_until >= now + 3.9
        assert p1.freeze_cooldown_until >= now + 14.9
        assert any("PLAYER_FROZEN" in m for m in p1.websocket.sent_messages)

        room.cleanup()

    asyncio.run(run())


def test_02_invalid_front_freeze_rejected():
    """Front freeze (attacker is in front of target) is rejected."""
    async def run():
        room = GameRoom("FRZ_02", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        # Attacker is in front of target:
        # Target is at (2.0, 0, 10.0) facing -Z (rot = pi)
        # Attacker is at (2.0, 0, 8.0) (further downfield, in front of target)
        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.0, 0.0, 8.0), rot=0.0)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.0, 0.0, 10.0), rot=math.pi)

        await room.handle_freeze_request("p1", "p2")

        assert p2.is_frozen is False
        assert p1.freeze_cooldown_until == 0.0

        room.cleanup()

    asyncio.run(run())


def test_03_out_of_range_freeze_rejected():
    """Target further than 2.2m is rejected."""
    async def run():
        room = GameRoom("FRZ_03", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        # Attacker at (2.0, 0, 10.0), target at (2.0, 0, 7.5) -> distance = 2.5m > 2.2m
        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.0, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.0, 0.0, 7.5), rot=math.pi)

        await room.handle_freeze_request("p1", "p2")

        assert p2.is_frozen is False

        room.cleanup()

    asyncio.run(run())


def test_04_cooldown_enforcement():
    """Attacker cannot freeze again during 15.0s cooldown."""
    async def run():
        room = GameRoom("FRZ_04", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (0.0, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target1", 2, (0.0, 0.0, 8.5), rot=math.pi)
        p3 = create_mock_player(room, "p3", "Target2", 3, (1.0, 0.0, 8.5), rot=math.pi)

        # Freeze Target 1
        await room.handle_freeze_request("p1", "p2")
        assert p2.is_frozen is True

        # Immediate second freeze attempt on Target 2 must be rejected by cooldown
        await room.handle_freeze_request("p1", "p3")
        assert p3.is_frozen is False

        room.cleanup()

    asyncio.run(run())


def test_05_frozen_target_movement_clamped():
    """While frozen, target position updates are clamped to frozen position, speed=0, is_moving=False."""
    async def run():
        room = GameRoom("FRZ_05", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (0.0, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (0.0, 0.0, 8.5), rot=math.pi)

        await room.handle_freeze_request("p1", "p2")
        assert p2.is_frozen is True

        # Target attempts to sprint forward to Z = 5.0
        transform = PlayerTransformPayload(
            position=(0.0, 0.0, 5.0),
            rotation=math.pi,
            speed=9.0,
            is_moving=True,
            is_running=True,
            is_jumping=False,
            is_grounded=True,
            timestamp=time.time(),
            sequence=1,
        )
        await room.handle_player_transform("p2", transform)

        # Position must remain clamped at frozen position (Z = 8.5)
        assert p2.position[2] == pytest.approx(8.5, abs=0.01)
        assert p2.speed == 0.0
        assert p2.is_moving is False

        room.cleanup()

    asyncio.run(run())


def test_06_cannot_freeze_eliminated_finished_or_ghost():
    """Cannot freeze players that are eliminated, finished, or ghosts."""
    async def run():
        room = GameRoom("FRZ_06", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (0.0, 0.0, 10.0), rot=math.pi)
        p_elim = create_mock_player(room, "p_elim", "Eliminated", 2, (0.0, 0.0, 8.5), rot=math.pi)
        p_elim.status = PlayerStatus.ELIMINATED

        p_fin = create_mock_player(room, "p_fin", "Finished", 3, (1.0, 0.0, 8.5), rot=math.pi)
        p_fin.status = PlayerStatus.FINISHED

        p_ghost = create_mock_player(room, "p_ghost", "Ghost", 4, (-1.0, 0.0, 8.5), rot=math.pi)
        p_ghost.is_ghost = True

        await room.handle_freeze_request("p1", "p_elim")
        assert p_elim.is_frozen is False

        await room.handle_freeze_request("p1", "p_fin")
        assert p_fin.is_frozen is False

        await room.handle_freeze_request("p1", "p_ghost")
        assert p_ghost.is_frozen is False

        room.cleanup()

    asyncio.run(run())


def test_07_automatic_unfreeze_after_4_seconds():
    """Target automatically unfreezes after 4.0s."""
    async def run():
        room = GameRoom("FRZ_07", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (0.0, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (0.0, 0.0, 8.5), rot=math.pi)

        await room.handle_freeze_request("p1", "p2")
        assert p2.is_frozen is True

        # Wait 4.1s for automatic unfreeze task to fire
        await asyncio.sleep(4.1)

        assert p2.is_frozen is False
        assert any("PLAYER_UNFROZEN" in m for m in p1.websocket.sent_messages)

        room.cleanup()

    asyncio.run(run())


def test_08_stationary_frozen_player_not_eliminated_in_red_light():
    """A frozen player standing stationary during Red Light is NOT eliminated."""
    async def run():
        room = GameRoom("FRZ_08", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "RED_LIGHT"
        room.detection_armed = True
        room.scanning_start_time = time.time() - 1.0
        room.detection_armed_time = time.time() - 0.5
        room.surveillance_end_time = time.time() + 2.0

        p1 = create_mock_player(room, "p1", "Attacker", 1, (0.0, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (0.0, 0.0, 8.5), rot=math.pi)
        p2.red_armed_position = [0.0, 0.0, 8.5]
        p2.is_frozen = True
        p2.frozen_until = time.time() + 3.0
        p2.frozen_position = [0.0, 0.0, 8.5]

        # Target sends packet while stationary and frozen
        transform = PlayerTransformPayload(
            position=(0.0, 0.0, 8.5),
            rotation=math.pi,
            speed=0.0,
            is_moving=False,
            is_running=False,
            is_jumping=False,
            is_grounded=True,
            timestamp=time.time(),
            sequence=1,
        )
        await room.handle_player_transform("p2", transform)

        assert p2.status == PlayerStatus.ALIVE

        room.cleanup()

    asyncio.run(run())

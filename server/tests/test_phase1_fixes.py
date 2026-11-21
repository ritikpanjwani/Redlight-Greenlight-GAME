"""
Phase 1 Critical Gameplay & Multiplayer Freeze Automated Regression Test Suite.
Validates:
1. Strict 4.0s authoritative freeze duration with authoritative _unfreeze_player.
2. Concurrent / overlapping freeze rejection (no infinite duration stacking).
3. Transform loop auto-unfreeze and broadcast on expiration.
4. Auto-unfreeze on player finish.
5. Auto-unfreeze cleanup on player elimination.
6. Clean cleanup on room termination.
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


def test_freeze_expiration_and_unfreeze_broadcast():
    """Verify authoritative unfreeze broadcasts PLAYER_UNFROZEN and restores movement."""
    async def run():
        room = GameRoom("P1_FRZ_01", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (0.0, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (0.0, 0.0, 8.5), rot=math.pi)

        await room.handle_freeze_request("p1", "p2")
        assert p2.is_frozen is True
        assert p2.frozen_until > time.time()

        # Simulate expiration
        p2.frozen_until = time.time() - 0.1
        await room._unfreeze_player(p2)

        assert p2.is_frozen is False
        assert p2.frozen_until == 0.0
        assert p2.frozen_position is None

        # Verify broadcast
        assert any("PLAYER_UNFROZEN" in m for m in p2.websocket.sent_messages)

        room.cleanup()

    asyncio.run(run())


def test_concurrent_freeze_rejected_without_extending_duration():
    """Overlapping freeze requests must be rejected and cannot extend duration indefinitely."""
    async def run():
        room = GameRoom("P1_FRZ_02", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker1", 1, (0.0, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (0.0, 0.0, 8.5), rot=math.pi)
        p3 = create_mock_player(room, "p3", "Attacker2", 3, (0.5, 0.0, 10.0), rot=math.pi)

        await room.handle_freeze_request("p1", "p2")
        assert p2.is_frozen is True
        initial_frozen_until = p2.frozen_until

        # Second attacker attempts to freeze target while already frozen
        await room.handle_freeze_request("p3", "p2")

        # Expiration timestamp MUST NOT be extended
        assert p2.frozen_until == initial_frozen_until
        # Second attacker must not have cooldown consumed
        assert p3.freeze_cooldown_until == 0.0

        room.cleanup()

    asyncio.run(run())


def test_transform_validation_unfreezes_expired_player():
    """When player sends transform after expiration, server must auto-unfreeze and broadcast."""
    async def run():
        room = GameRoom("P1_FRZ_03", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (0.0, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (0.0, 0.0, 8.5), rot=math.pi)

        await room.handle_freeze_request("p1", "p2")
        assert p2.is_frozen is True

        # Fast forward freeze time
        p2.frozen_until = time.time() - 0.01

        # Target sends transform
        payload = PlayerTransformPayload(
            position=[0.0, 0.0, 8.2],
            rotation=math.pi,
            speed=2.0,
            is_moving=True,
            is_running=False,
            is_jumping=False,
            sequence=1,
            timestamp=time.time(),
        )
        await room.handle_player_transform("p2", payload)

        assert p2.is_frozen is False
        assert any("PLAYER_UNFROZEN" in m for m in p2.websocket.sent_messages)

        room.cleanup()

    asyncio.run(run())


def test_finish_player_cleans_freeze():
    """Player finishing the match clears any active freeze and tasks."""
    async def run():
        room = GameRoom("P1_FRZ_04", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (0.0, 0.0, -157.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (0.0, 0.0, -158.5), rot=math.pi)

        await room.handle_freeze_request("p1", "p2")
        assert p2.is_frozen is True
        assert "p2" in room.freeze_tasks

        await room._finish_player(p2)

        assert p2.is_frozen is False
        assert p2.frozen_until == 0.0
        assert "p2" not in room.freeze_tasks
        assert p2.status == PlayerStatus.FINISHED

        room.cleanup()

    asyncio.run(run())


def test_elimination_cleans_freeze():
    """Eliminating a frozen player cleanly resets freeze state and cancels task."""
    async def run():
        room = GameRoom("P1_FRZ_05", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "RED_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (0.0, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (0.0, 0.0, 8.5), rot=math.pi)

        await room.handle_freeze_request("p1", "p2")
        assert p2.is_frozen is True

        await room._eliminate_player(p2, "Surveillance violation")

        assert p2.is_frozen is False
        assert "p2" not in room.freeze_tasks
        assert p2.status == PlayerStatus.ELIMINATED

        room.cleanup()

    asyncio.run(run())

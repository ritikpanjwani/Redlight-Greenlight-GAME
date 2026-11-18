"""
Comprehensive Automated Test Suite for Phase 3: Multiplayer Grab and Throw System.
Validates authoritative server conditions: distance, rear angle, obstacles,
holding timeout, throw impulse, cooldowns, Red Light cancellation, and disconnect handling.
"""

import asyncio
import math
import time
import pytest
from server.app.game.room import GameRoom, RoomPlayer, RoomStatus
from server.app.schemas.protocol import (
    PlayerStatus,
    WebSocketAction,
)
from server.app.game.cover import STATIC_OBSTACLES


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


def test_01_valid_rear_grab_accepted():
    """Valid rear grab within 1.0-1.6m range in open lane is accepted with server interaction ID."""
    async def run():
        room = GameRoom("GRAB_01", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        # Attacker at (2.5, 0, 10), facing downfield towards -Z (rotation = Math.PI)
        # Target at (2.5, 0, 8.8), facing downfield towards -Z (rotation = Math.PI)
        # Attacker is behind target, distance = 1.2m
        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 8.8), rot=math.pi)

        await room.handle_grab_request("p1", "p2")

        assert len(room.active_interactions) == 1
        interaction = next(iter(room.active_interactions.values()))
        assert interaction["attacker_id"] == "p1"
        assert interaction["target_id"] == "p2"
        assert room.player_active_interaction.get("p1") == interaction["id"]
        assert room.player_active_interaction.get("p2") == interaction["id"]

    asyncio.run(run())


def test_02_invalid_front_grab_rejected():
    """Front grab (target facing attacker face-to-face) is rejected."""
    async def run():
        room = GameRoom("GRAB_02", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        # Attacker at (2.5, 0, 10) facing -Z (rot = pi)
        # Target at (2.5, 0, 8.8) facing +Z (rot = 0, facing directly at attacker)
        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 8.8), rot=0.0)

        await room.handle_grab_request("p1", "p2")

        assert len(room.active_interactions) == 0
        assert "p1" not in room.player_active_interaction
        assert any("behind" in m for m in p1.websocket.sent_messages)

    asyncio.run(run())


def test_03_out_of_range_grab_rejected():
    """Target too far away (> 1.8m) is rejected."""
    async def run():
        room = GameRoom("GRAB_03", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        # Attacker at (2.5, 0, 10), target at (2.5, 0, 7.5) -> distance = 2.5m
        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 7.5), rot=math.pi)

        await room.handle_grab_request("p1", "p2")

        assert len(room.active_interactions) == 0
        assert any("range" in m for m in p1.websocket.sent_messages)

    asyncio.run(run())


def test_04_obstacle_obstruction_rejected():
    """Cannot grab through an obstacle wall or barrier."""
    async def run():
        room = GameRoom("GRAB_04", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        # Wall defensive 1 at (-8.0, 1.1, -34.0), size (4.2, 2.2, 0.8), z in [-34.4, -33.6]
        # Place attacker south of wall at z = -33.2
        # Place target north of wall at z = -34.8
        # Distance = 1.6m, wall is right in between!
        p1 = create_mock_player(room, "p1", "Attacker", 1, (-8.0, 0.0, -33.2), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (-8.0, 0.0, -34.8), rot=math.pi)

        await room.handle_grab_request("p1", "p2")

        assert len(room.active_interactions) == 0
        assert any("obstacle" in m for m in p1.websocket.sent_messages)

    asyncio.run(run())


def test_05_grab_cooldown_enforced():
    """Attacker cannot grab again until 5-second cooldown elapses."""
    async def run():
        room = GameRoom("GRAB_05", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 8.8), rot=math.pi)

        # First grab
        await room.handle_grab_request("p1", "p2")
        interaction_id = room.player_active_interaction["p1"]

        # Throw immediately
        await room.handle_throw_request("p1", interaction_id, None)

        # Attacker now on 5s cooldown. Attempt second grab on target
        await room.handle_grab_request("p1", "p2")
        assert "p1" not in room.player_active_interaction
        assert any("cooldown" in m for m in p1.websocket.sent_messages)

    asyncio.run(run())


def test_06_hold_timeout_auto_throws():
    """If attacker holds target for 2.0s without throwing, auto-throw occurs."""
    async def run():
        room = GameRoom("GRAB_06", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 8.8), rot=math.pi)

        await room.handle_grab_request("p1", "p2")
        assert len(room.active_interactions) == 1

        # Wait for 2.05s expiry
        await asyncio.sleep(2.05)

        # Interaction must have auto-resolved
        assert len(room.active_interactions) == 0
        assert "p1" not in room.player_active_interaction
        assert "p2" not in room.player_active_interaction

    asyncio.run(run())


def test_07_controlled_throw_impulse():
    """Throw request applies controlled forward impulse and stumble duration."""
    async def run():
        room = GameRoom("GRAB_07", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 8.8), rot=math.pi)

        await room.handle_grab_request("p1", "p2")
        interaction_id = room.player_active_interaction["p1"]

        await room.handle_throw_request("p1", interaction_id, None)

        # Check THROW_RESULT broadcast on target's websocket
        throw_msg = next((m for m in p2.websocket.sent_messages if "THROW_RESULT" in m), None)
        assert throw_msg is not None
        assert "impulse" in throw_msg
        assert "stumble_duration" in throw_msg

    asyncio.run(run())


def test_08_red_light_restrictions():
    """Grabbing rejected during Red Light, and active grabs cancelled when Red Light begins."""
    async def run():
        room = GameRoom("GRAB_08", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 8.8), rot=math.pi)

        # Grab during green light
        await room.handle_grab_request("p1", "p2")
        assert len(room.active_interactions) == 1

        # Transition to Red Light
        await room._transition_to_red_light()

        # Active interaction must be cancelled immediately!
        assert len(room.active_interactions) == 0
        assert "p1" not in room.player_active_interaction
        assert "p2" not in room.player_active_interaction

        # New grab during Red Light must be rejected
        await room.handle_grab_request("p1", "p2")
        assert len(room.active_interactions) == 0
        assert any("Red Light" in m for m in p1.websocket.sent_messages)

    asyncio.run(run())


def test_09_disconnect_during_grab_cancels_cleanly():
    """If attacker or target disconnects while grabbed, interaction is cleanly cancelled."""
    async def run():
        room = GameRoom("GRAB_09", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 8.8), rot=math.pi)

        await room.handle_grab_request("p1", "p2")
        assert len(room.active_interactions) == 1

        # Attacker disconnects
        room.mark_player_disconnected("p1")
        await asyncio.sleep(0.01)

        # Interaction cancelled, target freed
        assert len(room.active_interactions) == 0
        assert "p2" not in room.player_active_interaction

    asyncio.run(run())


def test_10_multiple_attackers_cannot_grab_same_target():
    """A target already grabbed cannot be grabbed by another attacker."""
    async def run():
        room = GameRoom("GRAB_10", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker1", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 8.8), rot=math.pi)
        p3 = create_mock_player(room, "p3", "Attacker2", 3, (2.8, 0.0, 9.8), rot=math.pi)

        # Attacker 1 grabs target
        await room.handle_grab_request("p1", "p2")
        assert room.player_active_interaction.get("p2") is not None

        # Attacker 2 attempts to grab same target
        await room.handle_grab_request("p3", "p2")
        assert "p3" not in room.player_active_interaction
        assert any("already" in m for m in p3.websocket.sent_messages)

    asyncio.run(run())


def test_11_rematch_reset_cleans_up_all_interactions():
    """Rematch reset completely purges all active interactions and cooldowns."""
    async def run():
        room = GameRoom("GRAB_11", "p1")
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        p1 = create_mock_player(room, "p1", "Attacker", 1, (2.5, 0.0, 10.0), rot=math.pi)
        p2 = create_mock_player(room, "p2", "Target", 2, (2.5, 0.0, 8.8), rot=math.pi)

        await room.handle_grab_request("p1", "p2")
        assert len(room.active_interactions) == 1

        # Host resets room to lobby
        room.reset_to_lobby("p1")

        assert len(room.active_interactions) == 0
        assert len(room.player_active_interaction) == 0
        assert len(room.player_grab_cooldowns) == 0
        assert room.status == RoomStatus.LOBBY

    asyncio.run(run())

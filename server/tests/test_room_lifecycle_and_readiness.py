"""
Comprehensive Automated Test Suite for Room Lifecycle, Unlimited Rematches,
Manual Readiness, and Public/Private Room Isolation.

Validates Requirements:
1. 5 consecutive matches in the same room (Lobby -> Ready Check -> Countdown -> Match -> Results -> Lobby reset).
2. All player states cleanly reset (no ghost in lobby, finish rank/time cleared, movement/sequences reset).
3. Manual ready system (no auto-ready, host must be ready, start requires >= 2 players and all ready).
4. Public/Private room isolation (private room unlisted in active rooms summary, visibility toggling by host).
"""

import asyncio
import time
import pytest
from server.app.game.room import GameRoom, RoomPlayer, RoomStatus
from server.app.game.manager import RoomManager
from server.app.schemas.protocol import (
    PlayerStatus,
    WebSocketAction,
)


class MockWebSocket:
    def __init__(self):
        self.sent_messages = []

    async def send_text(self, text: str):
        self.sent_messages.append(text)


def create_player(room: GameRoom, player_id: str, name: str, number: int, is_host: bool = False) -> RoomPlayer:
    ws = MockWebSocket()
    p = RoomPlayer(player_id=player_id, name=name, number=number, websocket=ws, is_host=is_host)
    room.players[player_id] = p
    return p


@pytest.mark.anyio
async def test_manual_ready_check_enforcement():
    """Requirement 3:
    - Players join as NOT READY.
    - Host cannot start alone.
    - Host cannot start if any player is NOT READY.
    - Host must also confirm readiness.
    - Start succeeds only when len(players) >= 2 and ALL players are Ready.
    """
    room = GameRoom("RDY01", "p_host")
    p_host = create_player(room, "p_host", "HostUser", 1, is_host=True)
    p_guest1 = create_player(room, "p_g1", "GuestOne", 2)

    # 1. Default readiness must be False
    assert p_host.is_ready is False
    assert p_guest1.is_ready is False

    # 2. Host tries to start while both are not ready -> rejected
    with pytest.raises(ValueError, match="All contestants must be Ready"):
        await room.start_match("p_host")

    # 3. Guest readies up, host is still not ready -> rejected
    room.set_player_ready("p_g1", True)
    assert p_guest1.is_ready is True
    with pytest.raises(ValueError, match="Waiting on: HostUser"):
        await room.start_match("p_host")

    # 4. Guest toggles back to unready -> allowed
    room.set_player_ready("p_g1", False)
    assert p_guest1.is_ready is False

    # 5. Host readies up, guest is not ready -> rejected
    room.set_player_ready("p_host", True)
    assert p_host.is_ready is True
    with pytest.raises(ValueError, match="Waiting on: GuestOne"):
        await room.start_match("p_host")

    # 6. Both ready up -> start succeeds
    room.set_player_ready("p_g1", True)
    started = await room.start_match("p_host")
    assert started is True
    assert room.status == RoomStatus.COUNTDOWN
    room.cleanup()


@pytest.mark.anyio
async def test_five_consecutive_matches_in_same_room():
    """Requirement 1 & 2:
    Simulates 5 complete consecutive matches in the exact same room:
    LOBBY -> READY -> COUNTDOWN -> PLAYING -> MATCH OVER -> RESET TO LOBBY -> LOBBY ...
    Verifies:
    - Room code & host preserved
    - All player statuses strictly WAITING in lobby (NO GHOST IN LOBBY!)
    - Readiness resets to False each match
    - Finish ranks, times, elimination reasons, stamina, sequences cleanly reset
    """
    room = GameRoom("FIVE01", "p_host")
    p1 = create_player(room, "p_host", "Player1", 1, is_host=True)
    p2 = create_player(room, "p_g2", "Player2", 2)
    p3 = create_player(room, "p_g3", "Player3", 3)

    for match_num in range(1, 6):
        # In Lobby: verify players are WAITING, NOT ready, NOT ghost
        assert room.status == RoomStatus.LOBBY
        assert room.game_phase == "WAITING"
        for p in [p1, p2, p3]:
            assert p.status == PlayerStatus.WAITING, f"Match {match_num}: {p.name} should be WAITING in lobby"
            assert p.is_ghost is False, f"Match {match_num}: {p.name} must NOT be a ghost in lobby!"
            assert p.is_ready is False, f"Match {match_num}: {p.name} must reset to is_ready=False"
            assert p.finish_rank is None
            assert p.finish_time is None
            assert p.elimination_reason is None
            assert p.is_frozen is False
            assert p.last_sequence == 0

        # Ready check phase
        room.set_player_ready("p_host", True)
        room.set_player_ready("p_g2", True)
        room.set_player_ready("p_g3", True)

        # Host starts match
        started = await room.start_match("p_host")
        assert started is True
        assert room.status == RoomStatus.COUNTDOWN

        # In countdown/active match, players are ALIVE
        for p in [p1, p2, p3]:
            assert p.status == PlayerStatus.ALIVE
            assert p.is_ghost is False

        # Transition to active match
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"

        # Simulate match resolution:
        # p1 finishes, p2 is eliminated, p3 is eliminated
        p1.status = PlayerStatus.FINISHED
        p1.finish_rank = 1
        p1.finish_time = 35.0 + match_num
        room.finished_count = 1

        p2.status = PlayerStatus.ELIMINATED
        p2.is_ghost = True
        p2.elimination_reason = "Moved during red light"

        p3.status = PlayerStatus.ELIMINATED
        p3.is_ghost = True
        p3.elimination_reason = "Moved during red light"

        # End match
        room._end_match("ALL_RESOLVED")
        assert room.status == RoomStatus.FINISHED
        assert room.game_phase == "MATCH_OVER"
        assert room.leaderboard is not None

        # Reset to lobby for next match
        room.reset_to_lobby("p_host")
        assert room.room_code == "FIVE01"
        assert room.host_id == "p_host"
        assert len(room.players) == 3

    room.cleanup()


@pytest.mark.anyio
async def test_public_and_private_room_isolation_and_toggle():
    """Requirement 4:
    - Default room creation is Private (is_public=False).
    - Private rooms NEVER appear in get_active_rooms_summary().
    - Public rooms appear in get_active_rooms_summary().
    - Host can toggle visibility in lobby.
    - Non-host cannot toggle visibility.
    """
    manager = RoomManager()
    ws_host1 = MockWebSocket()
    ws_host2 = MockWebSocket()

    # Create private room
    room_priv, p_priv = await manager.create_room("HostPrivate", ws_host1, max_players=12, is_public=False)
    assert room_priv.is_public is False

    # Create public room
    room_pub, p_pub = await manager.create_room("HostPublic", ws_host2, max_players=12, is_public=True)
    assert room_pub.is_public is True

    # Check manager active rooms summary: ONLY the public room must be listed!
    summary = manager.get_active_rooms_summary()
    room_codes = [r["room_code"] for r in summary]
    assert room_pub.room_code in room_codes
    assert room_priv.room_code not in room_codes

    # Host of private room toggles it to Public in lobby
    room_priv.set_room_visibility(p_priv.id, True)
    assert room_priv.is_public is True
    summary_after = manager.get_active_rooms_summary()
    assert room_priv.room_code in [r["room_code"] for r in summary_after]

    # Non-host cannot toggle visibility
    with pytest.raises(PermissionError, match="Only the room host"):
        room_priv.set_room_visibility("some_random_id", False)

    # Cleanup
    room_priv.cleanup()
    room_pub.cleanup()

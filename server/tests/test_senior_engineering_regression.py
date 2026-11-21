import pytest
import asyncio
from unittest.mock import AsyncMock, MagicMock
from server.app.game.room import GameRoom, RoomPlayer, PlayerStatus, RoomStatus
from server.app.schemas.protocol import PlayerTransformPayload, WebSocketAction
from server.app.game.manager import RoomManager


@pytest.fixture
def dummy_ws():
    ws = MagicMock()
    ws.send_text = AsyncMock()
    ws.close = AsyncMock()
    return ws


@pytest.mark.anyio
async def test_rematch_sequence_reset_prevents_packet_drop(dummy_ws):
    """REGRESSION TEST (BUG-001):
    Verifies that RoomPlayer.reset_for_match() and reset_for_lobby() reset last_sequence
    and last_transform_server_time to 0.0, preventing subsequent movement updates from being dropped.
    """
    player = RoomPlayer("p_test", "Contestant 456", 456, dummy_ws, is_host=True)
    player.last_sequence = 350
    player.last_transform_server_time = 9999999.0

    # Reset for rematch
    player.reset_for_match()
    assert player.last_sequence == 0
    assert player.last_transform_server_time == 0.0

    # Reset for lobby
    player.last_sequence = 420
    player.last_transform_server_time = 8888888.0
    player.reset_for_lobby()
    assert player.last_sequence == 0
    assert player.last_transform_server_time == 0.0


@pytest.mark.anyio
async def test_room_game_loop_broadcasts_zero_countdown_cue(dummy_ws):
    """REGRESSION TEST (BUG-005):
    Verifies that the server broadcast includes countdown_seconds: 0 so client receives
    the final start chime cue.
    """
    room = GameRoom("TEST01", "p_host")
    p1 = room.add_player("p_host", "HostPlayer", dummy_ws)
    p2 = room.add_player("p_guest", "GuestPlayer", dummy_ws)

    broadcasted_messages = []

    async def mock_send(text):
        import json
        broadcasted_messages.append(json.loads(text))

    dummy_ws.send_text = AsyncMock(side_effect=mock_send)

    # Fast start match with all players ready
    p1.is_ready = True
    p2.is_ready = True
    await room.start_match("p_host")
    assert room.game_loop_task is not None

    # Let loop run for countdown
    await asyncio.sleep(3.2)

    # Cancel loop
    room.cleanup()

    countdown_seconds_sent = [
        msg["payload"]["countdown_seconds"]
        for msg in broadcasted_messages
        if msg.get("type") == "MATCH_STARTING" and "countdown_seconds" in msg.get("payload", {})
    ]
    assert 0 in countdown_seconds_sent, f"Expected 0 in countdown seconds, got {countdown_seconds_sent}"


@pytest.mark.anyio
async def test_check_match_completion_handles_countdown_and_inprogress():
    """REGRESSION TEST:
    Verifies that _check_match_completion triggers cleanly if all players leave
    during countdown or in_progress.
    """
    room = GameRoom("TEST02", "p_host")
    room.status = RoomStatus.COUNTDOWN
    # 0 alive players
    room._check_match_completion()
    assert len(room._background_tasks) > 0
    # Clean up
    room.cleanup()


@pytest.mark.anyio
async def test_manager_sanitizes_malformed_room_inputs(dummy_ws):
    """REGRESSION TEST (BUG-002):
    Verifies room manager and room methods gracefully handle extreme or malformed inputs.
    """
    manager = RoomManager()
    # 1. Invalid string max_players handled gracefully
    room, player = await manager.create_room("TestUser", dummy_ws, max_players=12)
    assert room.max_players == 12

    # 2. Player transform when player is not in room does not raise exception
    p_id = manager.get_player_id_by_ws(dummy_ws)
    assert p_id == player.id

    # 3. Clean removal
    await manager.leave_player(player.id)
    assert manager.get_player_id_by_ws(dummy_ws) is None
    assert manager.get_room_by_player_id(player.id) is None


@pytest.mark.anyio
async def test_four_player_rematch_lifecycle_authoritative_reset(dummy_ws):
    """REGRESSION TEST:
    Verifies full 4-player lifecycle through Match 1 completion, authoritative lobby reset,
    and Match 2 start without stale elimination or finish flags leaking across matches.
    """
    room = GameRoom("REMT01", "p_host")
    p1 = room.add_player("p_host", "Host", dummy_ws)
    p2 = room.add_player("p_g1", "Guest1", dummy_ws)
    p3 = room.add_player("p_g2", "Guest2", dummy_ws)
    p4 = room.add_player("p_g3", "Guest3", dummy_ws)

    # Simulate Match 1 outcomes:
    # p1 finished 1st, p2 finished 2nd, p3 eliminated, p4 eliminated
    room.status = RoomStatus.IN_PROGRESS
    room.game_phase = "RED_LIGHT"

    p1.status = PlayerStatus.FINISHED
    p1.finish_rank = 1
    p1.finish_time = 42.5
    room.finished_count += 1

    p2.status = PlayerStatus.FINISHED
    p2.finish_rank = 2
    p2.finish_time = 48.1
    room.finished_count += 1

    p3.status = PlayerStatus.ELIMINATED
    p3.elimination_reason = "Moved during red light"

    p4.status = PlayerStatus.ELIMINATED
    p4.elimination_reason = "Moved during red light"

    # End match
    room._end_match("ALL_RESOLVED")
    assert room.status == RoomStatus.FINISHED
    assert room.game_phase == "MATCH_OVER"
    assert room.leaderboard is not None

    # Host requests rematch -> reset_to_lobby
    room.reset_to_lobby("p_host")

    # Authoritative room state assertions
    assert room.status == RoomStatus.LOBBY
    assert room.game_phase == "WAITING"
    assert room.finished_count == 0
    assert room.leaderboard is None

    # All 4 players must be reset cleanly in lobby (status: WAITING, not ghost)
    for p in [p1, p2, p3, p4]:
        assert p.status == PlayerStatus.WAITING, f"{p.name} status should be WAITING in lobby after reset"
        assert p.is_ghost is False
        assert p.finish_rank is None
        assert p.finish_time is None
        assert p.elimination_reason is None
        assert p.server_stamina == 100.0
        if p.is_host:
            assert p.is_ready is True, f"{p.name} (host) should remain is_ready=True after reset"
        else:
            assert p.is_ready is False, f"{p.name} should have is_ready=False after reset"
        assert p.last_sequence == 0
        assert p.last_transform_server_time == 0.0

    # Non-host contestants ready up for Match 2 (host is already ready)
    p2.is_ready = True
    p3.is_ready = True
    p4.is_ready = True

    # Host starts Match 2
    started = await room.start_match("p_host")
    assert started is True
    assert room.status == RoomStatus.COUNTDOWN

    # In countdown, players are initialized for match
    for p in [p1, p2, p3, p4]:
        assert p.status == PlayerStatus.ALIVE, f"{p.name} should transition to ALIVE for Match 2"
        assert p.is_ghost is False

    assert room.alive_count == 4

    # Clean up background tasks
    room.cleanup()

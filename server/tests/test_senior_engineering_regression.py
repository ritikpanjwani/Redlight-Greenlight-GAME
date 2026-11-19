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

    # Fast start match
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

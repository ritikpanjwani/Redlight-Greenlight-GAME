import pytest
import asyncio
from fastapi.testclient import TestClient
from server.app.main import app
from server.app.game.manager import room_manager
from server.app.game.room import GameRoom, RoomStatus, PlayerStatus
from server.app.schemas.room import validate_player_name
from server.app.schemas.protocol import WebSocketAction

client = TestClient(app)


def test_sec_001_cors_allowed_and_rejected():
    """SEC-001: Explicit origins permitted, unapproved origins do not receive CORS headers."""
    # Test allowed origin
    res_allowed = client.options(
        "/api/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert res_allowed.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert res_allowed.headers.get("access-control-allow-credentials") == "true"

    # Test unapproved origin
    res_unapproved = client.options(
        "/api/health",
        headers={
            "Origin": "http://malicious-site.com",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in res_unapproved.headers


def test_sec_002_player_name_validation():
    """SEC-002: Player name 2-16 chars, alphanumeric/spaces/underscores/hyphens, no scripts."""
    # Valid names
    assert validate_player_name("ApexRunner") == "ApexRunner"
    assert validate_player_name("  Player_01  ") == "Player_01"  # Trimmed
    assert validate_player_name("A-B_C 123") == "A-B_C 123"
    assert validate_player_name("PX") == "PX"
    assert validate_player_name("1234567890123456") == "1234567890123456"

    # Invalid names
    with pytest.raises(ValueError, match="cannot be empty"):
        validate_player_name("   ")
    with pytest.raises(ValueError, match="cannot be empty"):
        validate_player_name("")
    with pytest.raises(ValueError, match="between 2 and 16 characters"):
        validate_player_name("X")
    with pytest.raises(ValueError, match="between 2 and 16 characters"):
        validate_player_name("ThisNameIsWayTooLongForGame")
    with pytest.raises(ValueError, match="may only contain"):
        validate_player_name("<script>")
    with pytest.raises(ValueError, match="may only contain"):
        validate_player_name("Player@123!")


def test_ui_001_no_mock_rooms_in_lobby():
    """UI-001: /api/rooms returns only real active rooms and [] when empty."""
    res = client.get("/api/rooms")
    assert res.status_code == 200
    rooms = res.json()
    assert isinstance(rooms, list)
    for r in rooms:
        assert r["room_code"] not in ("SURV88", "RED456")


def test_net_001_room_cleanup_on_abandonment():
    """NET-001: Leaving room cleans up room_manager.rooms completely."""
    with client.websocket_connect("/api/ws") as ws:
        _ = ws.receive_json()  # Handshake
        # Create room
        ws.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "HostPlayer"}})
        joined = ws.receive_json()
        assert joined["type"] == WebSocketAction.ROOM_JOINED
        room_code = joined["payload"]["room_code"]
        assert room_code in room_manager.rooms

        # Leave room
        ws.send_json({"type": WebSocketAction.LEAVE_ROOM, "payload": {}})
        left = ws.receive_json()
        assert left["type"] == "ROOM_LEFT"

        # Verify room removed from room_manager
        assert room_code not in room_manager.rooms


@pytest.mark.anyio
async def test_net_002_background_task_cleanup():
    """NET-002: async_cleanup cancels tracked background tasks without leaving dangling tasks."""
    room = GameRoom(room_code="TEST99", host_id="p_test1")

    async def long_running():
        await asyncio.sleep(100.0)

    task = room.schedule_task(long_running())
    assert task is not None
    assert task in room._background_tasks
    assert not task.done()

    # Trigger async cleanup
    await room.async_cleanup()
    assert room.is_closing is True
    assert task.cancelled()


@pytest.mark.anyio
async def test_game_001_match_timeout_leaderboard():
    """GAME-001: Players remaining ALIVE on timeout become ELIMINATED ('Time expired') and appear on leaderboard."""
    room = GameRoom(room_code="TIMEO1", host_id="p_host")
    # Add dummy player
    p1 = room.add_player("p_host", "PlayerOne", None)
    p2 = room.add_player("p_two", "PlayerTwo", None)

    # Start match state
    room.status = RoomStatus.IN_PROGRESS
    p1.status = PlayerStatus.ALIVE
    p2.status = PlayerStatus.ALIVE

    # End match due to timeout
    room._end_match("TIME_EXPIRED")

    assert room.status == RoomStatus.FINISHED
    assert p1.status == PlayerStatus.ELIMINATED
    assert p1.elimination_reason == "Time expired"
    assert p2.status == PlayerStatus.ELIMINATED
    assert p2.elimination_reason == "Time expired"

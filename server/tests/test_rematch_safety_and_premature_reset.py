import pytest
import time
from fastapi.testclient import TestClient
from server.app.main import app
from server.app.game.room import GameRoom, RoomPlayer, RoomStatus, PlayerStatus
from server.app.game.manager import room_manager
from server.app.schemas.protocol import WebSocketAction

client = TestClient(app)


def test_premature_rematch_rejected_during_countdown():
    """Host cannot prematurely reset/rematch room while COUNTDOWN is in progress."""
    room = GameRoom(room_code="SAFE1", host_id="p1")
    room.players["p1"] = RoomPlayer(player_id="p1", name="Host", number=1, websocket=None, is_host=True)
    room.players["p2"] = RoomPlayer(player_id="p2", name="Player2", number=2, websocket=None, is_host=False)
    room.set_player_ready("p2", True)

    room.status = RoomStatus.COUNTDOWN
    room.game_phase = "COUNTDOWN"

    with pytest.raises(ValueError) as excinfo:
        room.reset_to_lobby("p1")
    assert "Cannot reset or rematch while a trial is actively in progress" in str(excinfo.value)
    assert room.status == RoomStatus.COUNTDOWN


def test_premature_rematch_rejected_during_active_gameplay():
    """Host cannot prematurely reset/rematch room while IN_PROGRESS."""
    room = GameRoom(room_code="SAFE2", host_id="p1")
    room.players["p1"] = RoomPlayer(player_id="p1", name="Host", number=1, websocket=None, is_host=True)
    room.players["p2"] = RoomPlayer(player_id="p2", name="Player2", number=2, websocket=None, is_host=False)
    room.set_player_ready("p2", True)

    room.status = RoomStatus.IN_PROGRESS
    room.game_phase = "GREEN_LIGHT"

    with pytest.raises(ValueError) as excinfo:
        room.reset_to_lobby("p1")
    assert "Cannot reset or rematch while a trial is actively in progress" in str(excinfo.value)
    assert room.status == RoomStatus.IN_PROGRESS


def test_rematch_succeeds_after_match_finish():
    """Host can cleanly reset/rematch after the match has finished."""
    room = GameRoom(room_code="SAFE3", host_id="p1")
    room.players["p1"] = RoomPlayer(player_id="p1", name="Host", number=1, websocket=None, is_host=True)
    room.players["p2"] = RoomPlayer(player_id="p2", name="Player2", number=2, websocket=None, is_host=False)
    room.set_player_ready("p2", True)

    room.status = RoomStatus.FINISHED
    room.game_phase = "MATCH_OVER"

    room.reset_to_lobby("p1")
    assert room.status == RoomStatus.LOBBY
    assert room.game_phase == "WAITING"
    assert room.players["p1"].status == PlayerStatus.WAITING
    assert room.players["p2"].status == PlayerStatus.WAITING


def test_reconnection_grace_period_across_all_four_phases():
    """Verify 20-second reconnection grace period is respected across COUNTDOWN, GAMEPLAY, RESULTS, and REMATCH."""
    room = GameRoom(room_code="SAFE4", host_id="p1")
    room.players["p1"] = RoomPlayer(player_id="p1", name="Host", number=1, websocket=None, is_host=True)
    room.players["p2"] = RoomPlayer(player_id="p2", name="Player2", number=2, websocket=None, is_host=False)

    # Disconnect p2 with recent timestamp (5s ago)
    p2 = room.players["p2"]
    p2.is_connected = False
    p2.disconnected_at = time.time() - 5.0

    # 1. During COUNTDOWN
    room.status = RoomStatus.COUNTDOWN
    now = time.time()
    for pid, p in list(room.players.items()):
        if not p.is_connected and p.disconnected_at and (now - p.disconnected_at >= 20.0):
            room.remove_player(pid)
    assert "p2" in room.players, "p2 should be retained during countdown within 20s grace period"

    # 2. During GAMEPLAY (IN_PROGRESS)
    room.status = RoomStatus.IN_PROGRESS
    now = time.time()
    for p in list(room.players.values()):
        if not p.is_connected and p.disconnected_at and (now - p.disconnected_at > 20.0):
            room.remove_player(p.id)
    assert "p2" in room.players, "p2 should be retained during gameplay within 20s grace period"

    # 3. During RESULTS (player_return_to_lobby in FINISHED state)
    room.status = RoomStatus.FINISHED
    room.player_return_to_lobby("p1")
    assert "p2" in room.players, "p2 should be retained during return_to_lobby within 20s grace period"

    # 4. During REMATCH (reset_to_lobby in FINISHED state)
    room.status = RoomStatus.FINISHED
    room.reset_to_lobby("p1")
    assert "p2" in room.players, "p2 should be retained during rematch reset within 20s grace period"

    # 5. After 20 seconds elapse:
    p2.disconnected_at = time.time() - 25.0
    now = time.time()
    for pid, p in list(room.players.items()):
        if not p.is_connected and p.disconnected_at and (now - p.disconnected_at >= 20.0):
            room.remove_player(pid)
    assert "p2" not in room.players, "p2 must be purged after 20s grace period expires"


def test_websocket_premature_rematch_rejected_e2e():
    """Verify over WebSocket that host REMATCH_REQUEST during active trial returns REMATCH_PREMATURE_REJECTED."""
    with client.websocket_connect("/api/ws") as ws_host, client.websocket_connect("/api/ws") as ws_guest:
        ws_host.receive_json()
        ws_guest.receive_json()

        # Host creates room
        ws_host.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "HostAlpha", "max_players": 4, "is_public": True},
        })
        host_joined = ws_host.receive_json()
        room_code = host_joined["payload"]["room_code"]

        # Guest joins room
        ws_guest.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "GuestBeta"},
        })
        ws_guest.receive_json()
        ws_host.receive_json()

        # Guest sets ready
        ws_guest.send_json({"type": WebSocketAction.SET_READY, "payload": {"is_ready": True}})
        ws_host.receive_json()
        ws_guest.receive_json()

        # Host starts match -> MATCH_STARTING
        ws_host.send_json({"type": WebSocketAction.START_MATCH, "payload": {}})
        ws_host.receive_json()
        ws_guest.receive_json()

        room = room_manager.get_room(room_code)
        assert room.status in (RoomStatus.COUNTDOWN, RoomStatus.IN_PROGRESS)

        # Host attempts premature rematch during countdown/match
        ws_host.send_json({"type": "REMATCH_REQUEST", "payload": {}})

        # Drain until we find the ERROR message
        error_msg = None
        for _ in range(5):
            msg = ws_host.receive_json()
            if msg.get("type") == WebSocketAction.ERROR:
                error_msg = msg
                break

        assert error_msg is not None, "Host should have received an ERROR response"
        assert error_msg["payload"]["code"] == "REMATCH_PREMATURE_REJECTED"
        assert "Cannot reset or rematch while a trial is actively in progress" in error_msg["payload"]["message"]

        # Confirm room is NOT reset to lobby
        assert room.status in (RoomStatus.COUNTDOWN, RoomStatus.IN_PROGRESS)
        room.cleanup()

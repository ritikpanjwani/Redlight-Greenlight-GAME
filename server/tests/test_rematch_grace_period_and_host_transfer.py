import asyncio
import time
import pytest
from fastapi.testclient import TestClient

from server.app.main import app
from server.app.game.room import GameRoom, RoomPlayer, RoomStatus, PlayerStatus
from server.app.game.manager import room_manager
from server.app.schemas.protocol import WebSocketAction

client = TestClient(app)

def test_rematch_cleanup_preserves_disconnected_player_during_20s_grace_period():
    """Verify rematch cleanup NEVER removes a disconnected player during their 20s grace period."""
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
        host_id = host_joined["payload"]["player_id"]

        # Guest joins room
        ws_guest.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "GuestBeta"},
        })
        guest_joined = ws_guest.receive_json()
        guest_id = guest_joined["payload"]["player_id"]
        guest_token = guest_joined["payload"]["reconnect_token"]
        ws_host.receive_json()  # host receives PLAYER_JOINED

        room = room_manager.get_room(room_code)
        assert room is not None
        assert guest_id in room.players

        # Guest sets ready
        ws_guest.send_json({"type": WebSocketAction.SET_READY, "payload": {"is_ready": True}})
        ws_host.receive_json()
        ws_guest.receive_json()

        # Host starts match
        ws_host.send_json({"type": WebSocketAction.START_MATCH, "payload": {}})
        ws_host.receive_json()  # MATCH_STARTING
        ws_guest.receive_json() # MATCH_STARTING

        # Guest unexpectedly drops connection during match
        ws_guest.close()
        time.sleep(0.15)

        # Confirm guest is preserved in disconnected grace state
        assert guest_id in room.players
        assert room.players[guest_id].is_connected is False
        assert room.players[guest_id].disconnected_at is not None
        disconnect_time = room.players[guest_id].disconnected_at

        # Match finishes and host resets to lobby / rematch cleanup runs at t = 1.0s (within 20s grace period)
        room.status = RoomStatus.FINISHED
        room.reset_to_lobby(host_id)

        # CRITICAL ASSERTION: Guest MUST NOT be removed during their 20s grace period!
        assert guest_id in room.players, "Disconnected player must NOT be purged by rematch cleanup within 20s grace period"
        assert room.players[guest_id].is_connected is False
        assert room.players[guest_id].reconnect_token == guest_token

        # Player reconnects with their valid token on a new WebSocket
        with client.websocket_connect("/api/ws") as ws_guest_new:
            ws_guest_new.receive_json()
            ws_guest_new.send_json({
                "type": WebSocketAction.RECONNECT_ROOM,
                "payload": {
                    "room_code": room_code,
                    "player_id": guest_id,
                    "reconnect_token": guest_token,
                },
            })
            reconnected = ws_guest_new.receive_json()
            assert reconnected["type"] == WebSocketAction.RECONNECTED
            assert reconnected["payload"]["player_id"] == guest_id

            # Guest is now restored
            assert room.players[guest_id].is_connected is True
            assert room.players[guest_id].disconnected_at is None


def test_rematch_cleanup_purges_only_after_20s_grace_period_expiry():
    """Verify rematch cleanup prunes disconnected contestants ONLY after 20s expiry."""
    room = GameRoom("GRACE01", "p_host")
    p_host = RoomPlayer(player_id="p_host", name="HostUser", number=1, websocket=None, is_host=True)
    p_guest = RoomPlayer(player_id="p_guest", name="GuestUser", number=2, websocket=None, is_host=False)
    p_guest3 = RoomPlayer(player_id="p_guest3", name="GuestThree", number=3, websocket=None, is_host=False)

    room.players["p_host"] = p_host
    room.players["p_guest"] = p_guest
    room.players["p_guest3"] = p_guest3

    now = time.time()
    # Guest 2 disconnected 5s ago (within 20s grace period)
    p_guest.is_connected = False
    p_guest.disconnected_at = now - 5.0

    # Guest 3 disconnected 25s ago (EXPIRED > 20s)
    p_guest3.is_connected = False
    p_guest3.disconnected_at = now - 25.0

    # Execute rematch cleanup
    room.reset_to_lobby("p_host")

    # Guest 2 must still be present (grace active)
    assert "p_guest" in room.players
    assert room.players["p_guest"].is_connected is False

    # Guest 3 must be purged (grace expired)
    assert "p_guest3" not in room.players


def test_host_migration_on_expiry_and_explicit_departure():
    """Verify host transfer occurs correctly when host expires or explicitly leaves."""
    room = GameRoom("MIGRATE1", "p_host")
    p_host = RoomPlayer(player_id="p_host", name="OriginalHost", number=1, websocket=None, is_host=True)
    p_guest = RoomPlayer(player_id="p_guest", name="NextInLine", number=2, websocket=None, is_host=False)

    room.players["p_host"] = p_host
    room.players["p_guest"] = p_guest

    now = time.time()
    # Host disconnected 22s ago (expired)
    p_host.is_connected = False
    p_host.disconnected_at = now - 22.0

    # Cleanup in start_match
    p_guest.is_ready = True
    # Host expires and is removed -> NextInLine becomes host and is marked ready
    new_host = room.remove_player("p_host")

    assert new_host == "p_guest"
    assert room.host_id == "p_guest"
    assert p_guest.is_host is True
    assert p_guest.is_ready is True
    assert "p_host" not in room.players

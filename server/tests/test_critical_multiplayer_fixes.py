import pytest
import time
from fastapi.testclient import TestClient
from server.app.main import app
from server.app.game.manager import room_manager
from server.app.game.room import GameRoom, RoomPlayer, PlayerStatus, RoomStatus
from server.app.schemas.protocol import WebSocketAction

client = TestClient(app)


def test_invalid_room_code_http_returns_404():
    """Nonexistent room code on /api/rooms/join returns 404 with 'Room doesn't exist.'"""
    res = client.post("/api/rooms/join", json={"room_code": "NOPE99", "player_name": "TestRunner"})
    assert res.status_code == 404
    assert res.json()["detail"] == "Room doesn't exist."


def test_full_room_code_http_returns_400():
    """Full room on /api/rooms/join returns 400 with 'Room is full.'"""
    code = "FULLRM"
    room = GameRoom(room_code=code, host_id="p1", max_players=2)
    room.add_player("p1", "Player1", None)
    room.add_player("p2", "Player2", None)
    room_manager.rooms[code] = room

    try:
        res = client.post("/api/rooms/join", json={"room_code": code, "player_name": "Player3"})
        assert res.status_code == 400
        assert res.json()["detail"] in ("Room Full.", "Room is full.")
    finally:
        room_manager.rooms.pop(code, None)


def test_in_progress_room_http_returns_400():
    """In-progress match on /api/rooms/join returns 400 with 'Match is already in progress.'"""
    code = "PROGRM"
    room = GameRoom(room_code=code, host_id="p1", max_players=6)
    room.add_player("p1", "Player1", None)
    room.status = RoomStatus.IN_PROGRESS
    room_manager.rooms[code] = room

    try:
        res = client.post("/api/rooms/join", json={"room_code": code, "player_name": "LatePlayer"})
        assert res.status_code == 400
        assert res.json()["detail"] in ("Match in Progress.", "Match is already in progress.")
    finally:
        room_manager.rooms.pop(code, None)


def test_nonexistent_room_code_websocket_error():
    """WebSocket JOIN_ROOM with nonexistent code returns ERROR with 'Room doesn't exist.'"""
    with client.websocket_connect("/api/ws") as ws:
        ws.receive_json()  # Handshake
        ws.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": "NONEXISTENT", "player_name": "GhostFinder"},
        })
        err = ws.receive_json()
        assert err["type"] == WebSocketAction.ERROR
        assert err["payload"]["message"] == "Room doesn't exist."


def test_explicit_leave_game_immediately_removes_from_room():
    """When a player explicitly sends LEAVE_ROOM, they are immediately removed from room."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        # Host creates room
        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "HostPlayer", "max_players": 4},
        })
        joined1 = ws1.receive_json()
        room_code = joined1["payload"]["room_code"]
        host_id = joined1["payload"]["player_id"]

        # Player 2 joins
        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "PlayerTwo"},
        })
        joined2 = ws2.receive_json()
        p2_id = joined2["payload"]["player_id"]
        ws1.receive_json()  # Host receives PLAYER_JOINED

        room = room_manager.get_room(room_code)
        assert room is not None
        assert len(room.players) == 2

        # Simulate match in progress and Player 2 eliminated
        room.status = RoomStatus.IN_PROGRESS
        room.players[p2_id].status = PlayerStatus.ELIMINATED

        # Player 2 explicitly clicks Leave Game
        ws2.send_json({
            "type": WebSocketAction.LEAVE_ROOM,
            "payload": {},
        })
        time.sleep(0.1)

        # Confirm Player 2 was immediately removed from room.players
        assert p2_id not in room.players, "Explicitly leaving player must be immediately removed from room"
        assert len(room.players) == 1, "Only active host should remain in room.players"


def test_unexpected_disconnect_reconnection_window_all_states():
    """Unexpected socket drop during match preserves 20s reconnection window for all states with reconnect_token."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "HostPlayer", "max_players": 4},
        })
        joined1 = ws1.receive_json()
        room_code = joined1["payload"]["room_code"]

        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "PlayerTwo"},
        })
        joined2 = ws2.receive_json()
        p2_id = joined2["payload"]["player_id"]
        reconnect_token = joined2["payload"]["reconnect_token"]
        assert reconnect_token is not None, "JOIN_ROOM must supply reconnect_token"

        room = room_manager.get_room(room_code)
        room.status = RoomStatus.IN_PROGRESS
        room.players[p2_id].status = PlayerStatus.ELIMINATED

        # Player 2 unexpectedly drops socket (network hiccup)
        ws2.close()
        time.sleep(0.1)

        # Confirm Player 2 is NOT immediately deleted, but preserved in disconnected grace state
        assert p2_id in room.players, "Player must be preserved during 20s reconnection window"
        assert room.players[p2_id].is_connected is False

        # Player 2 reconnects on a fresh WebSocket connection
        with client.websocket_connect("/api/ws") as ws2_new:
            ws2_new.receive_json()
            ws2_new.send_json({
                "type": WebSocketAction.RECONNECT_ROOM,
                "payload": {
                    "room_code": room_code,
                    "player_id": p2_id,
                    "reconnect_token": reconnect_token,
                },
            })
            reconnected = ws2_new.receive_json()
            assert reconnected["type"] == WebSocketAction.RECONNECTED
            assert reconnected["payload"]["player_id"] == p2_id
            assert room.players[p2_id].is_connected is True
            assert room.players[p2_id].status == PlayerStatus.ELIMINATED


def test_reconnect_with_invalid_token_rejected():
    """Attempting to reconnect with an invalid or spoofed token is strictly rejected."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "HostPlayer", "max_players": 4},
        })
        joined1 = ws1.receive_json()
        room_code = joined1["payload"]["room_code"]

        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "PlayerTwo"},
        })
        joined2 = ws2.receive_json()
        p2_id = joined2["payload"]["player_id"]

        room = room_manager.get_room(room_code)
        room.status = RoomStatus.IN_PROGRESS

        ws2.close()
        time.sleep(0.1)

        with client.websocket_connect("/api/ws") as ws_imposter:
            ws_imposter.receive_json()
            ws_imposter.send_json({
                "type": WebSocketAction.RECONNECT_ROOM,
                "payload": {
                    "room_code": room_code,
                    "player_id": p2_id,
                    "reconnect_token": "spoofed_fake_token_12345",
                },
            })
            err = ws_imposter.receive_json()
            assert err["type"] == WebSocketAction.ERROR
            assert "Invalid reconnection token" in err["payload"]["message"]


def test_reconnect_without_token_rejected():
    """Attempting to reconnect without providing a token when one exists is rejected."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "HostPlayer", "max_players": 4},
        })
        joined1 = ws1.receive_json()
        room_code = joined1["payload"]["room_code"]

        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "PlayerTwo"},
        })
        joined2 = ws2.receive_json()
        p2_id = joined2["payload"]["player_id"]

        room = room_manager.get_room(room_code)
        room.status = RoomStatus.IN_PROGRESS

        ws2.close()
        time.sleep(0.1)

        with client.websocket_connect("/api/ws") as ws_no_token:
            ws_no_token.receive_json()
            ws_no_token.send_json({
                "type": WebSocketAction.RECONNECT_ROOM,
                "payload": {
                    "room_code": room_code,
                    "player_id": p2_id,
                    # No reconnect_token passed
                },
            })
            err = ws_no_token.receive_json()
            assert err["type"] == WebSocketAction.ERROR
            assert "Invalid reconnection token" in err["payload"]["message"]


def test_reconnect_rotates_token_preventing_replay():
    """Successful reconnection rotates the token so the prior token cannot be replayed."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "HostPlayer", "max_players": 4},
        })
        joined1 = ws1.receive_json()
        room_code = joined1["payload"]["room_code"]

        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "PlayerTwo"},
        })
        joined2 = ws2.receive_json()
        p2_id = joined2["payload"]["player_id"]
        token_1 = joined2["payload"]["reconnect_token"]

        room = room_manager.get_room(room_code)
        room.status = RoomStatus.IN_PROGRESS

        # First unexpected disconnect & valid reconnect
        ws2.close()
        time.sleep(0.1)

        with client.websocket_connect("/api/ws") as ws2_rec:
            ws2_rec.receive_json()
            ws2_rec.send_json({
                "type": WebSocketAction.RECONNECT_ROOM,
                "payload": {
                    "room_code": room_code,
                    "player_id": p2_id,
                    "reconnect_token": token_1,
                },
            })
            rec = ws2_rec.receive_json()
            assert rec["type"] == WebSocketAction.RECONNECTED
            token_2 = rec["payload"]["reconnect_token"]
            assert token_2 != token_1, "Token must be rotated on reconnection"

            # Drop socket again
            ws2_rec.close()
            time.sleep(0.1)

            # Replaying token_1 must fail
            with client.websocket_connect("/api/ws") as ws_replay:
                ws_replay.receive_json()
                ws_replay.send_json({
                    "type": WebSocketAction.RECONNECT_ROOM,
                    "payload": {
                        "room_code": room_code,
                        "player_id": p2_id,
                        "reconnect_token": token_1,
                    },
                })
                err = ws_replay.receive_json()
                assert err["type"] == WebSocketAction.ERROR
                assert "Invalid reconnection token" in err["payload"]["message"]


def test_snapshots_and_summaries_never_leak_reconnect_token():
    """Verify player summaries and snapshots never leak reconnect_token."""
    room = GameRoom("LEAK01", "p1")
    p1 = room.add_player("p1", "Contestant 1", None)

    summary_dump = p1.to_summary().model_dump()
    assert "reconnect_token" not in summary_dump, "to_summary() must never leak reconnect_token"

    snap_dump = p1.to_snapshot().model_dump()
    assert "reconnect_token" not in snap_dump, "to_snapshot() must never leak reconnect_token"

    snap_dict = p1.to_snapshot_dict()
    assert "reconnect_token" not in snap_dict, "to_snapshot_dict() must never leak reconnect_token"


def test_duplicate_display_names_coexist_safely():
    """Two players with identical display names can join the same room without colliding."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "Contestant 456", "max_players": 4},
        })
        joined1 = ws1.receive_json()
        room_code = joined1["payload"]["room_code"]
        p1_id = joined1["payload"]["player_id"]

        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "Contestant 456"},
        })
        joined2 = ws2.receive_json()
        p2_id = joined2["payload"]["player_id"]

        room = room_manager.get_room(room_code)
        assert len(room.players) == 2
        assert p1_id != p2_id
        assert room.players[p1_id].name == "Contestant 456"
        assert room.players[p2_id].name == "Contestant 456"


@pytest.mark.anyio
async def test_collision_push_during_red_light_spares_stationary_player():
    """Moving player pushing a stationary player during Red Light is eliminated; pushed player survives."""
    code = "COLL01"
    room = GameRoom(room_code=code, host_id="p1", max_players=4)
    p_pusher = room.add_player("p1", "Pusher", None)
    p_target = room.add_player("p2", "StationaryTarget", None)
    room.status = RoomStatus.IN_PROGRESS
    room.game_phase = "RED_LIGHT"
    room.detection_armed = True
    now = time.time()
    room.detection_armed_time = now - 0.5
    room.surveillance_end_time = now + 2.0

    p_pusher.status = PlayerStatus.ALIVE
    p_pusher.position = [1.0, 0.0, 10.0]  # 1.0m to the right of target
    p_pusher.red_armed_position = [1.0, 0.0, 10.0]

    p_target.status = PlayerStatus.ALIVE
    p_target.position = [0.0, 0.0, 10.0]
    p_target.red_armed_position = [0.0, 0.0, 10.0]

    from server.app.schemas.protocol import PlayerTransformPayload

    # Pusher moves laterally towards target (distance 0.4m < 0.8m minimum separation)
    await room.handle_player_transform(
        "p1",
        PlayerTransformPayload(
            position=[0.4, 0.0, 10.0],  # 0.6m lateral step towards target
            rotation=3.14,
            speed=3.0,
            is_moving=True,
            is_running=True,
            is_jumping=False,
            is_grounded=True,
            sequence=1,
        ),
    )

    # Stationary target was pushed laterally involuntarily by collision resolution
    assert p_target.position[0] < 0.0, "Stationary target must be pushed laterally by collision impulse"
    assert p_target.status == PlayerStatus.ALIVE, "Stationary target pushed involuntarily must survive Red Light"
    assert p_pusher.status == PlayerStatus.ELIMINATED, "Active moving pusher must be eliminated by Red Light"


@pytest.mark.anyio
async def test_stationary_player_survives_red_light():
    """A completely stationary player sending zero-velocity transforms survives armed Red Light without elimination."""
    code = "STATIO"
    room = GameRoom(room_code=code, host_id="p1", max_players=4)
    p1 = room.add_player("p1", "StationaryGuy", None)
    room.status = RoomStatus.IN_PROGRESS
    room.game_phase = "RED_LIGHT"
    room.detection_armed = True
    now = time.time()
    room.detection_armed_time = now - 0.5  # Armed 500ms ago
    room.surveillance_end_time = now + 2.0  # Watching for next 2s
    p1.status = PlayerStatus.ALIVE
    p1.position = [0.0, 0.0, 10.0]
    p1.red_armed_position = [0.0, 0.0, 10.0]

    from server.app.schemas.protocol import PlayerTransformPayload

    # Send 10 stationary packets with zero speed and tiny micro-float noise (< 0.02m)
    for i in range(10):
        await room.handle_player_transform(
            "p1",
            PlayerTransformPayload(
                position=[0.005, 0.0, 10.008],  # ~9mm micro-displacement
                rotation=3.14,
                speed=0.0,  # Stationary!
                is_moving=False,
                is_running=False,
                is_jumping=False,
                is_grounded=True,
                sequence=i + 1,
            ),
        )

    assert p1.status == PlayerStatus.ALIVE, "Stationary player with zero speed must survive armed Red Light"
    assert p1.elimination_reason is None


@pytest.mark.anyio
async def test_moving_player_eliminated_during_red_light():
    """A player who actively walks (> 0.15m and speed > 0.35m/s) during armed Red Light is eliminated."""
    code = "MOVERM"
    room = GameRoom(room_code=code, host_id="p1", max_players=4)
    p1 = room.add_player("p1", "MovingGuy", None)
    room.status = RoomStatus.IN_PROGRESS
    room.game_phase = "RED_LIGHT"
    room.detection_armed = True
    now = time.time()
    room.detection_armed_time = now - 0.5
    room.surveillance_end_time = now + 2.0
    p1.status = PlayerStatus.ALIVE
    p1.position = [0.0, 0.0, 10.0]
    p1.red_armed_position = [0.0, 0.0, 10.0]

    from server.app.schemas.protocol import PlayerTransformPayload

    # Player steps forward by 0.5m with speed 2.5 m/s
    await room.handle_player_transform(
        "p1",
        PlayerTransformPayload(
            position=[0.0, 0.0, 9.5],  # 0.5m step forward
            rotation=3.14,
            speed=2.5,  # Active walking speed
            is_moving=True,
            is_running=False,
            is_jumping=False,
            is_grounded=True,
            sequence=1,
        ),
    )

    assert p1.status == PlayerStatus.ELIMINATED, "Player moving during armed surveillance must be eliminated"
    assert "Movement detected" in (p1.elimination_reason or "")

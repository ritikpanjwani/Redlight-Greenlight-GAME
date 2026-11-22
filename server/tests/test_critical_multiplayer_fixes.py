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
        assert res.json()["detail"] == "Room is full."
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
        assert res.json()["detail"] == "Match is already in progress."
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


def test_eliminated_player_disconnect_immediately_removes_from_room():
    """When an eliminated player disconnects during match, they are immediately removed from room."""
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

        # Player 2 disconnects (closes tab / drops socket)
        ws2.close()
        time.sleep(0.1)

        # Confirm Player 2 was immediately removed from room.players
        assert p2_id not in room.players, "Eliminated disconnected player must be immediately removed from room"
        assert len(room.players) == 1, "Only active host should remain in room.players"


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

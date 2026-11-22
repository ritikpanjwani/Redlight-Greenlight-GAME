import pytest
from fastapi.testclient import TestClient
from server.app.main import app

client = TestClient(app)


def test_root_endpoint():
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["game"] == "GREEN LIGHT AND RED LIGHT"
    assert data["status"] == "online"


def test_health_endpoint():
    response = client.get("/api/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["service"] == "last-step-backend"
    assert "version" in data
    assert "timestamp" in data


def test_info_endpoint():
    response = client.get("/api/info")
    assert response.status_code == 200
    data = response.json()
    assert data["title"] == "GREEN LIGHT AND RED LIGHT Game Server"
    assert data["phase"] == 1


def test_room_preview_endpoints():
    # Test list rooms returns empty list when no active rooms (UI-001)
    rooms_res = client.get("/api/rooms")
    assert rooms_res.status_code == 200
    assert isinstance(rooms_res.json(), list)

    # Test create room preview
    create_res = client.post("/api/rooms/create", json={"player_name": "TestPlayer", "max_players": 10})
    assert create_res.status_code == 200
    assert create_res.json()["success"] is True
    assert len(create_res.json()["room_code"]) == 6

    # Test join nonexistent room returns 404 Room doesn't exist
    nonexistent_code = create_res.json()["room_code"]
    join_res_404 = client.post("/api/rooms/join", json={"room_code": nonexistent_code, "player_name": "TestPlayer"})
    assert join_res_404.status_code == 404
    assert "Room doesn't exist" in join_res_404.json()["detail"]

    # Test join valid existing room returns 200
    from server.app.game.manager import room_manager
    from server.app.game.room import GameRoom
    test_room = GameRoom(room_code=nonexistent_code, host_id="test_host", max_players=10)
    test_room.add_player("test_host", "HostUser", None)
    room_manager.rooms[nonexistent_code] = test_room
    try:
        join_res = client.post("/api/rooms/join", json={"room_code": nonexistent_code, "player_name": "TestPlayer"})
        assert join_res.status_code == 200
        assert join_res.json()["success"] is True
    finally:
        room_manager.rooms.pop(nonexistent_code, None)


def test_websocket_connection():
    with client.websocket_connect("/api/ws") as websocket:
        # Handshake message
        welcome = websocket.receive_json()
        assert welcome["type"] == "CONNECTION_ESTABLISHED"

        # Send PING
        websocket.send_json({"type": "PING", "payload": "ping_test_123"})
        pong = websocket.receive_json()
        assert pong["type"] == "PONG"
        assert pong["echo"] == "ping_test_123"

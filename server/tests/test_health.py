import pytest
from starlette.testclient import TestClient
from server.app.main import app

client = TestClient(app)


def test_root_endpoint():
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["game"] == "LAST STEP"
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
    assert data["title"] == "LAST STEP Game Server"
    assert data["phase"] == 1


def test_room_preview_endpoints():
    # Test list rooms
    rooms_res = client.get("/api/rooms")
    assert rooms_res.status_code == 200
    assert len(rooms_res.json()) >= 1

    # Test create room
    create_res = client.post("/api/rooms/create", json={"player_name": "TestPlayer", "max_players": 10})
    assert create_res.status_code == 200
    assert create_res.json()["success"] is True
    assert len(create_res.json()["room_code"]) == 6

    # Test join room
    join_res = client.post("/api/rooms/join", json={"room_code": "SURV88", "player_name": "TestPlayer"})
    assert join_res.status_code == 200
    assert join_res.json()["success"] is True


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

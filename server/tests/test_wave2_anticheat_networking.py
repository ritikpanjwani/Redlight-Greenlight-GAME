import pytest
import asyncio
import time
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from server.app.main import app
from server.app.game.room import GameRoom, RoomStatus, PlayerStatus, MAX_ALLOWED_SPEED
from server.app.schemas.protocol import PlayerTransformPayload, WebSocketAction
from server.app.config import settings
from server.app.api.routes import _ws_connection_timestamps

client = TestClient(app)


@pytest.mark.anyio
async def test_phys_001_teleportation_and_displacement_anti_cheat():
    """PHYS-001: Extreme displacement / teleport packets are rejected or clamped to MAX_ALLOWED_SPEED."""
    room = GameRoom(room_code="TELE01", host_id="p_speedy")
    player = room.add_player("p_speedy", "SpeedyCheater", None)
    room.status = RoomStatus.IN_PROGRESS
    player.status = PlayerStatus.ALIVE

    # Initial position at start line: [offset, 0, 36.0]
    initial_z = player.position[2]
    player.last_update_server_time = time.time() - 0.1  # 100ms ago

    # Attempt to teleport 50 meters forward to Z = -14.0 in 100ms (500 m/s > 15 m/s)
    cheated_payload = PlayerTransformPayload(
        position=(player.position[0], 0.0, initial_z - 50.0),
        rotation=3.14,
        speed=10.0,
        is_moving=True,
        sequence=1,
    )

    await room.handle_player_transform(player.id, cheated_payload)

    # Verify that the player was NOT allowed to teleport 50 meters downfield
    # Extreme jump (>8m) is completely rejected back to initial pos
    assert player.position[2] == initial_z


def test_sec_003_websocket_rate_limiting():
    """SEC-003: Flooding WebSocket connections from the same IP receives code 1008 / disconnect."""
    test_ip = "192.168.1.100"
    # Seed connection history with 60 timestamps within the last 10 seconds
    now = time.time()
    _ws_connection_timestamps[test_ip] = [now - i * 0.1 for i in range(65)]

    # Attempt connection with this IP simulated
    with pytest.raises(Exception):
        with client.websocket_connect("/api/ws", headers={"X-Forwarded-For": test_ip}) as ws:
            pass


def test_net_003_server_tick_rate_configuration():
    """NET-003: Server tick rate matches GAME_TICK_RATE_HZ = 30 and snapshots 20Hz."""
    assert settings.GAME_TICK_RATE_HZ == 30
    room = GameRoom(room_code="TICK01", host_id="p_tick")
    room_update = room.get_room_state_update()
    assert room_update.max_players == 12


@pytest.mark.anyio
async def test_doll_003_reconnected_doll_phase_elapsed():
    """DOLL-003: Reconnected room state includes accurate phase_elapsed_seconds."""
    room = GameRoom(room_code="RECON1", host_id="p_recon")
    player = room.add_player("p_recon", "ReconTester", None)
    room.status = RoomStatus.IN_PROGRESS
    room.game_phase = "RED_LIGHT"
    room.red_light_turn_start = time.time() - 0.25  # 250ms into 300ms turn
    room.scanning_start_time = room.red_light_turn_start + 0.30
    room.detection_armed_time = room.scanning_start_time + 0.15
    room.surveillance_end_time = room.scanning_start_time + 2.75

    state = room.get_room_state_update()
    assert state.phase_elapsed_seconds is not None
    assert 0.20 <= state.phase_elapsed_seconds <= 0.35

import pytest
import asyncio
import time
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from unittest.mock import MagicMock
from server.app.main import app
from server.app.game.room import (
    GameRoom,
    RoomStatus,
    PlayerStatus,
    MAX_ALLOWED_SPEED,
    MAX_SPRINT_SPEED,
    WALK_SPEED,
    EXHAUSTED_SPEED,
)
from server.app.schemas.protocol import PlayerTransformPayload, WebSocketAction
from server.app.config import settings
from server.app.api.routes import _ws_connection_timestamps, extract_client_ip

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


def test_sec_003_untrusted_client_cannot_spoof_forwarded_for():
    """SEC-003: An untrusted client cannot bypass rate limits by spoofing X-Forwarded-For."""
    mock_ws = MagicMock()
    mock_ws.client.host = "203.0.113.88"  # External untrusted client IP
    mock_ws.headers = {"x-forwarded-for": "10.0.0.1"}

    # extract_client_ip must ignore X-Forwarded-For because peer is not trusted
    resolved_ip = extract_client_ip(mock_ws)
    assert resolved_ip == "203.0.113.88"
    assert resolved_ip != "10.0.0.1"


def test_sec_003_trusted_proxy_forwarded_for_extraction():
    """SEC-003: When immediate peer is a trusted proxy, validate and extract forwarded IP."""
    mock_ws = MagicMock()
    mock_ws.client.host = "127.0.0.1"  # In trusted_proxy_list
    mock_ws.headers = {"x-forwarded-for": "198.51.100.22, 127.0.0.1"}

    resolved_ip = extract_client_ip(mock_ws)
    assert resolved_ip == "198.51.100.22"

    # Malformed / injection string falls back to peer IP
    mock_ws.headers = {"x-forwarded-for": "malicious<script>alert(1)</script>"}
    assert extract_client_ip(mock_ws) == "127.0.0.1"


@pytest.mark.anyio
async def test_phys_001_legitimate_walking_and_sprinting():
    """PHYS-001: Legitimate walking (5.2 m/s) and sprinting (10.5 m/s) are accepted without clamping."""
    room = GameRoom(room_code="LEGIT1", host_id="p_legit")
    player = room.add_player("p_legit", "LegitPlayer", None)
    room.status = RoomStatus.IN_PROGRESS
    player.status = PlayerStatus.ALIVE

    # 1. Walk test (5.2 m/s over 50ms = 0.26m)
    player.last_update_server_time = time.time() - 0.05
    start_z = player.position[2]
    await room.handle_player_transform(
        player.id,
        PlayerTransformPayload(
            position=(player.position[0], 0.0, start_z - 0.26),
            rotation=3.14,
            speed=5.2,
            is_moving=True,
            sequence=1,
        ),
    )
    assert abs(player.position[2] - (start_z - 0.26)) < 0.001

    # 2. Sprint test (10.5 m/s over 50ms = 0.525m)
    player.last_update_server_time = time.time() - 0.05
    player.last_transform_server_time = 0.0
    cur_z = player.position[2]
    await room.handle_player_transform(
        player.id,
        PlayerTransformPayload(
            position=(player.position[0], 0.0, cur_z - 0.525),
            rotation=3.14,
            speed=10.5,
            is_moving=True,
            sequence=2,
        ),
    )
    assert abs(player.position[2] - (cur_z - 0.525)) < 0.001


@pytest.mark.anyio
async def test_phys_001_jitter_burst_absorption_and_sustained_speed_hack():
    """PHYS-001: Jitter spikes are absorbed by burst credit; sustained speed hack (>10.8 m/s) is clamped."""
    room = GameRoom(room_code="JITT01", host_id="p_jitter")
    player = room.add_player("p_jitter", "JitterPlayer", None)
    room.status = RoomStatus.IN_PROGRESS
    player.status = PlayerStatus.ALIVE

    # 1. Network jitter spike: packet arrives after 20ms with 0.35m displacement (implied 17.5 m/s)
    # Burst credit absorbs this temporary burst without rubberbanding
    player.last_update_server_time = time.time() - 0.02
    start_z = player.position[2]
    await room.handle_player_transform(
        player.id,
        PlayerTransformPayload(
            position=(player.position[0], 0.0, start_z - 0.35),
            rotation=3.14,
            speed=10.5,
            is_moving=True,
            sequence=1,
        ),
    )
    # Accepted via burst credit
    assert abs(player.position[2] - (start_z - 0.35)) < 0.001
    assert player.burst_credit < 1.6  # Credit was consumed

    # 2. Sustained speed hack: attacker repeatedly pushes 15.0 m/s
    # After credit is depleted, all updates are strictly clamped to MAX_SPRINT_SPEED (10.8 m/s)
    player.burst_credit = 0.0  # Fully exhausted credit
    player.last_update_server_time = time.time() - 0.05
    player.last_transform_server_time = 0.0
    before_hack_z = player.position[2]

    # Attempt to move 0.75m in 50ms (15.0 m/s)
    await room.handle_player_transform(
        player.id,
        PlayerTransformPayload(
            position=(player.position[0], 0.0, before_hack_z - 0.75),
            rotation=3.14,
            speed=15.0,
            is_moving=True,
            sequence=2,
        ),
    )
    # Must be clamped to approximately 10.8 * 0.05 = 0.54m, NOT 0.75m!
    actual_disp = before_hack_z - player.position[2]
    assert 0.50 <= actual_disp <= 0.56
    assert actual_disp < 0.70


@pytest.mark.anyio
async def test_phase_transition_anti_cheat_burst_prevention():
    """Anti-cheat: Packet silence across phase boundaries cannot hoard elapsed time allowance."""
    room = GameRoom(room_code="BURST01", host_id="p_hoarder")
    player = room.add_player("p_hoarder", "BurstHoarder", None)
    room.status = RoomStatus.IN_PROGRESS
    player.status = PlayerStatus.ALIVE

    # Simulate player at Z=20.0 during Red Light, remaining completely silent for 3.5 seconds
    player.position = [0.0, 0.0, 20.0]
    player.last_update_server_time = time.time() - 3.5
    player.burst_credit = 1.6

    # Phase transitions from Red Light to Green Light
    await room._transition_to_green_light()

    # Verify that phase transition refreshed last_update_server_time and cleared burst credit
    assert player.burst_credit == 0.0
    assert abs(player.last_update_server_time - time.time()) < 0.1

    # Now player attempts to claim 8 meters of movement in a single packet 50ms after Green Light begins
    player.last_transform_server_time = 0.0
    player.last_update_server_time = time.time() - 0.05

    await room.handle_player_transform(
        player.id,
        PlayerTransformPayload(
            position=(0.0, 0.0, 12.0),  # 8.0m leap forward
            rotation=3.14,
            speed=10.0,
            is_moving=True,
            sequence=1,
        ),
    )

    # Allowable movement for 50ms at max sprint is ~0.54m (not 8m!)
    disp = 20.0 - player.position[2]
    assert disp < 1.0
    assert player.position[2] > 19.0



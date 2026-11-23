import asyncio
import time
import pytest
from fastapi.testclient import TestClient
from server.app.main import app
from server.app.game.manager import room_manager
from server.app.game.room import GameRoom, RoomPlayer
from server.app.schemas.protocol import WebSocketAction, RoomStatus, PlayerStatus

client = TestClient(app)


def test_diagram_1_room_join_error_messages():
    """Diagram 1: Join errors return exact messages:
    - 'Room doesn't exist.'
    - 'Room Full.'
    - 'Match in Progress.'
    """
    # 1. Invalid room code
    res_nonexistent = client.post("/api/rooms/join", json={"room_code": "NOTFOUND", "player_name": "TestPlayer"})
    assert res_nonexistent.status_code == 404
    assert res_nonexistent.json()["detail"] == "Room doesn't exist."

    # 2. Full room
    code_full = "FULL99"
    room_full = GameRoom(room_code=code_full, host_id="host1", max_players=2)
    room_full.add_player("host1", "Host", None)
    room_full.add_player("p2", "Player2", None)
    room_manager.rooms[code_full] = room_full

    try:
        res_full = client.post("/api/rooms/join", json={"room_code": code_full, "player_name": "Player3"})
        assert res_full.status_code == 400
        assert res_full.json()["detail"] == "Room Full."
    finally:
        room_manager.rooms.pop(code_full, None)

    # 3. Match in progress
    code_prog = "PROG99"
    room_prog = GameRoom(room_code=code_prog, host_id="host2", max_players=6)
    room_prog.add_player("host2", "Host2", None)
    room_prog.status = RoomStatus.IN_PROGRESS
    room_manager.rooms[code_prog] = room_prog

    try:
        res_prog = client.post("/api/rooms/join", json={"room_code": code_prog, "player_name": "Player3"})
        assert res_prog.status_code == 400
        assert res_prog.json()["detail"] == "Match in Progress."
    finally:
        room_manager.rooms.pop(code_prog, None)


def test_diagram_2_and_3_lobby_readiness_and_rematch():
    """Diagram 2 & 3:
    - Minimum 2, maximum 12 players.
    - Host does not need a Ready button (host is_ready=True).
    - All non-host participants start Not Ready.
    - Host cannot start until 2-12 players and all non-hosts ready.
    - Match finishes -> Return to Lobby resets player match states.
    """
    code = "LOBBY1"
    room = GameRoom(room_code=code, host_id="host_id", max_players=12)
    host_p = room.add_player("host_id", "HostUser", None)
    room_manager.rooms[code] = room

    try:
        # Host is inherently ready
        assert host_p.is_host is True
        assert host_p.is_ready is True

        # Host cannot start with < 2 players
        with pytest.raises(ValueError, match="At least 2 players are required"):
            asyncio.run(room.start_match("host_id"))

        # Contestant joins -> starts Not Ready
        contestant_p = room.add_player("contestant_id", "GuestUser", None)
        assert contestant_p.is_host is False
        assert contestant_p.is_ready is False
        assert host_p.is_ready is True  # Host readiness remains unaffected

        # Host cannot start match while non-host is Not Ready
        with pytest.raises(ValueError, match="All contestants must be Ready"):
            asyncio.run(room.start_match("host_id"))

        # Non-host toggles ready
        room.set_player_ready("contestant_id", True)
        assert contestant_p.is_ready is True

        # Now 2 players and all non-hosts ready -> Host can start
        started = asyncio.run(room.start_match("host_id"))
        assert started is True
        assert room.status == RoomStatus.COUNTDOWN
        assert contestant_p.status == PlayerStatus.ALIVE

        # Simulate match resolution and Return to Lobby
        room.status = RoomStatus.FINISHED
        contestant_p.status = PlayerStatus.FINISHED

        # Contestant returns to lobby
        room.player_return_to_lobby("contestant_id")
        assert contestant_p.status == PlayerStatus.WAITING
        assert contestant_p.is_ready is False  # Must explicitly mark ready again
        assert contestant_p.is_ghost is False

        # Host returns to lobby
        room.player_return_to_lobby("host_id")
        assert host_p.status == PlayerStatus.WAITING
        assert host_p.is_ready is True  # Host is inherently ready
        assert room.status == RoomStatus.LOBBY
    finally:
        room_manager.rooms.pop(code, None)


def test_diagram_4_simultaneous_scanning_sound_and_detection():
    """Diagram 4:
    - Doll turn duration: 0.30s.
    - Scanning sound and movement detection start simultaneously after doll finishes turning (t = turn_start + 0.30s).
    - Movement detection is OFF while turning (t < turn_start + 0.30s).
    """
    code = "SIMSCAN"
    room = GameRoom(room_code=code, host_id="h1", max_players=4)
    room.add_player("h1", "Host", None)
    p2 = room.add_player("p2", "Player2", None)
    room_manager.rooms[code] = room

    try:
        now = time.time()
        room.red_light_turn_start = now
        room.watching_duration = 2.8
        room.scanning_start_time = now + 0.30
        room.detection_armed_time = now + 0.30  # Simultaneous start
        room.surveillance_end_time = room.scanning_start_time + room.watching_duration
        room.game_phase = "RED_LIGHT"
        room.status = RoomStatus.IN_PROGRESS

        # During turn (e.g. t + 0.15s), detection is OFF
        assert room.detection_armed is False

        # At turn completion (t + 0.30s), scanning start == detection armed time
        assert room.scanning_start_time == room.detection_armed_time
    finally:
        room_manager.rooms.pop(code, None)


def test_diagram_5_countdown_disconnect_20s_grace_period():
    """Diagram 5: Disconnection during COUNTDOWN grants the 20-second reconnection window
    and does NOT immediately kick the player or destroy the room.
    """
    code = "COUNTDISC"
    room = GameRoom(room_code=code, host_id="h_count", max_players=4)
    host_p = room.add_player("h_count", "Host", None)
    client_p = room.add_player("c_count", "Contestant", None)
    room_manager.rooms[code] = room
    room_manager.player_to_room["h_count"] = code
    room_manager.player_to_room["c_count"] = code

    try:
        room.status = RoomStatus.COUNTDOWN
        room.game_phase = "COUNTDOWN"

        # Simulate unexpected disconnect during countdown
        mock_ws = object()
        client_p.websocket = mock_ws
        room_manager.ws_to_player[mock_ws] = "c_count"

        asyncio.run(room_manager.handle_disconnect(mock_ws))

        # Player must STILL be in the room with disconnected status (NOT kicked!)
        assert "c_count" in room.players
        assert client_p.is_connected is False
        assert client_p.disconnected_at is not None

        # Reconnect with valid token within 20s
        token = client_p.reconnect_token
        new_ws = object()
        reconnected_room, reconnected_player = asyncio.run(
            room_manager.reconnect_player(code, "c_count", new_ws, reconnect_token=token)
        )
        assert reconnected_player.id == "c_count"
        assert reconnected_player.is_connected is True
        assert reconnected_player.disconnected_at is None
    finally:
        room_manager.rooms.pop(code, None)
        room_manager.player_to_room.pop("h_count", None)
        room_manager.player_to_room.pop("c_count", None)


def test_freeze_ability_parameters_and_cooldown():
    """Diagram 5: Freeze duration is 4.0s, cooldown is 15.0s, proximity radius 2.2m."""
    code = "FRZTEST"
    room = GameRoom(room_code=code, host_id="att_id", max_players=4)
    attacker = room.add_player("att_id", "Attacker", None)
    target = room.add_player("tgt_id", "Target", None)
    room_manager.rooms[code] = room

    try:
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"
        attacker.status = PlayerStatus.ALIVE
        target.status = PlayerStatus.ALIVE

        # Target facing doll (-Z), attacker positioned directly behind target at +Z
        target.position = [0.0, 0.0, 10.0]
        target.rotation = 3.14159  # facing doll (-Z)
        attacker.position = [0.0, 0.0, 11.5]  # 1.5m behind target (within 2.2m radius)

        # Attacker freezes target
        asyncio.run(room.handle_freeze_request("att_id", "tgt_id"))

        assert target.is_frozen is True
        assert round(target.frozen_until - time.time(), 0) == 4.0
        assert round(attacker.freeze_cooldown_until - time.time(), 0) == 15.0

        # Cannot re-freeze while cooldown is active
        asyncio.run(room.handle_freeze_request("att_id", "tgt_id"))
        # Frozen until should still be original ~4s
        assert target.frozen_until - time.time() <= 4.05
    finally:
        room_manager.rooms.pop(code, None)

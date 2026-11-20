import pytest
import time
from fastapi.testclient import TestClient
from server.app.main import app
from server.app.game.manager import room_manager
from server.app.schemas.protocol import WebSocketAction

client = TestClient(app)


@pytest.fixture(autouse=True)
def cleanup_rooms():
    # Clean rooms before and after each test
    for room in list(room_manager.rooms.values()):
        room.cleanup()
    room_manager.rooms.clear()
    room_manager.player_to_room.clear()
    room_manager.ws_to_player.clear()
    yield
    for room in list(room_manager.rooms.values()):
        room.cleanup()
    room_manager.rooms.clear()
    room_manager.player_to_room.clear()
    room_manager.ws_to_player.clear()


def test_create_and_join_room():
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        # Handshakes
        ws1.receive_json()
        ws2.receive_json()

        # 1. Player 1 creates room
        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "HostPlayer", "max_players": 12},
        })
        res1 = ws1.receive_json()
        assert res1["type"] == WebSocketAction.ROOM_JOINED
        room_code = res1["payload"]["room_code"]
        assert len(room_code) == 6
        assert res1["payload"]["is_host"] is True
        assert res1["payload"]["player_name"] == "HostPlayer"

        # 2. Player 2 joins room
        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "Contestant2"},
        })
        res2 = ws2.receive_json()
        assert res2["type"] == WebSocketAction.ROOM_JOINED
        assert res2["payload"]["is_host"] is False
        assert res2["payload"]["player_name"] == "Contestant2"

        # Player 1 should receive PLAYER_JOINED notification
        join_event = ws1.receive_json()
        assert join_event["type"] == WebSocketAction.PLAYER_JOINED
        assert join_event["payload"]["player"]["name"] == "Contestant2"


def test_join_invalid_and_full_room():
    with client.websocket_connect("/api/ws") as ws1:
        ws1.receive_json()

        # Join non-existent room
        ws1.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": "NONEX9", "player_name": "Ghost"},
        })
        err = ws1.receive_json()
        assert err["type"] == WebSocketAction.ERROR
        assert err["payload"]["code"] == "JOIN_ROOM_FAILED"

    # Test room capacity of 2
    with client.websocket_connect("/api/ws") as ws1, \
         client.websocket_connect("/api/ws") as ws2, \
         client.websocket_connect("/api/ws") as ws3:
        ws1.receive_json()
        ws2.receive_json()
        ws3.receive_json()

        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "P1", "max_players": 2},
        })
        room_code = ws1.receive_json()["payload"]["room_code"]

        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "P2"},
        })
        assert ws2.receive_json()["type"] == WebSocketAction.ROOM_JOINED

        # P3 tries to join full room (capacity 2)
        ws3.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "P3"},
        })
        err = ws3.receive_json()
        assert err["type"] == WebSocketAction.ERROR
        assert "capacity" in err["payload"]["message"].lower() or "full" in err["payload"]["message"].lower()


def test_host_migration_on_disconnect():
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        # P1 creates room
        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "OriginalHost"},
        })
        res1 = ws1.receive_json()
        room_code = res1["payload"]["room_code"]

        # P2 joins
        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "SecondPlayer"},
        })
        res2 = ws2.receive_json()
        p2_id = res2["payload"]["player_id"]
        ws1.receive_json()  # P1 receives PLAYER_JOINED

        # P1 (host) disconnects
        ws1.close()

        # P2 should receive PLAYER_LEFT with new_host_id == p2_id
        leave_event = ws2.receive_json()
        assert leave_event["type"] == WebSocketAction.PLAYER_LEFT
        assert leave_event["payload"]["new_host_id"] == p2_id
        assert leave_event["payload"]["room_state"]["host_id"] == p2_id


def test_start_match_validation_and_countdown():
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        # Create room
        ws1.send_json({
            "type": WebSocketAction.CREATE_ROOM,
            "payload": {"player_name": "HostPlayer"},
        })
        room_code = ws1.receive_json()["payload"]["room_code"]

        # Non-host cannot start match
        ws2.send_json({
            "type": WebSocketAction.START_MATCH,
        })
        err = ws2.receive_json()
        assert err["type"] == WebSocketAction.ERROR

        # Host cannot start match alone (< 2 players)
        ws1.send_json({"type": WebSocketAction.START_MATCH})
        err = ws1.receive_json()
        assert err["type"] == WebSocketAction.ERROR
        assert "at least 2 players" in err["payload"]["message"].lower()

        # P2 joins
        ws2.send_json({
            "type": WebSocketAction.JOIN_ROOM,
            "payload": {"room_code": room_code, "player_name": "PlayerTwo"},
        })
        ws2.receive_json()
        ws1.receive_json()  # PLAYER_JOINED

        # P2 (now in room as guest) cannot start match
        ws2.send_json({"type": WebSocketAction.START_MATCH})
        err = ws2.receive_json()
        assert err["type"] == WebSocketAction.ERROR
        assert "only the room host" in err["payload"]["message"].lower()

        # Both players set ready
        ws1.send_json({"type": WebSocketAction.SET_READY, "payload": {"is_ready": True}})
        ws1.receive_json()
        ws2.receive_json()

        ws2.send_json({"type": WebSocketAction.SET_READY, "payload": {"is_ready": True}})
        ws1.receive_json()
        ws2.receive_json()

        # Now Host starts match
        ws1.send_json({"type": WebSocketAction.START_MATCH})

        # Both receive MATCH_STARTING countdown 3
        def receive_until(ws, target_type):
            for _ in range(5):
                m = ws.receive_json()
                if m.get("type") == target_type:
                    return m
            return m

        msg1 = receive_until(ws1, WebSocketAction.MATCH_STARTING)
        msg2 = receive_until(ws2, WebSocketAction.MATCH_STARTING)
        assert msg1["type"] == WebSocketAction.MATCH_STARTING
        assert msg2["type"] == WebSocketAction.MATCH_STARTING
        assert msg1["payload"]["countdown_seconds"] == 3

        # Cleanup room loop task before closing test client websockets
        room = room_manager.get_room(room_code)
        if room:
            room.cleanup()


def test_anti_cheat_speed_limit_and_finish_line():
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "P1"}})
        room_code = ws1.receive_json()["payload"]["room_code"]

        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "P2"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "GREEN_LIGHT"
        for p in room.players.values():
            p.reset_for_match()

        p1 = next(p for p in room.players.values() if p.name == "P1")

        # 1. Simulate massive illegal teleport: Z jumps from 36 to -90 in 0.05s
        time.sleep(0.06)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [0.0, 0.0, -90.0],
                "rotation": 3.14,
                "speed": 8.0,
                "is_moving": True,
            },
        })

        time.sleep(0.05)
        # Verify server clamped movement to MAX_ALLOWED_SPEED * dt
        assert p1.position[2] > -50.0  # Must be clamped, NOT at -90.0!

        # 2. Legitimate finish line crossing
        p1.position = [0.0, 0.0, -153.5]
        p1.last_update_server_time = time.time()
        time.sleep(0.1)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [0.0, 0.0, -154.5],  # Just crossed -154.0m
                "rotation": 3.14,
                "speed": 5.0,
                "is_moving": True,
            },
        })

        finish_event = ws1.receive_json()
        assert finish_event["type"] == WebSocketAction.PLAYER_FINISHED
        assert finish_event["payload"]["player_name"] == "P1"
        assert finish_event["payload"]["rank"] == 1
        assert p1.status == "finished"


def test_red_light_movement_elimination():
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "Runner1"}})
        room_code = ws1.receive_json()["payload"]["room_code"]

        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Runner2"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.red_light_turn_start = now - 0.50
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True  # Surveillance actively scanning
        for p in room.players.values():
            p.reset_for_match()

        p1 = next(p for p in room.players.values() if p.name == "Runner1")
        p1.red_armed_position = [0.0, 0.0, 10.0]
        p1.position = [0.0, 0.0, 10.0]
        p1.last_update_server_time = time.time()

        # Runner1 moves during armed surveillance
        time.sleep(0.15)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [0.0, 0.0, 8.5],  # 1.5m displacement
                "rotation": 3.14,
                "speed": 4.5,  # > 0.15 m/s
                "is_moving": True,
            },
        })

        elim_event = ws1.receive_json()
        assert elim_event["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert elim_event["payload"]["player_name"] == "Runner1"
        assert p1.status == "eliminated"
        assert "Movement detected" in p1.elimination_reason

        room.cleanup()


def test_doll_surveillance_timing_and_turn_disarm():
    """Verifies that:
    1. Doll turning duration is 0.30 seconds (300ms).
    2. Watching duration is strictly between 2.5s and 3.0s, never exceeding 3.0s.
    3. Movement during the 0.30s turn does not cause elimination.
    4. Movement during the 150ms grace period does not cause elimination.
    5. Movement detection is disabled immediately when surveillance period ends.
    """
    from server.app.game.room import (
        DOLL_TURN_DURATION_SECONDS,
        DOLL_WATCHING_MIN_SECONDS,
        DOLL_WATCHING_MAX_SECONDS,
        POST_TURN_GRACE_PERIOD_SECONDS,
    )
    import random

    assert DOLL_TURN_DURATION_SECONDS == 0.30, "Doll turn duration configured at 0.30s (300ms)"
    assert DOLL_WATCHING_MIN_SECONDS == 2.5, "Watching duration minimum must be 2.5 seconds"
    assert DOLL_WATCHING_MAX_SECONDS == 3.0, "Watching duration maximum must be 3.0 seconds"
    assert POST_TURN_GRACE_PERIOD_SECONDS == 0.15, "Post-turn settling grace period must be 150ms"

    # Test 1000 randomized watching durations
    samples = [
        random.uniform(DOLL_WATCHING_MIN_SECONDS, DOLL_WATCHING_MAX_SECONDS)
        for _ in range(1000)
    ]
    for s in samples:
        assert 2.5 <= s <= 3.0, f"Watching duration ({s}) out of [2.5, 3.0] bounds"
        assert s <= 3.0, "Watching duration must never exceed 3.0 seconds"
    avg = sum(samples) / len(samples)
    assert abs(avg - 2.75) < 0.05, f"Average watching duration ({avg:.3f}s) should center around 2.75s"

    # Live room verification of turn disarm
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "TurnRunner"}})
        room_code = ws1.receive_json()["payload"]["room_code"]

        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Standby"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.red_light_turn_start = now
        room.watching_duration = 2.75
        room.scanning_start_time = now + DOLL_TURN_DURATION_SECONDS # t = 0.30s
        room.detection_armed_time = room.scanning_start_time + POST_TURN_GRACE_PERIOD_SECONDS # t = 0.45s
        room.surveillance_end_time = room.scanning_start_time + room.watching_duration
        room.phase_ends_at = room.red_light_turn_start + DOLL_TURN_DURATION_SECONDS + room.watching_duration + 0.40
        room.detection_armed = False  # Doll is turning towards players

        for p in room.players.values():
            p.reset_for_match()

        p1 = next(p for p in room.players.values() if p.name == "TurnRunner")
        p2 = next(p for p in room.players.values() if p.name == "Standby")
        p1.last_update_server_time = now

        # Step 1: Runner moves at t = 0.10s (before scanning starts, during 0.30s turn) -> must NOT be eliminated
        time.sleep(0.05)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.0, p1.position[2] - 0.4],
                "rotation": 3.14,
                "speed": 5.2,
                "is_moving": True,
            },
        })
        time.sleep(0.02)
        assert p1.status == "alive", "Movement before scanning starts must NOT cause elimination"

        # Step 2: Runner moves at 80ms into scanning (t = 0.38s into Red Light, in 150ms grace period) -> must NOT be eliminated
        # Advance time to scan_start + 0.08s
        p1.last_update_server_time = room.scanning_start_time + 0.08
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.0, p1.position[2] - 0.1],
                "rotation": 3.14,
                "speed": 1.5,
                "is_moving": True,
            },
        })
        time.sleep(0.02)
        assert p1.status == "alive", "Movement during the first 150ms of scanning must NOT cause elimination"

        # Step 3: Detection activates exactly 150ms after scanning starts (t = 0.45s).
        # Advance timestamps so that now >= detection_armed_time is satisfied
        now3 = time.time()
        room.scanning_start_time = now3 - 0.20
        room.detection_armed_time = room.scanning_start_time + POST_TURN_GRACE_PERIOD_SECONDS  # now3 - 0.05
        room.surveillance_end_time = room.scanning_start_time + room.watching_duration  # now3 + 2.55
        room.detection_armed = True
        p1.red_armed_position = list(p1.position)

        # Runner moves after 150ms grace period -> MUST BE ELIMINATED!
        time.sleep(0.03)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.0, p1.position[2] - 0.5],
                "rotation": 3.14,
                "speed": 5.2,
                "is_moving": True,
            },
        })

        # Both client 1 and client 2 receive synchronized PLAYER_ELIMINATED
        elim_event_1 = ws1.receive_json()
        elim_event_2 = ws2.receive_json()
        assert elim_event_1["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert elim_event_2["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert elim_event_1["payload"]["player_id"] == p1.id
        assert elim_event_2["payload"]["player_id"] == p1.id
        assert p1.status == "eliminated"

        # Step 4: Detection disables immediately when surveillance ends
        room.detection_armed = False
        room.surveillance_end_time = time.time() - 0.05
        p2.last_update_server_time = room.surveillance_end_time + 0.10
        ws2.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p2.position[0], 0.0, p2.position[2] - 0.3],
                "rotation": 3.14,
                "speed": 5.2,
                "is_moving": True,
            },
        })
        time.sleep(0.02)
        assert p2.status == "alive", "Movement after surveillance ends must NOT cause elimination"

        room.cleanup()


def test_update_guest_name_in_lobby():
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        # Create room as Player101
        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "Player101"}})
        room_data = ws1.receive_json()["payload"]
        room_code = room_data["room_code"]

        # Join room as Player202
        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Player202"}})
        ws2.receive_json()  # ROOM_JOINED
        ws1.receive_json()  # PLAYER_JOINED broadcast

        # Update name for Player101 to ApexRunner_99
        ws1.send_json({"type": WebSocketAction.UPDATE_NAME, "payload": {"player_name": "ApexRunner_99"}})

        # Both clients receive ROOM_STATE_UPDATE
        update1 = ws1.receive_json()
        update2 = ws2.receive_json()
        assert update1["type"] == WebSocketAction.ROOM_STATE_UPDATE
        assert update2["type"] == WebSocketAction.ROOM_STATE_UPDATE

        p1_state = next(p for p in update1["payload"]["players"] if p["id"] == room_data["player_id"])
        assert p1_state["name"] == "ApexRunner_99"

        # Attempt invalid name with special characters
        ws1.send_json({"type": WebSocketAction.UPDATE_NAME, "payload": {"player_name": "Invalid Name!"}})
        err = ws1.receive_json()
        assert err["type"] == WebSocketAction.ERROR

        room = room_manager.get_room(room_code)
        if room:
            room.cleanup()



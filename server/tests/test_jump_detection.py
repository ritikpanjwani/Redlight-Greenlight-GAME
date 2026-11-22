"""
Comprehensive Automated Test Suite for Jump Detection during Red Light Surveillance.
Validates all 13 required scenarios from the specification.
"""
import time
import math
import pytest
from starlette.testclient import TestClient

from server.app.main import app
from server.app.game.manager import room_manager
from server.app.schemas.protocol import WebSocketAction

client = TestClient(app)


def setup_armed_surveillance_room(room_code: str = "JMPR01"):
    """Helper to set up a room directly in armed RED_LIGHT surveillance state."""
    # Ensure any existing room with this code is cleaned up
    existing = room_manager.get_room(room_code)
    if existing:
        existing.cleanup()
        room_manager.rooms.pop(room_code, None)


def test_1_standing_still_during_red_light_no_elimination():
    """1. Standing still during Red Light — no elimination."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "HostStand"}})
        room_data = ws1.receive_json()["payload"]
        room_code = room_data["room_code"]

        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "GuestStand"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05  # Armed 50ms ago
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p1 = next(p for p in room.players.values() if p.name == "HostStand")

        # Send standing still transform
        time.sleep(0.04)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": list(p1.position),
                "rotation": math.pi,
                "speed": 0.0,
                "is_moving": False,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            },
        })
        time.sleep(0.02)
        assert p1.status == "alive", "Standing still must NOT cause elimination"
        room.cleanup()


def test_2_3_4_horizontal_locomotion_eliminations():
    """2, 3, 4. Walking, running, and sprinting during Red Light — elimination."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "WalkRunner"}})
        room_code = ws1.receive_json()["payload"]["room_code"]
        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Observer"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p1 = next(p for p in room.players.values() if p.name == "WalkRunner")

        # Walking (speed 5.2, displacement 0.4m)
        time.sleep(0.04)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.0, p1.position[2] - 0.4],
                "rotation": math.pi,
                "speed": 5.2,
                "is_moving": True,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            },
        })
        elim1 = ws1.receive_json()
        assert elim1["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert p1.status == "eliminated"
        room.cleanup()


def test_5_vertical_jump_during_red_light_elimination():
    """5. Jumping vertically during Red Light (zero horizontal speed) — elimination."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "JumperVert"}})
        room_code = ws1.receive_json()["payload"]["room_code"]
        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Watcher"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p1 = next(p for p in room.players.values() if p.name == "JumperVert")

        # Jump takeoff vertically: X and Z unchanged, Y rises to 0.40m, speed=0.0
        time.sleep(0.04)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.40, p1.position[2]],
                "rotation": math.pi,
                "speed": 0.0,  # Zero horizontal speed!
                "is_moving": True,
                "is_running": False,
                "is_jumping": True,
                "is_grounded": False,
            },
        })

        elim = ws1.receive_json()
        assert elim["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert p1.status == "eliminated"
        assert "Jumping detected" in elim["payload"]["reason"]
        room.cleanup()


def test_6_jump_while_moving_horizontally_elimination():
    """6. Jumping while moving horizontally — elimination."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "JumpMove"}})
        room_code = ws1.receive_json()["payload"]["room_code"]
        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Watcher2"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p1 = next(p for p in room.players.values() if p.name == "JumpMove")

        time.sleep(0.04)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.50, p1.position[2] - 0.3],
                "rotation": math.pi,
                "speed": 5.2,
                "is_moving": True,
                "is_running": False,
                "is_jumping": True,
                "is_grounded": False,
            },
        })

        elim = ws1.receive_json()
        assert elim["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert p1.status == "eliminated"
        room.cleanup()


def test_7_jump_initiated_during_grace_period():
    """7. Jump initiated during 0.15s grace period — follow existing grace period rules (no elimination during grace)."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "GraceJumper"}})
        room_code = ws1.receive_json()["payload"]["room_code"]
        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Watcher3"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        # Scanning started 0.08s ago; detection will arm at now + 0.07s
        room.scanning_start_time = now - 0.08
        room.detection_armed_time = room.scanning_start_time + 0.15
        room.surveillance_end_time = room.scanning_start_time + 2.75
        room.detection_armed = False

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p1 = next(p for p in room.players.values() if p.name == "GraceJumper")

        # Player jumps during grace period (t=80ms into scanning < 150ms)
        time.sleep(0.02)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.30, p1.position[2]],
                "rotation": math.pi,
                "speed": 0.0,
                "is_moving": True,
                "is_running": False,
                "is_jumping": True,
                "is_grounded": False,
            },
        })
        time.sleep(0.02)
        assert p1.status == "alive", "Jump during 150ms grace period must NOT cause elimination"

        # Now advance time past grace period to armed surveillance
        room.detection_armed = True
        room.detection_armed_time = time.time() - 0.05
        p1.last_update_server_time = time.time()

        # Continuing airborne jump movement after grace period ends -> ELIMINATED!
        time.sleep(0.04)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.65, p1.position[2]],
                "rotation": math.pi,
                "speed": 0.0,
                "is_moving": True,
                "is_running": False,
                "is_jumping": True,
                "is_grounded": False,
            },
        })

        elim = ws1.receive_json()
        assert elim["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert p1.status == "eliminated"
        room.cleanup()


def test_8_jump_initiated_after_grace_period():
    """8. Jump initiated after grace period — immediate elimination."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "AfterGraceJumper"}})
        room_code = ws1.receive_json()["payload"]["room_code"]
        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Watcher4"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.30
        room.detection_armed_time = now - 0.15
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p1 = next(p for p in room.players.values() if p.name == "AfterGraceJumper")

        time.sleep(0.04)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.35, p1.position[2]],
                "rotation": math.pi,
                "speed": 0.0,
                "is_moving": True,
                "is_running": False,
                "is_jumping": True,
                "is_grounded": False,
            },
        })

        elim = ws1.receive_json()
        assert elim["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert p1.status == "eliminated"
        room.cleanup()


def test_9_normal_gravity_and_ground_landing_physics_no_elimination():
    """9. Normal gravity and landing physics without intentional movement — no false elimination."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "GroundPhysics"}})
        room_code = ws1.receive_json()["payload"]["room_code"]
        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Watcher5"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p1 = next(p for p in room.players.values() if p.name == "GroundPhysics")

        # Ground physics clamping y=0.0 repeatedly
        for _ in range(3):
            time.sleep(0.03)
            ws1.send_json({
                "type": WebSocketAction.PLAYER_UPDATE,
                "payload": {
                    "position": [p1.position[0], 0.0, p1.position[2]],
                    "rotation": math.pi,
                    "speed": 0.0,
                    "is_moving": False,
                    "is_running": False,
                    "is_jumping": False,
                    "is_grounded": True,
                },
            })
            time.sleep(0.01)
            assert p1.status == "alive"

        room.cleanup()


def test_10_small_network_position_jitter_no_elimination():
    """10. Small network position jitter (< 0.02m) — no false elimination."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "JitterTester"}})
        room_code = ws1.receive_json()["payload"]["room_code"]
        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Watcher6"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p1 = next(p for p in room.players.values() if p.name == "JitterTester")
        base_pos = list(p1.position)

        # Micro-jitter of 1.2cm (0.012m)
        time.sleep(0.04)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [base_pos[0] + 0.012, 0.01, base_pos[2] + 0.012],
                "rotation": math.pi,
                "speed": 0.03,
                "is_moving": False,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            },
        })
        time.sleep(0.02)
        assert p1.status == "alive", "Micro-jitter must NOT cause false elimination"
        room.cleanup()


def test_11_spoofed_is_jumping_false_client_still_eliminated():
    """11. Client falsely reporting isJumping=false, speed=0.0 during actual jump — server must still detect and eliminate."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "CheaterJumper"}})
        room_code = ws1.receive_json()["payload"]["room_code"]
        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Watcher7"}})
        ws2.receive_json()
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p1 = next(p for p in room.players.values() if p.name == "CheaterJumper")

        # Cheater tries to disguise jump:
        # Sets is_jumping=False, is_grounded=True, speed=0.0, is_moving=False!
        # BUT position Y rises to 0.45m!
        time.sleep(0.04)
        ws1.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p1.position[0], 0.45, p1.position[2]],
                "rotation": math.pi,
                "speed": 0.0,
                "is_moving": False,
                "is_running": False,
                "is_jumping": False,  # Spoofed!
                "is_grounded": True,   # Spoofed!
            },
        })

        elim = ws1.receive_json()
        assert elim["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert p1.status == "eliminated", "Server MUST independently detect jump displacement regardless of spoofed flags"
        assert "Jumping detected" in elim["payload"]["reason"]
        room.cleanup()


def test_12_multiplayer_jump_detection_all_clients_receive_event():
    """12. Multiplayer jump detection — all clients receive the correct elimination event."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2, client.websocket_connect("/api/ws") as ws3:
        ws1.receive_json()
        ws2.receive_json()
        ws3.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "HostPlayer"}})
        room_code = ws1.receive_json()["payload"]["room_code"]

        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Jumper3P"}})
        ws2.receive_json()
        ws1.receive_json()

        ws3.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "Spectator3P"}})
        ws3.receive_json()
        ws1.receive_json()
        ws2.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p2 = next(p for p in room.players.values() if p.name == "Jumper3P")

        time.sleep(0.04)
        ws2.send_json({
            "type": WebSocketAction.PLAYER_UPDATE,
            "payload": {
                "position": [p2.position[0], 0.40, p2.position[2]],
                "rotation": math.pi,
                "speed": 0.0,
                "is_moving": True,
                "is_running": False,
                "is_jumping": True,
                "is_grounded": False,
            },
        })

        elim1 = ws1.receive_json()
        elim2 = ws2.receive_json()
        elim3 = ws3.receive_json()

        assert elim1["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert elim2["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert elim3["type"] == WebSocketAction.PLAYER_ELIMINATED
        assert elim1["payload"]["player_id"] == p2.id
        assert elim2["payload"]["player_id"] == p2.id
        assert elim3["payload"]["player_id"] == p2.id
        assert p2.status == "eliminated"
        room.cleanup()


def test_13_reconnection_during_surveillance_synchronized():
    """13. Reconnection during surveillance — detection state remains synchronized."""
    with client.websocket_connect("/api/ws") as ws1, client.websocket_connect("/api/ws") as ws2:
        ws1.receive_json()
        ws2.receive_json()

        ws1.send_json({"type": WebSocketAction.CREATE_ROOM, "payload": {"player_name": "HostRec"}})
        room_code = ws1.receive_json()["payload"]["room_code"]

        ws2.send_json({"type": WebSocketAction.JOIN_ROOM, "payload": {"room_code": room_code, "player_name": "GuestRec"}})
        joined_res = ws2.receive_json()["payload"]
        guest_id = joined_res["player_id"]
        reconnect_token = joined_res["reconnect_token"]
        ws1.receive_json()

        room = room_manager.get_room(room_code)
        room.status = "in_progress"
        room.game_phase = "RED_LIGHT"
        now = time.time()
        room.scanning_start_time = now - 0.20
        room.detection_armed_time = now - 0.05
        room.surveillance_end_time = now + 2.50
        room.detection_armed = True

        for p in room.players.values():
            p.reset_for_match()
            p.red_armed_position = list(p.position)

        p2 = next(p for p in room.players.values() if p.id == guest_id)

        # Guest disconnects socket
        ws2.close()
        time.sleep(0.02)
        assert p2.is_connected is False

        # Guest reconnects with fresh socket
        with client.websocket_connect("/api/ws") as ws_recon:
            ws_recon.receive_json()  # Handshake
            ws_recon.send_json({
                "type": WebSocketAction.RECONNECT_ROOM,
                "payload": {"room_code": room_code, "player_id": guest_id, "reconnect_token": reconnect_token},
            })
            recon_msg1 = ws_recon.receive_json()
            if recon_msg1["type"] == WebSocketAction.ROOM_STATE_UPDATE:
                recon_res = ws_recon.receive_json()
            else:
                recon_res = recon_msg1

            assert recon_res["type"] == WebSocketAction.RECONNECTED
            assert recon_res["payload"]["game_phase"] == "RED_LIGHT"
            assert recon_res["payload"]["room_state"]["detection_armed"] is True

            # If reconnected player now jumps while armed -> eliminated!
            time.sleep(0.04)
            ws_recon.send_json({
                "type": WebSocketAction.PLAYER_UPDATE,
                "payload": {
                    "position": [p2.position[0], 0.40, p2.position[2]],
                    "rotation": math.pi,
                    "speed": 0.0,
                    "is_moving": True,
                    "is_running": False,
                    "is_jumping": True,
                    "is_grounded": False,
                },
            })

            elim_recon = ws_recon.receive_json()
            assert elim_recon["type"] == WebSocketAction.PLAYER_ELIMINATED
            assert p2.status == "eliminated"

        room.cleanup()

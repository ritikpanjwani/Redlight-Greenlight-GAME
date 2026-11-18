"""
Test 2: Targeted Grab & Throw Scenarios
Executes 12 controlled multiplayer scenarios verifying the complete Grab & Throw lifecycle,
server authority over interactions, impulse enforcement, cooldowns, and anti-tamper security.
"""

import asyncio
import json
import math
import os
import sys
import time
from typing import List, Dict, Any, Optional
from unittest.mock import AsyncMock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from server.app.game.room import GameRoom, RoomPlayer, PlayerStatus, RoomStatus
from server.app.schemas.protocol import WebSocketAction
from server.app.game.cover import STATIC_OBSTACLES


def make_mock_ws():
    ws = AsyncMock()
    ws.sent_messages = []

    async def fake_send_text(data: str):
        ws.sent_messages.append(json.loads(data))

    ws.send_text = fake_send_text
    return ws


def get_last_message(ws, msg_type: Optional[str] = None):
    if not ws.sent_messages:
        return None
    if msg_type is None:
        return ws.sent_messages[-1]
    for msg in reversed(ws.sent_messages):
        if msg.get("type") == msg_type:
            return msg
    return None


async def run_grab_throw_scenarios():
    print("=" * 80)
    print("TEST 2: MULTIPLAYER GRAB & THROW SCENARIOS (12 CONTROLLED TESTS)")
    print("=" * 80)

    results = []

    def create_test_room(host_id: str = "att"):
        room = GameRoom(room_code="GRAB_TEST", host_id=host_id, max_players=4)
        room.status = RoomStatus.IN_PROGRESS
        room.game_phase = "GREEN_LIGHT"
        return room

    def add_player(room, pid, name, num, pos, rot=math.pi):
        ws = make_mock_ws()
        p = RoomPlayer(player_id=pid, name=name, number=num, websocket=ws, is_host=(num == 1))
        p.position = list(pos)
        p.rotation = rot
        p.status = PlayerStatus.ALIVE
        p.last_authoritative_position = list(pos)
        room.players[pid] = p
        return p, ws

    # -------------------------------------------------------------------------
    # Scenario 1: Valid rear grab
    # -------------------------------------------------------------------------
    room1 = create_test_room()
    p_att, ws_att = add_player(room1, "att", "Attacker", 1, (0.0, 0.0, 21.2), rot=math.pi)
    p_tgt, ws_tgt = add_player(room1, "tgt", "Target", 2, (0.0, 0.0, 20.0), rot=math.pi)
    await room1.handle_grab_request("att", "tgt")

    accepted_msg = get_last_message(ws_att, WebSocketAction.GRAB_ACCEPTED)
    assert accepted_msg is not None, "Scenario 1: Expected GRAB_ACCEPTED message"
    inter_id = accepted_msg["payload"]["interaction_id"]
    assert inter_id in room1.active_interactions
    assert room1.player_active_interaction["att"] == inter_id
    assert room1.player_active_interaction["tgt"] == inter_id

    results.append({
        "scenario": 1,
        "name": "Valid rear grab",
        "result": "GRAB_ACCEPTED",
        "verified": True,
        "details": f"Attacker grabbed Target from behind (dist=1.20m, duration={accepted_msg['payload']['duration']}s)",
    })

    # -------------------------------------------------------------------------
    # Scenario 2: Invalid front grab (target facing attacker)
    # -------------------------------------------------------------------------
    room2 = create_test_room()
    p_att2, ws_att2 = add_player(room2, "att", "Attacker", 1, (0.0, 0.0, 21.2), rot=math.pi)
    # Target facing south towards attacker (rot = 0.0)
    p_tgt2, ws_tgt2 = add_player(room2, "tgt", "Target", 2, (0.0, 0.0, 20.0), rot=0.0)
    await room2.handle_grab_request("att", "tgt")

    reject_msg = get_last_message(ws_att2, WebSocketAction.GRAB_REJECTED)
    assert reject_msg is not None
    assert "behind their back" in reject_msg["payload"]["reason"]
    assert len(room2.active_interactions) == 0

    results.append({
        "scenario": 2,
        "name": "Invalid front grab (facing attacker)",
        "result": "GRAB_REJECTED",
        "verified": True,
        "details": f"Rejected: {reject_msg['payload']['reason']}",
    })

    # -------------------------------------------------------------------------
    # Scenario 3: Grab attempt through obstacle / wall
    # -------------------------------------------------------------------------
    room3 = create_test_room()
    # wall_defensive_1 at center (-8.0, 1.1, -34.0, width=5.0, depth=0.8)
    # Attacker at (-8.0, 0.0, -33.0), Target at (-8.0, 0.0, -34.5)
    p_att3, ws_att3 = add_player(room3, "att", "Attacker", 1, (-8.0, 0.0, -33.2), rot=math.pi)
    p_tgt3, ws_tgt3 = add_player(room3, "tgt", "Target", 2, (-8.0, 0.0, -34.5), rot=math.pi)
    await room3.handle_grab_request("att", "tgt")

    reject_msg3 = get_last_message(ws_att3, WebSocketAction.GRAB_REJECTED)
    assert reject_msg3 is not None
    assert "obstacle or barrier" in reject_msg3["payload"]["reason"]

    results.append({
        "scenario": 3,
        "name": "Grab attempt through wall / barrier",
        "result": "GRAB_REJECTED",
        "verified": True,
        "details": f"Rejected: {reject_msg3['payload']['reason']}",
    })

    # -------------------------------------------------------------------------
    # Scenario 4: Grab outside valid range (>1.8m or <0.8m)
    # -------------------------------------------------------------------------
    room4 = create_test_room()
    p_att4, ws_att4 = add_player(room4, "att", "Attacker", 1, (0.0, 0.0, 22.5), rot=math.pi)
    p_tgt4, ws_tgt4 = add_player(room4, "tgt", "Target", 2, (0.0, 0.0, 20.0), rot=math.pi)
    # Distance = 2.5m > 1.8m
    await room4.handle_grab_request("att", "tgt")
    reject_too_far = get_last_message(ws_att4, WebSocketAction.GRAB_REJECTED)
    assert reject_too_far is not None and "out of grab range" in reject_too_far["payload"]["reason"]

    # Distance = 0.5m < 0.8m
    p_att4.position = [0.0, 0.0, 20.5]
    await room4.handle_grab_request("att", "tgt")
    reject_too_close = get_last_message(ws_att4, WebSocketAction.GRAB_REJECTED)
    assert reject_too_close is not None and "Too close" in reject_too_close["payload"]["reason"]

    results.append({
        "scenario": 4,
        "name": "Grab attempt outside range (<0.8m or >1.8m)",
        "result": "GRAB_REJECTED",
        "verified": True,
        "details": f"Far (2.50m) rejected; Close (0.50m) rejected",
    })

    # -------------------------------------------------------------------------
    # Scenario 5: Two attackers grabbing same target simultaneously
    # -------------------------------------------------------------------------
    room5 = create_test_room()
    p_att5a, ws_att5a = add_player(room5, "att_a", "AttackerA", 1, (-0.4, 0.0, 21.2), rot=math.pi)
    p_att5b, ws_att5b = add_player(room5, "att_b", "AttackerB", 2, (0.4, 0.0, 21.2), rot=math.pi)
    p_tgt5, ws_tgt5 = add_player(room5, "tgt", "Target", 3, (0.0, 0.0, 20.0), rot=math.pi)

    # First attacker grabs target
    await room5.handle_grab_request("att_a", "tgt")
    msg_a = get_last_message(ws_att5a, WebSocketAction.GRAB_ACCEPTED)
    assert msg_a is not None

    # Second attacker attempts to grab same target
    await room5.handle_grab_request("att_b", "tgt")
    msg_b = get_last_message(ws_att5b, WebSocketAction.GRAB_REJECTED)
    assert msg_b is not None and "already being held" in msg_b["payload"]["reason"]

    results.append({
        "scenario": 5,
        "name": "Two attackers grabbing same target simultaneously",
        "result": "FIRST ACCEPTED, SECOND REJECTED",
        "verified": True,
        "details": f"AttackerA accepted; AttackerB rejected: '{msg_b['payload']['reason']}'",
    })

    # -------------------------------------------------------------------------
    # Scenario 6: Authoritative throw impulse directing target toward cover
    # -------------------------------------------------------------------------
    room6 = create_test_room()
    # Target near crate_pair_1 (-1.0, 0.8, 11.0)
    p_att6, ws_att6 = add_player(room6, "att", "Attacker", 1, (1.2, 0.0, 12.2), rot=math.pi)
    p_tgt6, ws_tgt6 = add_player(room6, "tgt", "Target", 2, (0.8, 0.0, 11.2), rot=math.pi)
    await room6.handle_grab_request("att", "tgt")
    msg_grab6 = get_last_message(ws_att6, WebSocketAction.GRAB_ACCEPTED)
    i_id6 = msg_grab6["payload"]["interaction_id"]

    # Attacker throws target towards crate cover (negative X, negative Z)
    throw_dir = [-0.707, 0.0, -0.707]
    await room6.handle_throw_request("att", i_id6, throw_dir)
    throw_msg6 = get_last_message(ws_att6, WebSocketAction.THROW_RESULT)
    assert throw_msg6 is not None
    impulse6 = throw_msg6["payload"]["impulse"]
    # Check impulse magnitude: horizontal speed must be 6.0 m/s
    h_speed6 = math.hypot(impulse6[0], impulse6[2])
    assert abs(h_speed6 - 6.0) < 0.05, f"Throw speed {h_speed6} != 6.0 m/s"
    assert impulse6[1] == 1.5, f"Vertical impulse {impulse6[1]} != 1.5"
    assert throw_msg6["payload"]["stumble_duration"] == 0.8
    assert room6.player_stumble_until["tgt"] > time.time()

    results.append({
        "scenario": 6,
        "name": "Authoritative throw impulse toward cover",
        "result": "THROW_RESULT (6.0 m/s)",
        "verified": True,
        "details": f"Impulse=({impulse6[0]:.2f}, {impulse6[1]:.2f}, {impulse6[2]:.2f}), stumble=0.8s",
    })

    # -------------------------------------------------------------------------
    # Scenario 7: Authoritative throw impulse directing target into open line of sight
    # -------------------------------------------------------------------------
    room7 = create_test_room()
    p_att7, ws_att7 = add_player(room7, "att", "Attacker", 1, (3.0, 0.0, 21.2), rot=math.pi)
    p_tgt7, ws_tgt7 = add_player(room7, "tgt", "Target", 2, (3.0, 0.0, 20.0), rot=math.pi)
    await room7.handle_grab_request("att", "tgt")
    i_id7 = get_last_message(ws_att7, WebSocketAction.GRAB_ACCEPTED)["payload"]["interaction_id"]

    # Throw directly forward (negative Z towards doll)
    await room7.handle_throw_request("att", i_id7, [0.0, 0.0, -1.0])
    throw_msg7 = get_last_message(ws_att7, WebSocketAction.THROW_RESULT)
    assert throw_msg7 is not None
    impulse7 = throw_msg7["payload"]["impulse"]
    assert abs(impulse7[0]) < 0.01
    assert abs(impulse7[2] - (-6.0)) < 0.05
    assert impulse7[1] == 1.5

    results.append({
        "scenario": 7,
        "name": "Authoritative throw impulse into open surveillance",
        "result": "THROW_RESULT (6.0 m/s forward)",
        "verified": True,
        "details": f"Target propelled forward into open lane at 6.0 m/s",
    })

    # -------------------------------------------------------------------------
    # Scenario 8: Grab attempt during Red Light surveillance
    # -------------------------------------------------------------------------
    room8 = create_test_room()
    room8.game_phase = "RED_LIGHT"
    p_att8, ws_att8 = add_player(room8, "att", "Attacker", 1, (0.0, 0.0, 21.2), rot=math.pi)
    p_tgt8, ws_tgt8 = add_player(room8, "tgt", "Target", 2, (0.0, 0.0, 20.0), rot=math.pi)
    await room8.handle_grab_request("att", "tgt")

    reject_red = get_last_message(ws_att8, WebSocketAction.GRAB_REJECTED)
    assert reject_red is not None and "Cannot grab during Red Light" in reject_red["payload"]["reason"]

    results.append({
        "scenario": 8,
        "name": "Grab attempt during Red Light surveillance",
        "result": "GRAB_REJECTED",
        "verified": True,
        "details": f"Rejected: {reject_red['payload']['reason']}",
    })

    # -------------------------------------------------------------------------
    # Scenario 9: Red Light triggering while grab is active (releases target)
    # -------------------------------------------------------------------------
    room9 = create_test_room()
    p_att9, ws_att9 = add_player(room9, "att", "Attacker", 1, (0.0, 0.0, 21.2), rot=math.pi)
    p_tgt9, ws_tgt9 = add_player(room9, "tgt", "Target", 2, (0.0, 0.0, 20.0), rot=math.pi)
    await room9.handle_grab_request("att", "tgt")
    assert len(room9.active_interactions) == 1

    # Simulate transition to Red Light
    await room9.cleanup_all_interactions("Surveillance began")
    assert len(room9.active_interactions) == 0
    assert "att" not in room9.player_active_interaction
    assert "tgt" not in room9.player_active_interaction
    cancel_msg9 = get_last_message(ws_att9, WebSocketAction.INTERACTION_CANCELLED)
    assert cancel_msg9 is not None and cancel_msg9["payload"]["reason"] == "Surveillance began"

    results.append({
        "scenario": 9,
        "name": "Red Light triggering while grab active",
        "result": "INTERACTION_CANCELLED",
        "verified": True,
        "details": "Active grab cancelled, contestants released immediately upon Red Light",
    })

    # -------------------------------------------------------------------------
    # Scenario 10: Player disconnecting while grab is active
    # -------------------------------------------------------------------------
    room10 = create_test_room()
    p_att10, ws_att10 = add_player(room10, "att", "Attacker", 1, (0.0, 0.0, 21.2), rot=math.pi)
    p_tgt10, ws_tgt10 = add_player(room10, "tgt", "Target", 2, (0.0, 0.0, 20.0), rot=math.pi)
    await room10.handle_grab_request("att", "tgt")
    assert len(room10.active_interactions) == 1

    # Attacker disconnects
    await room10.cancel_player_interaction("att", "Player disconnected")
    assert len(room10.active_interactions) == 0
    assert "tgt" not in room10.player_active_interaction

    results.append({
        "scenario": 10,
        "name": "Player disconnect during active grab",
        "result": "INTERACTION_CANCELLED",
        "verified": True,
        "details": "Interaction cleared and target released upon attacker disconnect",
    })

    # -------------------------------------------------------------------------
    # Scenario 11: Rematch / game reset while interaction active
    # -------------------------------------------------------------------------
    room11 = create_test_room()
    p_att11, ws_att11 = add_player(room11, "att", "Attacker", 1, (0.0, 0.0, 21.2), rot=math.pi)
    p_tgt11, ws_tgt11 = add_player(room11, "tgt", "Target", 2, (0.0, 0.0, 20.0), rot=math.pi)
    await room11.handle_grab_request("att", "tgt")
    assert len(room11.active_interactions) == 1

    # Reset room to lobby
    room11.reset_to_lobby("att")
    assert len(room11.active_interactions) == 0
    assert len(room11.player_grab_cooldowns) == 0
    assert len(room11.player_stumble_until) == 0
    assert room11.status == RoomStatus.LOBBY

    results.append({
        "scenario": 11,
        "name": "Rematch / reset while interaction active",
        "result": "RESET_TO_LOBBY CLEANUP",
        "verified": True,
        "details": "All interactions cancelled, cooldowns and stumbles reset to initial lobby state",
    })

    # -------------------------------------------------------------------------
    # Scenario 12: Repeated grab requests during cooldown
    # -------------------------------------------------------------------------
    room12 = create_test_room()
    p_att12, ws_att12 = add_player(room12, "att", "Attacker", 1, (0.0, 0.0, 21.2), rot=math.pi)
    p_tgt12, ws_tgt12 = add_player(room12, "tgt", "Target", 2, (0.0, 0.0, 20.0), rot=math.pi)
    # Simulate recent throw: set cooldown to now + 4.5s
    room12.player_grab_cooldowns["att"] = time.time() + 4.5
    await room12.handle_grab_request("att", "tgt")

    reject_cd = get_last_message(ws_att12, WebSocketAction.GRAB_REJECTED)
    assert reject_cd is not None and "Grab ability is on cooldown" in reject_cd["payload"]["reason"]

    results.append({
        "scenario": 12,
        "name": "Repeated grab requests during cooldown",
        "result": "GRAB_REJECTED",
        "verified": True,
        "details": f"Rejected: {reject_cd['payload']['reason']}",
    })

    # Print summary table
    print("\n" + "=" * 110)
    print(f"{'Scen':<5} | {'Scenario Name':<42} | {'Server Result':<25} | {'Status'}")
    print("-" * 110)
    for r in results:
        print(f"#{r['scenario']:<4} | {r['name']:<42} | {r['result']:<25} | {'PASS' if r['verified'] else 'FAIL'}")
    print("=" * 110)

    print("\n✓ ALL 12 MULTIPLAYER GRAB & THROW SCENARIOS RIGOROUSLY VERIFIED!")
    return results


if __name__ == "__main__":
    asyncio.run(run_grab_throw_scenarios())

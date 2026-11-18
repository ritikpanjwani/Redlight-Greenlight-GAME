import asyncio
import json
import math
import sys
import time
import websockets

URI = "ws://127.0.0.1:8001/api/ws"

async def recv_event(ws, target_types, timeout=10.0):
    if isinstance(target_types, str):
        target_types = {target_types}
    else:
        target_types = set(target_types)
    deadline = asyncio.get_event_loop().time() + timeout
    while asyncio.get_event_loop().time() < deadline:
        remaining = max(0.5, deadline - asyncio.get_event_loop().time())
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=remaining)
            data = json.loads(raw)
            msg_type = data.get("type")
            if msg_type in target_types:
                return data
        except asyncio.TimeoutError:
            break
    raise TimeoutError(f"Timed out waiting for {target_types}")

async def run_grab_throw_test():
    print(f"Connecting 2 players to {URI}...")
    async with websockets.connect(URI) as ws_p1, websockets.connect(URI) as ws_p2:
        await ws_p1.recv()
        await ws_p2.recv()

        # 1. P1 creates room
        await ws_p1.send(json.dumps({
            "type": "CREATE_ROOM",
            "payload": {"player_name": "Attacker_P1", "max_players": 12}
        }))
        r1 = json.loads(await ws_p1.recv())
        room_code = r1["payload"]["room_code"]
        p1_id = r1["payload"]["player_id"]
        p1_num = r1["payload"].get("player_number", 456)
        p1_x = ((p1_num % 6) - 2.5) * 4.0
        p1_z = 36.0

        # 2. P2 joins room
        await ws_p2.send(json.dumps({
            "type": "JOIN_ROOM",
            "payload": {"room_code": room_code, "player_name": "Target_P2"}
        }))
        r2 = json.loads(await ws_p2.recv())
        p2_id = r2["payload"]["player_id"]
        p2_num = r2["payload"].get("player_number", 218)
        p2_x = ((p2_num % 6) - 2.5) * 4.0
        p2_z = 36.0
        await ws_p1.recv()  # P1 gets PLAYER_JOINED
        print(f"1. Room #{room_code} created: P1={p1_id} (#{p1_num} at X={p1_x:.1f}), P2={p2_id} (#{p2_num} at X={p2_x:.1f})")

        # 3. P2 sets ready
        await ws_p2.send(json.dumps({"type": "SET_READY", "payload": {"is_ready": True}}))
        await ws_p1.recv()
        await ws_p2.recv()

        # 4. P1 starts match
        await ws_p1.send(json.dumps({"type": "START_MATCH", "payload": {}}))
        print("2. Match countdown triggered...")
        for sec in [3, 2, 1]:
            m1 = json.loads(await ws_p1.recv())
            m2 = json.loads(await ws_p2.recv())

        # Wait for GREEN_LIGHT
        gl1 = json.loads(await ws_p1.recv())
        gl2 = json.loads(await ws_p2.recv())
        assert gl1["type"] == "MATCH_PHASE_CHANGE" and gl1["payload"]["phase"] == "GREEN_LIGHT"
        print("3. GREEN_LIGHT phase active!")

        # 5. P2 steps forward 3.0m along Z
        print("4. Target P2 advances forward safely...")
        for _ in range(6):
            p2_z -= 0.5
            await ws_p2.send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {
                    "position": [p2_x, 0.0, round(p2_z, 2)],
                    "rotation": 3.14,
                    "speed": 5.0,
                    "is_moving": True,
                    "is_running": False,
                    "is_jumping": False,
                    "is_grounded": True,
                }
            }))
            await asyncio.sleep(0.05)

        # 6. Attacker P1 navigates legitimately behind P2: match P2's X, and arrive 1.2m behind (p2_z + 1.2)
        print("5. Attacker P1 moving into rear position behind Target P2...")
        target_p1_x = p2_x
        target_p1_z = p2_z + 1.2

        while abs(p1_x - target_p1_x) > 0.1 or abs(p1_z - target_p1_z) > 0.1:
            dx = target_p1_x - p1_x
            dz = target_p1_z - p1_z
            step = 0.4
            dist = math.hypot(dx, dz)
            if dist <= step:
                p1_x = target_p1_x
                p1_z = target_p1_z
            else:
                p1_x += (dx / dist) * step
                p1_z += (dz / dist) * step

            await ws_p1.send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {
                    "position": [round(p1_x, 2), 0.0, round(p1_z, 2)],
                    "rotation": 3.14,
                    "speed": 8.0,
                    "is_moving": True,
                    "is_running": True,
                    "is_jumping": False,
                    "is_grounded": True,
                }
            }))
            await asyncio.sleep(0.04)

        print(f"   P1 reached rear position: P1=[{p1_x:.2f}, {p1_z:.2f}], P2=[{p2_x:.2f}, {p2_z:.2f}], dist={math.hypot(p2_x - p1_x, p2_z - p1_z):.2f}m")
        await asyncio.sleep(0.1)

        # 7. Attacker initiates grab
        print("6. Attacker P1 sending GRAB_REQUEST for Target P2...")
        await ws_p1.send(json.dumps({
            "type": "GRAB_REQUEST",
            "payload": {"target_id": p2_id}
        }))

        # 8. Both should receive GRAB_ACCEPTED
        grab_evt_p1 = await recv_event(ws_p1, "GRAB_ACCEPTED", timeout=3.0)
        grab_evt_p2 = await recv_event(ws_p2, "GRAB_ACCEPTED", timeout=3.0)
        interaction_id = grab_evt_p1["payload"]["interaction_id"]
        assert grab_evt_p2["payload"]["interaction_id"] == interaction_id
        assert grab_evt_p1["payload"]["attacker_id"] == p1_id
        assert grab_evt_p1["payload"]["target_id"] == p2_id
        print(f"✓ 7. GRAB_ACCEPTED verified: interaction_id={interaction_id}")

        # 9. Attacker executes throw
        print("8. Attacker P1 sending THROW_REQUEST...")
        await ws_p1.send(json.dumps({
            "type": "THROW_REQUEST",
            "payload": {"interaction_id": interaction_id}
        }))

        # 10. Verify THROW_RESULT
        throw_evt_p1 = await recv_event(ws_p1, "THROW_RESULT", timeout=3.0)
        throw_evt_p2 = await recv_event(ws_p2, "THROW_RESULT", timeout=3.0)
        assert throw_evt_p1["payload"]["interaction_id"] == interaction_id
        assert throw_evt_p1["payload"]["target_id"] == p2_id
        impulse = throw_evt_p1["payload"]["impulse"]
        assert math.isclose(impulse[2], -6.0, abs_tol=0.2)
        assert throw_evt_p1["payload"]["stumble_duration"] == 0.8
        print(f"✓ 9. THROW_RESULT verified: impulse={impulse}, stumble=0.8s")

        # 11. Test Cooldown: immediate grab attempt by P1 must be rejected
        print("10. Testing 5.0s Grab Cooldown...")
        await ws_p1.send(json.dumps({
            "type": "GRAB_REQUEST",
            "payload": {"target_id": p2_id}
        }))
        reject_evt = await recv_event(ws_p1, "GRAB_REJECTED", timeout=3.0)
        assert "cooldown" in reject_evt["payload"]["reason"].lower()
        print(f"✓ 11. GRAB_REJECTED due to cooldown verified: reason='{reject_evt['payload']['reason']}'")

        print("============================================================")
        print("★ LIVE MULTIPLAYER GRAB & THROW PROTOCOL 100% VERIFIED ★")
        print("============================================================")

if __name__ == "__main__":
    asyncio.run(run_grab_throw_test())

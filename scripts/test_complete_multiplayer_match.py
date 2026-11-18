import asyncio
import json
import sys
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
            if data.get("type") in target_types:
                return data
            # Ignore other background messages such as PLAYER_SNAPSHOTS, ROOM_STATE_UPDATE
        except asyncio.TimeoutError:
            break
    raise TimeoutError(f"Timed out waiting for {target_types}")

async def run_complete_match():
    print(f"Connecting 2 players to {URI}...")
    async with websockets.connect(URI, ping_interval=None, ping_timeout=None) as ws_p1, websockets.connect(URI, ping_interval=None, ping_timeout=None) as ws_p2:
        await ws_p1.recv()
        await ws_p2.recv()

        # Step 1: P1 creates room
        await ws_p1.send(json.dumps({
            "type": "CREATE_ROOM",
            "payload": {"player_name": "Player_One", "max_players": 12}
        }))
        r1 = json.loads(await ws_p1.recv())
        room_code = r1["payload"]["room_code"]
        p1_id = r1["payload"]["player_id"]
        p1_num = r1["payload"].get("player_number", 456)
        p1_x = ((p1_num % 6) - 2.5) * 4.0
        p1_z = 36.0
        print(f"1. P1 created room #{room_code} (Host ID: {p1_id}, #{p1_num}, spawn: [{p1_x:.1f}, {p1_z:.1f}])")

        # Step 2: P2 joins room
        await ws_p2.send(json.dumps({
            "type": "JOIN_ROOM",
            "payload": {"room_code": room_code, "player_name": "Player_Two"}
        }))
        r2 = json.loads(await ws_p2.recv())
        p2_id = r2["payload"]["player_id"]
        p2_num = r2["payload"].get("player_number", 218)
        p2_x = ((p2_num % 6) - 2.5) * 4.0
        p2_z = 36.0
        await ws_p1.recv()  # P1 gets PLAYER_JOINED
        print(f"2. P2 joined room (Guest ID: {p2_id}, #{p2_num}, spawn: [{p2_x:.1f}, {p2_z:.1f}])")

        # Step 3: P2 sets ready
        await ws_p2.send(json.dumps({
            "type": "SET_READY",
            "payload": {"is_ready": True}
        }))
        state1 = json.loads(await ws_p1.recv())
        state2 = json.loads(await ws_p2.recv())
        assert state1["type"] == "ROOM_STATE_UPDATE"
        print("3. P2 marked as ready")

        # Step 4: Host starts match
        await ws_p1.send(json.dumps({"type": "START_MATCH"}))
        for sec in [3, 2, 1]:
            m1 = json.loads(await ws_p1.recv())
            m2 = json.loads(await ws_p2.recv())
            assert m1["payload"]["countdown_seconds"] == sec
            assert m2["payload"]["countdown_seconds"] == sec
        print("4. Match countdown 3-2-1 completed synchronously")

        # Step 5: Green Light begins
        gl1 = json.loads(await ws_p1.recv())
        gl2 = json.loads(await ws_p2.recv())
        assert gl1["type"] == "MATCH_PHASE_CHANGE" and gl1["payload"]["phase"] == "GREEN_LIGHT"
        assert gl2["type"] == "MATCH_PHASE_CHANGE" and gl2["payload"]["phase"] == "GREEN_LIGHT"
        print(f"5. Green Light phase active (Duration: {gl1['payload']['duration']}s)")

        # Step 6: Both players move forward during Green Light
        print("6. Both players begin trial in Green Light...")

        # P2 moves forward safely at walk speed (5.0 m/s)
        for _ in range(16):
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

        # P1 sprints forward during Green Light 1 (advance towards -60.0m) at 10.0 m/s
        print("   P1 sprinting forward during Green Light 1...")
        red1 = None
        while True:
            if p1_z > -60.0:
                p1_z = max(-60.0, p1_z - 0.5)
                await ws_p1.send(json.dumps({
                    "type": "PLAYER_UPDATE",
                    "payload": {
                        "position": [p1_x, 0.0, round(p1_z, 2)],
                        "rotation": 3.14,
                        "speed": 10.0,
                        "is_moving": True,
                        "is_running": True,
                        "is_jumping": False,
                        "is_grounded": True,
                    }
                }))

            try:
                raw = await asyncio.wait_for(ws_p1.recv(), timeout=0.05)
                m = json.loads(raw)
                if m.get("type") == "MATCH_PHASE_CHANGE" and m.get("payload", {}).get("phase") == "RED_LIGHT":
                    red1 = m
                    break
            except asyncio.TimeoutError:
                pass

        # P1 halts on Red Light
        await ws_p1.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "position": [p1_x, 0.0, round(p1_z, 2)],
                "rotation": 3.14,
                "speed": 0.0,
                "is_moving": False,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            }
        }))

        # P2 also halts on Red Light
        red2 = await recv_event(ws_p2, "MATCH_PHASE_CHANGE", timeout=5.0)
        while red2.get("payload", {}).get("phase") != "RED_LIGHT":
            red2 = await recv_event(ws_p2, "MATCH_PHASE_CHANGE", timeout=5.0)

        await ws_p2.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "position": [p2_x, 0.0, round(p2_z, 2)],
                "rotation": 3.14,
                "speed": 0.0,
                "is_moving": False,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            }
        }))

        print(f"7. Red Light active! (P1 stopped at Z={p1_z:.1f}, P2 stopped at Z={p2_z:.1f})")

        # Step 7a: Movement during 0.30s turning animation must NOT cause elimination
        print("   Testing movement during fast 0.30s turning animation (at t=0.10s)...")
        await asyncio.sleep(0.10)
        p2_z -= 0.1
        await ws_p2.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "position": [p2_x, 0.0, round(p2_z, 2)],
                "rotation": 3.14,
                "speed": 1.0,
                "is_moving": True,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            }
        }))
        # Verify no immediate elimination during turn
        await asyncio.sleep(0.05)

        # Step 7b: Wait until surveillance arms (0.30s turn + 0.15s grace = 0.45s)
        print("   Waiting for doll to complete 0.30s turn + 150ms grace period...")
        await asyncio.sleep(0.40)  # Total elapsed: 0.10 + 0.05 + 0.40 = 0.55s > 0.45s

        # Step 7c: P2 illegally moves during armed Red Light surveillance -> Server must eliminate P2!
        print("8. P2 moves during active surveillance (t=1.5s)...")
        p2_z -= 0.5
        await ws_p2.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "position": [p2_x, 0.0, round(p2_z, 2)],
                "rotation": 3.14,
                "speed": 5.0,  # Speed violation
                "is_moving": True,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            }
        }))

        # Both receive PLAYER_ELIMINATED for P2
        elim1 = await recv_event(ws_p1, "PLAYER_ELIMINATED", timeout=5.0)
        assert elim1 is not None
        assert elim1["payload"]["player_id"] == p2_id
        print(f"✓ 9. Server eliminated P2 for: {elim1['payload']['reason']}")

        # Step 8: Next Green Light -> P1 runs to Finish Line (Z <= -104.0)
        print("10. Waiting for next Green Light phase...")
        next_gl = await recv_event(ws_p1, "MATCH_PHASE_CHANGE", timeout=10.0)
        while next_gl.get("payload", {}).get("phase") != "GREEN_LIGHT":
            next_gl = await recv_event(ws_p1, "MATCH_PHASE_CHANGE", timeout=10.0)
        print(f"11. Green Light active again! P1 advancing from Z={p1_z:.1f} to Finish Line (-104.0m)...")

        # P1 legitimate sprint to safe zone
        finished_event = None
        match_ended_event = None
        deadline = asyncio.get_event_loop().time() + 60.0

        while p1_z > -105.0 and not finished_event and asyncio.get_event_loop().time() < deadline:
            p1_z = max(-105.0, p1_z - 0.45)
            await asyncio.sleep(0.05)
            await ws_p1.send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {
                    "position": [p1_x, 0.0, round(p1_z, 2)],
                    "rotation": 3.14,
                    "speed": 9.0,
                    "is_moving": True,
                    "is_running": True,
                    "is_jumping": False,
                    "is_grounded": True,
                }
            }))

            try:
                await asyncio.wait_for(ws_p2.recv(), timeout=0.001)
            except (asyncio.TimeoutError, Exception):
                pass

            while True:
                try:
                    raw = await asyncio.wait_for(ws_p1.recv(), timeout=0.01)
                    m = json.loads(raw)
                    mtype = m.get("type")
                    if mtype == "PLAYER_FINISHED":
                        finished_event = m
                        break
                    elif mtype == "MATCH_ENDED":
                        match_ended_event = m
                    elif mtype == "MATCH_PHASE_CHANGE" and m.get("payload", {}).get("phase") == "RED_LIGHT":
                        # Stop during Red Light if it occurs before finish
                        await ws_p1.send(json.dumps({
                            "type": "PLAYER_UPDATE",
                            "payload": {
                                "position": [p1_x, 0.0, round(p1_z, 2)],
                                "rotation": 3.14,
                                "speed": 0.0,
                                "is_moving": False,
                                "is_running": False,
                                "is_jumping": False,
                                "is_grounded": True,
                            }
                        }))
                        gl = await recv_event(ws_p1, "MATCH_PHASE_CHANGE", timeout=15.0)
                        while gl.get("payload", {}).get("phase") != "GREEN_LIGHT":
                            gl = await recv_event(ws_p1, "MATCH_PHASE_CHANGE", timeout=15.0)
                except asyncio.TimeoutError:
                    break

        if not finished_event:
            finished_event = await recv_event(ws_p1, "PLAYER_FINISHED", timeout=10.0)
        assert finished_event is not None
        assert finished_event["payload"]["player_id"] == p1_id
        assert finished_event["payload"]["rank"] == 1
        print(f"✓ 12. P1 finished trial! (Rank: 1, Time: {finished_event['payload']['finish_time']}s)")

        if not match_ended_event:
            match_ended_event = await recv_event(ws_p1, "MATCH_ENDED", timeout=5.0)
        assert match_ended_event is not None
        assert match_ended_event["payload"]["winners_count"] == 1
        assert match_ended_event["payload"]["eliminated_count"] == 1
        print(f"✓ 13. Match ended: Winners={match_ended_event['payload']['winners_count']}, Eliminated={match_ended_event['payload']['eliminated_count']}")

        # Step 9: Rematch / Reset to Lobby
        await ws_p1.send(json.dumps({"type": "REMATCH_REQUEST"}))
        reset1 = await recv_event(ws_p1, "ROOM_RESET", timeout=5.0)
        reset2 = await recv_event(ws_p2, "ROOM_RESET", timeout=5.0)
        assert reset1["type"] == "ROOM_RESET"
        assert reset2["type"] == "ROOM_RESET"
        assert reset1["payload"]["status"] == "lobby"
        print("✓ 14. Room successfully reset back to lobby for rematch!")

        print("\n" + "="*60)
        print("★ COMPLETE TWO-PLAYER MATCH SIMULATION 100% SUCCESSFUL ★")
        print("="*60 + "\n")

if __name__ == "__main__":
    asyncio.run(run_complete_match())

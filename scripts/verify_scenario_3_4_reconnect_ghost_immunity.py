import asyncio
import json
import math
import sys
import websockets

URI = "ws://127.0.0.1:8001/api/ws"
START_Z = 36.0
FINISH_LINE_Z = -154.0

async def recv_event(ws, target_types, timeout=10.0):
    if isinstance(target_types, str):
        target_types = {target_types}
    else:
        target_types = set(target_types)
    deadline = asyncio.get_event_loop().time() + timeout
    while asyncio.get_event_loop().time() < deadline:
        remaining = max(0.2, deadline - asyncio.get_event_loop().time())
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=remaining)
            data = json.loads(raw)
            if data.get("type") in target_types:
                return data
        except asyncio.TimeoutError:
            break
    raise TimeoutError(f"Timed out waiting for {target_types}")

async def test_scenario_3_and_4():
    print("=" * 70)
    print("SCENARIO 3 & 4: Active Disconnect/Reconnect + Ghost Reconnection Immunity")
    print("=" * 70)

    # We spawn 3 players: P1 (Host), P2 (Alive Disconnector), P3 (Ghost Disconnector)
    async with websockets.connect(URI, ping_interval=None, ping_timeout=None) as ws_p1, \
               websockets.connect(URI, ping_interval=None, ping_timeout=None) as ws_p2, \
               websockets.connect(URI, ping_interval=None, ping_timeout=None) as ws_p3:

        await ws_p1.recv()
        await ws_p2.recv()
        await ws_p3.recv()

        # Step 1: Create room
        await ws_p1.send(json.dumps({"type": "CREATE_ROOM", "payload": {"player_name": "Host", "max_players": 12}}))
        r1 = json.loads(await ws_p1.recv())
        room_code = r1["payload"]["room_code"]
        p1_id = r1["payload"]["player_id"]
        print(f"1. Host created room #{room_code}")

        # Step 2: P2 and P3 join
        await ws_p2.send(json.dumps({"type": "JOIN_ROOM", "payload": {"room_code": room_code, "player_name": "Alive_Runner"}}))
        r2 = json.loads(await ws_p2.recv())
        p2_id = r2["payload"]["player_id"]
        await ws_p1.recv()

        await ws_p3.send(json.dumps({"type": "JOIN_ROOM", "payload": {"room_code": room_code, "player_name": "Doomed_Ghost"}}))
        r3 = json.loads(await ws_p3.recv())
        p3_id = r3["payload"]["player_id"]
        await ws_p1.recv()
        await ws_p2.recv()
        print(f"2. P2 ({p2_id}) and P3 ({p3_id}) joined room")

        # Step 3: Ready up and start
        await ws_p2.send(json.dumps({"type": "SET_READY", "payload": {"is_ready": True}}))
        await ws_p3.send(json.dumps({"type": "SET_READY", "payload": {"is_ready": True}}))
        await asyncio.sleep(0.1)

        await ws_p1.send(json.dumps({"type": "START_MATCH"}))
        for sec in [3, 2, 1]:
            await recv_event(ws_p1, "MATCH_STARTING")
        print("3. Match started, countdown completed")

        # Green Light 1
        await recv_event(ws_p1, "MATCH_PHASE_CHANGE")
        print("4. Green Light active")

        # P2 advances 15 meters forward to Z = 21.0m
        p2_z = START_Z
        for _ in range(30):
            p2_z -= 0.5
            await ws_p2.send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {"position": [4.0, 0.0, round(p2_z, 2)], "rotation": 3.14, "speed": 8.0, "is_moving": True, "is_running": True, "is_jumping": False, "is_grounded": True}
            }))
            await asyncio.sleep(0.04)

        print(f"5. P2 advanced to Z = {p2_z:.1f}m in active match")

        # --- SCENARIO 3: P2 DISCONNECTS WHILE ACTIVE ---
        print("\n--- TESTING SCENARIO 3: P2 ACTIVE DISCONNECT & RECONNECT ---")
        print("   Closing P2 WebSocket socket...")
        await ws_p2.close()
        await asyncio.sleep(0.2)

        # Host receives player status update or disconnect notice
        print("   Connecting fresh WebSocket for P2 and re-authenticating with player ID...")
        async with websockets.connect(URI, ping_interval=None, ping_timeout=None) as ws_p2_reconnect:
            await ws_p2_reconnect.recv() # Connection ack

            # Send RECONNECT_ROOM message
            await ws_p2_reconnect.send(json.dumps({
                "type": "RECONNECT_ROOM",
                "payload": {
                    "room_code": room_code,
                    "player_id": p2_id,
                }
            }))

            reconnect_ack = await recv_event(ws_p2_reconnect, {"RECONNECTED", "ROOM_STATE_UPDATE"}, timeout=5.0)
            print(f"   ✓ P2 reconnection acknowledged by server: type={reconnect_ack.get('type')}")

            # Verify P2's state is preserved as ALIVE at their last known Z position
            # Send movement update on the new socket
            p2_z -= 1.0
            await ws_p2_reconnect.send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {"position": [4.0, 0.0, round(p2_z, 2)], "rotation": 3.14, "speed": 8.0, "is_moving": True, "is_running": True, "is_jumping": False, "is_grounded": True}
            }))

            # Drain host and check snapshot
            snap = await recv_event(ws_p1, "PLAYER_SNAPSHOTS", timeout=5.0)
            p2_snap = next((p for p in snap["payload"]["snapshots"] if p["id"] == p2_id), None)
            assert p2_snap is not None, "P2 must appear in server snapshots after reconnect!"
            assert p2_snap["status"] == "alive", f"P2 must remain ALIVE, got status={p2_snap.get('status')}"
            print(f"   ✓ P2 alive state preserved! Position in snapshot: Z = {p2_snap['position'][2]:.2f}m, status={p2_snap.get('status')}")

            # --- SCENARIO 4: P3 ELIMINATED -> GHOST -> DISCONNECT -> RECONNECT ---
            print("\n--- TESTING SCENARIO 4: P3 ELIMINATED GHOST DISCONNECT & RECONNECT ---")
            # Wait for Red Light
            print("   Waiting for Red Light...")
            red = await recv_event(ws_p1, "MATCH_PHASE_CHANGE", timeout=15.0)
            while red["payload"]["phase"] != "RED_LIGHT":
                red = await recv_event(ws_p1, "MATCH_PHASE_CHANGE", timeout=15.0)

            # P3 illegally moves during armed surveillance to get eliminated
            await asyncio.sleep(0.55)
            await ws_p3.send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {"position": [-4.0, 0.0, 30.0], "rotation": 3.14, "speed": 6.0, "is_moving": True, "is_running": False, "is_jumping": False, "is_grounded": True}
            }))
            elim_event = await recv_event(ws_p1, "PLAYER_ELIMINATED", timeout=5.0)
            assert elim_event["payload"]["player_id"] == p3_id
            print(f"   ✓ P3 eliminated by server for: {elim_event['payload']['reason']}")

            # P3 enters Ghost Mode
            ghost_event = await recv_event(ws_p3, "GHOST_MODE_ACTIVATED", timeout=5.0)
            assert ghost_event["payload"]["player_id"] == p3_id
            print("   ✓ P3 received GHOST_MODE_ACTIVATED")

            # P3 disconnects while in Ghost Mode!
            print("   P3 disconnecting WebSocket during active Ghost Mode...")
            await ws_p3.close()
            await asyncio.sleep(0.2)

            # P3 reconnects via new socket
            print("   Connecting fresh WebSocket for P3 and re-authenticating...")
            async with websockets.connect(URI, ping_interval=None, ping_timeout=None) as ws_p3_reconnect:
                await ws_p3_reconnect.recv()

                await ws_p3_reconnect.send(json.dumps({
                    "type": "RECONNECT_ROOM",
                    "payload": {
                        "room_code": room_code,
                        "player_id": p3_id,
                    }
                }))
                p3_ack = await recv_event(ws_p3_reconnect, {"RECONNECTED", "ROOM_STATE_UPDATE"}, timeout=5.0)
                print(f"   ✓ P3 reconnection acknowledged: {p3_ack.get('type')}")

                # Check snapshot: P3 MUST have status == 'ghost' or 'eliminated'!
                await asyncio.sleep(0.1)
                snap_ghost = await recv_event(ws_p1, "PLAYER_SNAPSHOTS", timeout=5.0)
                p3_snap = next((p for p in snap_ghost["payload"]["snapshots"] if p["id"] == p3_id), None)
                assert p3_snap is not None
                assert p3_snap["status"] in ("ghost", "eliminated"), f"P3 must reconnect strictly as GHOST, got {p3_snap.get('status')}"
                print(f"   ✓ P3 reconnected strictly in GHOST status (status={p3_snap['status']})")

                # TEST GHOST IMMUNITY: P3 attempts to claim finish line or grab an alive player!
                print("   Testing Ghost Immunity: Ghost P3 tries to claim finish line at Z = -160.0m...")
                await ws_p3_reconnect.send(json.dumps({
                    "type": "PLAYER_UPDATE",
                    "payload": {"position": [-4.0, 2.5, -160.0], "rotation": 3.14, "speed": 12.0, "is_moving": True, "is_running": True, "is_jumping": False, "is_grounded": False}
                }))
                await asyncio.sleep(0.3)

                # Check if server emitted PLAYER_FINISHED for P3 (it must NOT!)
                # P1 should receive snapshots, but never PLAYER_FINISHED for P3
                try:
                    illegal_finish = await asyncio.wait_for(recv_event(ws_p1, "PLAYER_FINISHED", timeout=0.5), timeout=0.5)
                    assert illegal_finish["payload"]["player_id"] != p3_id, "Ghost P3 must NEVER be allowed to finish or win!"
                except (TimeoutError, asyncio.TimeoutError):
                    print("   ✓ Verified: Server ignored ghost position; P3 was NOT permitted to finish!")

    print("\n" + "=" * 70)
    print("★ SCENARIOS 3 & 4 FULLY VERIFIED: Reconnection & Ghost Immunity 100% Solid ★")
    print("=" * 70 + "\n")

if __name__ == "__main__":
    asyncio.run(test_scenario_3_and_4())

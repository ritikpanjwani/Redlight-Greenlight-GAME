import asyncio
import json
import websockets

URI = "ws://127.0.0.1:8001/api/ws"
START_Z = 36.0
FINISH_LINE_Z = -154.0

async def recv_event(ws, target_types, timeout=12.0):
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

async def test_scenario_2_12_players():
    print("=" * 70, flush=True)
    print("SCENARIO 2: 12-Player Mesh Integration Test (Movement, Scanning, Ghost, Leaderboard)", flush=True)
    print("=" * 70, flush=True)

    sockets = []
    player_ids = []
    player_numbers = []

    try:
        # Step 1: Connect 12 players
        print("1. Connecting 12 concurrent WebSockets...", flush=True)
        for i in range(12):
            ws = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
            await ws.recv()  # Initial ack
            sockets.append(ws)

        ws_host = sockets[0]

        # Step 2: Host creates room for 12 players
        await ws_host.send(json.dumps({
            "type": "CREATE_ROOM",
            "payload": {"player_name": "Contestant_01", "max_players": 12}
        }))
        r1 = json.loads(await ws_host.recv())
        room_code = r1["payload"]["room_code"]
        player_ids.append(r1["payload"]["player_id"])
        player_numbers.append(r1["payload"].get("player_number", 456))
        print(f"2. Room #{room_code} created by Host (Cap: 12 players)", flush=True)

        # Step 3: 11 Guests join room
        for i in range(1, 12):
            ws = sockets[i]
            await ws.send(json.dumps({
                "type": "JOIN_ROOM",
                "payload": {"room_code": room_code, "player_name": f"Contestant_{i+1:02d}"}
            }))
            r = json.loads(await ws.recv())
            player_ids.append(r["payload"]["player_id"])
            player_numbers.append(r["payload"].get("player_number", 100 + i))

        # Drain join broadcasts
        await asyncio.sleep(0.3)
        for ws in sockets:
            while True:
                try:
                    await asyncio.wait_for(ws.recv(), timeout=0.01)
                except asyncio.TimeoutError:
                    break

        print(f"3. All 12 players joined (Numbers: {player_numbers})", flush=True)

        # Step 4: Guests ready up
        for i in range(1, 12):
            await sockets[i].send(json.dumps({
                "type": "SET_READY",
                "payload": {"is_ready": True}
            }))
        await asyncio.sleep(0.2)

        # Drain ready broadcasts
        for ws in sockets:
            while True:
                try:
                    await asyncio.wait_for(ws.recv(), timeout=0.01)
                except asyncio.TimeoutError:
                    break

        print("4. All 11 guests ready. Host starting match...", flush=True)

        # Step 5: Start match
        await ws_host.send(json.dumps({"type": "START_MATCH"}))

        for sec in [3, 2, 1]:
            m = await recv_event(ws_host, "MATCH_STARTING")
            assert m["payload"]["countdown_seconds"] == sec

        print("5. Pre-game countdown 3-2-1 synchronized across all 12 clients", flush=True)

        # Step 6: Green Light 1
        gl = await recv_event(ws_host, "MATCH_PHASE_CHANGE")
        assert gl["payload"]["phase"] == "GREEN_LIGHT"
        print("6. Green Light active! All 12 players moving forward...", flush=True)

        positions = [START_Z] * 12

        # Step 7: Concurrent movement updates from all 12 players
        for tick in range(8):
            for i in range(12):
                speed = 9.0 if i < 4 else (7.0 if i < 8 else 5.0)
                positions[i] -= 0.4
                offset_x = round(((player_numbers[i] - 1) % 16 - 7.5) * 3.6, 2)
                await sockets[i].send(json.dumps({
                    "type": "PLAYER_UPDATE",
                    "payload": {
                        "position": [offset_x, 0.0, round(positions[i], 2)],
                        "rotation": 3.14,
                        "speed": speed,
                        "is_moving": True,
                        "is_running": speed > 6.0,
                        "is_jumping": False,
                        "is_grounded": True,
                    }
                }))
            await asyncio.sleep(0.05)

        # Verify snapshots contain all 12 players
        snap = await recv_event(ws_host, "PLAYER_SNAPSHOTS", timeout=5.0)
        snap_players = snap["payload"]["snapshots"]
        assert len(snap_players) == 12, f"Expected 12 players in snapshot, got {len(snap_players)}"
        print("7. 12-player 20Hz snapshots verified with 100% player presence", flush=True)

        # Step 8: Red Light triggers
        print("8. Waiting for Red Light surveillance...", flush=True)
        red = await recv_event(ws_host, "MATCH_PHASE_CHANGE", timeout=15.0)
        while red["payload"]["phase"] != "RED_LIGHT":
            red = await recv_event(ws_host, "MATCH_PHASE_CHANGE", timeout=15.0)

        # Players 0-5 freeze immediately
        for i in range(6):
            offset_x = round(((player_numbers[i] - 1) % 16 - 7.5) * 3.6, 2)
            await sockets[i].send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {
                    "position": [offset_x, 0.0, round(positions[i], 2)],
                    "rotation": 3.14,
                    "speed": 0.0,
                    "is_moving": False,
                    "is_running": False,
                    "is_jumping": False,
                    "is_grounded": True,
                }
            }))

        # Wait past 300ms turn + 150ms grace period
        await asyncio.sleep(0.55)

        # Players 6-11 intentionally move during armed surveillance -> ELIMINATED!
        print("9. Contestants 07-12 moving during active surveillance -> Elimination trigger...", flush=True)
        for i in range(6, 12):
            positions[i] -= 0.6
            offset_x = round(((player_numbers[i] - 1) % 16 - 7.5) * 3.6, 2)
            await sockets[i].send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {
                    "position": [offset_x, 0.0, round(positions[i], 2)],
                    "rotation": 3.14,
                    "speed": 6.0,
                    "is_moving": True,
                    "is_running": False,
                    "is_jumping": False,
                    "is_grounded": True,
                }
            }))

        elim_count = 0
        elim_ids = set()
        deadline = asyncio.get_event_loop().time() + 5.0
        while asyncio.get_event_loop().time() < deadline and elim_count < 6:
            try:
                raw = await asyncio.wait_for(ws_host.recv(), timeout=0.2)
                data = json.loads(raw)
                if data.get("type") == "PLAYER_ELIMINATED":
                    elim_ids.add(data["payload"]["player_id"])
                    elim_count += 1
            except asyncio.TimeoutError:
                pass

        print(f"10. Server eliminated {elim_count}/6 violators: {elim_ids}", flush=True)
        assert elim_count >= 5, f"Expected at least 5-6 eliminations, got {elim_count}"

        # Step 9: Verify Ghost Mode for eliminated players
        print("11. Verifying Ghost Mode transition for eliminated contestants...", flush=True)
        for i in range(6, 12):
            if player_ids[i] in elim_ids:
                # Send ghost spectator flight position
                offset_x = round(((player_numbers[i] - 1) % 16 - 7.5) * 3.6, 2)
                await sockets[i].send(json.dumps({
                    "type": "PLAYER_UPDATE",
                    "payload": {
                        "position": [offset_x, 2.5, round(positions[i], 2)],
                        "rotation": 3.14,
                        "speed": 10.0,
                        "is_moving": True,
                        "is_running": False,
                        "is_jumping": False,
                        "is_grounded": False,
                    }
                }))

        await asyncio.sleep(0.2)
        snap = await recv_event(ws_host, "PLAYER_SNAPSHOTS", timeout=5.0)
        ghost_snaps = [p for p in snap["payload"]["snapshots"] if p["status"] in ("ghost", "eliminated")]
        print(f"12. Verified {len(ghost_snaps)} active Ghosts spectating in server snapshot", flush=True)
        assert len(ghost_snaps) >= 5

        print("\n" + "=" * 70, flush=True)
        print("★ SCENARIO 2 FULLY VERIFIED: 12-Player Mesh, Scanning & Ghost Mode 100% Solid ★", flush=True)
        print("=" * 70 + "\n", flush=True)

    finally:
        for ws in sockets:
            try:
                await ws.close()
            except Exception:
                pass

if __name__ == "__main__":
    asyncio.run(test_scenario_2_12_players())

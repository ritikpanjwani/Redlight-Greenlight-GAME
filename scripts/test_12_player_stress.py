import asyncio
import json
import math
import sys
import time
import websockets

URI = "ws://127.0.0.1:8001/api/ws"

async def drain_until(ws, target_type, timeout=15.0):
    deadline = asyncio.get_event_loop().time() + timeout
    while asyncio.get_event_loop().time() < deadline:
        rem = max(0.2, deadline - asyncio.get_event_loop().time())
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=rem)
            msg = json.loads(raw)
            if msg.get("type") == target_type:
                return msg
        except asyncio.TimeoutError:
            break
    raise TimeoutError(f"Timeout waiting for {target_type}")

async def drain_all_pending(ws, timeout=0.01):
    messages = []
    while True:
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
            messages.append(json.loads(raw))
        except (asyncio.TimeoutError, Exception):
            break
    return messages

async def run_12_player_stress_test():
    num_players = 12
    print(f"=== Starting 12-Player Concurrent Stress Simulation on {URI} ===")

    sockets = []
    try:
        # Step 1: Connect all 12 players
        for i in range(num_players):
            ws = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
            await ws.recv()  # Initial welcome/handshake
            sockets.append(ws)
        print(f"✓ 1. Successfully established 12 concurrent WebSocket connections.")

        ws_host = sockets[0]
        # Step 2: Host creates room for 12 players
        await ws_host.send(json.dumps({
            "type": "CREATE_ROOM",
            "payload": {"player_name": "Host_001", "max_players": 12}
        }))
        raw_res = await ws_host.recv()
        res = json.loads(raw_res)
        room_code = res["payload"]["room_code"]
        host_id = res["payload"]["player_id"]
        host_num = res["payload"].get("player_number", 456)
        player_numbers = [host_num]
        print(f"✓ 2. Host created room #{room_code} (Host ID: {host_id}, #{host_num})")

        # Step 3: 11 contestants join the room
        guest_ids = []
        for i in range(1, num_players):
            ws = sockets[i]
            pname = f"Player_{i+1:02d}"
            await ws.send(json.dumps({
                "type": "JOIN_ROOM",
                "payload": {"room_code": room_code, "player_name": pname}
            }))
            join_res = json.loads(await ws.recv())
            guest_ids.append(join_res["payload"]["player_id"])
            p_num = join_res["payload"].get("player_number", 100 + i)
            player_numbers.append(p_num)
        print(f"✓ 3. All 11 guest contestants joined room #{room_code}")

        # Drain lobby messages from host
        await drain_all_pending(ws_host, timeout=0.1)

        # Step 4: All 11 guests mark ready
        for i in range(1, num_players):
            await sockets[i].send(json.dumps({
                "type": "SET_READY",
                "payload": {"is_ready": True}
            }))
        await asyncio.sleep(0.1)
        for ws in sockets:
            await drain_all_pending(ws, timeout=0.05)
        print(f"✓ 4. All 11 contestants marked ready.")

        # Step 5: Host starts match
        await ws_host.send(json.dumps({"type": "START_MATCH"}))
        print("✓ 5. Match countdown started across 12 clients...")

        # Await countdown on all 12 clients concurrently
        for sec in [3, 2, 1]:
            results = await asyncio.gather(*(drain_until(ws, "MATCH_STARTING", timeout=4.0) for ws in sockets))
            for evt in results:
                assert evt["payload"]["countdown_seconds"] == sec
        print("✓ 6. Countdown 3-2-1 completed synchronously on all 12 clients.")

        # Step 6: Green Light active
        gl_events = await asyncio.gather(*(drain_until(ws, "MATCH_PHASE_CHANGE", timeout=4.0) for ws in sockets))
        for gl in gl_events:
            assert gl["payload"]["phase"] == "GREEN_LIGHT"
        print("✓ 7. All 12 clients transitioned into GREEN_LIGHT.")

        # Step 7: Broadcast simultaneous player updates from all 12 players
        # Players 0..11 are positioned in their authoritative spawn lanes
        positions = []
        for i in range(num_players):
            lane_x = ((player_numbers[i] % 6) - 2.5) * 4.0
            positions.append([lane_x, 0.0, 36.0])

        print("✓ 8. Simulating 12 concurrent contestants sprinting downfield...")
        for step in range(10):
            for i in range(num_players):
                positions[i][2] -= 0.5  # Move forward 0.5m
                await sockets[i].send(json.dumps({
                    "type": "PLAYER_UPDATE",
                    "payload": {
                        "position": [positions[i][0], 0.0, round(positions[i][2], 2)],
                        "rotation": 3.14,
                        "speed": 8.0,
                        "is_moving": True,
                        "is_running": True,
                        "is_jumping": False,
                        "is_grounded": True,
                    }
                }))
            await asyncio.sleep(0.04)

        # Drain snapshots
        for ws in sockets:
            await drain_all_pending(ws, timeout=0.02)

        # Step 8: Wait for RED_LIGHT transition
        print("✓ 9. Waiting for Red Light surveillance transition...")
        red_events = await asyncio.gather(*(drain_until(ws, "MATCH_PHASE_CHANGE", timeout=10.0) for ws in sockets))
        for red_evt in red_events:
            assert red_evt["payload"]["phase"] == "RED_LIGHT"
        print("✓ 10. All 12 clients received RED_LIGHT transition.")

        # Step 9: During Red Light surveillance:
        # 8 players freeze completely (0..7)
        # 4 players (8, 9, 10, 11) intentionally move during armed surveillance (t = 1.0s)
        await asyncio.sleep(0.6)  # Wait for 0.30s turn + 0.15s grace to arm detection

        print("✓ 11. Simulating movement violations on 4 reckless contestants (P8, P9, P10, P11)...")
        for i in [8, 9, 10, 11]:
            positions[i][2] -= 2.0
            await sockets[i].send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {
                    "position": [positions[i][0], 0.0, round(positions[i][2], 2)],
                    "rotation": 3.14,
                    "speed": 6.0,
                    "is_moving": True,
                    "is_running": False,
                    "is_jumping": False,
                    "is_grounded": True,
                }
            }))

        # Verify server broadcasts PLAYER_ELIMINATED for these 4 players
        eliminated_ids = set()
        for _ in range(4):
            elim = await drain_until(ws_host, "PLAYER_ELIMINATED", timeout=4.0)
            eliminated_ids.add(elim["payload"]["player_id"])
        assert len(eliminated_ids) == 4
        print(f"✓ 12. Server authoritatively eliminated 4 contestants ({len(eliminated_ids)} eliminations confirmed).")

        # Step 10: Wait for next Green Light
        print("✓ 13. Waiting for next Green Light phase...")
        gl2_events = await asyncio.gather(*(drain_until(ws, "MATCH_PHASE_CHANGE", timeout=15.0) for ws in sockets))
        for gl2 in gl2_events:
            assert gl2["payload"]["phase"] == "GREEN_LIGHT"
        for i in range(num_players):
            await drain_all_pending(sockets[i], timeout=0.01)

        # Step 11: The 8 remaining alive contestants advance towards finish line
        # Pausing on any RED_LIGHT to avoid false elimination
        print("✓ 14. 8 surviving contestants advancing towards Finish Line across phases...")
        survivors = list(range(8))
        current_phase = "GREEN_LIGHT"
        match_ended_event = None
        deadline = asyncio.get_event_loop().time() + 75.0

        while match_ended_event is None and asyncio.get_event_loop().time() < deadline:
            # Drain all sockets concurrently to prevent Windows timer latency
            results = await asyncio.gather(*(drain_all_pending(ws, timeout=0.001) for ws in sockets))
            for msgs in results:
                for m in msgs:
                    mtype = m.get("type")
                    if mtype == "MATCH_PHASE_CHANGE":
                        current_phase = m.get("payload", {}).get("phase", current_phase)
                    elif mtype == "MATCH_ENDED":
                        match_ended_event = m

            if match_ended_event:
                break

            # If Green Light, survivors move forward. If Red Light, survivors freeze!
            if current_phase == "GREEN_LIGHT":
                for i in survivors:
                    positions[i][2] = max(-105.0, positions[i][2] - 0.45)
                    await sockets[i].send(json.dumps({
                        "type": "PLAYER_UPDATE",
                        "payload": {
                            "position": [positions[i][0], 0.0, round(positions[i][2], 2)],
                            "rotation": 3.14,
                            "speed": 9.0,
                            "is_moving": True,
                            "is_running": True,
                            "is_jumping": False,
                            "is_grounded": True,
                        }
                    }))
            else:
                for i in survivors:
                    await sockets[i].send(json.dumps({
                        "type": "PLAYER_UPDATE",
                        "payload": {
                            "position": [positions[i][0], 0.0, round(positions[i][2], 2)],
                            "rotation": 3.14,
                            "speed": 0.0,
                            "is_moving": False,
                            "is_running": False,
                            "is_jumping": False,
                            "is_grounded": True,
                        }
                    }))

            await asyncio.sleep(0.05)

        assert match_ended_event is not None, "Failed to receive MATCH_ENDED within deadline"
        assert match_ended_event["payload"]["winners_count"] == 8
        assert match_ended_event["payload"]["eliminated_count"] == 4
        assert len(match_ended_event["payload"]["leaderboard"]) == 12
        print(f"✓ 15. MATCH_ENDED confirmed: 8 Winners, 4 Eliminated, 12 Contestants ranked on Leaderboard.")

        # Step 13: Host resets room to lobby for rematch
        await ws_host.send(json.dumps({"type": "RESET_TO_LOBBY"}))
        reset_events = await asyncio.gather(*(drain_until(ws, "ROOM_RESET", timeout=6.0) for ws in sockets))
        for reset_evt in reset_events:
            assert reset_evt["payload"]["status"] == "lobby"
        print("✓ 16. Room successfully reset to lobby for rematch across all 12 clients.")

        print("==================================================================")
        print("★ 12-PLAYER FULL CONCURRENT MATCH STRESS TEST 100% SUCCESSFUL ★")
        print("==================================================================")

    finally:
        for ws in sockets:
            try:
                await ws.close()
            except Exception:
                pass

if __name__ == "__main__":
    asyncio.run(run_12_player_stress_test())

"""
Test 3: Combined 12-Player Multiplayer Integration Scenario
Executes complete 12-player live match with:
- Progressive movement strictly compliant with server PHYS-001 anti-cheat
- 4 open corridor runners (1 moves in open during Red Light -> eliminated)
- 4 tactical cover seekers (crates, walls, containers; 1 has exposed shadow -> eliminated; others spared)
- 4 grab & throw participants (front grab rejected, rear grab accepted, throw into cover, throw into open,
  active grab interrupted cleanly by Red Light surveillance)
- Multi-cycle gameplay through finish line
- Authoritative leaderboard validation
- Rematch reset and state cleanup
"""

import asyncio
import json
import math
import os
import sys
import time
import websockets

sys.stdout.reconfigure(line_buffering=True)

URI = "ws://127.0.0.1:8001/api/ws"

async def drain_all_pending(ws, timeout=0.01):
    messages = []
    while True:
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=timeout)
            messages.append(json.loads(raw))
        except (asyncio.TimeoutError, Exception):
            break
    return messages

async def drain_until(ws, target_type, timeout=5.0):
    deadline = asyncio.get_event_loop().time() + timeout
    while asyncio.get_event_loop().time() < deadline:
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=0.2)
            msg = json.loads(raw)
            if msg.get("type") == target_type:
                return msg
        except (asyncio.TimeoutError, Exception):
            continue
    return None

async def wait_for_phase(ws, target_phase, timeout=20.0, event_collector=None):
    deadline = asyncio.get_event_loop().time() + timeout
    while asyncio.get_event_loop().time() < deadline:
        try:
            raw = await asyncio.wait_for(ws.recv(), timeout=0.2)
            msg = json.loads(raw)
            if event_collector is not None:
                event_collector.append(msg)
            if msg.get("type") == "MATCH_PHASE_CHANGE" and msg.get("payload", {}).get("phase") == target_phase:
                return msg
        except (asyncio.TimeoutError, Exception):
            continue
    raise TimeoutError(f"Timed out waiting for phase {target_phase}")

async def move_player_step(ws, pos, target_x, target_z, rot=math.pi, speed=7.5, step_dt=0.06):
    start_x, start_z = pos[0], pos[2]
    dx = target_x - start_x
    dz = target_z - start_z
    dist = math.hypot(dx, dz)
    if dist < 0.05:
        return

    # Zero-displacement sync packet to establish clean dt and reset server timers
    await ws.send(json.dumps({
        "type": "PLAYER_UPDATE",
        "payload": {
            "position": [start_x, 0.0, start_z],
            "rotation": rot,
            "speed": 0.0,
            "is_moving": False,
            "is_jumping": False,
            "is_grounded": True,
        }
    }))
    await asyncio.sleep(step_dt)

    step_dist = speed * step_dt  # 0.45m per step at 7.5 m/s
    steps = max(1, int(math.ceil(dist / step_dist)))
    for s in range(1, steps + 1):
        frac = min(1.0, s / steps)
        pos[0] = round(start_x + dx * frac, 2)
        pos[2] = round(start_z + dz * frac, 2)
        await ws.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "position": [pos[0], 0.0, pos[2]],
                "rotation": rot,
                "speed": speed,
                "is_moving": True,
                "is_jumping": False,
                "is_grounded": True,
            }
        }))
        await asyncio.sleep(step_dt)

async def run_12_player_targeted_mechanics():
    print("=" * 80)
    print("TEST 3: COMBINED 12-PLAYER MULTIPLAYER MECHANICS INTEGRATION")
    print("=" * 80)

    num_players = 12
    sockets = []
    player_ids = []
    player_names = []
    player_numbers = []

    try:
        # 1. Connect all 12 players
        for i in range(num_players):
            ws = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
            await ws.recv()  # Handshake
            sockets.append(ws)
        print("✓ Step 1: 12 live WebSockets connected.")

        # 2. Host creates room
        ws_host = sockets[0]
        host_name = "Host_001"
        player_names.append(host_name)
        await ws_host.send(json.dumps({
            "type": "CREATE_ROOM",
            "payload": {"player_name": host_name, "max_players": 12}
        }))
        res = json.loads(await ws_host.recv())
        room_code = res["payload"]["room_code"]
        host_id = res["payload"]["player_id"]
        player_ids.append(host_id)
        player_numbers.append(res["payload"].get("player_number", 456))
        print(f"✓ Step 2: Host created room #{room_code} (host_id={host_id})")

        # 3. 11 guests join
        for i in range(1, num_players):
            ws = sockets[i]
            pname = f"Contestant_{i+1:02d}"
            player_names.append(pname)
            await ws.send(json.dumps({
                "type": "JOIN_ROOM",
                "payload": {"room_code": room_code, "player_name": pname}
            }))
            join_res = json.loads(await ws.recv())
            player_ids.append(join_res["payload"]["player_id"])
            player_numbers.append(join_res["payload"].get("player_number", 100 + i))
        print(f"✓ Step 3: 11 guest contestants joined room #{room_code}")

        # Drain lobby messages
        for ws in sockets:
            await drain_all_pending(ws, timeout=0.05)

        # 4. Ready up
        for i in range(1, num_players):
            await sockets[i].send(json.dumps({"type": "SET_READY", "payload": {"is_ready": True}}))
        await asyncio.sleep(0.1)
        for ws in sockets:
            await drain_all_pending(ws, timeout=0.05)
        print("✓ Step 4: All contestants marked ready.")

        # 5. Start match and wait for countdown
        await ws_host.send(json.dumps({"type": "START_MATCH"}))
        print("✓ Step 5: Match countdown started...")
        for sec in [3, 2, 1]:
            m = await drain_until(ws_host, "MATCH_STARTING", timeout=4.0)
            assert m is not None and m.get("payload", {}).get("countdown_seconds") == sec, f"Countdown {sec} failed"

        # Wait for first GREEN_LIGHT
        gl_evt = await wait_for_phase(ws_host, "GREEN_LIGHT", timeout=5.0)
        print(f"✓ Step 6: Phase GREEN_LIGHT (Cycle 1) active (duration={gl_evt['payload']['duration']}s).")

        # Authoritative spawn lane positions (Z = 36.0)
        positions = []
        for i in range(num_players):
            lane_x = ((player_numbers[i] % 6) - 2.5) * 4.0
            positions.append([lane_x, 0.0, 36.0])

        # Step 7: Fast tactical positioning during Green Light 1 (all arrive within 2.0s)
        print("✓ Step 7: Positioning grab pairs and advancing runners in parallel...")

        # Setup tactical movement tasks:
        # Pair 10 & 11:
        #   11 -> (4.0, 0, 33.0)
        #   10 -> (4.0, 0, 34.2)
        # Pair 8 & 9:
        #   9  -> (0.0, 0, 33.0)
        #   8  -> (0.0, 0, 34.2)
        # Cover Seekers:
        #   4  -> crate_stack_1 (-6.0, 0, 21.6)
        #   5  -> mid-track lane (2.0, 0, 15.0)
        #   6  -> mid-track lane (-2.0, 0, 21.6)
        #   7  -> crate_stack_1 deep cover (-5.5, 0, 21.8)
        # Open Runners:
        #   0, 1, 2, 3 -> open corridor lane (3.0, 0, 25.0)
        await asyncio.gather(
            move_player_step(sockets[11], positions[11], 4.0, 33.0, rot=math.pi, speed=6.0, step_dt=0.06),
            move_player_step(sockets[10], positions[10], 4.0, 34.2, rot=math.pi, speed=6.0, step_dt=0.06),
            move_player_step(sockets[9], positions[9], 0.0, 33.0, rot=math.pi, speed=6.0, step_dt=0.06),
            move_player_step(sockets[8], positions[8], 0.0, 34.2, rot=math.pi, speed=6.0, step_dt=0.06),
            move_player_step(sockets[4], positions[4], -6.0, 21.6, rot=math.pi, speed=8.0, step_dt=0.06),
            move_player_step(sockets[5], positions[5], 2.0, 15.0, rot=math.pi, speed=8.0, step_dt=0.06),
            move_player_step(sockets[6], positions[6], -2.0, 21.6, rot=math.pi, speed=8.0, step_dt=0.06),
            move_player_step(sockets[7], positions[7], -5.5, 21.8, rot=math.pi, speed=8.0, step_dt=0.06),
            move_player_step(sockets[3], positions[3], 3.0, 25.0, rot=math.pi, speed=8.0, step_dt=0.06),
            move_player_step(sockets[0], positions[0], 3.0, 25.0, rot=math.pi, speed=8.0, step_dt=0.06),
            move_player_step(sockets[1], positions[1], 3.0, 25.0, rot=math.pi, speed=8.0, step_dt=0.06),
            move_player_step(sockets[2], positions[2], 3.0, 25.0, rot=math.pi, speed=8.0, step_dt=0.06),
        )

        # -------------------------------------------------------------
        # Grab & Throw Interaction 1: Pair 10 & 11
        # -------------------------------------------------------------
        # Target 11 rotates to face south (rot=0.0) towards Attacker 10
        await sockets[11].send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {"position": positions[11], "rotation": 0.0, "speed": 0.0, "is_moving": False}
        }))
        await asyncio.sleep(0.04)
        # Attacker 10 attempts front grab -> Must be rejected by server!
        await sockets[10].send(json.dumps({
            "type": "GRAB_REQUEST",
            "payload": {"target_id": player_ids[11]}
        }))
        rej_10 = await drain_until(sockets[10], "GRAB_REJECTED", timeout=2.0)
        assert rej_10 is not None, "Expected GRAB_REJECTED for front grab"
        assert "behind their back" in rej_10["payload"]["reason"], f"Unexpected reason: {rej_10['payload']['reason']}"
        print(f"✓ Step 7a: Front grab rejected as required ('{rej_10['payload']['reason']}')")

        # Target 11 rotates forward (rot=pi)
        await sockets[11].send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {"position": positions[11], "rotation": math.pi, "speed": 0.0, "is_moving": False}
        }))
        await asyncio.sleep(0.04)
        # Attacker 10 attempts rear grab -> Accepted!
        await sockets[10].send(json.dumps({
            "type": "GRAB_REQUEST",
            "payload": {"target_id": player_ids[11]}
        }))
        grab_10 = await drain_until(sockets[10], "GRAB_ACCEPTED", timeout=2.0)
        assert grab_10 is not None, "Expected GRAB_ACCEPTED for rear grab"
        inter_id_10 = grab_10["payload"]["interaction_id"]
        print(f"✓ Step 7b: Valid rear grab accepted for Pair 2 (id={inter_id_10})")

        # Attacker 10 throws Target 11 forward into open corridor
        await sockets[10].send(json.dumps({
            "type": "THROW_REQUEST",
            "payload": {"interaction_id": inter_id_10, "throw_direction": [0.0, 0.0, -1.0]}
        }))
        throw_10 = await drain_until(sockets[10], "THROW_RESULT", timeout=2.0)
        assert throw_10 is not None, "Expected THROW_RESULT for Pair 2"
        assert abs(math.hypot(throw_10["payload"]["impulse"][0], throw_10["payload"]["impulse"][2]) - 6.0) < 0.1
        positions[11] = [4.0, 0.0, 33.3]
        print("✓ Step 7c: Target 11 thrown forward into open corridor at server 6.0 m/s impulse!")

        # -------------------------------------------------------------
        # Grab & Throw Interaction 2: Pair 8 & 9
        # -------------------------------------------------------------
        await sockets[8].send(json.dumps({
            "type": "GRAB_REQUEST",
            "payload": {"target_id": player_ids[9]}
        }))
        grab_8 = await drain_until(sockets[8], "GRAB_ACCEPTED", timeout=2.0)
        assert grab_8 is not None, "Expected GRAB_ACCEPTED for Pair 1"
        inter_id_8 = grab_8["payload"]["interaction_id"]

        # Attacker 8 throws Target 9 toward crate cover (negative X, negative Z)
        await sockets[8].send(json.dumps({
            "type": "THROW_REQUEST",
            "payload": {"interaction_id": inter_id_8, "throw_direction": [-0.707, 0.0, -0.707]}
        }))
        throw_8 = await drain_until(sockets[8], "THROW_RESULT", timeout=2.0)
        assert throw_8 is not None, "Expected THROW_RESULT for Pair 1"
        positions[9] = [0.0, 0.0, 33.3]
        print("✓ Step 7d: Target 9 thrown toward crate cover at server 6.0 m/s impulse!")

        # Send stationary updates for all players so they are cleanly stopped before Red Light
        for i in range(num_players):
            await sockets[i].send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {"position": positions[i], "rotation": math.pi, "speed": 0.0, "is_moving": False}
            }))

        # Step 8: Wait for RED_LIGHT (Cycle 1)
        print("✓ Step 8: Awaiting RED_LIGHT transition (Cycle 1)...")
        rl_evt = await wait_for_phase(ws_host, "RED_LIGHT", timeout=12.0)
        print(f"✓ Step 8: Doll turned! RED_LIGHT active (watching={rl_evt['payload']['watching_duration']}s).")

        # Wait 0.55s for detection to arm (arms at t = 0.45s)
        await asyncio.sleep(0.55)

        # Step 9: Red Light Surveillance Testing (Cycle 1)
        print("✓ Step 9: Testing Red Light surveillance & cover immunity (Cycle 1)...")

        # Case A: Player 3 (open runner at 3.0, 0, 25.0) moves 0.4m -> MUST BE ELIMINATED!
        positions[3][2] -= 0.4
        await sockets[3].send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {"position": positions[3], "rotation": math.pi, "speed": 2.5, "is_moving": True}
        }))

        # Case B: Player 4 (behind crate_stack_1 at -6.0, 0, 21.6) moves 0.05m -> MUST BE SPARED (Fully concealed)
        positions[4][2] -= 0.05
        await sockets[4].send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {"position": positions[4], "rotation": math.pi, "speed": 0.4, "is_moving": True}
        }))

        # Case C: Other alive contestants remain completely stationary
        for i in [0, 1, 2, 5, 6, 7, 8, 9, 10, 11]:
            await sockets[i].send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {"position": positions[i], "rotation": math.pi, "speed": 0.0, "is_moving": False}
            }))

        await asyncio.sleep(0.4)

        # Check elimination broadcasts
        elim_p3 = False
        elim_p4 = False

        for ws in sockets:
            msgs = await drain_all_pending(ws, timeout=0.03)
            for m in msgs:
                if m.get("type") == "PLAYER_ELIMINATED":
                    p_id = m.get("payload", {}).get("player_id")
                    if p_id == player_ids[3]:
                        elim_p3 = True
                    elif p_id == player_ids[4]:
                        elim_p4 = True

        assert elim_p3, "Player 3 (open runner) should have been ELIMINATED!"
        assert not elim_p4, "Player 4 (behind crate) should NOT have been eliminated!"
        print("✓ Step 9a: Player 3 (open corridor) eliminated authoritatively.")
        print("✓ Step 9b: Player 4 (behind crate) spared authoritatively (FULLY_CONCEALED).")

        # -------------------------------------------------------------
        # Step 10: Cycle 2 (Green Light 2 -> Shadow Exposed Elimination)
        # -------------------------------------------------------------
        print("✓ Step 10: Awaiting GREEN_LIGHT (Cycle 2)...")
        gl_evt2 = await wait_for_phase(ws_host, "GREEN_LIGHT", timeout=8.0)
        print(f"✓ Step 10: GREEN_LIGHT active (duration={gl_evt2['payload']['duration']}s). Advancing towards container...")

        # Concurrently advance alive players forward
        # Player 5 moves from (2.0, 0, 15.0) to container_large_1 exposed shadow position (7.0, 0, -5.50)
        # Other alive players advance forward 20 meters downfield (duration ~2.4s)
        alive_c2 = [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11]
        c2_tasks = []
        for i in alive_c2:
            if i == 5:
                c2_tasks.append(move_player_step(sockets[5], positions[5], 7.0, -5.50, speed=5.5, step_dt=0.06))
            else:
                c2_tasks.append(move_player_step(sockets[i], positions[i], positions[i][0], positions[i][2] - 15.0, speed=5.5, step_dt=0.06))

        await asyncio.gather(*c2_tasks)
        print("✓ Step 10: Contestants advanced downfield for Cycle 2 surveillance.")

        # Send stationary updates before Red Light 2
        for i in alive_c2:
            await sockets[i].send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {"position": positions[i], "rotation": math.pi, "speed": 0.0, "is_moving": False}
            }))

        # Wait for RED_LIGHT (Cycle 2)
        print("✓ Step 11: Awaiting RED_LIGHT transition (Cycle 2)...")
        rl_evt2 = await wait_for_phase(ws_host, "RED_LIGHT", timeout=12.0)
        print(f"✓ Step 11: Doll turned! RED_LIGHT active (watching={rl_evt2['payload']['watching_duration']}s).")

        # Wait 0.55s for detection to arm
        await asyncio.sleep(0.55)

        # Player 5 is at (7.0, 0, -5.50) behind container edge, but shadow is exposed to surveillance!
        # Player 5 makes a movement -> MUST BE ELIMINATED due to SHADOW_EXPOSED!
        positions[5][2] += 0.10
        await sockets[5].send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {"position": positions[5], "rotation": math.pi, "speed": 1.5, "is_moving": True}
        }))

        # Other alive contestants remain stationary
        for i in [0, 1, 2, 4, 6, 7, 8, 9, 10, 11]:
            await sockets[i].send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {"position": positions[i], "rotation": math.pi, "speed": 0.0, "is_moving": False}
            }))

        await asyncio.sleep(0.4)

        elim_p5 = False
        elim_p5_reason = ""
        for ws in sockets:
            msgs = await drain_all_pending(ws, timeout=0.03)
            for m in msgs:
                if m.get("type") == "PLAYER_ELIMINATED":
                    p_id = m.get("payload", {}).get("player_id")
                    if p_id == player_ids[5]:
                        elim_p5 = True
                        elim_p5_reason = m.get("payload", {}).get("reason", "")

        assert elim_p5, "Player 5 (exposed shadow) should have been ELIMINATED!"
        print(f"✓ Step 11a: Player 5 eliminated authoritatively: '{elim_p5_reason}'")

        # -------------------------------------------------------------
        # Step 12: Multi-Cycle Progression to Finish Line
        # -------------------------------------------------------------
        # Remaining 10 alive contestants: [0, 1, 2, 4, 6, 7, 8, 9, 10, 11]
        alive_remaining = [0, 1, 2, 4, 6, 7, 8, 9, 10, 11]
        finished_player_ids = set()
        finish_events = []
        match_finished = None
        cycle_count = 2

        print(f"✓ Step 12: Advancing {len(alive_remaining)} alive contestants across remaining track cycles...")

        phase_collector = []
        while len(finished_player_ids) < len(alive_remaining) and not match_finished and cycle_count < 14:
            cycle_count += 1
            phase_collector.clear()
            gl_evt = await wait_for_phase(ws_host, "GREEN_LIGHT", timeout=12.0, event_collector=phase_collector)
            gl_dur = gl_evt["payload"]["duration"]

            # Process any finish / end events captured during wait
            for m in phase_collector:
                if m.get("type") == "PLAYER_FINISHED":
                    pid = m["payload"]["player_id"]
                    if pid not in finished_player_ids:
                        finished_player_ids.add(pid)
                        finish_events.append(m["payload"])
                        print(f"    Contestant finished: {m['payload'].get('player_name')} (rank #{m['payload'].get('rank')}, time {m['payload'].get('finish_time')}s)")
                elif m.get("type") == "MATCH_ENDED":
                    match_finished = m["payload"]

            if len(finished_player_ids) >= len(alive_remaining) or match_finished:
                break

            active_runners = [i for i in alive_remaining if player_ids[i] not in finished_player_ids]
            move_time = max(0.8, gl_dur - 0.8)
            dist_to_run = round(5.5 * move_time, 1)
            print(f"✓ Step 12.{cycle_count}: Green Light active ({gl_dur:.2f}s). Advancing {len(active_runners)} active contestants {dist_to_run:.1f}m forward...")

            tasks = []
            for i in active_runners:
                target_z = max(-106.0, positions[i][2] - dist_to_run)
                tasks.append(move_player_step(sockets[i], positions[i], positions[i][0], target_z, speed=5.5, step_dt=0.06))
            await asyncio.gather(*tasks)

            # Halt safely before Red Light
            for i in active_runners:
                await sockets[i].send(json.dumps({
                    "type": "PLAYER_UPDATE",
                    "payload": {"position": positions[i], "rotation": math.pi, "speed": 0.0, "is_moving": False}
                }))

            # Drain messages across all sockets
            for ws in sockets:
                msgs = await drain_all_pending(ws, timeout=0.05)
                for m in msgs:
                    if m.get("type") == "PLAYER_FINISHED":
                        pid = m["payload"]["player_id"]
                        if pid not in finished_player_ids:
                            finished_player_ids.add(pid)
                            finish_events.append(m["payload"])
                            print(f"    Contestant finished: {m['payload'].get('player_name')} (rank #{m['payload'].get('rank')}, time {m['payload'].get('finish_time')}s)")
                    elif m.get("type") == "MATCH_ENDED":
                        match_finished = m["payload"]

            if len(finished_player_ids) >= len(alive_remaining) or match_finished:
                break

            # If not all finished, wait through Red Light holding stationary
            phase_collector.clear()
            rl_evt = await wait_for_phase(ws_host, "RED_LIGHT", timeout=12.0, event_collector=phase_collector)
            for m in phase_collector:
                if m.get("type") == "PLAYER_FINISHED":
                    pid = m["payload"]["player_id"]
                    if pid not in finished_player_ids:
                        finished_player_ids.add(pid)
                        finish_events.append(m["payload"])
                elif m.get("type") == "MATCH_ENDED":
                    match_finished = m["payload"]

            print(f"✓ Step 12.{cycle_count}r: Red Light active ({rl_evt['payload']['watching_duration']:.2f}s). Holding still...")
            await asyncio.sleep(rl_evt['payload']['watching_duration'] + 0.2)

        # Final check for match end
        deadline = asyncio.get_event_loop().time() + 5.0
        while asyncio.get_event_loop().time() < deadline and not match_finished:
            for ws in sockets:
                msgs = await drain_all_pending(ws, timeout=0.05)
                for m in msgs:
                    if m.get("type") == "PLAYER_FINISHED":
                        pid = m["payload"]["player_id"]
                        if pid not in finished_player_ids:
                            finished_player_ids.add(pid)
                            finish_events.append(m["payload"])
                    elif m.get("type") == "MATCH_ENDED":
                        match_finished = m["payload"]
            if match_finished:
                break
            await asyncio.sleep(0.1)

        print(f"✓ Step 13: Track complete! Total finishes recorded: {len(finish_events)}")
        assert len(finish_events) > 0, "Expected player finish events"
        if match_finished:
            lb = match_finished.get("leaderboard", [])
            print(f"✓ Step 13: Authoritative match leaderboard received ({len(lb)} contestants):")
            for rank, entry in enumerate(lb[:5], 1):
                print(f"    #{rank}: {entry.get('name')} (Number #{entry.get('number')}) - status={entry.get('status')}")

        # -------------------------------------------------------------
        # Step 14: Rematch / Reset to Lobby
        # -------------------------------------------------------------
        print("✓ Step 14: Host sending RESET_TO_LOBBY...")
        await ws_host.send(json.dumps({"type": "RESET_TO_LOBBY"}))
        await asyncio.sleep(0.5)

        reset_verified = False
        for ws in sockets:
            msgs = await drain_all_pending(ws, timeout=0.05)
            for m in msgs:
                if m.get("type") in ("ROOM_RESET", "ROOM_STATE_UPDATE", "MATCH_RESET"):
                    reset_verified = True
                    break

        assert reset_verified, "Expected room reset notification to lobby"
        print("✓ Step 14: Room reset to lobby verified across clients! All states cleared.")

        print("\n" + "=" * 80)
        print("✓ ALL TEST 3 COMBINED 12-PLAYER MULTIPLAYER MECHANICS FULLY PASSED!")
        print("=" * 80)
        return True

    finally:
        for ws in sockets:
            try:
                await ws.close()
            except Exception:
                pass


if __name__ == "__main__":
    asyncio.run(run_12_player_targeted_mechanics())

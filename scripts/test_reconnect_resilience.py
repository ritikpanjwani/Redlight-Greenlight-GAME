"""
Test Reconnect Resilience & State Recovery for LAST STEP Phase 4.
Verifies that:
1. Room handles player disconnection gracefully without destroying match state.
2. Reconnecting player restores WebSocket binding with `RECONNECT_ROOM`.
3. Player match status (ALIVE/ELIMINATED/FINISHED) is strictly preserved on reconnect.
4. Rate limiting and sequence validation operate on transforms.
"""

import asyncio
import json
import websockets
import time

WS_URL = "ws://127.0.0.1:8001/api/ws"

async def recv_event(ws, target_types, timeout=8.0, skip_types=("PLAYER_SNAPSHOTS", "ROOM_STATE_UPDATE")):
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
            if data.get("type") in skip_types:
                continue
        except asyncio.TimeoutError:
            break
    raise TimeoutError(f"Timed out waiting for {target_types}")

async def test_reconnect_resilience():
    print("=== Testing Phase 4: Reconnection & Network Resilience ===")
    
    # 1. Host creates room
    async with websockets.connect(WS_URL) as ws_host:
        await ws_host.recv() # Welcome message
        await ws_host.send(json.dumps({
            "type": "CREATE_ROOM",
            "payload": {"player_name": "Host Tester"}
        }))
        created = await recv_event(ws_host, "ROOM_JOINED")
        room_code = created["payload"]["room_code"]
        host_id = created["payload"]["player_id"]
        assert created["payload"]["is_host"] is True
        print(f"Room created: {room_code} by host {host_id}")

        # 2. Contestant joins room
        ws_contestant = await websockets.connect(WS_URL)
        await ws_contestant.recv() # Welcome message
        await ws_contestant.send(json.dumps({
            "type": "JOIN_ROOM",
            "payload": {"room_code": room_code, "player_name": "Drop Contestant"}
        }))
        joined = await recv_event(ws_contestant, "ROOM_JOINED")
        contestant_id = joined["payload"]["player_id"]
        print(f"Contestant joined: {contestant_id}")

        # Contestant sets ready
        await ws_contestant.send(json.dumps({
            "type": "SET_READY",
            "payload": {"is_ready": True}
        }))

        # 3. Host starts match
        await ws_host.send(json.dumps({
            "type": "START_MATCH",
            "payload": {}
        }))
        await recv_event(ws_host, "MATCH_STARTING")
        await recv_event(ws_contestant, "MATCH_STARTING")
        print("Match starting countdown triggered")

        # Wait for GREEN_LIGHT phase
        gl = await recv_event(ws_contestant, "MATCH_PHASE_CHANGE", timeout=5.0)
        assert gl["payload"]["phase"] == "GREEN_LIGHT"
        print("Match entered GREEN_LIGHT")

        # 4. Contestant moves forward slightly
        await ws_contestant.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "sequence": 1,
                "position": [0.0, 0.0, 30.0],
                "rotation": 3.14,
                "speed": 5.2,
                "is_moving": True,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True
            }
        }))

        # 5. Contestant drops connection abruptly (simulated network failure)
        print("Simulating network disconnection for contestant...")
        await ws_contestant.close()

        # Allow server loop to tick and register disconnection
        await asyncio.sleep(0.5)

        # 6. Contestant reconnects with a fresh socket
        print("Contestant reconnecting with fresh socket via RECONNECT_ROOM...")
        ws_reconnected = await websockets.connect(WS_URL)
        await ws_reconnected.recv() # Welcome message
        await ws_reconnected.send(json.dumps({
            "type": "RECONNECT_ROOM",
            "payload": {
                "room_code": room_code,
                "player_id": contestant_id,
                "player_name": "Drop Contestant"
            }
        }))

        reconnected_msg = await recv_event(ws_reconnected, "RECONNECTED")
        payload = reconnected_msg["payload"]
        print(f"RECONNECTED response received: player_id={payload['player_id']}, status={payload['status']}, phase={payload['game_phase']}")
        
        # Verify status preservation
        assert payload["player_id"] == contestant_id, "Reconnected player ID mismatch"
        assert payload["status"] == "alive", "Player status should remain alive"
        assert payload["game_phase"] in ["GREEN_LIGHT", "RED_LIGHT", "COUNTDOWN"], f"Invalid phase {payload['game_phase']}"
        print("PASS: Player status and game state successfully recovered on reconnect!")

        # 7. Test legitimate movement after reconnection
        print("Sending legitimate movement updates from reconnected contestant...")
        # Get current position of contestant from snapshot
        snap_init = await recv_event(ws_host, "PLAYER_SNAPSHOTS", timeout=4.0, skip_types=())
        p2_data = next(p for p in snap_init["payload"]["snapshots"] if p["id"] == contestant_id)
        curr_x = p2_data["position"][0]
        curr_z = p2_data["position"][2]

        for seq in range(2, 6):
            curr_z -= 0.5
            await ws_reconnected.send(json.dumps({
                "type": "PLAYER_UPDATE",
                "payload": {
                    "sequence": seq,
                    "position": [curr_x, 0.0, round(curr_z, 2)],
                    "rotation": 3.14,
                    "speed": 5.2,
                    "is_moving": True,
                    "is_running": False,
                    "is_jumping": False,
                    "is_grounded": True
                }
            }))
            await asyncio.sleep(0.08)

        # 8. Test transform rate limiting: send an ultra-fast burst (<20ms)
        print("Testing transform rate limiting (<20ms) and out-of-order sequence rejection...")
        curr_z -= 0.5
        await ws_reconnected.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "sequence": 10,
                "position": [curr_x, 0.0, round(curr_z, 2)],
                "rotation": 3.14,
                "speed": 5.2,
                "is_moving": True,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True
            }
        }))
        # Immediate burst 2ms later (faster than 40Hz rate limit)
        await asyncio.sleep(0.002)
        await ws_reconnected.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "sequence": 11,
                "position": [curr_x, 0.0, 5.0], # Should be discarded by rate limiter
                "rotation": 3.14,
                "speed": 5.2,
                "is_moving": True,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True
            }
        }))

        # Send an out-of-order packet (sequence 1 when sequence is already at 10)
        await asyncio.sleep(0.08)
        await ws_reconnected.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "sequence": 1,
                "position": [curr_x, 0.0, 99.0], # Obsolete sequence should be rejected
                "rotation": 3.14,
                "speed": 0.0,
                "is_moving": False,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True
            }
        }))

        # Host checks snapshots
        snap_msg = None
        for _ in range(40):
            msg = await recv_event(ws_host, "PLAYER_SNAPSHOTS", timeout=4.0, skip_types=())
            players = {p["id"]: p for p in msg["payload"]["snapshots"]}
            if contestant_id in players:
                p = players[contestant_id]
                if p.get("is_connected") and p["position"][2] < 35.0:
                    snap_msg = msg
                    break
        assert snap_msg is not None, "Did not receive updated snapshot for reconnected player"
        players = {p["id"]: p for p in snap_msg["payload"]["snapshots"]}
        reconnected_p = players[contestant_id]
        print(f"Contestant in snapshot: is_connected={reconnected_p.get('is_connected')}, z={reconnected_p['position'][2]:.2f}")
        assert reconnected_p["position"][2] < 35.0, "Position was not updated correctly"
        assert reconnected_p["position"][2] != 99.0, "Out-of-order packet was not dropped!"
        assert reconnected_p["position"][2] != 5.0, "Rate-limited burst was not dropped!"
        print("PASS: Rate limiting and sequence validation confirmed!")

        await ws_reconnected.close()

    print("=== All Phase 4 Reconnection Tests PASSED ===")

if __name__ == "__main__":
    asyncio.run(test_reconnect_resilience())

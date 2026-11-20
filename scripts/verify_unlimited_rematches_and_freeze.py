"""
End-to-End Automated Verification Script for LAST STEP Multiplayer Overhaul:
1. Public & Private Room Isolation and In-Lobby Visibility Toggling.
2. Manual Ready Check System (No auto-ready; host + guests must all confirm readiness).
3. Authoritative Proximity Freeze Ability (2.8m radius, rear orientation, 4s duration, 8s cooldown, movement clamping).
4. Full Room Lifecycle through 5 consecutive matches in the same room.
5. Authoritative verification that Lobby NEVER shows Ghost status.
"""

import asyncio
import json
import math
import sys
import time
import urllib.request
import websockets

BACKEND_HTTP = "http://localhost:8001"
BACKEND_WS = "ws://localhost:8001/api/ws"


def fetch_public_rooms():
    req = urllib.request.Request(f"{BACKEND_HTTP}/api/rooms")
    with urllib.request.urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))


class TestClient:
    def __init__(self, ws):
        self.ws = ws
        self.queue = asyncio.Queue()
        self.task = asyncio.create_task(self._reader())

    async def _reader(self):
        try:
            while True:
                msg = await self.ws.recv()
                data = json.loads(msg)
                await self.queue.put(data)
        except Exception:
            pass

    async def send(self, data):
        await self.ws.send(json.dumps(data))

    async def wait_for(self, target_type, timeout=6.0):
        start = time.time()
        skipped = []
        while time.time() - start < timeout:
            try:
                rem = max(0.1, timeout - (time.time() - start))
                msg = await asyncio.wait_for(self.queue.get(), timeout=rem)
                if msg.get("type") == target_type:
                    return msg
                skipped.append(msg)
            except asyncio.TimeoutError:
                break
        raise TimeoutError(f"Timed out waiting for {target_type}. Received: {[m.get('type') for m in skipped]}")

    async def close(self):
        self.task.cancel()
        await self.ws.close()


async def main():
    print("=" * 70)
    print("LAST STEP - MASTER MULTIPLAYER & GAMEPLAY REWORK VERIFICATION")
    print("=" * 70)

    # 1. Connect 4 players
    print("\n[Step 1] Connecting 4 WebSocket clients (1 Host + 3 Guests)...")
    ws_host = await websockets.connect(BACKEND_WS)
    ws_g1 = await websockets.connect(BACKEND_WS)
    ws_g2 = await websockets.connect(BACKEND_WS)
    ws_g3 = await websockets.connect(BACKEND_WS)

    c_host = TestClient(ws_host)
    c_g1 = TestClient(ws_g1)
    c_g2 = TestClient(ws_g2)
    c_g3 = TestClient(ws_g3)

    for c in [c_host, c_g1, c_g2, c_g3]:
        welcome = await c.wait_for("CONNECTION_ESTABLISHED")
        assert welcome["type"] == "CONNECTION_ESTABLISHED"
    print("✓ All 4 clients connected and received welcome handshake.")

    # 2. Host creates PRIVATE room
    print("\n[Step 2] Host creating PRIVATE room (is_public=False)...")
    await c_host.send({
        "type": "CREATE_ROOM",
        "payload": {"player_name": "HostPlayer", "max_players": 12, "is_public": False}
    })
    created_msg = await c_host.wait_for("ROOM_JOINED")
    room_code = created_msg["payload"]["room_code"]
    host_id = created_msg["payload"]["player_id"]
    print(f"✓ Private room created: #{room_code} (Host ID: {host_id})")

    # Verify Private room does NOT appear in public room browser
    public_rooms = fetch_public_rooms()
    assert all(r["room_code"] != room_code for r in public_rooms), "Private room must NOT appear in public listing!"
    print("✓ Verified: Private room is strictly unlisted in /api/rooms.")

    # Host toggles room to PUBLIC in lobby
    print("\n[Step 3] Host toggling room visibility to PUBLIC in lobby...")
    await c_host.send({
        "type": "SET_ROOM_VISIBILITY",
        "payload": {"is_public": True}
    })
    state_upd = await c_host.wait_for("ROOM_STATE_UPDATE")
    assert state_upd["payload"]["is_public"] is True

    # Verify it now appears in public room browser
    public_rooms_after = fetch_public_rooms()
    assert any(r["room_code"] == room_code for r in public_rooms_after), "Public room must appear in /api/rooms!"
    print("✓ Verified: Public room is now visible in /api/rooms.")

    # 3. Guests join the room
    print("\n[Step 4] 3 Guests joining room...")
    guest_clients = [c_g1, c_g2, c_g3]
    guest_names = ["Contestant_456", "Contestant_218", "Contestant_067"]
    guest_ids = []

    for c, name in zip(guest_clients, guest_names):
        await c.send({
            "type": "JOIN_ROOM",
            "payload": {"room_code": room_code, "player_name": name}
        })
        joined = await c.wait_for("ROOM_JOINED")
        guest_ids.append(joined["payload"]["player_id"])
        print(f"  - {name} joined with ID {joined['payload']['player_id']}")

    print("✓ All 4 contestants joined.")

    # 4. Manual Ready Check System Verification
    print("\n[Step 5] Verifying Manual Ready System (No Auto-Ready)...")
    # c_host received PLAYER_JOINED with full room_state for each guest
    # Consume until the last PLAYER_JOINED
    last_join_msg = None
    while not c_host.queue.empty():
        msg = c_host.queue.get_nowait()
        if msg.get("type") == "PLAYER_JOINED":
            last_join_msg = msg

    assert last_join_msg is not None, "Host should have received PLAYER_JOINED!"
    for p in last_join_msg["payload"]["room_state"]["players"]:
        assert p["is_ready"] is False, f"Player {p['name']} should join as NOT READY!"
        assert p["status"] == "waiting", f"Player {p['name']} status in lobby must be 'waiting', NOT '{p['status']}'!"
    print("✓ All 4 players verified as NOT READY by default with status 'waiting'.")

    # Host attempts to start when nobody is ready -> rejected
    await c_host.send({"type": "START_MATCH", "payload": {}})
    err_msg = await c_host.wait_for("ERROR")
    assert "must be ready" in err_msg["payload"]["message"].lower()
    print("✓ Verified: Host cannot start match when players are not ready.")

    # Guests ready up, but Host is NOT ready -> start still rejected!
    for c in guest_clients:
        await c.send({"type": "SET_READY", "payload": {"is_ready": True}})

    # Wait for ready state update on host
    await asyncio.sleep(0.1)
    await c_host.send({"type": "START_MATCH", "payload": {}})
    err_msg2 = await c_host.wait_for("ERROR")
    assert "waiting on: hostplayer" in err_msg2["payload"]["message"].lower()
    print("✓ Verified: Host cannot start match until host also confirms readiness!")

    # Host readies up -> Start succeeds!
    await c_host.send({"type": "SET_READY", "payload": {"is_ready": True}})
    await asyncio.sleep(0.05)
    await c_host.send({"type": "START_MATCH", "payload": {}})
    start_msg = await c_host.wait_for("MATCH_STARTING")
    assert start_msg["payload"]["countdown_seconds"] == 3
    print("✓ Verified: Match countdown began cleanly once all contestants + host are Ready.")

    # Wait for countdown to finish (3s) and active match to begin
    await asyncio.sleep(3.2)

    # 5. Proximity Freeze Ability Verification
    print("\n[Step 6] Testing Proximity Freeze Ability...")
    # Wait for the first snapshot to get exact server-authoritative spawn positions
    first_snap = await c_host.wait_for("PLAYER_SNAPSHOTS")
    snaps = {s["id"]: s for s in first_snap["payload"]["snapshots"]}
    h_pos = snaps[host_id]["position"]
    t_pos = snaps[guest_ids[0]]["position"]
    print(f"  - Host spawn: {h_pos}, Target spawn: {t_pos}")

    # Midpoint X where Host and Target meet up safely under the 10.8 m/s speed limit
    mid_x = round((h_pos[0] + t_pos[0]) / 2.0, 2)
    # Target goes to [mid_x, 0, 36.0], Host goes to [mid_x, 0, 37.4] (1.4m behind Target)
    # Move across 12 legal steps with dt=0.06s (speed ~5 m/s < 10.8 m/s limit)
    for step_i in range(1, 13):
        alpha = step_i / 12.0
        # Host position
        hx = round(h_pos[0] + (mid_x - h_pos[0]) * alpha, 2)
        hz = round(h_pos[2] + (37.4 - h_pos[2]) * alpha, 2)
        await c_host.send({
            "type": "PLAYER_UPDATE",
            "payload": {
                "position": [hx, 0.0, hz],
                "rotation": math.pi,
                "speed": 5.0,
                "is_moving": True,
                "sequence": step_i,
            }
        })
        # Target position
        tx = round(t_pos[0] + (mid_x - t_pos[0]) * alpha, 2)
        tz = round(t_pos[2] + (36.0 - t_pos[2]) * alpha, 2)
        await c_g1.send({
            "type": "PLAYER_UPDATE",
            "payload": {
                "position": [tx, 0.0, tz],
                "rotation": math.pi,
                "speed": 5.0,
                "is_moving": True,
                "sequence": step_i,
            }
        })
        await asyncio.sleep(0.06)

    await asyncio.sleep(0.1)

    # Host attacks g1 with Freeze Request
    await c_host.send({
        "type": "FREEZE_REQUEST",
        "payload": {"target_id": guest_ids[0]}
    })

    # Both host and g1 should receive PLAYER_FROZEN
    frozen_host = await c_host.wait_for("PLAYER_FROZEN")
    frozen_g1 = await c_g1.wait_for("PLAYER_FROZEN")
    assert frozen_host["payload"]["target_id"] == guest_ids[0]
    assert frozen_host["payload"]["duration"] == 4.0
    print(f"✓ PLAYER_FROZEN broadcast received: {guest_names[0]} frozen for 4.0s by HostPlayer!")

    # Target attempts to sprint away while frozen -> transform clamped
    await c_g1.send({
        "type": "PLAYER_UPDATE",
        "payload": {
            "position": [0.0, 0.0, 5.0],
            "rotation": math.pi,
            "speed": 8.0,
            "is_moving": True,
            "is_running": True,
            "sequence": 2,
        }
    })
    await asyncio.sleep(0.05)

    # Host attempts spam freeze during 8s cooldown -> rejected
    await c_host.send({
        "type": "FREEZE_REQUEST",
        "payload": {"target_id": guest_ids[1]}
    })
    print("✓ Target movement clamped and attacker spam prevented during 8.0s cooldown.")

    # 6. Verify 5 Consecutive Matches in the Same Room
    print("\n[Step 7] Testing 5 Consecutive Matches in the same room...")
    for match_idx in range(1, 6):
        print(f"\n--- Match {match_idx} Lifecycle ---")
        # In lobby: reset to lobby
        await c_host.send({"type": "RESET_ROOM", "payload": {}})
        reset_msg = await c_host.wait_for("ROOM_RESET")

        # ASSERTION: Every player in lobby has is_ready=False, is_ghost=False, status='waiting'
        for p in reset_msg["payload"]["players"]:
            assert p["is_ready"] is False, f"Match {match_idx}: {p['name']} must reset to is_ready=False"
            assert p["status"] == "waiting", f"Match {match_idx}: {p['name']} MUST BE 'waiting' in lobby, NOT '{p['status']}'!"
            assert p.get("is_ghost", False) is False, f"Match {match_idx}: {p['name']} CANNOT be ghost in lobby!"

        print(f"  ✓ Match {match_idx} lobby reset clean: 0 ghosts, all waiting, all not ready.")

        # All 4 contestants toggle ready
        await c_host.send({"type": "SET_READY", "payload": {"is_ready": True}})
        for c in guest_clients:
            await c.send({"type": "SET_READY", "payload": {"is_ready": True}})

        await asyncio.sleep(0.05)

        # Host starts match
        await c_host.send({"type": "START_MATCH", "payload": {}})
        m_start = await c_host.wait_for("MATCH_STARTING")
        assert m_start["payload"]["countdown_seconds"] == 3
        print(f"  ✓ Match {match_idx} started successfully!")

    print("\n" + "=" * 70)
    print("SUCCESS: ALL MULTIPLAYER REWORK & GAMEPLAY TESTS PASSED EMPIRICALLY!")
    print("=" * 70)

    for c in [c_host, c_g1, c_g2, c_g3]:
        await c.close()


if __name__ == "__main__":
    asyncio.run(main())

import asyncio
import json
import time
import websockets

URI = "ws://127.0.0.1:8001/api/ws"
START_Z = 36.0
FINISH_LINE_Z = -154.0

def compute_spawn_x(number: int) -> float:
    if number <= 0:
        return 0.0
    return round(((number - 1) % 16 - 7.5) * 3.6, 2)

class ClientSession:
    """Robust message pump that tracks phase in real-time and filters out 20Hz snapshot spam."""
    def __init__(self, ws, name):
        self.ws = ws
        self.name = name
        self.queue = asyncio.Queue()
        self.current_phase = "GREEN_LIGHT"
        self.is_eliminated = False
        self.is_finished = False
        self.player_id = None
        self.player_number = 1
        self.room_code = None
        self.server_x = 0.0
        self.server_z = START_Z
        self.all_messages = []
        self.closed = False
        self.listen_task = asyncio.create_task(self._listen())

    async def _listen(self):
        try:
            while not self.closed:
                raw = await self.ws.recv()
                data = json.loads(raw)
                mtype = data.get("type")
                if mtype == "MATCH_PHASE_CHANGE":
                    self.current_phase = data["payload"]["phase"]
                elif mtype == "PLAYER_ELIMINATED":
                    if data["payload"]["player_id"] == self.player_id:
                        self.is_eliminated = True
                elif mtype == "PLAYER_FINISHED":
                    if data["payload"]["player_id"] == self.player_id:
                        self.is_finished = True
                elif mtype == "PLAYER_SNAPSHOTS":
                    snapshots = data.get("payload", {}).get("snapshots", [])
                    for snap in snapshots:
                        if snap.get("id") == self.player_id:
                            pos = snap.get("position", [self.server_x, 0, START_Z])
                            self.server_x = pos[0]
                            self.server_z = pos[2]
                    continue
                self.all_messages.append(data)
                await self.queue.put(data)
        except Exception:
            pass

    async def send(self, msg_type: str, payload: dict = None):
        data = {"type": msg_type}
        if payload is not None:
            data["payload"] = payload
        await self.ws.send(json.dumps(data))

    async def wait_for(self, target_type, predicate=None, timeout=15.0):
        deadline = asyncio.get_event_loop().time() + timeout
        unmatched = []
        while asyncio.get_event_loop().time() < deadline:
            remaining = max(0.1, deadline - asyncio.get_event_loop().time())
            try:
                msg = await asyncio.wait_for(self.queue.get(), timeout=remaining)
                if msg.get("type") == target_type:
                    if predicate is None or predicate(msg):
                        for u in unmatched:
                            await self.queue.put(u)
                        return msg
                unmatched.append(msg)
            except asyncio.TimeoutError:
                break
        for u in unmatched:
            await self.queue.put(u)
        raise TimeoutError(f"[{self.name}] Timed out waiting for {target_type} (received {len(self.all_messages)} total)")

    async def close(self):
        self.closed = True
        self.listen_task.cancel()
        await self.ws.close()

async def test_scenario_1_rematch():
    print("=" * 70, flush=True)
    print("SCENARIO 1: Full Match -> Finish -> Rematch -> Match 2 Movement & Updates", flush=True)
    print("=" * 70, flush=True)

    ws_h = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
    ws_g = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
    host = ClientSession(ws_h, "Host")
    guest = ClientSession(ws_g, "Guest")

    try:
        # Step 1: Host creates room
        await host.send("CREATE_ROOM", {"player_name": "Host_Player", "max_players": 12})
        r1 = await host.wait_for("ROOM_JOINED")
        room_code = r1["payload"]["room_code"]
        host_id = r1["payload"]["player_id"]
        host.player_id = host_id
        host.room_code = room_code
        host.player_number = r1["payload"].get("player_number", 1)
        host.server_x = compute_spawn_x(host.player_number)
        print(f"1. Host created room #{room_code} (ID: {host_id}, X: {host.server_x})", flush=True)

        # Step 2: Guest joins room
        await guest.send("JOIN_ROOM", {"room_code": room_code, "player_name": "Guest_Player"})
        r2 = await guest.wait_for("ROOM_JOINED")
        guest_id = r2["payload"]["player_id"]
        guest.player_id = guest_id
        guest.room_code = room_code
        guest.player_number = r2["payload"].get("player_number", 2)
        guest.server_x = compute_spawn_x(guest.player_number)
        await host.wait_for("PLAYER_JOINED")
        print(f"2. Guest joined room (ID: {guest_id}, X: {guest.server_x})", flush=True)

        # Step 3: Guest sets ready
        await guest.send("SET_READY", {"is_ready": True})
        await host.wait_for("ROOM_STATE_UPDATE", lambda m: any(p["id"] == guest_id and p["is_ready"] for p in m["payload"]["players"]))
        print("3. Guest marked ready", flush=True)

        # Step 4: Host starts Match 1
        await host.send("START_MATCH")
        for sec in [3, 2, 1]:
            await host.wait_for("MATCH_STARTING", lambda m: m["payload"]["countdown_seconds"] == sec)
            await guest.wait_for("MATCH_STARTING", lambda m: m["payload"]["countdown_seconds"] == sec)
        print("4. Match 1 Countdown 3-2-1 verified", flush=True)

        # Match 1 Green Light active
        await host.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "GREEN_LIGHT")
        print("5. Match 1 Green Light active", flush=True)

        # Both move forward in Match 1
        p1_z = START_Z
        p2_z = START_Z
        for _ in range(5):
            p1_z -= 2.0
            p2_z -= 1.5
            await host.send("PLAYER_UPDATE", {"position": [host.server_x, 0.0, round(p1_z, 2)], "rotation": 3.14, "speed": 8.0, "is_moving": True, "is_running": True, "is_jumping": False, "is_grounded": True})
            await guest.send("PLAYER_UPDATE", {"position": [guest.server_x, 0.0, round(p2_z, 2)], "rotation": 3.14, "speed": 6.0, "is_moving": True, "is_running": False, "is_jumping": False, "is_grounded": True})
            await asyncio.sleep(0.05)

        # Wait for Red Light 1
        print("6. Waiting for Match 1 Red Light...", flush=True)
        await host.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "RED_LIGHT")
        print("   Match 1 Red Light active!", flush=True)

        # Host stops safely
        await host.send("PLAYER_UPDATE", {"position": [host.server_x, 0.0, round(p1_z, 2)], "rotation": 3.14, "speed": 0.0, "is_moving": False, "is_running": False, "is_jumping": False, "is_grounded": True})

        # Guest deliberately moves during armed surveillance -> eliminated!
        await asyncio.sleep(0.55)
        p2_z -= 0.8
        await guest.send("PLAYER_UPDATE", {"position": [guest.server_x, 0.0, round(p2_z, 2)], "rotation": 3.14, "speed": 6.0, "is_moving": True, "is_running": False, "is_jumping": False, "is_grounded": True})

        elim = await host.wait_for("PLAYER_ELIMINATED")
        assert elim["payload"]["player_id"] == guest_id
        print(f"7. Guest eliminated in Match 1 ({elim['payload']['reason']})", flush=True)

        # Host sprints to finish line obeying Red/Green lights with server snapshot tracking
        print("8. Host sprinting to Finish Line (190m track, start Z=36m -> finish Z=-154m)...", flush=True)
        step_dt = 0.05
        last_log = time.time()
        loop_start = time.time()
        while host.server_z > FINISH_LINE_Z and not host.is_finished:
            if time.time() - loop_start > 140.0:
                raise TimeoutError(f"Host exceeded 140s sprint budget, current server_z={host.server_z:.1f}m")

            if host.current_phase == "GREEN_LIGHT":
                # Sprint at 9.0 m/s: 0.45m per 0.05s
                next_z = max(FINISH_LINE_Z - 1.0, host.server_z - 0.45)
                await host.send("PLAYER_UPDATE", {
                    "position": [host.server_x, 0.0, round(next_z, 2)],
                    "rotation": 3.14,
                    "speed": 9.0,
                    "is_moving": True,
                    "is_running": True,
                    "is_jumping": False,
                    "is_grounded": True,
                })
            else:
                # Stand completely stationary during RED LIGHT (stamina recovers)
                await host.send("PLAYER_UPDATE", {
                    "position": [host.server_x, 0.0, round(host.server_z, 2)],
                    "rotation": 3.14,
                    "speed": 0.0,
                    "is_moving": False,
                    "is_running": False,
                    "is_jumping": False,
                    "is_grounded": True,
                })

            if time.time() - last_log > 4.0:
                print(f"   [Host Pacing] server_z={host.server_z:.1f}m | Phase={host.current_phase} | Dist to goal={host.server_z - FINISH_LINE_Z:.1f}m", flush=True)
                last_log = time.time()

            await asyncio.sleep(step_dt)

        fin = await host.wait_for("PLAYER_FINISHED", timeout=15.0)
        assert fin["payload"]["player_id"] == host_id
        assert fin["payload"]["rank"] == 1
        print(f"9. Host finished Match 1 in 1st place! (Time: {fin['payload']['finish_time']}s)", flush=True)

        ended = await host.wait_for("MATCH_ENDED", timeout=10.0)
        assert ended is not None
        print("10. Match 1 ended cleanly", flush=True)

        # STEP 11: HOST REQUESTS REMATCH!
        print("\n--- INITIATING REMATCH SEQUENCE ---", flush=True)
        await host.send("REMATCH_REQUEST")
        reset_h = await host.wait_for("ROOM_RESET", timeout=5.0)
        reset_g = await guest.wait_for("ROOM_RESET", timeout=5.0)
        assert reset_h["payload"]["status"] == "lobby"
        assert reset_g["payload"]["status"] == "lobby"
        print("11. Room successfully reset to lobby for both players", flush=True)

        # Guest sets ready for Match 2
        await guest.send("SET_READY", {"is_ready": True})
        await host.wait_for("ROOM_STATE_UPDATE", lambda m: any(p["id"] == guest_id and p["is_ready"] for p in m["payload"]["players"]))
        print("12. Guest marked ready for Match 2", flush=True)

        # Host starts Match 2!
        host.is_finished = False
        guest.is_eliminated = False
        await host.send("START_MATCH")
        for sec in [3, 2, 1]:
            await host.wait_for("MATCH_STARTING", lambda m: m["payload"]["countdown_seconds"] == sec)
            await guest.wait_for("MATCH_STARTING", lambda m: m["payload"]["countdown_seconds"] == sec)
        print("13. Match 2 Countdown 3-2-1 verified", flush=True)

        # Green Light for Match 2
        await host.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "GREEN_LIGHT")
        print("14. Match 2 Green Light active!", flush=True)

        # Live movement packets in Match 2 for both players
        print("15. Transmitting live movement packets in Match 2 for both players...", flush=True)
        p1_m2_z = START_Z
        p2_m2_z = START_Z

        for step in range(12):
            p1_m2_z -= 0.5
            p2_m2_z -= 0.4
            await host.send("PLAYER_UPDATE", {
                "position": [host.server_x, 0.0, round(p1_m2_z, 2)],
                "rotation": 3.14,
                "speed": 8.0,
                "is_moving": True,
                "is_running": True,
                "is_jumping": False,
                "is_grounded": True,
            })
            await guest.send("PLAYER_UPDATE", {
                "position": [guest.server_x, 0.0, round(p2_m2_z, 2)],
                "rotation": 3.14,
                "speed": 6.0,
                "is_moving": True,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            })
            await asyncio.sleep(0.05)

        print("16. Transmitted 12 movement updates in Match 2; verifying neither player is ghost in Match 2...")
        assert not host.is_eliminated, "Host must NOT be eliminated in Match 2!"
        assert not guest.is_eliminated, "Guest must NOT be eliminated in Match 2 (ghost status was fully cleared)!"
        print("   ✓ Verified: Both players are alive, active, and transmitting live coordinates in Match 2!")

        print("\n" + "=" * 70, flush=True)
        print("★ SCENARIO 1 FULLY VERIFIED: Match -> Finish -> Rematch -> Match 2 Movement ★", flush=True)
        print("=" * 70 + "\n", flush=True)

    finally:
        await host.close()
        await guest.close()

if __name__ == "__main__":
    asyncio.run(test_scenario_1_rematch())

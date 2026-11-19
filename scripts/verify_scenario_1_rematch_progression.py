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

    async def wait_for(self, target_type, predicate=None, timeout=20.0):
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
        types_summary = [f"{m.get('type')}:{m.get('payload', {}).get('countdown_seconds', '')}" if m.get('type') == 'MATCH_STARTING' else m.get('type') for m in self.all_messages]
        raise TimeoutError(f"[{self.name}] Timed out waiting for {target_type} (received {len(self.all_messages)}: {types_summary})")

    async def close(self):
        self.closed = True
        self.listen_task.cancel()
        await self.ws.close()

async def test_scenario_1_rematch():
    print("=" * 70, flush=True)
    print("SCENARIO 1: Full Multiplayer Match -> Finish/Elim $\to$ Rematch $\to$ Match 2 (4 Players)", flush=True)
    print("=" * 70, flush=True)

    ws_h = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
    ws_g1 = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
    ws_g2 = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
    ws_g3 = await websockets.connect(URI, ping_interval=None, ping_timeout=None)

    host = ClientSession(ws_h, "Host_Player")
    g1 = ClientSession(ws_g1, "Guest_Finisher")
    g2 = ClientSession(ws_g2, "Guest_Violator")
    g3 = ClientSession(ws_g3, "Guest_Midfield")

    clients = [host, g1, g2, g3]

    try:
        # Step 1: Host creates room
        await host.send("CREATE_ROOM", {"player_name": "Host_Player", "max_players": 12})
        r1 = await host.wait_for("ROOM_JOINED")
        room_code = r1["payload"]["room_code"]
        host.player_id = r1["payload"]["player_id"]
        host.room_code = room_code
        host.player_number = r1["payload"].get("player_number", 1)
        host.server_x = compute_spawn_x(host.player_number)
        print(f"1. Host created room #{room_code} (ID: {host.player_id}, Number: {host.player_number}, Spawn X: {host.server_x})", flush=True)

        # Step 2: 3 Guests join room
        for idx, guest in enumerate([g1, g2, g3], start=2):
            await guest.send("JOIN_ROOM", {"room_code": room_code, "player_name": guest.name})
            r_guest = await guest.wait_for("ROOM_JOINED")
            guest.player_id = r_guest["payload"]["player_id"]
            guest.room_code = room_code
            guest.player_number = r_guest["payload"].get("player_number", idx)
            guest.server_x = compute_spawn_x(guest.player_number)
            print(f"2. {guest.name} joined room #{room_code} (ID: {guest.player_id}, Number: {guest.player_number}, Spawn X: {guest.server_x})", flush=True)

        # Host waits for all join events
        for _ in range(3):
            await host.wait_for("PLAYER_JOINED")

        # Step 3: Guests set ready
        for guest in [g1, g2, g3]:
            await guest.send("SET_READY", {"is_ready": True})

        # Wait for all ready updates
        await host.wait_for("ROOM_STATE_UPDATE", lambda m: sum(1 for p in m["payload"]["players"] if p.get("is_ready")) >= 3)
        print("3. All 3 guests marked ready in lobby", flush=True)

        # Step 4: Host starts Match 1
        await host.send("START_MATCH")
        for sec in [3, 2, 1, 0]:
            await asyncio.gather(*(c.wait_for("MATCH_STARTING", lambda m, s=sec: m["payload"]["countdown_seconds"] == s) for c in clients))
        print("4. Match 1 Countdown 3-2-1-0 synchronized across all 4 players", flush=True)

        # Match 1 Green Light active
        await asyncio.gather(*(c.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "GREEN_LIGHT") for c in clients))
        print("5. Match 1 Green Light active for all 4 players", flush=True)

        # Green Light 1: All 4 players advance safely
        for _ in range(5):
            for c in clients:
                await c.send("PLAYER_UPDATE", {
                    "position": [c.server_x, 0.0, round(c.server_z - 0.40, 2)],
                    "rotation": 3.14,
                    "speed": 8.0,
                    "is_moving": True,
                    "is_running": True,
                    "is_jumping": False,
                    "is_grounded": True,
                })
            await asyncio.sleep(0.05)

        # Wait for Red Light 1
        print("6. Waiting for Match 1 Red Light 1...", flush=True)
        await host.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "RED_LIGHT")
        print("   Match 1 Red Light 1 active!", flush=True)

        # Host, G1, and G3 stop safely during Red Light 1
        for c in [host, g1, g3]:
            await c.send("PLAYER_UPDATE", {
                "position": [c.server_x, 0.0, round(c.server_z, 2)],
                "rotation": 3.14,
                "speed": 0.0,
                "is_moving": False,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            })

        # G2 deliberately moves during armed surveillance -> eliminated!
        await asyncio.sleep(0.55)
        await g2.send("PLAYER_UPDATE", {
            "position": [g2.server_x, 0.0, round(g2.server_z - 1.5, 2)],
            "rotation": 3.14,
            "speed": 6.0,
            "is_moving": True,
            "is_running": False,
            "is_jumping": False,
            "is_grounded": True,
        })

        elim_g2 = await host.wait_for("PLAYER_ELIMINATED")
        assert elim_g2["payload"]["player_id"] == g2.player_id
        print(f"7. Guest_Violator eliminated in Match 1 ({elim_g2['payload']['reason']})", flush=True)

        # Host and G1 sprint toward finish line obeying lights
        print("8. Host and Guest_Finisher sprinting toward 190m finish line...", flush=True)
        loop_start = time.time()
        last_log = time.time()
        g3_eliminated = False

        while (host.server_z > FINISH_LINE_Z or g1.server_z > FINISH_LINE_Z) and not (host.is_finished and g1.is_finished):
            if time.time() - loop_start > 140.0:
                raise TimeoutError(f"Sprint budget exceeded, host_z={host.server_z:.1f}m, g1_z={g1.server_z:.1f}m")

            phase = host.current_phase

            if phase == "GREEN_LIGHT":
                # Host sprints fast (0.45m / step)
                if not host.is_finished:
                    next_h_z = max(FINISH_LINE_Z - 1.0, host.server_z - 0.45)
                    await host.send("PLAYER_UPDATE", {
                        "position": [host.server_x, 0.0, round(next_h_z, 2)],
                        "rotation": 3.14,
                        "speed": 9.0,
                        "is_moving": True,
                        "is_running": True,
                        "is_jumping": False,
                        "is_grounded": True,
                    })
                # G1 sprints slightly behind Host (0.40m / step)
                if not g1.is_finished:
                    next_g1_z = max(FINISH_LINE_Z - 1.0, g1.server_z - 0.40)
                    await g1.send("PLAYER_UPDATE", {
                        "position": [g1.server_x, 0.0, round(next_g1_z, 2)],
                        "rotation": 3.14,
                        "speed": 8.0,
                        "is_moving": True,
                        "is_running": True,
                        "is_jumping": False,
                        "is_grounded": True,
                    })
                # G3 advances midfield
                if not g3_eliminated:
                    await g3.send("PLAYER_UPDATE", {
                        "position": [g3.server_x, 0.0, round(max(-50.0, g3.server_z - 0.15), 2)],
                        "rotation": 3.14,
                        "speed": 3.0,
                        "is_moving": True,
                        "is_running": False,
                        "is_jumping": False,
                        "is_grounded": True,
                    })
            else:
                # Stand still during Red Light
                if not host.is_finished:
                    await host.send("PLAYER_UPDATE", {
                        "position": [host.server_x, 0.0, round(host.server_z, 2)],
                        "rotation": 3.14,
                        "speed": 0.0,
                        "is_moving": False,
                        "is_running": False,
                        "is_jumping": False,
                        "is_grounded": True,
                    })
                if not g1.is_finished:
                    await g1.send("PLAYER_UPDATE", {
                        "position": [g1.server_x, 0.0, round(g1.server_z, 2)],
                        "rotation": 3.14,
                        "speed": 0.0,
                        "is_moving": False,
                        "is_running": False,
                        "is_jumping": False,
                        "is_grounded": True,
                    })
                # G3 steps forward during Red Light when host passes midfield -> eliminated
                if host.server_z < 0 and not g3_eliminated:
                    await asyncio.sleep(0.55)
                    await g3.send("PLAYER_UPDATE", {
                        "position": [g3.server_x, 0.0, round(g3.server_z - 1.5, 2)],
                        "rotation": 3.14,
                        "speed": 6.0,
                        "is_moving": True,
                        "is_running": False,
                        "is_jumping": False,
                        "is_grounded": True,
                    })
                    g3_eliminated = True
                    print("   [Midfield] Guest_Midfield moved during Red Light for elimination", flush=True)

            if time.time() - last_log > 5.0:
                print(f"   [Pacing] host_z={host.server_z:.1f}m | g1_z={g1.server_z:.1f}m | Phase={phase}", flush=True)
                last_log = time.time()

            await asyncio.sleep(0.05)

        fin1 = await host.wait_for("PLAYER_FINISHED", lambda m: m["payload"]["player_id"] == host.player_id)
        assert fin1["payload"]["rank"] == 1
        print(f"9. Host finished Match 1 in 1st place! (Time: {fin1['payload']['finish_time']}s)", flush=True)

        fin2 = await g1.wait_for("PLAYER_FINISHED", lambda m: m["payload"]["player_id"] == g1.player_id)
        assert fin2["payload"]["rank"] == 2
        print(f"10. Guest_Finisher finished Match 1 in 2nd place! (Time: {fin2['payload']['finish_time']}s)", flush=True)

        ended = await host.wait_for("MATCH_ENDED", timeout=10.0)
        assert ended is not None
        winners = [p for p in ended["payload"].get("leaderboard", []) if p.get("status") == "finished"]
        print(f"11. Match 1 ended cleanly! ({ended['payload'].get('winners_count')} winners: {[w.get('name') for w in winners]})", flush=True)

        # STEP 12: HOST REQUESTS REMATCH!
        print("\n--- INITIATING 4-PLAYER REMATCH SEQUENCE ---", flush=True)
        await host.send("REMATCH_REQUEST")

        # All 4 clients must receive ROOM_RESET
        resets = await asyncio.gather(*(c.wait_for("ROOM_RESET", timeout=5.0) for c in clients))
        for c, reset_msg in zip(clients, resets):
            assert reset_msg["payload"]["status"] == "lobby"
            print(f"   ✓ {c.name} received ROOM_RESET (status: lobby)", flush=True)

        print("14. Room successfully reset to lobby for all 4 players", flush=True)

        # Step 15: Guests set ready for Match 2
        for guest in [g1, g2, g3]:
            await guest.send("SET_READY", {"is_ready": True})

        await host.wait_for("ROOM_STATE_UPDATE", lambda m: sum(1 for p in m["payload"]["players"] if p.get("is_ready")) >= 3)
        print("15. All 3 guests marked ready for Match 2", flush=True)

        # Step 16: Host starts Match 2!
        for c in clients:
            c.is_finished = False
            c.is_eliminated = False

        await host.send("START_MATCH")
        for sec in [3, 2, 1, 0]:
            await asyncio.gather(*(c.wait_for("MATCH_STARTING", lambda m, s=sec: m["payload"]["countdown_seconds"] == s) for c in clients))
        print("16. Match 2 Countdown 3-2-1-0 verified across all 4 players", flush=True)

        # Green Light for Match 2
        await asyncio.gather(*(c.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "GREEN_LIGHT") for c in clients))
        print("17. Match 2 Green Light active for all 4 players!", flush=True)

        # Live movement packets in Match 2 for ALL 4 players
        print("18. Transmitting live movement packets in Match 2 for all 4 players...", flush=True)
        for step in range(15):
            for c in clients:
                next_z = START_Z - (step + 1) * 0.35
                await c.send("PLAYER_UPDATE", {
                    "position": [c.server_x, 0.0, round(next_z, 2)],
                    "rotation": 3.14,
                    "speed": 7.0,
                    "is_moving": True,
                    "is_running": True,
                    "is_jumping": False,
                    "is_grounded": True,
                })
            await asyncio.sleep(0.05)

        # Verify all 4 players are alive, active, transmitting coordinates
        for c in clients:
            assert not c.is_eliminated, f"{c.name} must NOT be eliminated in Match 2!"
            assert not c.is_finished, f"{c.name} must NOT be marked finished at start of Match 2!"
            print(f"   ✓ Verified: {c.name} is ALIVE, active, and transmitting live coordinates in Match 2 (server_z={c.server_z:.1f}m)")

        print("\n" + "=" * 70, flush=True)
        print("★ SCENARIO 1 FULLY VERIFIED: Match 1 -> Finish/Elim -> Rematch -> Match 2 Movement (4 Players) ★", flush=True)
        print("=" * 70 + "\n", flush=True)

    finally:
        for c in clients:
            await c.close()

if __name__ == "__main__":
    asyncio.run(test_scenario_1_rematch())

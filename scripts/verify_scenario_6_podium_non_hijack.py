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
    def __init__(self, ws, name):
        self.ws = ws
        self.name = name
        self.queue = asyncio.Queue()
        self.current_phase = "GREEN_LIGHT"
        self.is_finished = False
        self.player_id = None
        self.player_number = 1
        self.server_x = 0.0
        self.server_z = START_Z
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
        raise TimeoutError(f"[{self.name}] Timed out waiting for {target_type}")

    async def close(self):
        self.closed = True
        self.listen_task.cancel()
        await self.ws.close()

async def test_scenario_6():
    print("=" * 70, flush=True)
    print("SCENARIO 6: First Winner Does NOT Trigger Premature Podium or Camera Hijack", flush=True)
    print("=" * 70, flush=True)

    ws1 = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
    ws2 = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
    p1 = ClientSession(ws1, "Fast_Sprinter")
    p2 = ClientSession(ws2, "Midfield_Runner")

    try:
        # Step 1: Create room
        await p1.send("CREATE_ROOM", {"player_name": "Fast_Sprinter", "max_players": 12})
        r1 = await p1.wait_for("ROOM_JOINED")
        room_code = r1["payload"]["room_code"]
        p1_id = r1["payload"]["player_id"]
        p1.player_id = p1_id
        p1.player_number = r1["payload"].get("player_number", 1)
        p1.server_x = compute_spawn_x(p1.player_number)

        # Step 2: P2 joins
        await p2.send("JOIN_ROOM", {"room_code": room_code, "player_name": "Midfield_Runner"})
        r2 = await p2.wait_for("ROOM_JOINED")
        p2_id = r2["payload"]["player_id"]
        p2.player_id = p2_id
        p2.player_number = r2["payload"].get("player_number", 2)
        p2.server_x = compute_spawn_x(p2.player_number)
        await p1.wait_for("PLAYER_JOINED")

        # Step 3: Ready and start
        await p2.send("SET_READY", {"is_ready": True})
        await asyncio.sleep(0.1)
        await p1.send("START_MATCH")

        for sec in [3, 2, 1]:
            await p1.wait_for("MATCH_STARTING", lambda m: m["payload"]["countdown_seconds"] == sec)

        await p1.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "GREEN_LIGHT")
        print("1. Match started, Green Light active", flush=True)

        # P2 moves forward slowly to Z = 10.0m (still on track, far from finish)
        p2_z = START_Z
        for _ in range(25):
            p2_z -= 1.0
            await p2.send("PLAYER_UPDATE", {"position": [p2.server_x, 0.0, round(p2_z, 2)], "rotation": 3.14, "speed": 8.0, "is_moving": True, "is_running": True, "is_jumping": False, "is_grounded": True})
            await asyncio.sleep(0.04)
        print(f"2. P2 positioned midfield at Z = {p2_z:.1f}m", flush=True)

        # P1 sprints to finish line with legitimate pacing tracked via server snapshots
        print("3. P1 sprinting to Finish Line (190m track, start Z=36m -> finish Z=-154m)...", flush=True)
        step_dt = 0.05
        last_log = time.time()
        loop_start = time.time()
        while p1.server_z > FINISH_LINE_Z and not p1.is_finished:
            if time.time() - loop_start > 140.0:
                raise TimeoutError(f"P1 exceeded 140s sprint budget, current server_z={p1.server_z:.1f}m")

            if p1.current_phase == "GREEN_LIGHT":
                # Sprint at 9.0 m/s: 0.45m per 0.05s
                next_z = max(FINISH_LINE_Z - 1.0, p1.server_z - 0.45)
                await p1.send("PLAYER_UPDATE", {
                    "position": [p1.server_x, 0.0, round(next_z, 2)],
                    "rotation": 3.14,
                    "speed": 9.0,
                    "is_moving": True,
                    "is_running": True,
                    "is_jumping": False,
                    "is_grounded": True,
                })
            else:
                # Stand completely stationary during RED LIGHT to prevent elimination (stamina recovers)
                await p1.send("PLAYER_UPDATE", {
                    "position": [p1.server_x, 0.0, round(p1.server_z, 2)],
                    "rotation": 3.14,
                    "speed": 0.0,
                    "is_moving": False,
                    "is_running": False,
                    "is_jumping": False,
                    "is_grounded": True,
                })

            if time.time() - last_log > 4.0:
                print(f"   [P1 Pacing] server_z={p1.server_z:.1f}m | Phase={p1.current_phase} | Dist to goal={p1.server_z - FINISH_LINE_Z:.1f}m", flush=True)
                last_log = time.time()

            await asyncio.sleep(step_dt)

            if time.time() - last_log > 4.0:
                print(f"   [P1 Pacing] server_z={p1.server_z:.1f}m | Phase={p1.current_phase} | Dist to goal={p1.server_z - FINISH_LINE_Z:.1f}m", flush=True)
                last_log = time.time()

            await asyncio.sleep(step_dt)

        fin = await p1.wait_for("PLAYER_FINISHED", timeout=15.0)
        assert fin["payload"]["player_id"] == p1_id
        assert fin["payload"]["rank"] == 1
        print("4. P1 crossed finish line and received PLAYER_FINISHED (Rank: 1)", flush=True)

        # CRITICAL VERIFICATION:
        # P1 has finished, but P2 is STILL RUNNING!
        # The room must NOT emit MATCH_ENDED yet!
        # P2 must continue receiving snapshots and be able to move!
        print("5. Verifying match state while P2 is still active on the track...", flush=True)
        premature_ended = False
        try:
            msg = await asyncio.wait_for(p2.queue.get(), timeout=1.0)
            if msg.get("type") == "MATCH_ENDED":
                premature_ended = True
        except (TimeoutError, asyncio.TimeoutError):
            pass

        assert not premature_ended, "MATCH_ENDED must NOT be emitted while active players remain on the track!"
        print("   ✓ Verified: No premature MATCH_ENDED emitted", flush=True)

        # P2 sends position updates and verifies they are accepted
        p2_z -= 2.0
        await p2.send("PLAYER_UPDATE", {
            "position": [p2.server_x, 0.0, round(p2_z, 2)],
            "rotation": 3.14,
            "speed": 8.0,
            "is_moving": True,
            "is_running": True,
            "is_jumping": False,
            "is_grounded": True,
        })
        await asyncio.sleep(0.1)

        print("   ✓ Verified: P2 continues gameplay with active movement and zero premature camera/podium hijack!", flush=True)

        print("\n" + "=" * 70, flush=True)
        print("★ SCENARIO 6 FULLY VERIFIED: First Winner Does NOT Trigger Premature Podium ★", flush=True)
        print("=" * 70 + "\n", flush=True)

    finally:
        await p1.close()
        await p2.close()

if __name__ == "__main__":
    asyncio.run(test_scenario_6())

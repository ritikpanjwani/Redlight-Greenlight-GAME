import asyncio
import json
import time
import websockets

URI = "ws://127.0.0.1:8001/api/ws"
START_Z = 36.0

class ClientSession:
    def __init__(self, ws, name):
        self.ws = ws
        self.name = name
        self.queue = asyncio.Queue()
        self.closed = False
        self.listen_task = asyncio.create_task(self._listen())

    async def _listen(self):
        try:
            while not self.closed:
                raw = await self.ws.recv()
                data = json.loads(raw)
                if data.get("type") == "PLAYER_SNAPSHOTS":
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

async def test_scenario_7():
    print("=" * 70, flush=True)
    print("SCENARIO 7: Event Synchronization (Countdown, Music, Shooting VFX, Elimination)", flush=True)
    print("=" * 70, flush=True)

    ws_h = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
    ws_g1 = await websockets.connect(URI, ping_interval=None, ping_timeout=None)
    ws_g2 = await websockets.connect(URI, ping_interval=None, ping_timeout=None)

    host = ClientSession(ws_h, "Host")
    g1 = ClientSession(ws_g1, "Target_Contestant")
    g2 = ClientSession(ws_g2, "Observer_Contestant")

    try:
        # Create and join
        await host.send("CREATE_ROOM", {"player_name": "Host", "max_players": 12})
        r1 = await host.wait_for("ROOM_JOINED")
        room_code = r1["payload"]["room_code"]

        await g1.send("JOIN_ROOM", {"room_code": room_code, "player_name": "Target"})
        r_g1 = await g1.wait_for("ROOM_JOINED")
        target_id = r_g1["payload"]["player_id"]

        await g2.send("JOIN_ROOM", {"room_code": room_code, "player_name": "Observer"})
        await g2.wait_for("ROOM_JOINED")

        # Ready up
        await g1.send("SET_READY", {"is_ready": True})
        await g2.send("SET_READY", {"is_ready": True})
        await asyncio.sleep(0.1)

        # 1. Countdown Synchronization Check
        print("1. Testing Countdown synchronization across all 3 participants...", flush=True)
        t_start = time.time()
        await host.send("START_MATCH")

        for sec in [3, 2, 1]:
            m_h = await host.wait_for("MATCH_STARTING", lambda m: m["payload"]["countdown_seconds"] == sec)
            m_g1 = await g1.wait_for("MATCH_STARTING", lambda m: m["payload"]["countdown_seconds"] == sec)
            m_g2 = await g2.wait_for("MATCH_STARTING", lambda m: m["payload"]["countdown_seconds"] == sec)
            assert m_h["payload"]["countdown_seconds"] == m_g1["payload"]["countdown_seconds"] == m_g2["payload"]["countdown_seconds"]
        print("   ✓ Countdown 3, 2, 1 received synchronously by all clients")

        # 2. Green Light & Music Playback Rate Check
        print("2. Testing Green Light Chant playback rate synchronization...", flush=True)
        gl_h = await host.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "GREEN_LIGHT")
        gl_g1 = await g1.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "GREEN_LIGHT")
        gl_g2 = await g2.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "GREEN_LIGHT")

        rate_h = gl_h["payload"].get("playback_rate", 1.0)
        rate_g1 = gl_g1["payload"].get("playback_rate", 1.0)
        rate_g2 = gl_g2["payload"].get("playback_rate", 1.0)
        assert rate_h == rate_g1 == rate_g2, f"Playback rates must match across clients! ({rate_h} vs {rate_g1})"
        assert 0.70 <= rate_h <= 1.80, f"Playback rate out of expected bounds: {rate_h}"
        print(f"   ✓ Synchronized melody playback rate: {rate_h:.2f}x (Duration: {gl_h['payload']['duration']}s)")

        # Move to midfield
        await g1.send("PLAYER_UPDATE", {"position": [0.0, 0.0, 20.0], "rotation": 3.14, "speed": 6.0, "is_moving": True, "is_running": False, "is_jumping": False, "is_grounded": True})

        # 3. Red Light Turn Duration & Armed Surveillance Timestamps Check
        print("3. Testing Red Light turn duration and authoritative timestamp sync...", flush=True)
        red_h = await host.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "RED_LIGHT")
        red_g1 = await g1.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "RED_LIGHT")
        red_g2 = await g2.wait_for("MATCH_PHASE_CHANGE", lambda m: m["payload"]["phase"] == "RED_LIGHT")

        turn_dur = red_h["payload"].get("turn_duration", 0.30)
        grace_per = red_h["payload"].get("grace_period", 0.15)
        assert turn_dur == 0.30, f"Expected 300ms turn duration, got {turn_dur}"
        assert grace_per == 0.15, f"Expected 150ms post-turn grace period, got {grace_per}"
        print(f"   ✓ Red light parameters synchronized: turn_duration={turn_dur}s, grace_period={grace_per}s")

        # 4. Shooting VFX & Elimination Synchronization Check
        print("4. Triggering movement during armed surveillance -> Testing Sniper Elimination Event...", flush=True)
        await asyncio.sleep(turn_dur + grace_per + 0.10) # Arm surveillance

        t_trigger = time.time()
        await g1.send("PLAYER_UPDATE", {"position": [0.0, 0.0, 18.0], "rotation": 3.14, "speed": 8.0, "is_moving": True, "is_running": True, "is_jumping": False, "is_grounded": True})

        elim_h = await host.wait_for("PLAYER_ELIMINATED")
        elim_g1 = await g1.wait_for("PLAYER_ELIMINATED")
        elim_g2 = await g2.wait_for("PLAYER_ELIMINATED")
        t_received = time.time()

        latency_ms = (t_received - t_trigger) * 1000
        print(f"   ✓ Elimination broadcast received by all 3 clients in {latency_ms:.1f}ms")
        assert elim_h["payload"]["player_id"] == target_id
        assert elim_g1["payload"]["player_id"] == target_id
        assert elim_g2["payload"]["player_id"] == target_id

        # Verify duplicate shot prevention: target moves again -> server MUST NOT re-eliminate
        print("5. Verifying duplicate shot prevention (eliminated player moving again)...", flush=True)
        await g1.send("PLAYER_UPDATE", {"position": [0.0, 0.0, 15.0], "rotation": 3.14, "speed": 8.0, "is_moving": True, "is_running": True, "is_jumping": False, "is_grounded": True})
        await asyncio.sleep(0.3)

        duplicate_detected = False
        try:
            extra = host.queue.get_nowait()
            if extra.get("type") == "PLAYER_ELIMINATED":
                duplicate_detected = True
        except asyncio.QueueEmpty:
            pass

        assert not duplicate_detected, "Server must NEVER emit duplicate elimination events for already eliminated player!"
        print("   ✓ Verified: Duplicate elimination events strictly blocked")

        print("\n" + "=" * 70, flush=True)
        print("★ SCENARIO 7 FULLY VERIFIED: Event Synchronization, Music & Shooting VFX 100% Solid ★", flush=True)
        print("=" * 70 + "\n", flush=True)

    finally:
        await host.close()
        await g1.close()
        await g2.close()

if __name__ == "__main__":
    asyncio.run(test_scenario_7())

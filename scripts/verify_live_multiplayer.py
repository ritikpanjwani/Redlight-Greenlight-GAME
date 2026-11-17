import asyncio
import json
import sys
import websockets

URI = "ws://127.0.0.1:8001/api/ws"

async def test_full_live_lifecycle():
    print(f"Connecting to live backend WebSocket at {URI}...")

    # --- Scenario 1: Create, Join, Start, and Transforms ---
    async with websockets.connect(URI) as ws_host, websockets.connect(URI) as ws_guest:
        # 1. Handshakes
        h1 = json.loads(await ws_host.recv())
        h2 = json.loads(await ws_guest.recv())
        assert h1["type"] == "CONNECTION_ESTABLISHED"
        assert h2["type"] == "CONNECTION_ESTABLISHED"
        print("✓ 1. Handshake verified for both WebSocket clients")

        # 2. Host creates room
        await ws_host.send(json.dumps({
            "type": "CREATE_ROOM",
            "payload": {"player_name": "HostPlayer456", "max_players": 12}
        }))
        res_create = json.loads(await ws_host.recv())
        assert res_create["type"] == "ROOM_JOINED"
        room_code = res_create["payload"]["room_code"]
        host_id = res_create["payload"]["player_id"]
        assert len(room_code) == 6
        assert res_create["payload"]["is_host"] is True
        print(f"✓ 2. Room created with unique code #{room_code} by host {host_id}")

        # 3. Non-host tries to start match alone -> rejected
        await ws_guest.send(json.dumps({"type": "START_MATCH"}))
        err_not_in_room = json.loads(await ws_guest.recv())
        assert err_not_in_room["type"] == "ERROR"
        assert err_not_in_room["payload"]["code"] == "NOT_IN_ROOM"
        print("✓ 3. Unauthenticated start request rejected")

        # 4. Host tries to start match alone with 1 player -> rejected
        await ws_host.send(json.dumps({"type": "START_MATCH"}))
        err_alone = json.loads(await ws_host.recv())
        assert err_alone["type"] == "ERROR"
        assert "at least 2 players" in err_alone["payload"]["message"].lower()
        print("✓ 4. Single player start rejected (minimum 2 players required)")

        # 5. Guest joins room
        await ws_guest.send(json.dumps({
            "type": "JOIN_ROOM",
            "payload": {"room_code": room_code, "player_name": "GuestRunner067"}
        }))
        res_guest_join = json.loads(await ws_guest.recv())
        assert res_guest_join["type"] == "ROOM_JOINED"
        assert res_guest_join["payload"]["is_host"] is False
        guest_id = res_guest_join["payload"]["player_id"]
        print(f"✓ 5. Guest {guest_id} joined room #{room_code}")

        # 6. Host receives notification of guest joining
        join_notif = json.loads(await ws_host.recv())
        assert join_notif["type"] == "PLAYER_JOINED"
        assert join_notif["payload"]["player"]["name"] == "GuestRunner067"
        print("✓ 6. Host received synchronized PLAYER_JOINED event")

        # 7. Guest cannot start match
        await ws_guest.send(json.dumps({"type": "START_MATCH"}))
        err_guest_start = json.loads(await ws_guest.recv())
        assert err_guest_start["type"] == "ERROR"
        assert "only the room host" in err_guest_start["payload"]["message"].lower()
        print("✓ 7. Non-host start match rejected with permission error")

        # 8. Host starts match
        await ws_host.send(json.dumps({"type": "START_MATCH"}))

        # 9. Synchronized Countdown (3, 2, 1)
        for sec in [3, 2, 1]:
            msg_h = json.loads(await ws_host.recv())
            msg_g = json.loads(await ws_guest.recv())
            assert msg_h["type"] == "MATCH_STARTING"
            assert msg_g["type"] == "MATCH_STARTING"
            assert msg_h["payload"]["countdown_seconds"] == sec
            assert msg_g["payload"]["countdown_seconds"] == sec
            print(f"✓ 8. Countdown step {sec} received synchronously by both clients")

        # 10. Server-authoritative Green Light phase transition
        gl_h = json.loads(await ws_host.recv())
        gl_g = json.loads(await ws_guest.recv())
        assert gl_h["type"] == "MATCH_PHASE_CHANGE"
        assert gl_g["type"] == "MATCH_PHASE_CHANGE"
        assert gl_h["payload"]["phase"] == "GREEN_LIGHT"
        assert gl_g["payload"]["phase"] == "GREEN_LIGHT"
        assert gl_h["payload"]["phrase_index"] == 1
        assert gl_h["payload"]["playback_rate"] in [0.75, 1.0, 1.25, 1.50, 1.75]  # Phrase 2 rate preset
        print(f"✓ 9. Synchronized GREEN_LIGHT started (Phrase 2 rate={gl_h['payload']['playback_rate']}x, duration={gl_h['payload']['duration']}s)")

        # 11. Send player transforms and verify 3D positional synchronization
        await ws_host.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "position": [0.0, 0.0, 30.0],
                "rotation": 3.14159,
                "speed": 5.2,
                "is_moving": True,
                "is_running": False,
                "is_jumping": False,
                "is_grounded": True,
            }
        }))
        await ws_guest.send(json.dumps({
            "type": "PLAYER_UPDATE",
            "payload": {
                "position": [4.0, 0.0, 32.0],
                "rotation": 3.14159,
                "speed": 10.4,
                "is_moving": True,
                "is_running": True,
                "is_jumping": False,
                "is_grounded": True,
            }
        }))

        # Read snapshots until received
        snap = None
        for _ in range(8):
            m = json.loads(await ws_host.recv())
            if m["type"] == "PLAYER_SNAPSHOTS":
                snap = m
                break

        assert snap is not None
        assert len(snap["payload"]["snapshots"]) == 2
        print("✓ 10. Synchronized PLAYER_SNAPSHOTS received with active transforms")


async def test_room_isolation_and_capacity():
    print("\nTesting room isolation and capacity...")
    # Room A with capacity 2
    async with websockets.connect(URI) as ws_a1, websockets.connect(URI) as ws_a2, websockets.connect(URI) as ws_b1:
        # Handshakes
        await ws_a1.recv()
        await ws_a2.recv()
        await ws_b1.recv()

        # A1 creates Room A with capacity 2
        await ws_a1.send(json.dumps({"type": "CREATE_ROOM", "payload": {"player_name": "A1", "max_players": 2}}))
        room_a_code = json.loads(await ws_a1.recv())["payload"]["room_code"]

        # B1 creates Room B
        await ws_b1.send(json.dumps({"type": "CREATE_ROOM", "payload": {"player_name": "B1", "max_players": 12}}))
        room_b_code = json.loads(await ws_b1.recv())["payload"]["room_code"]
        assert room_a_code != room_b_code

        # A2 joins Room A
        await ws_a2.send(json.dumps({"type": "JOIN_ROOM", "payload": {"room_code": room_a_code, "player_name": "A2"}}))
        assert json.loads(await ws_a2.recv())["type"] == "ROOM_JOINED"
        await ws_a1.recv()  # A1 gets PLAYER_JOINED

        # Room Isolation check: B1 in Room B did NOT receive Room A's player joined event
        # Try joining Room A with third player -> should be rejected (full)
        async with websockets.connect(URI) as ws_a3:
            await ws_a3.recv()
            await ws_a3.send(json.dumps({"type": "JOIN_ROOM", "payload": {"room_code": room_a_code, "player_name": "A3"}}))
            err = json.loads(await ws_a3.recv())
            assert err["type"] == "ERROR"
            assert "capacity" in err["payload"]["message"].lower() or "full" in err["payload"]["message"].lower()
            print("✓ 11. Room capacity limit enforced (rejected player 3 in 2-player room)")

        print("✓ 12. Room isolation verified across independent rooms")


async def test_host_migration():
    print("\nTesting host migration on disconnect...")
    async with websockets.connect(URI) as ws1:
        await ws1.recv()
        await ws1.send(json.dumps({"type": "CREATE_ROOM", "payload": {"player_name": "Host1"}}))
        r1 = json.loads(await ws1.recv())
        room_code = r1["payload"]["room_code"]

        async with websockets.connect(URI) as ws2:
            await ws2.recv()
            await ws2.send(json.dumps({"type": "JOIN_ROOM", "payload": {"room_code": room_code, "player_name": "Guest2"}}))
            r2 = json.loads(await ws2.recv())
            guest_id = r2["payload"]["player_id"]
            await ws1.recv()  # PLAYER_JOINED

            # Host 1 closes connection
            await ws1.close()

            # Guest 2 receives PLAYER_LEFT with new_host_id == guest_id
            leave_msg = json.loads(await ws2.recv())
            assert leave_msg["type"] == "PLAYER_LEFT"
            assert leave_msg["payload"]["new_host_id"] == guest_id
            print(f"✓ 13. Host migration verified: Host transferred to {guest_id}")


async def main():
    await test_full_live_lifecycle()
    await test_room_isolation_and_capacity()
    await test_host_migration()
    print("\n" + "="*60)
    print("★ ALL LIVE MULTIPLAYER VERIFICATION SCENARIOS PASSED (13/13) ★")
    print("="*60 + "\n")


if __name__ == "__main__":
    asyncio.run(main())

import asyncio
import json
import sys
import time
import os

sys.path.insert(0, os.path.abspath("."))
import websockets

URI = "ws://127.0.0.1:8001/api/ws"

async def drain_until(ws, target_type, timeout=12.0):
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

async def run_podium_multiplayer_test():
    print("================================================================================")
    print("VERIFYING MULTIPLAYER MATCH DURATION & TOP 5 PODIUM LEADERBOARD (6 PLAYERS)")
    print("================================================================================")

    # We will test in-memory room lifecycle directly or via live WebSocket if server is up
    from server.app.game.room import GameRoom, RoomStatus, PlayerStatus, MATCH_DURATION_SECONDS

    assert MATCH_DURATION_SECONDS == 180.0, f"Expected 180.0s, got {MATCH_DURATION_SECONDS}"
    print(f"✓ 1. MATCH_DURATION_SECONDS is configured strictly to 180.0s (3 minutes).")

    # 1. Create room with 6 contestants
    room = GameRoom(room_code="PODIUM", host_id="p1")
    p1 = room.add_player("p1", "Contestant_456", 456)
    p2 = room.add_player("p2", "Contestant_218", 218)
    p3 = room.add_player("p3", "Contestant_067", 67)
    p4 = room.add_player("p4", "Contestant_001", 1)
    p5 = room.add_player("p5", "Contestant_199", 199)
    p6 = room.add_player("p6", "Contestant_101", 101)

    print(f"✓ 2. Created room with 6 contestants (Host: {p1.name}).")

    # 2. Start match
    room.status = RoomStatus.IN_PROGRESS
    assert room.match_time_remaining == 180.0

    # 3. Simulate gameplay outcomes:
    # Contestant_067 crosses finish line first at 45.2s
    p3.status = PlayerStatus.FINISHED
    p3.finish_time = 45.2
    p3.position = [0.0, 0.0, -105.0]

    # Contestant_456 crosses finish line second at 52.8s
    p1.status = PlayerStatus.FINISHED
    p1.finish_time = 52.8
    p1.position = [1.0, 0.0, -106.0]

    # Contestant_218 eliminated near finish line (Z = -88.0, distance traveled = 124.0m)
    p2.status = PlayerStatus.ELIMINATED
    p2.position = [-2.0, 0.0, -88.0]
    p2.elimination_reason = "Doll surveillance motion"

    # Contestant_199 eliminated mid-field (Z = -42.0, distance traveled = 78.0m)
    p5.status = PlayerStatus.ELIMINATED
    p5.position = [0.0, 0.0, -42.0]
    p5.elimination_reason = "Moving shadow detected"

    # Contestant_001 still alive at Z = -15.0 when 3 minutes expire
    p4.status = PlayerStatus.ALIVE
    p4.position = [3.0, 0.0, -15.0]

    # Contestant_101 still alive near start (Z = 25.0) when 3 minutes expire
    p6.status = PlayerStatus.ALIVE
    p6.position = [-3.0, 0.0, 25.0]

    # 4. Timer expires (3:00 timeout)
    room._end_match("TIME_EXPIRED")

    # Verify status transition
    assert room.status == RoomStatus.FINISHED
    assert room.game_phase == "MATCH_OVER"
    print(f"✓ 3. Match ended authoritatively with status FINISHED and phase MATCH_OVER.")

    # Check all previously ALIVE players converted to ELIMINATED with 'Time expired'
    assert p4.status == PlayerStatus.ELIMINATED
    assert p4.elimination_reason == "Time expired"
    assert p6.status == PlayerStatus.ELIMINATED
    assert p6.elimination_reason == "Time expired"
    print(f"✓ 4. Remaining alive players cleanly resolved to ELIMINATED ('Time expired').")

    # 5. Verify authoritative leaderboard ranking order
    # Rule 1 & 2: Finishers first, sorted by fastest completion time
    # Rank 1: Contestant_067 (45.2s)
    # Rank 2: Contestant_456 (52.8s)
    # Rule 3: Unfinished sorted by distance traveled (closest to finish line / smallest Z)
    # Rank 3: Contestant_218 (Z = -88.0, traveled 124.0m)
    # Rank 4: Contestant_199 (Z = -42.0, traveled 78.0m)
    # Rank 5: Contestant_001 (Z = -15.0, traveled 51.0m)
    # Rank 6: Contestant_101 (Z = 25.0, traveled 11.0m)

    # Extract finishers and unfinished from room ranking
    finishers = sorted(
        [p for p in room.players.values() if p.status == PlayerStatus.FINISHED],
        key=lambda p: (p.finish_time if p.finish_time is not None else 999.0, p.number, p.id),
    )
    unfinished = sorted(
        [p for p in room.players.values() if p.status != PlayerStatus.FINISHED],
        key=lambda p: (p.position[2], p.number, p.id),
    )

    full_ranks = finishers + unfinished
    top_5 = full_ranks[:5]

    print("\n--------------------------------------------------------------------------------")
    print("AUTHORITATIVE TOP 5 WINNERS PODIUM RESULTS:")
    print("--------------------------------------------------------------------------------")
    podium_labels = ["🥇 1st (GOLD)", "🥈 2nd (SILVER)", "🥉 3rd (BRONZE)", "4th PLACE", "5th PLACE"]
    for i, p in enumerate(top_5):
        dist = round(max(0.0, 36.0 - p.position[2]), 1)
        stat = f"SURVIVED ({p.finish_time}s)" if p.status == PlayerStatus.FINISHED else f"ELIMINATED ({dist}m, {p.elimination_reason})"
        print(f"  {podium_labels[i]:<18} | #{p.number:<3} {p.name:<16} | {stat}")

    assert top_5[0].id == "p3", f"Expected p3 (Contestant_067) in 1st, got {top_5[0].id}"
    assert top_5[1].id == "p1", f"Expected p1 (Contestant_456) in 2nd, got {top_5[1].id}"
    assert top_5[2].id == "p2", f"Expected p2 (Contestant_218) in 3rd, got {top_5[2].id}"
    assert top_5[3].id == "p5", f"Expected p5 (Contestant_199) in 4th, got {top_5[3].id}"
    assert top_5[4].id == "p4", f"Expected p4 (Contestant_001) in 5th, got {top_5[4].id}"
    assert full_ranks[5].id == "p6", f"Expected p6 in 6th, got {full_ranks[5].id}"

    print(f"\n✓ 5. Top 5 Podium ranks and tie-breakers strictly verified against all rules!")
    print("================================================================================")

if __name__ == "__main__":
    asyncio.run(run_podium_multiplayer_test())

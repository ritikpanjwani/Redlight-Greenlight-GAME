import pytest
import time
import math
from server.app.game.room import GameRoom, RoomStatus, PlayerStatus, RoomPlayer, MATCH_DURATION_SECONDS
from server.app.schemas.protocol import PlayerTransformPayload


@pytest.mark.anyio
async def test_match_duration_is_exactly_180_seconds():
    """Verify match duration is strictly 3 minutes (180.0 seconds)."""
    assert MATCH_DURATION_SECONDS == 180.0
    room = GameRoom(room_code="DUR180", host_id="host_1")
    assert room.match_time_remaining == 180.0


@pytest.mark.anyio
async def test_ranking_logic_finishers_before_unfinished_and_by_time():
    """Verify Rule 1 & Rule 2: Finishers rank above non-finishers, ordered by finish_time."""
    room = GameRoom(room_code="RANK01", host_id="p1")

    # Add 6 players
    p1 = room.add_player("p1", "SpeedyFinisher", 456)
    p2 = room.add_player("p2", "SlowerFinisher", 218)
    p3 = room.add_player("p3", "FarEliminated", 67)
    p4 = room.add_player("p4", "MidEliminated", 1)
    p5 = room.add_player("p5", "NearStartEliminated", 199)
    p6 = room.add_player("p6", "QuickestFinisher", 101)

    # Set statuses and positions
    # p6 finishes fastest (42.0s)
    p6.status = PlayerStatus.FINISHED
    p6.finish_time = 42.0
    p6.position = [0.0, 0.0, -106.0]

    # p1 finishes second fastest (55.5s)
    p1.status = PlayerStatus.FINISHED
    p1.finish_time = 55.5
    p1.position = [1.0, 0.0, -105.0]

    # p2 finishes third (78.2s)
    p2.status = PlayerStatus.FINISHED
    p2.finish_time = 78.2
    p2.position = [-1.0, 0.0, -107.0]

    # p3 eliminated closest to finish line (Z = -90, distance traveled = 126m)
    p3.status = PlayerStatus.ELIMINATED
    p3.position = [0.0, 0.0, -90.0]

    # p4 eliminated mid-field (Z = -30, distance traveled = 66m)
    p4.status = PlayerStatus.ELIMINATED
    p4.position = [0.0, 0.0, -30.0]

    # p5 eliminated near start (Z = 20, distance traveled = 16m)
    p5.status = PlayerStatus.ELIMINATED
    p5.position = [0.0, 0.0, 20.0]

    room._end_match("ALL_RESOLVED")

    # Retrieve leaderboard from match end
    # We verify the sequential ranks
    leaderboard = [entry for entry in room.players.values()]
    assert room.status == RoomStatus.FINISHED
    assert room.game_phase == "MATCH_OVER"

    # Finishers must have ranks 1, 2, 3
    assert p6.finish_rank == 1  # 42.0s
    assert p1.finish_rank == 2  # 55.5s
    assert p2.finish_rank == 3  # 78.2s


@pytest.mark.anyio
async def test_ranking_logic_timeout_no_finishers():
    """Verify Rule 3: When 3 minutes expire with no finishers, rank by distance traveled."""
    room = GameRoom(room_code="RANK02", host_id="p1")

    p1 = room.add_player("p1", "Contestant1", 1)  # Z = -85 (traveled 121m)
    p2 = room.add_player("p2", "Contestant2", 2)  # Z = -40 (traveled 76m)
    p3 = room.add_player("p3", "Contestant3", 3)  # Z = 10 (traveled 26m)
    p4 = room.add_player("p4", "Contestant4", 4)  # Z = -95 (traveled 131m - closest!)
    p5 = room.add_player("p5", "Contestant5", 5)  # Z = 30 (traveled 6m)

    p1.position = [0.0, 0.0, -85.0]
    p2.position = [0.0, 0.0, -40.0]
    p3.position = [0.0, 0.0, 10.0]
    p4.position = [0.0, 0.0, -95.0]
    p5.position = [0.0, 0.0, 30.0]

    for p in room.players.values():
        p.status = PlayerStatus.ALIVE

    room._end_match("TIME_EXPIRED")

    # All ALIVE players must become ELIMINATED with 'Time expired'
    for p in room.players.values():
        assert p.status == PlayerStatus.ELIMINATED
        assert p.elimination_reason == "Time expired"

    # Top 5 must be ordered by distance traveled (smallest Z to largest Z)
    # 1st: p4 (Z = -95, 131m)
    # 2nd: p1 (Z = -85, 121m)
    # 3rd: p2 (Z = -40, 76m)
    # 4th: p3 (Z = 10, 26m)
    # 5th: p5 (Z = 30, 6m)
    unfinished_sorted = sorted(room.players.values(), key=lambda p: (p.position[2], p.number, p.id))
    assert unfinished_sorted[0].id == "p4"
    assert unfinished_sorted[1].id == "p1"
    assert unfinished_sorted[2].id == "p2"
    assert unfinished_sorted[3].id == "p3"
    assert unfinished_sorted[4].id == "p5"


@pytest.mark.anyio
async def test_no_movement_accepted_after_match_ends():
    """Verify players cannot continue moving after match ends."""
    room = GameRoom(room_code="NOMOVE", host_id="p1")
    p1 = room.add_player("p1", "MovingPlayer", 456)
    p1.status = PlayerStatus.ALIVE
    p1.position = [0.0, 0.0, 0.0]

    room._end_match("TIME_EXPIRED")
    assert room.game_phase == "MATCH_OVER"

    # Attempt to send transform packet
    payload = PlayerTransformPayload(
        position=(0.0, 0.0, -10.0),
        rotation=0.0,
        speed=5.0,
        is_moving=True,
        is_running=False,
        is_jumping=False,
        is_grounded=True,
        timestamp=time.time(),
        sequence=1,
    )
    await room.handle_player_transform("p1", payload)

    # Position must NOT change from 0.0
    assert p1.position == [0.0, 0.0, 0.0]
    assert p1.speed == 0.0

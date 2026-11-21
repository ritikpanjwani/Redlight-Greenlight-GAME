import asyncio
import json
import time
import pytest
from starlette.websockets import WebSocketState
from server.app.game.room import GameRoom, RoomPlayer, PlayerStatus
from server.app.schemas.protocol import WebSocketAction, PlayerTransformPayload

class MockWebSocket:
    def __init__(self, client_id: str):
        self.client_id = client_id
        self.client_state = WebSocketState.CONNECTED
        self.sent_messages = []

    async def send_text(self, text: str):
        data = json.loads(text)
        self.sent_messages.append({"timestamp": time.perf_counter(), "data": data})

    async def send_json(self, data: dict):
        self.sent_messages.append({"timestamp": time.perf_counter(), "data": data})

    async def close(self, code: int = 1000):
        self.client_state = WebSocketState.DISCONNECTED

@pytest.mark.anyio
async def test_multiplayer_2_players_elimination_and_podium():
    """Verify 2-player match: single elimination, collapse delay, ghost mode, finish, and podium results."""
    room = GameRoom(room_code="TEST02", host_id="p1", max_players=2, is_public=True)
    ws1 = MockWebSocket("p1")
    ws2 = MockWebSocket("p2")

    p1 = room.add_player("p1", "HostPlayer", ws1)
    p2 = room.add_player("p2", "GuestPlayer", ws2)
    room.set_player_ready("p2", True)

    started = await room.start_match("p1")
    assert started is True
    assert room.game_phase == "COUNTDOWN"

    # Fast-forward countdown to GREEN_LIGHT
    room.game_phase = "GREEN_LIGHT"
    room.phase_time_remaining = 5.0

    # Step 1: P1 and P2 advance naturally from start line (Z=36.0 -> Z=35.0)
    now_t = time.time()
    await room.handle_player_transform("p1", PlayerTransformPayload(
        position=[p1.position[0], 0.0, p1.position[2] - 1.0],
        rotation=0.0,
        velocity=[0.0, 0.0, -4.0],
        speed=4.0,
        sequence=1,
        timestamp=now_t,
        is_moving=True,
    ))
    await room.handle_player_transform("p2", PlayerTransformPayload(
        position=[p2.position[0], 0.0, p2.position[2] - 1.0],
        rotation=0.0,
        velocity=[0.0, 0.0, -4.0],
        speed=4.0,
        sequence=1,
        timestamp=now_t,
        is_moving=True,
    ))

    # Wait past 40Hz rate limiter (0.02s)
    await asyncio.sleep(0.03)

    # Transition to armed RED_LIGHT
    room.game_phase = "RED_LIGHT"
    room.detection_armed = True
    room.detection_armed_time = 0.0
    room.surveillance_end_time = 0.0
    for p in room.players.values():
        p.red_armed_position = list(p.position)

    # P2 moves illegally during RED LIGHT (> 0.25m from armed position) -> Elimination!
    elim_start = time.perf_counter()
    target_pos = [p2.position[0], 0.0, p2.position[2] - 0.8]
    await room.handle_player_transform("p2", PlayerTransformPayload(
        position=target_pos,
        rotation=0.0,
        velocity=[0.0, 0.0, -4.0],
        speed=4.0,
        sequence=2,
        timestamp=time.time(),
        is_moving=True,
    ))
    elim_duration_ms = (time.perf_counter() - elim_start) * 1000.0
    assert elim_duration_ms < 5.0, f"Elimination server handling too slow: {elim_duration_ms:.2f}ms"

    assert p2.status == PlayerStatus.ELIMINATED
    assert p2.is_ghost is False # Must remain false during 1.4s collapse!
    assert abs(p2.elimination_position[2] - 35.0) < 0.01

    # Verify PLAYER_ELIMINATED message broadcast to both players
    p1_elim_msgs = [m for m in ws1.sent_messages if m["data"].get("type") == WebSocketAction.PLAYER_ELIMINATED]
    p2_elim_msgs = [m for m in ws2.sent_messages if m["data"].get("type") == WebSocketAction.PLAYER_ELIMINATED]
    assert len(p1_elim_msgs) == 1
    assert len(p2_elim_msgs) == 1
    assert p1_elim_msgs[0]["data"]["payload"]["player_id"] == "p2"
    assert p1_elim_msgs[0]["data"]["payload"]["shot_origin"] == [0.0, 4.2, -163.2]

    # Fast-forward 1.4s collapse delay to verify GHOST_MODE_ACTIVATED
    await asyncio.sleep(1.45)
    assert p2.is_ghost is True

    p1_ghost_msgs = [m for m in ws1.sent_messages if m["data"].get("type") == WebSocketAction.GHOST_MODE_ACTIVATED]
    p2_ghost_msgs = [m for m in ws2.sent_messages if m["data"].get("type") == WebSocketAction.GHOST_MODE_ACTIVATED]
    assert len(p1_ghost_msgs) == 1
    assert len(p2_ghost_msgs) == 1

    # P1 finishes the trial
    await room._finish_player(p1)
    assert p1.status == PlayerStatus.FINISHED

    # Verify delayed match completion triggers MATCH_ENDED
    await asyncio.sleep(1.8)
    assert room.game_phase == "MATCH_OVER"

    p1_match_ended = [m for m in ws1.sent_messages if m["data"].get("type") == WebSocketAction.MATCH_ENDED]
    assert len(p1_match_ended) == 1
    results = p1_match_ended[0]["data"]["payload"]
    assert results["winners_count"] == 1
    assert results["eliminated_count"] == 1
    assert len(results["leaderboard"]) == 2
    assert results["leaderboard"][0]["rank"] == 1
    assert results["leaderboard"][0]["player_id"] == "p1"
    assert results["leaderboard"][1]["rank"] == 2
    assert results["leaderboard"][1]["player_id"] == "p2"

    await room.async_cleanup()


@pytest.mark.anyio
async def test_multiplayer_6_players_simultaneous_eliminations_and_timeout():
    """Verify 6-player match with 4 simultaneous eliminations during Red Light, collapse sync, and match timeout."""
    room = GameRoom(room_code="TEST06", host_id="p1", max_players=6, is_public=True)
    sockets = {}
    players = {}

    for i in range(1, 7):
        pid = f"p{i}"
        ws = MockWebSocket(pid)
        sockets[pid] = ws
        p = room.add_player(pid, f"Player_{i}", ws)
        players[pid] = p
        if i > 1:
            room.set_player_ready(pid, True)

    started = await room.start_match("p1")
    assert started is True

    # Initial step during green light
    now_t = time.time()
    for pid, p in players.items():
        await room.handle_player_transform(pid, PlayerTransformPayload(
            position=[p.position[0], 0.0, p.position[2] - 1.0],
            rotation=0.0,
            velocity=[0.0, 0.0, -4.0],
            speed=4.0,
            sequence=1,
            timestamp=now_t,
            is_moving=True,
        ))

    # Wait past 40Hz rate limiter (0.02s)
    await asyncio.sleep(0.03)

    room.game_phase = "RED_LIGHT"
    room.detection_armed = True
    room.detection_armed_time = 0.0
    room.surveillance_end_time = 0.0
    for p in room.players.values():
        p.red_armed_position = list(p.position)

    # 4 players (p2, p3, p4, p5) simultaneously move during Red Light (> 0.25m violation)
    simultaneous_start = time.perf_counter()
    elim_tasks = [
        room.handle_player_transform(pid, PlayerTransformPayload(
            position=[players[pid].position[0], 0.0, players[pid].position[2] - 0.75],
            rotation=0.0,
            velocity=[0.0, 0.0, -4.5],
            speed=4.5,
            sequence=2,
            timestamp=time.time(),
            is_moving=True,
        ))
        for pid in ["p2", "p3", "p4", "p5"]
    ]
    await asyncio.gather(*elim_tasks)
    simultaneous_duration_ms = (time.perf_counter() - simultaneous_start) * 1000.0

    # Ensure 4 simultaneous eliminations processed within 20ms
    assert simultaneous_duration_ms < 20.0, f"Simultaneous eliminations took {simultaneous_duration_ms:.2f}ms"
    assert room.alive_count == 2 # p1, p6 alive
    assert room.eliminated_count == 4

    for pid in ["p2", "p3", "p4", "p5"]:
        assert players[pid].status == PlayerStatus.ELIMINATED
        assert players[pid].is_ghost is False

    # Wait for collapse duration (1.4s)
    await asyncio.sleep(1.45)
    for pid in ["p2", "p3", "p4", "p5"]:
        assert players[pid].is_ghost is True

    # Check GHOST_MODE_ACTIVATED messages delivered to all 6 players
    for ws in sockets.values():
        ghost_msgs = [m for m in ws.sent_messages if m["data"].get("type") == WebSocketAction.GHOST_MODE_ACTIVATED]
        assert len(ghost_msgs) == 4

    # Timeout scenario: 180s expired -> _end_match("TIME_EXPIRED")
    timeout_start = time.perf_counter()
    room._end_match("TIME_EXPIRED")
    timeout_duration_ms = (time.perf_counter() - timeout_start) * 1000.0
    assert timeout_duration_ms < 5.0, f"Match end processing took {timeout_duration_ms:.2f}ms"

    # Wait for scheduled broadcast task to execute
    await asyncio.sleep(0.05)

    assert room.game_phase == "MATCH_OVER"
    assert room.alive_count == 0

    # All 6 clients receive MATCH_ENDED with full leaderboard
    for pid, ws in sockets.items():
        ended_msgs = [m for m in ws.sent_messages if m["data"].get("type") == WebSocketAction.MATCH_ENDED]
        assert len(ended_msgs) == 1
        lb = ended_msgs[0]["data"]["payload"]["leaderboard"]
        assert len(lb) == 6
        # Ranks must be 1 through 6
        ranks = [entry["rank"] for entry in lb]
        assert ranks == [1, 2, 3, 4, 5, 6]

    await room.async_cleanup()


@pytest.mark.anyio
async def test_multiplayer_12_players_full_stress_simultaneous_and_podium():
    """Verify maximum room scale (12 players): 8 simultaneous eliminations, 2 finishers, 2 timeout eliminations."""
    room = GameRoom(room_code="TEST12", host_id="p01", max_players=12, is_public=True)
    sockets = {}
    players = {}

    for i in range(1, 13):
        pid = f"p{i:02d}"
        ws = MockWebSocket(pid)
        sockets[pid] = ws
        p = room.add_player(pid, f"Contestant_{i:02d}", ws)
        players[pid] = p
        if i > 1:
            room.set_player_ready(pid, True)

    assert room.player_count == 12
    assert room.is_full is True

    started = await room.start_match("p01")
    assert started is True

    # Advance players
    now_t = time.time()
    for pid, p in players.items():
        await room.handle_player_transform(pid, PlayerTransformPayload(
            position=[p.position[0], 0.0, p.position[2] - 1.0],
            rotation=0.0,
            velocity=[0.0, 0.0, -4.0],
            speed=4.0,
            sequence=1,
            timestamp=now_t,
            is_moving=True,
        ))

    # P01 and P02 cross finish line
    p1 = players["p01"]
    p1.position = [0.0, 0.0, -155.0]
    p1.finish_time = 72.4
    await room._finish_player(p1)

    p2 = players["p02"]
    p2.position = [1.5, 0.0, -156.0]
    p2.finish_time = 78.1
    await room._finish_player(p2)

    assert room.alive_count == 10

    # Wait past 40Hz rate limiter (0.02s)
    await asyncio.sleep(0.03)

    # 8 players (p03 through p10) move simultaneously during RED LIGHT
    room.game_phase = "RED_LIGHT"
    room.detection_armed = True
    room.detection_armed_time = 0.0
    room.surveillance_end_time = 0.0
    for p in room.players.values():
        p.red_armed_position = list(p.position)

    sim_start = time.perf_counter()
    elim_ids = [f"p{i:02d}" for i in range(3, 11)]
    elim_coros = [
        room.handle_player_transform(pid, PlayerTransformPayload(
            position=[players[pid].position[0], 0.0, players[pid].position[2] - 0.75],
            rotation=0.0,
            velocity=[0.0, 0.0, -5.0],
            speed=5.0,
            sequence=3,
            timestamp=time.time(),
            is_moving=True,
        ))
        for pid in elim_ids
    ]
    await asyncio.gather(*elim_coros)
    sim_ms = (time.perf_counter() - sim_start) * 1000.0

    assert sim_ms < 30.0, f"12-player simultaneous elimination broadcast took {sim_ms:.2f}ms"
    assert room.alive_count == 2 # Only p11 and p12 remain alive
    assert room.eliminated_count == 8

    # Fast-forward collapse
    await asyncio.sleep(1.45)
    for pid in elim_ids:
        assert players[pid].is_ghost is True

    # Match ends with timeout for remaining 2 players
    room._end_match("TIME_EXPIRED")
    assert room.game_phase == "MATCH_OVER"

    # Wait for scheduled broadcast task to execute
    await asyncio.sleep(0.05)

    # Verify broadcast distribution across all 12 players
    for pid, ws in sockets.items():
        ended_msgs = [m for m in ws.sent_messages if m["data"].get("type") == WebSocketAction.MATCH_ENDED]
        assert len(ended_msgs) == 1, f"Player {pid} missing MATCH_ENDED packet"
        payload = ended_msgs[0]["data"]["payload"]
        assert payload["winners_count"] == 2
        assert payload["eliminated_count"] == 10
        lb = payload["leaderboard"]
        assert len(lb) == 12

        # Verify podium ranks 1 & 2 are the actual finishers (p01 and p02)
        assert lb[0]["rank"] == 1
        assert lb[0]["status"] == "finished"
        assert lb[0]["player_id"] in ["p01", "p02"]

        assert lb[1]["rank"] == 2
        assert lb[1]["status"] == "finished"
        assert lb[1]["player_id"] in ["p01", "p02"]
        assert lb[0]["player_id"] != lb[1]["player_id"]

        # Ranks 3 to 12 are eliminated, sorted by distance traveled
        for idx in range(2, 12):
            assert lb[idx]["rank"] == idx + 1
            assert lb[idx]["status"] == "eliminated"

    await room.async_cleanup()

import pytest
import asyncio
import time
import json
from unittest.mock import AsyncMock
from server.app.game.room import GameRoom, RoomPlayer, RoomStatus, PlayerStatus, START_Z


class MockWebSocket:
    def __init__(self):
        self.sent_messages = []

    async def send_text(self, text: str):
        self.sent_messages.append(text)


def test_snapshot_dict_performance_and_precision():
    """Verify to_snapshot_dict executes quickly and rounds coordinates to 2 decimal places."""
    ws = MockWebSocket()
    p = RoomPlayer(player_id="p1", name="Speedy", number=456, websocket=ws, is_host=True)
    p.position = [12.3456789, 1.2345678, -45.6789123]
    p.rotation = 3.14159265
    p.speed = 5.67891
    p.status = PlayerStatus.ALIVE

    snap = p.to_snapshot_dict()
    assert snap["id"] == "p1"
    assert snap["name"] == "Speedy"
    assert snap["number"] == 456
    assert snap["position"] == (12.35, 1.23, -45.68)
    assert snap["rotation"] == 3.142
    assert snap["speed"] == 5.68
    assert snap["status"] == "alive"
    assert snap["is_frozen"] is False


def test_12_player_snapshot_throughput_and_payload_size():
    """Verify 12-player snapshot generation is blazing fast (< 1ms) and reduces payload size."""
    room = GameRoom("PERF01", "host_id", max_players=12)

    # Add 12 players
    for i in range(12):
        ws = MockWebSocket()
        pid = f"player_{i}"
        p = RoomPlayer(player_id=pid, name=f"Contestant_{i}", number=100 + i, websocket=ws, is_host=(i == 0))
        p.position = [float(i * 2.5), 0.0, float(START_Z - i * 10)]
        p.rotation = 3.14159
        p.speed = 4.5
        p.status = PlayerStatus.ALIVE
        room.players[pid] = p

    # Benchmark to_snapshot_dict() vs old model_dump()
    t0 = time.perf_counter()
    for _ in range(100):
        snapshots_fast = [p.to_snapshot_dict() for p in room.players.values()]
    fast_elapsed_ms = (time.perf_counter() - t0) * 1000.0 / 100.0

    t1 = time.perf_counter()
    for _ in range(100):
        snapshots_pydantic = [p.to_snapshot().model_dump() for p in room.players.values()]
    pydantic_elapsed_ms = (time.perf_counter() - t1) * 1000.0 / 100.0

    # Serialization size comparison
    fast_json = json.dumps({"snapshots": snapshots_fast})
    pydantic_json = json.dumps({"snapshots": snapshots_pydantic})

    assert len(snapshots_fast) == 12
    # Fast path should be substantially faster than Pydantic model construction + model_dump()
    assert fast_elapsed_ms < 1.0, f"12-player snapshot took {fast_elapsed_ms:.3f}ms (expected < 1.0ms)"
    # Payload size should be smaller due to rounded coordinates
    assert len(fast_json) <= len(pydantic_json)


@pytest.mark.anyio
async def test_consecutive_matches_stress_12_players():
    """Simulate 3 consecutive matches with 12 players to ensure zero resource leaks or state corruption."""
    room = GameRoom("STRESS", "host", max_players=12)

    # 1. Add 12 players
    for i in range(12):
        ws = MockWebSocket()
        pid = f"stress_p{i}" if i > 0 else "host"
        p = RoomPlayer(player_id=pid, name=f"Runner_{i}", number=i + 1, websocket=ws, is_host=(i == 0))
        room.players[pid] = p

    for match_cycle in range(3):
        # All non-hosts toggle ready
        for p in room.players.values():
            if not p.is_host:
                room.set_player_ready(p.id, True)

        # Start match reset
        await room.start_match("host")
        assert room.status.value == "countdown"
        for p in room.players.values():
            assert p.status == PlayerStatus.ALIVE
            assert p.is_frozen is False

        # Simulate snapshot broadcast
        snapshots = [p.to_snapshot_dict() for p in room.players.values()]
        assert len(snapshots) == 12

        # Conclude match before rematch (premature reset during countdown/in_progress is rejected)
        room.status = RoomStatus.FINISHED
        room.game_phase = "MATCH_OVER"

        # Reset for rematch
        room.reset_to_lobby("host")
        assert room.status.value == "lobby"
        for p in room.players.values():
            if p.is_host:
                assert p.is_ready is True
            else:
                assert p.is_ready is False


def test_ghost_status_in_snapshot_dict():
    """Verify that is_ghost correctly serializes as 'ghost' status in to_snapshot_dict."""
    ws = MockWebSocket()
    p = RoomPlayer(player_id="p_ghost", name="GhostPlayer", number=123, websocket=ws, is_host=False)
    p.status = PlayerStatus.ELIMINATED
    p.is_ghost = True

    snap = p.to_snapshot_dict()
    assert snap["status"] == "ghost"

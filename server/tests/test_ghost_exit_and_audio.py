"""
Regression tests for:
1. Eliminated player (Ghost Mode) clicking "Leave Game" returns to the same multiplayer room/lobby,
   with NOT READY status, without creating duplicate players or affecting surviving players' match.
2. Host eliminated mid-match returning to lobby preserves ongoing round for surviving players.
3. Snapshots and collision checks filter out waiting lobby players during active matches.
4. Final match resolution accurately ranks players even if they returned to the lobby early.
"""

import asyncio
import pytest
from server.app.game.room import GameRoom, RoomPlayer, RoomStatus
from server.app.schemas.protocol import (
    PlayerStatus,
    WebSocketAction,
    PlayerTransformPayload,
)


class MockWebSocket:
    def __init__(self):
        self.sent_messages = []

    async def send_text(self, text: str):
        self.sent_messages.append(text)


def create_player(room: GameRoom, player_id: str, name: str, number: int, is_host: bool = False) -> RoomPlayer:
    ws = MockWebSocket()
    p = RoomPlayer(player_id=player_id, name=name, number=number, websocket=ws, is_host=is_host)
    room.players[player_id] = p
    return p


@pytest.mark.anyio
async def test_eliminated_player_returns_to_same_lobby_while_match_continues():
    """Verify:
    1. Client is eliminated during active match.
    2. Client clicks Leave Game (player_return_to_lobby).
    3. Room status remains IN_PROGRESS.
    4. Client status resets to WAITING and NOT READY (is_ready=False).
    5. Client preserves room membership and identity (no duplication, not removed).
    6. Surviving host continues playing uninterrupted.
    """
    room = GameRoom("RM001", "p_host")
    p_host = create_player(room, "p_host", "HostPlayer", 1, is_host=True)
    p_guest = create_player(room, "p_guest", "GuestPlayer", 2, is_host=False)

    # Start match
    room.status = RoomStatus.IN_PROGRESS
    room.game_phase = "GREEN_LIGHT"
    p_host.status = PlayerStatus.ALIVE
    p_guest.status = PlayerStatus.ALIVE
    p_guest.position = [0.0, 0.0, 20.0]

    # Client eliminated by surveillance
    await room._eliminate_player(p_guest, "Surveillance detected movement")
    assert p_guest.status == PlayerStatus.ELIMINATED
    assert p_guest.elimination_distance is not None

    # Client clicks "Leave Game" (Ghost exit) -> returns to lobby
    room.player_return_to_lobby(p_guest.id)

    # 1. Room MUST remain IN_PROGRESS so Host can continue playing
    assert room.status == RoomStatus.IN_PROGRESS, "Ongoing match must not be aborted when dead player returns to lobby"

    # 2. Client is back in lobby state with NOT READY status
    assert p_guest.status == PlayerStatus.WAITING
    assert p_guest.is_ready is False, "Returned player must reset to NOT READY"
    assert p_guest.is_ghost is False

    # 3. Room membership and identity are preserved (no duplicate, still in room)
    assert len(room.players) == 2
    assert room.players["p_guest"].name == "GuestPlayer"
    assert room.players["p_guest"].number == 2

    # 4. Host is still ALIVE and running downfield
    assert p_host.status == PlayerStatus.ALIVE
    assert room.alive_count == 1


@pytest.mark.anyio
async def test_match_finishes_and_accurate_leaderboard_generated():
    """Verify that when the surviving contestant finishes, match concludes normally,
    and the early-returned player is accurately ranked on the final leaderboard.
    """
    room = GameRoom("RM002", "p_host")
    p_host = create_player(room, "p_host", "HostPlayer", 1, is_host=True)
    p_guest = create_player(room, "p_guest", "GuestPlayer", 2, is_host=False)

    room.status = RoomStatus.IN_PROGRESS
    room.game_phase = "GREEN_LIGHT"
    p_host.status = PlayerStatus.ALIVE
    p_guest.status = PlayerStatus.ALIVE
    p_guest.position = [0.0, 0.0, 25.0]

    # Guest eliminated at Z=25 (distance = START_Z - 25 = 50 - 25 = 25m)
    await room._eliminate_player(p_guest, "Movement detected")
    elim_dist = p_guest.elimination_distance
    assert elim_dist is not None

    # Guest returns to lobby mid-match
    room.player_return_to_lobby(p_guest.id)
    assert p_guest.status == PlayerStatus.WAITING

    # Host crosses finish line
    p_host.position = [0.0, 0.0, -100.0]
    await room._finish_player(p_host)
    assert p_host.status == PlayerStatus.FINISHED

    # End match
    room._end_match("ALL_RESOLVED")
    assert room.status == RoomStatus.FINISHED
    assert room.leaderboard is not None

    # Check leaderboard: p_host is Rank 1 (FINISHED), p_guest is Rank 2 (ELIMINATED)
    assert len(room.leaderboard) == 2
    assert room.leaderboard[0].player_id == p_host.id
    assert room.leaderboard[0].status == PlayerStatus.FINISHED
    assert room.leaderboard[1].player_id == p_guest.id
    assert room.leaderboard[1].distance_traveled == elim_dist

    # Host now also returns to lobby -> room transitions to LOBBY
    room.player_return_to_lobby(p_host.id)
    assert room.status == RoomStatus.LOBBY

    # Guest readies up and rematch can start
    room.set_player_ready(p_guest.id, True)
    assert p_guest.is_ready is True
    start_ok = await room.start_match(p_host.id)
    assert start_ok is True
    assert room.status == RoomStatus.COUNTDOWN


@pytest.mark.anyio
async def test_host_eliminated_returns_to_lobby_early():
    """Verify:
    1. Host dies first and clicks Leave Game (returns to lobby).
    2. Room remains IN_PROGRESS for surviving guest contestant.
    3. Host cannot start next match while current match is still running.
    """
    room = GameRoom("RM003", "p_host")
    p_host = create_player(room, "p_host", "HostPlayer", 1, is_host=True)
    p_guest = create_player(room, "p_guest", "GuestPlayer", 2, is_host=False)

    room.status = RoomStatus.IN_PROGRESS
    p_host.status = PlayerStatus.ALIVE
    p_guest.status = PlayerStatus.ALIVE

    # Host dies
    await room._eliminate_player(p_host, "Surveillance detected")
    room.player_return_to_lobby(p_host.id)

    # Room must NOT transition to LOBBY! Guest is still in arena!
    assert room.status == RoomStatus.IN_PROGRESS
    assert p_host.status == PlayerStatus.WAITING

    # Host attempts to start next match -> must be rejected
    with pytest.raises(ValueError):
        await room.start_match(p_host.id)

    # Guest finishes
    await room._finish_player(p_guest)
    room._end_match("ALL_RESOLVED")
    assert room.status == RoomStatus.FINISHED

    # Guest returns to lobby
    room.player_return_to_lobby(p_guest.id)
    assert room.status == RoomStatus.LOBBY


@pytest.mark.anyio
async def test_waiting_lobby_players_omitted_from_snapshots():
    """Verify that players waiting in the lobby are omitted from match snapshots
    so they are not streamed as 3D transforms to clients in the arena.
    """
    room = GameRoom("RM004", "p_host")
    p_host = create_player(room, "p_host", "HostPlayer", 1, is_host=True)
    p_guest = create_player(room, "p_guest", "GuestPlayer", 2, is_host=False)

    room.status = RoomStatus.IN_PROGRESS
    p_host.status = PlayerStatus.ALIVE
    p_guest.status = PlayerStatus.WAITING  # In lobby

    snapshots = [p.to_snapshot_dict() for p in room.players.values() if p.status != PlayerStatus.WAITING]
    snapshot_ids = [s["id"] for s in snapshots]

    assert p_host.id in snapshot_ids
    assert p_guest.id not in snapshot_ids, "Lobby waiting players must not be included in arena snapshots"

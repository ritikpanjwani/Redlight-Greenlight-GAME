"""
PHASE 2 MASTER TEST SUITE: Multiplayer Lobby & Room Management
Validates:
1. Instant Leave Lobby & Safe Server Cleanup (no ghosts, clean player departure).
2. Host Ready button removal & Authoritative Start Game validation.
3. Simplified Ready / Not Ready toggle for non-hosts & rematch reset.
4. Public Room Discovery (filtering, cache-control headers, public/private toggling).
"""

import asyncio
import pytest
from httpx import AsyncClient, ASGITransport
from server.app.main import app
from server.app.game.room import GameRoom, RoomPlayer, RoomStatus
from server.app.game.manager import RoomManager
from server.app.schemas.protocol import PlayerStatus, WebSocketAction


class MockWebSocket:
    def __init__(self):
        self.sent_messages = []

    async def send_text(self, text: str):
        self.sent_messages.append(text)


def make_player(room: GameRoom, player_id: str, name: str, number: int, is_host: bool = False) -> RoomPlayer:
    ws = MockWebSocket()
    p = RoomPlayer(player_id=player_id, name=name, number=number, websocket=ws, is_host=is_host)
    room.players[player_id] = p
    return p


# =========================================================================
# 1. FAST LEAVE LOBBY & SERVER CLEANUP
# =========================================================================

@pytest.mark.anyio
async def test_fast_leave_lobby_removes_player_immediately():
    mgr = RoomManager()
    ws_host = MockWebSocket()
    ws_guest = MockWebSocket()

    room, host = await mgr.create_room("HostUser", ws_host, max_players=8, is_public=True)
    room, guest = await mgr.join_room(room.room_code, "GuestUser", ws_guest)

    assert room.player_count == 2
    assert guest.id in room.players

    # Guest leaves lobby
    await mgr.leave_player(guest.id)

    assert guest.id not in room.players
    assert guest.id not in mgr.player_to_room
    assert room.player_count == 1
    assert len(ws_host.sent_messages) > 0  # Host received PLAYER_LEFT broadcast

    # Host leaves -> empty room deleted immediately
    await mgr.leave_player(host.id)
    assert room.room_code not in mgr.rooms
    assert host.id not in mgr.player_to_room


# =========================================================================
# 2. REMOVE READY BUTTON FOR HOST & AUTHORITATIVE START MATCH
# =========================================================================

@pytest.mark.anyio
async def test_host_is_inherently_ready_and_cannot_be_unready():
    room = GameRoom("P2HOST", "p_host")
    host = make_player(room, "p_host", "HostUser", 456, is_host=True)

    # Host is inherently ready on creation
    assert host.is_ready is True

    # Host ready toggle attempts must never unready the host
    room.set_player_ready("p_host", False)
    assert host.is_ready is True


@pytest.mark.anyio
async def test_start_match_requires_two_players():
    room = GameRoom("SOLO01", "p_host")
    make_player(room, "p_host", "HostUser", 456, is_host=True)

    # Cannot start with only 1 player
    with pytest.raises(ValueError, match="At least 2 players are required"):
        await room.start_match("p_host")


@pytest.mark.anyio
async def test_start_match_validates_only_non_host_participants():
    room = GameRoom("P2VAL1", "p_host")
    make_player(room, "p_host", "HostUser", 456, is_host=True)
    guest = make_player(room, "p_guest", "GuestUser", 218, is_host=False)

    # 1. Guest is Not Ready -> Host cannot start match
    assert guest.is_ready is False
    with pytest.raises(ValueError, match="Waiting on: GuestUser"):
        await room.start_match("p_host")

    # 2. Guest sets Ready -> Host can immediately start match
    room.set_player_ready("p_guest", True)
    assert guest.is_ready is True
    started = await room.start_match("p_host")
    assert started is True
    assert room.status == RoomStatus.COUNTDOWN

    room.cleanup()


# =========================================================================
# 3. SIMPLIFY READY / NOT READY & REMATCH / HOST TRANSFER
# =========================================================================

@pytest.mark.anyio
async def test_non_host_defaults_to_not_ready_and_toggles():
    room = GameRoom("TOGGLE", "p_host")
    make_player(room, "p_host", "HostUser", 1, is_host=True)
    guest = make_player(room, "p_guest", "GuestUser", 2, is_host=False)

    assert guest.is_ready is False

    room.set_player_ready("p_guest", True)
    assert guest.is_ready is True

    room.set_player_ready("p_guest", False)
    assert guest.is_ready is False


@pytest.mark.anyio
async def test_host_transfer_marks_new_host_ready():
    room = GameRoom("TRANS1", "p_host")
    host = make_player(room, "p_host", "OriginalHost", 1, is_host=True)
    guest = make_player(room, "p_guest", "FutureHost", 2, is_host=False)

    assert guest.is_ready is False

    # Original host leaves
    new_host_id = room.remove_player("p_host")

    assert new_host_id == "p_guest"
    assert room.host_id == "p_guest"
    assert guest.is_host is True
    assert guest.is_ready is True  # Transferred host is now inherently ready


@pytest.mark.anyio
async def test_rematch_resets_non_hosts_to_not_ready_and_preserves_host_ready():
    room = GameRoom("REMT02", "p_host")
    host = make_player(room, "p_host", "Host", 1, is_host=True)
    guest1 = make_player(room, "p_g1", "Guest1", 2, is_host=False)
    guest2 = make_player(room, "p_g2", "Guest2", 3, is_host=False)

    room.set_player_ready("p_g1", True)
    room.set_player_ready("p_g2", True)
    await room.start_match("p_host")

    # Match finishes and returns to lobby
    room.status = RoomStatus.FINISHED
    room.reset_to_lobby("p_host")

    assert room.status == RoomStatus.LOBBY
    assert host.is_ready is True
    assert guest1.is_ready is False  # Must reset to Not Ready for next match
    assert guest2.is_ready is False


# =========================================================================
# 4. PUBLIC ROOM DISCOVERY & CACHE-CONTROL HEADERS
# =========================================================================

@pytest.mark.anyio
async def test_public_room_discovery_and_private_isolation():
    mgr = RoomManager()
    ws = MockWebSocket()

    # Public room
    room_pub, _ = await mgr.create_room("PublicHost", ws, max_players=12, is_public=True)
    # Private room
    room_priv, _ = await mgr.create_room("PrivateHost", ws, max_players=12, is_public=False)

    summary = mgr.get_active_rooms_summary()
    codes = [r["room_code"] for r in summary]

    assert room_pub.room_code in codes
    assert room_priv.room_code not in codes

    # Host toggles public room to private
    room_pub.set_room_visibility(room_pub.host_id, False)
    summary_after = mgr.get_active_rooms_summary()
    codes_after = [r["room_code"] for r in summary_after]
    assert room_pub.room_code not in codes_after

    # Host toggles back to public
    room_pub.set_room_visibility(room_pub.host_id, True)
    summary_repub = mgr.get_active_rooms_summary()
    codes_repub = [r["room_code"] for r in summary_repub]
    assert room_pub.room_code in codes_repub


@pytest.mark.anyio
async def test_get_rooms_api_sets_no_cache_headers():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        res = await client.get("/api/rooms")
        assert res.status_code == 200
        assert "no-cache" in res.headers.get("cache-control", "").lower()
        assert "no-store" in res.headers.get("cache-control", "").lower()

import asyncio
import logging
import random
import string
import uuid
from typing import Dict, Optional, Tuple, List
from fastapi import WebSocket

from server.app.game.room import GameRoom, RoomPlayer
from server.app.schemas.protocol import WebSocketAction
from server.app.schemas.room import validate_player_name

logger = logging.getLogger("last_step.manager")


class RoomManager:
    def __init__(self):
        self.rooms: Dict[str, GameRoom] = {}
        self.player_to_room: Dict[str, str] = {}
        self.ws_to_player: Dict[WebSocket, str] = {}
        self._lock = asyncio.Lock()

    def generate_room_code(self) -> str:
        """Generates a memorable 6-character uppercase alphanumeric room code."""
        chars = string.ascii_uppercase + string.digits
        # Avoid ambiguous characters like 0, O, 1, I
        safe_chars = [c for c in chars if c not in ("0", "O", "1", "I")]
        for _ in range(100):
            code = "".join(random.choices(safe_chars, k=6))
            if code not in self.rooms:
                return code
        return f"ROOM{random.randint(10, 99)}"

    def on_room_abandoned(self, room_code: str):
        """Callback invoked when all contestants abandon an active room."""
        asyncio.create_task(self.delete_room(room_code))

    async def create_room(
        self, player_name: str, websocket: WebSocket, max_players: int = 12, is_public: bool = False
    ) -> Tuple[GameRoom, RoomPlayer]:
        # Validate player name strictly (SEC-002)
        valid_name = validate_player_name(player_name)
        async with self._lock:
            room_code = self.generate_room_code()
            player_id = f"p_{uuid.uuid4().hex[:8]}"

            room = GameRoom(room_code=room_code, host_id=player_id, max_players=max_players, is_public=is_public)
            room.on_room_empty = self.on_room_abandoned
            player = room.add_player(player_id=player_id, name=valid_name, websocket=websocket)

            self.rooms[room_code] = room
            self.player_to_room[player_id] = room_code
            self.ws_to_player[websocket] = player_id

            logger.info(f"Room {room_code} created by {valid_name} ({player_id})")
            return room, player

    async def join_room(
        self, room_code: str, player_name: str, websocket: WebSocket
    ) -> Tuple[GameRoom, RoomPlayer]:
        # Validate player name strictly (SEC-002)
        valid_name = validate_player_name(player_name)
        async with self._lock:
            code = room_code.strip().upper()
            room = self.rooms.get(code)
            if not room:
                raise ValueError(f"Room '{code}' does not exist or has expired")
            if room.is_full:
                raise ValueError(f"Room '{code}' is full (maximum {room.max_players} players)")
            status_val = room.status.value if hasattr(room.status, "value") else str(room.status)
            if status_val != "lobby":
                raise ValueError(f"Match is already in progress in room '{code}'")

            # Clean up any stale or disconnected player with same websocket or matching name (PREVENT DUPLICATE AVATARS)
            stale_pids = [
                pid for pid, p in list(room.players.items())
                if (not p.is_connected) or (p.name.lower() == valid_name.lower() and not p.is_connected)
            ]
            for stale_id in stale_pids:
                logger.info(f"Removing stale disconnected player {stale_id} before new player rejoining")
                room.remove_player(stale_id)
                self.player_to_room.pop(stale_id, None)

            player_id = f"p_{uuid.uuid4().hex[:8]}"
            player = room.add_player(player_id=player_id, name=valid_name, websocket=websocket)

            self.player_to_room[player_id] = code
            self.ws_to_player[websocket] = player_id

            logger.info(f"Player {valid_name} ({player_id}) joined room {code}")
            return room, player

    async def _leave_player_unlocked(self, player_id: str) -> Optional[GameRoom]:
        room_code = self.player_to_room.pop(player_id, None)
        if not room_code or room_code not in self.rooms:
            return None

        room = self.rooms[room_code]
        new_host_id = room.remove_player(player_id)

        # Cleanup reverse mapping for player's ws
        for ws, pid in list(self.ws_to_player.items()):
            if pid == player_id:
                self.ws_to_player.pop(ws, None)

        if room.player_count == 0:
            logger.info(f"Room {room_code} is now empty. Deleting (NET-001).")
            room.cleanup()
            self.rooms.pop(room_code, None)
            return None

        # Broadcast player departure to remaining players
        await room.broadcast({
            "type": WebSocketAction.PLAYER_LEFT,
            "payload": {
                "player_id": player_id,
                "new_host_id": new_host_id,
                "room_state": room.get_room_state_update().model_dump(),
            },
        })
        return room

    async def leave_player(self, player_id: str) -> Optional[GameRoom]:
        async with self._lock:
            return await self._leave_player_unlocked(player_id)

    async def delete_room(self, room_code: str):
        """Idempotently and safely destroys a room and cancels background tasks (NET-001/NET-002)."""
        async with self._lock:
            code = room_code.strip().upper()
            room = self.rooms.pop(code, None)
            if room:
                logger.info(f"Deleting room {code} and executing async task cleanup.")
                await room.async_cleanup()
                to_remove = [pid for pid, rcode in self.player_to_room.items() if rcode == code]
                for pid in to_remove:
                    self.player_to_room.pop(pid, None)
                for ws, pid in list(self.ws_to_player.items()):
                    if pid in to_remove:
                        self.ws_to_player.pop(ws, None)

    async def prune_abandoned_rooms(self) -> int:
        """Prunes empty or abandoned rooms where all players disconnected (NET-001)."""
        async with self._lock:
            pruned = 0
            for code, room in list(self.rooms.items()):
                status_val = room.status.value if hasattr(room.status, "value") else str(room.status)
                all_disconnected = len(room.players) > 0 and all(not p.is_connected for p in room.players.values())
                if room.player_count == 0 or not room.is_active or (status_val in ("finished", "lobby") and all_disconnected):
                    room = self.rooms.pop(code, None)
                    if room:
                        room.cleanup()
                        to_remove = [pid for pid, rcode in self.player_to_room.items() if rcode == code]
                        for pid in to_remove:
                            self.player_to_room.pop(pid, None)
                        for ws, pid in list(self.ws_to_player.items()):
                            if pid in to_remove:
                                self.ws_to_player.pop(ws, None)
                        pruned += 1
            return pruned

    async def handle_disconnect(self, websocket: WebSocket):
        async with self._lock:
            player_id = self.ws_to_player.pop(websocket, None)
            if not player_id:
                return

            room_code = self.player_to_room.get(player_id)
            if not room_code or room_code not in self.rooms:
                return

            room = self.rooms[room_code]
            player = room.players.get(player_id)
            if player and player.websocket != websocket:
                # Player has already reconnected with a newer socket; ignore stale disconnect event
                return

            status_val = room.status.value if hasattr(room.status, "value") else str(room.status)
            from server.app.schemas.protocol import PlayerStatus
            if status_val == "in_progress" and player and player.status == PlayerStatus.ALIVE:
                # Match in progress: allow 20-second grace period for ALIVE player reconnection
                room.mark_player_disconnected(player_id)
                await room.broadcast({
                    "type": WebSocketAction.ROOM_STATE_UPDATE,
                    "payload": room.get_room_state_update().model_dump(),
                })
            else:
                # Eliminated, ghost, finished, or lobby/countdown: clean up player immediately
                await self._leave_player_unlocked(player_id)

    async def reconnect_player(
        self, room_code: str, player_id: str, websocket: WebSocket
    ) -> Tuple[GameRoom, RoomPlayer]:
        async with self._lock:
            code = room_code.strip().upper()
            room = self.rooms.get(code)
            if not room:
                raise ValueError(f"Room '{code}' does not exist or has expired")

            player = room.reconnect_player(player_id, websocket)
            if not player:
                raise ValueError(f"Contestant ID '{player_id}' is not in room '{code}'")

            self.ws_to_player[websocket] = player_id
            self.player_to_room[player_id] = code

            # Broadcast reconnection to other contestants
            await room.broadcast({
                "type": WebSocketAction.ROOM_STATE_UPDATE,
                "payload": room.get_room_state_update().model_dump(),
            })

            return room, player

    def get_room(self, room_code: str) -> Optional[GameRoom]:
        return self.rooms.get(room_code.strip().upper())

    def get_room_by_player_id(self, player_id: str) -> Optional[GameRoom]:
        code = self.player_to_room.get(player_id)
        return self.rooms.get(code) if code else None

    def get_player_id_by_ws(self, websocket: WebSocket) -> Optional[str]:
        return self.ws_to_player.get(websocket)

    def get_active_rooms_summary(self) -> List[Dict]:
        return [
            {
                "room_code": r.room_code,
                "host_name": r.players[r.host_id].name if r.host_id in r.players else "Unknown",
                "player_count": r.player_count,
                "max_players": r.max_players,
                "status": r.status.value if hasattr(r.status, "value") else str(r.status),
                "is_public": r.is_public,
            }
            for r in self.rooms.values()
            if r.is_public
            and (r.status.value if hasattr(r.status, "value") else str(r.status)) == "lobby"
            and r.player_count > 0
            and r.is_active
        ]


# Singleton instance
room_manager = RoomManager()

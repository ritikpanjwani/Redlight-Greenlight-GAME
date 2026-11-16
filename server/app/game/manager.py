import asyncio
import logging
import random
import string
import uuid
from typing import Dict, Optional, Tuple, List
from fastapi import WebSocket

from server.app.game.room import GameRoom, RoomPlayer
from server.app.schemas.protocol import WebSocketAction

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

    async def create_room(
        self, player_name: str, websocket: WebSocket, max_players: int = 12
    ) -> Tuple[GameRoom, RoomPlayer]:
        async with self._lock:
            room_code = self.generate_room_code()
            player_id = f"p_{uuid.uuid4().hex[:8]}"

            room = GameRoom(room_code=room_code, host_id=player_id, max_players=max_players)
            player = room.add_player(player_id=player_id, name=player_name, websocket=websocket)

            self.rooms[room_code] = room
            self.player_to_room[player_id] = room_code
            self.ws_to_player[websocket] = player_id

            logger.info(f"Room {room_code} created by {player_name} ({player_id})")
            return room, player

    async def join_room(
        self, room_code: str, player_name: str, websocket: WebSocket
    ) -> Tuple[GameRoom, RoomPlayer]:
        async with self._lock:
            code = room_code.strip().upper()
            room = self.rooms.get(code)
            if not room:
                raise ValueError(f"Room '{code}' does not exist or has expired")
            if room.is_full:
                raise ValueError(f"Room '{code}' is full (maximum {room.max_players} players)")
            if room.status != "lobby":
                raise ValueError(f"Match is already in progress in room '{code}'")

            player_id = f"p_{uuid.uuid4().hex[:8]}"
            player = room.add_player(player_id=player_id, name=player_name, websocket=websocket)

            self.player_to_room[player_id] = code
            self.ws_to_player[websocket] = player_id

            logger.info(f"Player {player_name} ({player_id}) joined room {code}")
            return room, player

    async def leave_player(self, player_id: str) -> Optional[GameRoom]:
        async with self._lock:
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
                logger.info(f"Room {room_code} is now empty. Deleting.")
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

    async def handle_disconnect(self, websocket: WebSocket):
        player_id = self.ws_to_player.pop(websocket, None)
        if not player_id:
            return

        room_code = self.player_to_room.get(player_id)
        if not room_code or room_code not in self.rooms:
            return

        room = self.rooms[room_code]
        if room.status == "in_progress":
            # Match in progress: allow 20-second grace period for player reconnection
            room.mark_player_disconnected(player_id)
            await room.broadcast({
                "type": WebSocketAction.ROOM_STATE_UPDATE,
                "payload": room.get_room_state_update().model_dump(),
            })
        else:
            # Lobby or ended: clean up player immediately
            await self.leave_player(player_id)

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
                "status": r.status.value,
            }
            for r in self.rooms.values()
            if r.status == "lobby"
        ]


# Singleton instance
room_manager = RoomManager()

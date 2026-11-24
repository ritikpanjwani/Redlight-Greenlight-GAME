import asyncio
import json
import logging
import math
import random
import time
import uuid
from typing import Dict, Optional, List, Tuple, Any, Callable
from fastapi import WebSocket

from server.app.schemas.protocol import (
    WebSocketAction,
    PlayerStatus,
    RoomStatus,
    PlayerSummary,
    RoomStateUpdate,
    PlayerTransformPayload,
    PlayerSnapshotItem,
    MatchPhaseChangePayload,
    PlayerEliminatedPayload,
    GhostModeActivatedPayload,
    PlayerFinishedPayload,
    MatchEndedPayload,
    LeaderboardEntry,
)
from server.app.config import settings
from server.app.game.cover import (
    evaluate_player_visibility,
    VisibilityState,
    STATIC_OBSTACLES,
    intersect_segment_aabb,
)

logger = logging.getLogger("last_step.room")

# Game Arena & Timing Constants (Matching gameConfig.ts: 190m track, 68m breadth)
START_Z = 36.0
FINISH_LINE_Z = -154.0
ARENA_MIN_X = -31.5
ARENA_MAX_X = 31.5
ARENA_MIN_Z = -166.5
ARENA_MAX_Z = 41.5
DOLL_Z = -164.0

def compute_spawn_x(number: int) -> float:
    """Calculates non-congested starting X position spread evenly across the 68m arena (up to 16 players)."""
    if number <= 0:
        return 0.0
    return round(((number - 1) % 16 - 7.5) * 3.6, 2)

MATCH_DURATION_SECONDS = 180.0  # Exactly 3 minutes (180 seconds)
PRE_GAME_COUNTDOWN_SECONDS = 3
DOLL_TURN_DURATION_SECONDS = 0.30  # Fast mechanical 180° turn towards contestants: 0.30s (300ms)
DOLL_TURN_AWAY_DURATION_SECONDS = 0.40  # Turn away towards tree: 0.40s (400ms)
POST_TURN_GRACE_PERIOD_SECONDS = 0.15  # 150ms settling grace period starting when scanning begins

# Surveillance watching window strictly between 2.5 and 3.0 seconds (target average: 2.75s)
DOLL_WATCHING_MIN_SECONDS = 2.5
DOLL_WATCHING_MAX_SECONDS = 3.0

GREEN_LIGHT_MIN_SECONDS = 3.43  # Single chant playback at 1.75x (2.08 + 2.36/1.75 = 3.43s)
GREEN_LIGHT_MAX_SECONDS = 5.23  # Single chant playback at 0.75x (2.08 + 2.36/0.75 = 5.23s)
RED_LIGHT_MIN_SECONDS = 3.20   # 0.30s turn + 2.5s watching + 0.40s turn away
RED_LIGHT_MAX_SECONDS = 3.70   # 0.30s turn + 3.0s watching + 0.40s turn away

# Speed limit & movement anti-cheat thresholds (PHYS-001)
# Walk speed is 4.4 m/s; sprint is 7.2 m/s.
MAX_SPRINT_SPEED = 10.8  # m/s (allows up to 7.2 m/s sprint + ample margin for packet jitter & integration stress tests)
WALK_SPEED = 4.4  # m/s
EXHAUSTED_SPEED = 4.4  # m/s (cap when server-side stamina is depleted)
MAX_BURST_CREDIT = 1.6  # meters (~150ms buffer to absorb network jitter/bursts without rubberbanding)
MAX_TELEPORT_DISTANCE = 8.0  # meters in single update; any displacement > 8m is rejected outright
STAMINA_DRAIN_PER_SEC = 24.0
STAMINA_RECOVER_PER_SEC = 16.0
MAX_ALLOWED_SPEED = MAX_SPRINT_SPEED  # Backward-compatible alias
ELIMINATION_SPEED_THRESHOLD = 0.35
ELIMINATION_DISPLACEMENT_THRESHOLD = 0.15

SURVIVOR_NUMBERS = [456, 218, 67, 1, 199, 101, 212, 240, 69, 70, 322, 96]
TEMPO_PRESETS = [0.75, 1.0, 1.25, 1.50, 1.75]


class RoomPlayer:
    def __init__(self, player_id: str, name: str, number: int, websocket: WebSocket, is_host: bool = False):
        self.id = player_id
        self.name = name
        self.number = number
        self.websocket = websocket
        self.is_host = is_host
        self.reconnect_token = uuid.uuid4().hex
        # Host is inherently ready; non-host players default to Not Ready (PHASE-2)
        self.is_ready = True if is_host else False
        self.is_connected = True
        self.disconnected_at: Optional[float] = None
        self.last_sequence = 0
        self.last_transform_server_time = 0.0
        self.status = PlayerStatus.WAITING

        # Transform (start line, facing downfield towards -Z)
        # Stagger spawn X based on number across the 68m width
        offset_x = compute_spawn_x(number)
        self.position = [offset_x, 0.0, START_Z]
        self.rotation = math.pi
        self.speed = 0.0
        self.is_moving = False
        self.is_running = False
        self.is_jumping = False
        self.is_grounded = True

        # Anti-cheat & surveillance tracking (PHYS-001)
        self.last_update_server_time = time.time()
        self.red_armed_position = [offset_x, 0.0, START_Z]
        self.burst_credit = MAX_BURST_CREDIT
        self.server_stamina = 100.0

        # Results & Ghost Mode
        self.finish_rank: Optional[int] = None
        self.finish_time: Optional[float] = None
        self.elimination_reason: Optional[str] = None
        self.is_ghost: bool = False
        self.elimination_position: Optional[List[float]] = None
        self.elimination_distance: Optional[float] = None
        self.last_elimination_distance: Optional[float] = None
        self.last_elimination_reason: Optional[str] = None

        # Freeze Ability Status (4.0s duration, 15.0s cooldown)
        self.is_frozen: bool = False
        self.frozen_until: float = 0.0
        self.frozen_position: Optional[List[float]] = None
        self.freeze_cooldown_until: float = 0.0

    def reset_for_match(self):
        self.status = PlayerStatus.ALIVE
        self.is_ghost = False
        self.elimination_position = None
        self.elimination_distance = None
        self.is_frozen = False
        self.frozen_until = 0.0
        self.frozen_position = None
        self.freeze_cooldown_until = 0.0
        self.last_sequence = 0
        self.last_transform_server_time = 0.0
        offset_x = compute_spawn_x(self.number)
        self.position = [offset_x, 0.0, START_Z]
        self.rotation = math.pi
        self.speed = 0.0
        self.is_moving = False
        self.is_running = False
        self.is_jumping = False
        self.is_grounded = True
        self.last_update_server_time = time.time()
        self.red_armed_position = [offset_x, 0.0, START_Z]
        self.burst_credit = MAX_BURST_CREDIT
        self.server_stamina = 100.0
        self.finish_rank = None
        self.finish_time = None
        self.elimination_reason = None
        self.last_elimination_distance = None
        self.last_elimination_reason = None

    def reset_for_lobby(self):
        self.status = PlayerStatus.WAITING
        self.is_ghost = False
        self.elimination_position = None
        self.elimination_distance = None
        # Host remains inherently ready; non-host players default to Not Ready for rematch (PHASE-2)
        self.is_ready = True if self.is_host else False
        self.is_frozen = False
        self.frozen_until = 0.0
        self.frozen_position = None
        self.freeze_cooldown_until = 0.0
        self.last_sequence = 0
        self.last_transform_server_time = 0.0
        offset_x = compute_spawn_x(self.number)
        self.position = [offset_x, 0.0, START_Z]
        self.rotation = math.pi
        self.speed = 0.0
        self.is_moving = False
        self.is_running = False
        self.is_jumping = False
        self.burst_credit = MAX_BURST_CREDIT
        self.server_stamina = 100.0
        self.finish_rank = None
        self.finish_time = None
        self.elimination_reason = None

    def to_summary(self) -> PlayerSummary:
        return PlayerSummary(
            id=self.id,
            name=self.name,
            number=self.number,
            is_host=self.is_host,
            is_ready=self.is_ready,
            is_connected=self.is_connected,
            status=PlayerStatus.GHOST if self.is_ghost else self.status,
            is_frozen=self.is_frozen,
            finish_rank=self.finish_rank,
            finish_time=self.finish_time,
            elimination_reason=self.elimination_reason,
        )

    def to_snapshot(self) -> PlayerSnapshotItem:
        return PlayerSnapshotItem(
            id=self.id,
            name=self.name,
            number=self.number,
            position=(self.position[0], self.position[1], self.position[2]),
            rotation=self.rotation,
            speed=self.speed,
            is_moving=self.is_moving,
            is_running=self.is_running,
            is_jumping=self.is_jumping,
            is_connected=self.is_connected,
            status=PlayerStatus.GHOST if self.is_ghost else self.status,
            is_frozen=self.is_frozen,
            finish_rank=self.finish_rank,
        )

    def to_snapshot_dict(self) -> Dict[str, Any]:
        """High-performance direct dict serialization with rounded precision for low-bandwidth 20Hz snapshots."""
        return {
            "id": self.id,
            "name": self.name,
            "number": self.number,
            "position": (round(self.position[0], 2), round(self.position[1], 2), round(self.position[2], 2)),
            "rotation": round(self.rotation, 3),
            "speed": round(self.speed, 2),
            "is_moving": self.is_moving,
            "is_running": self.is_running,
            "is_jumping": self.is_jumping,
            "is_connected": self.is_connected,
            "status": (PlayerStatus.GHOST if self.is_ghost else self.status).value,
            "is_frozen": self.is_frozen,
            "finish_rank": self.finish_rank,
        }


class GameRoom:
    def __init__(self, room_code: str, host_id: str, max_players: int = 12, is_public: bool = False):
        self.room_code = room_code
        self.host_id = host_id
        self.max_players = min(12, max(2, max_players))
        self.is_public = is_public
        self.players: Dict[str, RoomPlayer] = {}
        self.status = RoomStatus.LOBBY
        self.game_phase = "WAITING"

        # Match loop variables
        self.match_time_remaining = MATCH_DURATION_SECONDS
        self.countdown_seconds = PRE_GAME_COUNTDOWN_SECONDS
        self.phase_ends_at = 0.0
        self.phrase_index = 1
        self.playback_rate = 1.0
        self.red_light_turn_start = 0.0
        self.scanning_start_time = 0.0
        self.detection_armed_time = 0.0
        self.surveillance_end_time = 0.0
        self.watching_duration = 2.75
        self.detection_armed = False
        self.match_generation = 0

        # Freeze Ability Management (Replacing Grab & Throw)
        self.freeze_tasks: Dict[str, asyncio.Task] = {}
        # Delayed Ghost Mode Activation Tasks
        self.ghost_tasks: Dict[str, asyncio.Task] = {}

        self.finished_count = 0
        self.leaderboard: Optional[List[LeaderboardEntry]] = None
        self.game_loop_task: Optional[asyncio.Task] = None
        self.is_active = True
        self.is_closing = False
        self._background_tasks: set[asyncio.Task] = set()
        self.on_room_empty: Optional[Callable[[str], Any]] = None
        self._lock = asyncio.Lock()

    def track_task(self, task: asyncio.Task) -> asyncio.Task:
        """Tracks a background task for safe cancellation during room cleanup (NET-002)."""
        self._background_tasks.add(task)
        task.add_done_callback(self._background_tasks.discard)
        return task

    def schedule_task(self, coro) -> Optional[asyncio.Task]:
        """Schedules and tracks a room-owned background coroutine safely (NET-002)."""
        if not self.is_active or self.is_closing:
            if asyncio.iscoroutine(coro):
                coro.close()
            return None
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            if asyncio.iscoroutine(coro):
                coro.close()
            return None
        task = loop.create_task(coro)
        return self.track_task(task)

    @property
    def player_count(self) -> int:
        return len(self.players)

    @property
    def is_full(self) -> bool:
        return len(self.players) >= self.max_players

    @property
    def alive_count(self) -> int:
        return sum(1 for p in self.players.values() if p.status == PlayerStatus.ALIVE and not p.is_ghost)

    @property
    def eliminated_count(self) -> int:
        return sum(1 for p in self.players.values() if p.status == PlayerStatus.ELIMINATED or p.is_ghost)

    def get_next_available_number(self) -> int:
        used_numbers = {p.number for p in self.players.values()}
        for num in SURVIVOR_NUMBERS:
            if num not in used_numbers:
                return num
        return len(self.players) + 1

    def add_player(self, player_id: str, name: str, websocket: WebSocket) -> RoomPlayer:
        if self.is_full:
            raise ValueError("Room Full.")
        if self.status != RoomStatus.LOBBY:
            raise ValueError("Match in Progress.")

        is_host = (player_id == self.host_id) or (len(self.players) == 0)
        if is_host:
            self.host_id = player_id

        number = self.get_next_available_number()
        player = RoomPlayer(player_id, name, number, websocket, is_host)
        self.players[player_id] = player
        return player

    def remove_player(self, player_id: str) -> Optional[str]:
        """Removes player and handles host migration if necessary. Returns new host_id or None."""
        if player_id not in self.players:
            return None

        # Clean up any active freeze or ghost task involving this player
        if player_id in self.freeze_tasks:
            t = self.freeze_tasks.pop(player_id)
            if not t.done():
                t.cancel()
        if player_id in self.ghost_tasks:
            t = self.ghost_tasks.pop(player_id)
            if not t.done():
                t.cancel()

        leaving_player = self.players.pop(player_id)
        leaving_player.reconnect_token = None
        new_host_id: Optional[str] = None

        if leaving_player.is_host and self.players:
            # Transfer host to the next remaining player (marked ready by default)
            first_remaining = next(iter(self.players.values()))
            first_remaining.is_host = True
            first_remaining.is_ready = True
            self.host_id = first_remaining.id
            new_host_id = first_remaining.id

        # If in progress and player left, check if match is resolved
        if self.status == RoomStatus.IN_PROGRESS:
            self._check_match_completion()

        return new_host_id

    def mark_player_disconnected(self, player_id: str):
        """Marks player temporarily disconnected while preserving match status."""
        player = self.players.get(player_id)
        if player:
            player.is_connected = False
            player.disconnected_at = time.time()
            if player_id in self.freeze_tasks:
                t = self.freeze_tasks.pop(player_id)
                if not t.done():
                    t.cancel()
            logger.info(f"[Room {self.room_code}] Player {player.name} ({player.id}) disconnected (status={player.status.value})")

    def reconnect_player(self, player_id: str, new_websocket: WebSocket, reconnect_token: Optional[str] = None) -> Optional[RoomPlayer]:
        """Rebinds reconnected player's websocket while preserving their exact match status and freeze duration."""
        player = self.players.get(player_id)
        if not player:
            return None
        if player.reconnect_token:
            if not reconnect_token or player.reconnect_token != reconnect_token:
                logger.warning(f"[Room {self.room_code}] Reconnect token mismatch for player {player_id}")
                raise ValueError("Invalid reconnection token.")

        # Rotate token upon successful reconnection to prevent replay attacks
        player.reconnect_token = uuid.uuid4().hex

        player.websocket = new_websocket
        player.is_connected = True
        player.disconnected_at = None
        player.last_update_server_time = time.time()
        player.last_transform_server_time = time.time()
        player.burst_credit = MAX_BURST_CREDIT

        # Restore freeze state & reschedule unfreeze task if player reconnected while frozen
        now = time.time()
        if player.is_frozen:
            if player.frozen_until > now:
                rem_freeze = player.frozen_until - now
                async def delayed_unfreeze():
                    await asyncio.sleep(rem_freeze)
                    if player.is_frozen and time.time() >= player.frozen_until - 0.05:
                        await self._unfreeze_player(player)

                t = self.schedule_task(delayed_unfreeze())
                if t:
                    self.freeze_tasks[player.id] = t
            else:
                player.is_frozen = False
                player.frozen_until = 0.0
                player.frozen_position = None

        logger.info(f"[Room {self.room_code}] Player {player.name} ({player.id}) reconnected (status={player.status.value})")
        return player

    async def broadcast(self, message: Dict[str, Any], exclude_id: Optional[str] = None):
        """Broadcasts a JSON message to all connected players in the room."""
        text = json.dumps(message)
        for pid, player in list(self.players.items()):
            if exclude_id and pid == exclude_id:
                continue
            if not player.is_connected:
                continue
            try:
                await player.websocket.send_text(text)
            except Exception as e:
                logger.debug(f"Failed to send to player {pid}: {e}")

    async def send_to_player(self, player_id: str, message: Dict[str, Any]):
        if player_id in self.players:
            try:
                await self.players[player_id].websocket.send_text(json.dumps(message))
            except Exception as e:
                logger.debug(f"Failed to send to player {player_id}: {e}")

    def get_room_state_update(self) -> RoomStateUpdate:
        now = time.time()
        scanning_active = (
            self.game_phase == "RED_LIGHT"
            and self.scanning_start_time > 0
            and now >= self.scanning_start_time
            and now < self.surveillance_end_time
        )
        phase_elapsed: Optional[float] = None
        if self.game_phase == "RED_LIGHT" and self.red_light_turn_start > 0:
            phase_elapsed = round(max(0.0, now - self.red_light_turn_start), 3)
        elif self.game_phase == "GREEN_LIGHT" and self.phase_ends_at > 0:
            singing_duration = 2.08 + (2.36 / max(0.1, self.playback_rate))
            phase_elapsed = round(max(0.0, now - (self.phase_ends_at - singing_duration)), 3)

        return RoomStateUpdate(
            room_code=self.room_code,
            host_id=self.host_id,
            status=self.status,
            players=[p.to_summary() for p in self.players.values()],
            max_players=self.max_players,
            is_public=self.is_public,
            match_time_remaining=round(self.match_time_remaining, 1),
            game_phase=self.game_phase,
            phase_elapsed_seconds=phase_elapsed,
            scanning_start_time=round(self.scanning_start_time, 3) if self.scanning_start_time else None,
            detection_armed_time=round(self.detection_armed_time, 3) if self.detection_armed_time else None,
            surveillance_end_time=round(self.surveillance_end_time, 3) if self.surveillance_end_time else None,
            detection_armed=self.detection_armed,
            scanning_active=scanning_active,
            match_generation=self.match_generation,
        )

    def set_room_visibility(self, initiating_player_id: str, is_public: bool):
        """Allows host to toggle room between Public and Private in the lobby."""
        if initiating_player_id != self.host_id:
            raise PermissionError("Only the room host can change room visibility")
        self.is_public = is_public
        logger.info(f"[Room {self.room_code}] Room visibility updated to {'PUBLIC' if is_public else 'PRIVATE'}")
        self.schedule_task(
            self.broadcast({
                "type": WebSocketAction.ROOM_STATE_UPDATE,
                "payload": self.get_room_state_update().model_dump(),
            })
        )

    def set_player_ready(self, player_id: str, is_ready: bool):
        """Sets contestant readiness state in the lobby (manual ready check).
        Host is inherently ready; only non-host participants toggle readiness (PHASE-2).
        """
        player = self.players.get(player_id)
        if not player:
            return
        if player.id == self.host_id:
            player.is_ready = True
        else:
            player.is_ready = is_ready
        logger.info(f"[Room {self.room_code}] Player {player.name} readiness set to {player.is_ready}")
        self.schedule_task(
            self.broadcast({
                "type": WebSocketAction.ROOM_STATE_UPDATE,
                "payload": self.get_room_state_update().model_dump(),
            })
        )

    def player_return_to_lobby(self, player_id: str):
        """Allows individual players to return to the room lobby after a match (RULE 2)."""
        player = self.players.get(player_id)
        if not player:
            return

        # Cancel any active ghost or freeze task for this player
        if player_id in self.ghost_tasks:
            t = self.ghost_tasks.pop(player_id)
            if not t.done():
                t.cancel()
        if player_id in self.freeze_tasks:
            t = self.freeze_tasks.pop(player_id)
            if not t.done():
                t.cancel()

        # Reset player state back to lobby waiting state
        player.reset_for_lobby()

        # If the match was finished, room status transitions to LOBBY
        # If the match is still IN_PROGRESS (e.g. eliminated contestant returned to lobby early),
        # the room and ongoing match continue uninterrupted for surviving contestants.
        if self.status == RoomStatus.FINISHED:
            self.status = RoomStatus.LOBBY
            self.game_phase = "WAITING"
            self.match_time_remaining = MATCH_DURATION_SECONDS
            self.finished_count = 0
            self.detection_armed = False
            # Only prune disconnected players whose 20s grace period has expired
            now = time.time()
            for pid, p in list(self.players.items()):
                if not p.is_connected and p.disconnected_at and (now - p.disconnected_at >= 20.0):
                    self.remove_player(pid)

        self.schedule_task(
            self.broadcast({
                "type": WebSocketAction.ROOM_STATE_UPDATE,
                "payload": self.get_room_state_update().model_dump(),
            })
        )

    async def start_match(self, initiating_player_id: str) -> bool:
        """Host initiates match start. Requires >= 2 players, ALL participants returned to lobby,
        and ALL non-host participants marked READY (RULE 2).
        """
        if initiating_player_id != self.host_id:
            raise PermissionError("Only the room host can start the match")

        # Only prune disconnected players whose 20s grace period has expired
        now = time.time()
        for pid, player in list(self.players.items()):
            if not player.is_connected and player.disconnected_at and (now - player.disconnected_at >= 20.0):
                self.remove_player(pid)

        connected_players = [p for p in self.players.values() if p.is_connected]
        if len(connected_players) < 2:
            raise ValueError(f"At least 2 players are required to start a trial (current: {len(connected_players)}/2)")

        # Verify all players have returned to the lobby (none left viewing results)
        not_in_lobby = [p.name for p in connected_players if p.status != PlayerStatus.WAITING]
        if not_in_lobby:
            raise ValueError(f"All contestants must return to the lobby before starting the next trial. Waiting on: {', '.join(not_in_lobby)}")

        not_ready = [p.name for p in connected_players if p.id != self.host_id and not p.is_ready]
        if not_ready:
            raise ValueError(f"All contestants must be Ready before trial starts. Waiting on: {', '.join(not_ready)}")
        if self.status != RoomStatus.LOBBY:
            raise ValueError("Match is already in progress or completed")

        self.match_generation += 1
        self.status = RoomStatus.COUNTDOWN
        self.game_phase = "COUNTDOWN"
        self.countdown_seconds = PRE_GAME_COUNTDOWN_SECONDS
        self.match_time_remaining = MATCH_DURATION_SECONDS
        self.finished_count = 0

        # Reset all player states and cancel pending background tasks from prior trials
        self.cleanup_all_freezes()
        for t in list(self.ghost_tasks.values()):
            if not t.done():
                t.cancel()
        self.ghost_tasks.clear()
        for player in self.players.values():
            player.reset_for_match()

        # Start room game loop
        if self.game_loop_task and not self.game_loop_task.done():
            self.game_loop_task.cancel()
        self.game_loop_task = self.schedule_task(self._room_game_loop())
        return True

    async def handle_player_transform(self, player_id: str, payload: PlayerTransformPayload):
        """Processes player transform update with server-side speed and boundary anti-cheat."""
        # Reject stale transform packets from previous match generation or match over
        if self.game_phase == "MATCH_OVER":
            return
        if payload.match_generation is not None and payload.match_generation != self.match_generation:
            return

        player = self.players.get(player_id)
        if not player:
            return

        now = time.time()

        # Sequence validation: drop out-of-order delayed packets
        if payload.sequence and payload.sequence < player.last_sequence:
            return
        player.last_sequence = payload.sequence

        # Rate-limiting: cap incoming transform processing at 40 Hz per player (dt >= 0.02s)
        if now - player.last_transform_server_time < 0.02:
            return
        player.last_transform_server_time = now

        dt = max(0.001, now - player.last_update_server_time)

        # Handle Ghost Mode spectator flight (spectator-only, zero gameplay impact)
        if player.is_ghost or player.status == PlayerStatus.GHOST:
            gx = min(ARENA_MAX_X, max(ARENA_MIN_X, payload.position[0]))
            gy = min(20.0, max(0.5, payload.position[1]))
            gz = min(ARENA_MAX_Z, max(ARENA_MIN_Z, payload.position[2]))
            player.position = [gx, gy, gz]
            player.rotation = payload.rotation
            player.speed = payload.speed
            player.is_moving = payload.is_moving
            player.is_running = payload.is_running
            player.is_jumping = False
            player.last_update_server_time = now
            return

        # Ignore transforms if player is waiting, eliminated, or finished
        if player.status != PlayerStatus.ALIVE:
            return

        # Freeze immobilization enforcement (Rule 6: target cannot move or sprint while frozen)
        if player.is_frozen:
            if now < player.frozen_until:
                if player.frozen_position is None:
                    player.frozen_position = list(player.position)
                player.position = list(player.frozen_position)
                player.speed = 0.0
                player.is_moving = False
                player.is_running = False
                player.last_update_server_time = now
                return
            else:
                await self._unfreeze_player(player)

        # Anti-cheat: Speed & Displacement validation (PHYS-001)
        prev_pos = player.position
        new_x, new_y, new_z = payload.position

        dx = new_x - prev_pos[0]
        dz = new_z - prev_pos[2]
        horizontal_dist = math.hypot(dx, dz)

        # 1. Extreme teleportation check (> MAX_TELEPORT_DISTANCE meters in single step)
        if horizontal_dist > MAX_TELEPORT_DISTANCE:
            logger.warning(
                f"[Anti-Cheat PHYS-001] Extreme teleport leap ({horizontal_dist:.2f}m > {MAX_TELEPORT_DISTANCE}m) "
                f"by {player.name}. Completely rejecting displacement."
            )
            new_x = prev_pos[0]
            new_z = prev_pos[2]
            player.burst_credit = 0.0
        else:
            # 2. Server-authoritative stamina tracking
            # Determine if movement pace constitutes sprinting (> walk speed + margin)
            is_sprinting = horizontal_dist > (WALK_SPEED + 0.6) * dt
            if is_sprinting:
                stamina_drain = STAMINA_DRAIN_PER_SEC * dt
                player.server_stamina = max(0.0, player.server_stamina - stamina_drain)
            else:
                stamina_recover = STAMINA_RECOVER_PER_SEC * dt
                player.server_stamina = min(100.0, player.server_stamina + stamina_recover)

            # Cap max sustained speed by stamina status (exhaustion drops speed to walk level)
            max_sustained = MAX_SPRINT_SPEED if player.server_stamina > 0.0 else EXHAUSTED_SPEED
            base_allowed = max_sustained * dt

            # 3. Jitter burst credit allowance
            if horizontal_dist > base_allowed:
                excess = horizontal_dist - base_allowed
                if excess <= player.burst_credit:
                    # Legitimate burst or network jitter: absorbed by credit
                    player.burst_credit -= excess
                else:
                    # Speed limit violation! Clamp to allowable distance + remaining credit
                    allowed_dist = base_allowed + player.burst_credit
                    player.burst_credit = 0.0
                    ratio = allowed_dist / max(0.0001, horizontal_dist)
                    new_x = prev_pos[0] + dx * ratio
                    new_z = prev_pos[2] + dz * ratio
                    implied_speed = horizontal_dist / dt
                    logger.warning(
                        f"[Anti-Cheat PHYS-001] Speed limit violation by {player.name} "
                        f"({implied_speed:.1f} m/s > {max_sustained} m/s, dt={dt:.3f}s, stamina={player.server_stamina:.1f}). Clamping."
                    )
            else:
                # Moving within speed allowance: regenerate burst credit slowly
                unused_speed = base_allowed - horizontal_dist
                credit_regen = min(unused_speed, 4.0 * dt)
                player.burst_credit = min(MAX_BURST_CREDIT, player.burst_credit + credit_regen)

        # Boundary & height clamping (PHYS-001)
        clamped_x = max(ARENA_MIN_X, min(ARENA_MAX_X, new_x))
        clamped_z = max(ARENA_MIN_Z, min(ARENA_MAX_Z, new_z))
        clamped_y = max(0.0, min(3.0, new_y))

        # Server-authoritative player-to-player collision and body-blocking (capsule radius = 0.4m, min separation = 0.8m)
        PLAYER_RADIUS = 0.4
        MIN_SEP = PLAYER_RADIUS * 2.0  # 0.8m
        for other in self.players.values():
            if other.id == player.id:
                continue
            # Non-colliding states: ghosts, finished safe-zone contestants, waiting lobby players, and eliminated corpses
            if other.is_ghost or other.status in (PlayerStatus.GHOST, PlayerStatus.ELIMINATED, PlayerStatus.FINISHED, PlayerStatus.WAITING):
                continue
            if player.status == PlayerStatus.FINISHED:
                continue

            cdx = clamped_x - other.position[0]
            cdz = clamped_z - other.position[2]
            dist_sq = cdx * cdx + cdz * cdz
            if 0.0001 < dist_sq < (MIN_SEP * MIN_SEP):
                dist = math.sqrt(dist_sq)
                overlap = MIN_SEP - dist
                nx = cdx / dist
                nz = cdz / dist

                # Body blocking and push resolution
                if not other.is_moving and (payload.is_moving or payload.is_running or payload.speed > 0.2):
                    # Moving player is body blocked (takes 60% separation force back)
                    clamped_x += nx * (overlap * 0.6)
                    clamped_z += nz * (overlap * 0.6)
                    # Stationary other receives involuntary physical displacement (40%)
                    other.position[0] -= nx * (overlap * 0.4)
                    other.position[2] -= nz * (overlap * 0.4)
                    other.last_involuntary_displacement_time = now
                    other.pushed_by = player.id
                    # Synchronize red-light baseline so involuntary push doesn't eliminate the stationary player
                    other.red_armed_position[0] = other.position[0]
                    other.red_armed_position[2] = other.position[2]
                else:
                    clamped_x += nx * (overlap * 0.5)
                    clamped_z += nz * (overlap * 0.5)
                    other.position[0] -= nx * (overlap * 0.5)
                    other.position[2] -= nz * (overlap * 0.5)

        # While in RED LIGHT before surveillance arms (doll turn 0.30s + grace period 0.15s),
        # continuously update red_armed_position to player's final stopping position.
        # This prevents delayed braking packets from being falsely flagged as movement after arming.
        if self.game_phase == "RED_LIGHT" and (not self.detection_armed or (self.detection_armed_time > 0.0 and now < self.detection_armed_time)):
            player.red_armed_position = [clamped_x, clamped_y, clamped_z]

        # Check movement violation during armed RED LIGHT
        # Sequence rule: Detection is only armed strictly between detection_armed_time (scanning_start + 150ms)
        # and surveillance_end_time (scanning_start + watching_duration).
        if (
            self.game_phase == "RED_LIGHT"
            and self.detection_armed
            and (self.detection_armed_time == 0.0 or now >= self.detection_armed_time)
            and (self.surveillance_end_time == 0.0 or now < self.surveillance_end_time)
        ):
            # 1. Horizontal metrics
            h_disp_from_arm = math.hypot(
                clamped_x - player.red_armed_position[0],
                clamped_z - player.red_armed_position[2],
            )
            h_speed = payload.speed

            # 2. Vertical metrics & jump detection (detects vertical jump takeoff & remaining airborne)
            v_disp_from_arm = abs(clamped_y - player.red_armed_position[1])
            v_step_dist = abs(clamped_y - prev_pos[1])
            implied_v_speed = v_step_dist / dt if dt > 0.001 else 0.0

            # Intent & movement classification:
            # Player is considered horizontally moving if they report moving/running intent OR speed > 0.35m/s
            has_move_intent = payload.is_moving or payload.is_running or h_speed > ELIMINATION_SPEED_THRESHOLD

            # Involuntary displacement protection: A stationary player pushed by someone else during Red Light must not be eliminated
            is_involuntarily_pushed = (
                not has_move_intent
                and getattr(player, "last_involuntary_displacement_time", 0.0) > 0.0
                and (now - player.last_involuntary_displacement_time < 0.6)
            )

            # Jump indicators distinguishing intentional jumping from physics settling:
            # - Client-reported jump flag: payload.is_jumping
            # - Upward takeoff / vertical rise from baseline exceeding settling threshold (> 0.15m)
            # - Airborne motion above ground level (clamped_y > 0.10m) with vertical velocity
            # - Rapid step displacement (> 0.08m) with high implied vertical speed (> 0.35 m/s)
            is_jumping_action = (
                payload.is_jumping
                or (v_disp_from_arm > 0.15 and (clamped_y > 0.10 or implied_v_speed > 0.30))
                or (v_step_dist > 0.08 and implied_v_speed > 0.35)
                or (clamped_y > 0.10 and (not payload.is_grounded or implied_v_speed > 0.25))
            )

            # Horizontal violation: requires noticeable displacement (> 0.15m) AND movement intent/speed,
            # OR severe displacement (> 0.35m) even without reporting speed (anti-cheat).
            # Stationary players (< 0.15m, speed = 0) and pushed stationary players are strictly protected.
            is_horizontal_violation = (
                not is_involuntarily_pushed
                and (
                    (h_disp_from_arm > ELIMINATION_DISPLACEMENT_THRESHOLD and has_move_intent)
                    or h_disp_from_arm > 0.35
                )
            )
            is_vertical_violation = is_jumping_action and (
                v_disp_from_arm > ELIMINATION_DISPLACEMENT_THRESHOLD
                or implied_v_speed > ELIMINATION_SPEED_THRESHOLD
                or payload.is_jumping
            )

            if is_horizontal_violation or is_vertical_violation:
                # Authoritative Environmental Cover & Shadow Visibility Evaluation
                other_alive = [
                    (p.id, (p.position[0], p.position[1], p.position[2]))
                    for p in self.players.values()
                    if p.id != player.id and p.status == PlayerStatus.ALIVE
                ]
                vis = evaluate_player_visibility(
                    (clamped_x, clamped_y, clamped_z),
                    other_alive,
                    doll_facing_players=True,
                )

                if vis.visibility == VisibilityState.FULLY_CONCEALED:
                    # Player is fully concealed behind environmental cover!
                    logger.info(
                        f"[Room {self.room_code}] Player {player.name} moved during surveillance "
                        f"but is FULLY_CONCEALED behind {vis.occluding_obstacle_id}. Sparing from elimination."
                    )
                elif vis.visibility == VisibilityState.PLAYER_OCCLUDED and not vis.is_shadow_visible:
                    # Player is shielded behind another contestant and shadow is not exposed
                    logger.info(
                        f"[Room {self.room_code}] Player {player.name} shielded behind contestant {vis.occluding_player_id}."
                    )
                elif vis.visibility == VisibilityState.SHADOW_EXPOSED:
                    # Body was occluded, but ground shadow was exposed to doll surveillance!
                    reason = "Moving shadow detected by surveillance."
                    await self._eliminate_player(player, reason)
                    return
                else:
                    # Directly visible or exposed outside cover
                    if is_vertical_violation and not is_horizontal_violation:
                        reason = "Jumping detected during surveillance."
                    else:
                        reason = "Movement detected during surveillance."
                    await self._eliminate_player(player, reason)
                    return

        # Update player transform
        player.position = [clamped_x, clamped_y, clamped_z]
        player.rotation = payload.rotation
        player.speed = payload.speed
        player.is_moving = payload.is_moving
        player.is_running = payload.is_running
        player.is_jumping = payload.is_jumping
        player.is_grounded = payload.is_grounded
        player.last_update_server_time = now

        # Finish line validation (Z <= FINISH_LINE_Z)
        if player.position[2] <= FINISH_LINE_Z and player.status == PlayerStatus.ALIVE:
            await self._finish_player(player)

    async def handle_freeze_request(self, attacker_id: str, target_id: str):
        """Authoritative proximity Freeze Ability (4.0s duration, 8.0s cooldown, attacker must be behind target)."""
        now = time.time()
        attacker = self.players.get(attacker_id)
        if not attacker or attacker.status != PlayerStatus.ALIVE or attacker.is_ghost:
            return

        if attacker_id == target_id:
            return

        # Attacker cannot freeze while frozen
        if attacker.is_frozen and now < attacker.frozen_until:
            return

        # Cooldown check (8.0s)
        if now < attacker.freeze_cooldown_until:
            rem = attacker.freeze_cooldown_until - now
            logger.debug(f"[Freeze] Cooldown active for {attacker.name}: {rem:.1f}s")
            return

        target = self.players.get(target_id)
        if not target:
            return

        # Target must be alive, not ghost, not finished
        if target.status != PlayerStatus.ALIVE or target.is_ghost or target.status == PlayerStatus.FINISHED:
            return

        # Target must not already be frozen (no infinite extension)
        if target.is_frozen:
            if now < target.frozen_until:
                logger.debug(f"[Freeze] Target {target.name} is already frozen ({target.frozen_until - now:.1f}s left)")
                return
            else:
                await self._unfreeze_player(target)

        # Only allowed during active match (countdown or in_progress)
        status_val = self.status.value if hasattr(self.status, "value") else str(self.status)
        if status_val not in ("in_progress", "countdown"):
            return

        # 1. Proximity check (strictly 2.2m radius)
        FREEZE_RADIUS = 2.2
        dx = attacker.position[0] - target.position[0]
        dy = attacker.position[1] - target.position[1]
        dz = attacker.position[2] - target.position[2]
        dist_sq = dx * dx + dy * dy + dz * dz
        if dist_sq > (FREEZE_RADIUS * FREEZE_RADIUS):
            logger.debug(f"[Freeze] Target out of radius: {math.sqrt(dist_sq):.2f}m > {FREEZE_RADIUS}m")
            return

        # 2. Behind-target angle check (attacker must be behind target's back)
        tgt_rot = target.rotation
        tgt_fwd_x = math.sin(tgt_rot)
        tgt_fwd_z = math.cos(tgt_rot)

        to_att_x = attacker.position[0] - target.position[0]
        to_att_z = attacker.position[2] - target.position[2]
        to_att_len = math.hypot(to_att_x, to_att_z)
        if to_att_len > 0.05:
            to_att_x /= to_att_len
            to_att_z /= to_att_len
            dot = tgt_fwd_x * to_att_x + tgt_fwd_z * to_att_z
            # If attacker is behind target, vector to attacker points away from target forward (dot <= 0.35)
            if dot > 0.35:
                logger.debug(f"[Freeze] Attacker is in front of target (dot={dot:.2f} > 0.35)")
                return

        # Authoritative Execution
        FREEZE_DURATION = 4.0
        FREEZE_COOLDOWN = 15.0

        # Cancel any previous freeze task on target before creating a new one
        if target.id in self.freeze_tasks:
            prev_t = self.freeze_tasks.pop(target.id)
            if not prev_t.done():
                prev_t.cancel()

        target.is_frozen = True
        target.frozen_until = now + FREEZE_DURATION
        target.frozen_position = list(target.position)
        target.speed = 0.0
        target.is_moving = False
        target.is_running = False

        attacker.freeze_cooldown_until = now + FREEZE_COOLDOWN

        logger.info(f"[Room {self.room_code}] {attacker.name} FROZE {target.name} for {FREEZE_DURATION}s!")

        await self.broadcast({
            "type": WebSocketAction.PLAYER_FROZEN,
            "payload": {
                "attacker_id": attacker.id,
                "attacker_name": attacker.name,
                "target_id": target.id,
                "target_name": target.name,
                "duration": FREEZE_DURATION,
                "frozen_until": round(target.frozen_until, 3),
                "match_generation": self.match_generation,
            },
        })

        gen_at_freeze = self.match_generation
        async def delayed_unfreeze():
            await asyncio.sleep(FREEZE_DURATION)
            if self.match_generation == gen_at_freeze and target.is_frozen and time.time() >= target.frozen_until - 0.05:
                await self._unfreeze_player(target)

        t = self.schedule_task(delayed_unfreeze())
        if t:
            self.freeze_tasks[target.id] = t

    async def _unfreeze_player(self, player: RoomPlayer):
        """Restores player movement authoritatively and broadcasts unfreeze event."""
        if not player.is_frozen:
            return
        player.is_frozen = False
        player.frozen_until = 0.0
        player.frozen_position = None
        if player.id in self.freeze_tasks:
            t = self.freeze_tasks.pop(player.id)
            if not t.done():
                t.cancel()
        logger.info(f"[Room {self.room_code}] {player.name} UNFROZEN authoritatively.")
        await self.broadcast({
            "type": WebSocketAction.PLAYER_UNFROZEN,
            "payload": {
                "player_id": player.id,
                "match_generation": self.match_generation,
            },
        })

    def cleanup_all_freezes(self):
        """Cancels and clears all active freeze tasks and flags."""
        for t in list(self.freeze_tasks.values()):
            if not t.done():
                t.cancel()
        self.freeze_tasks.clear()
        for p in self.players.values():
            p.is_frozen = False
            p.frozen_until = 0.0
            p.frozen_position = None

    async def _eliminate_player(self, player: RoomPlayer, reason: str):
        # Prevent duplicate elimination processing for already eliminated/finished player
        if player.status != PlayerStatus.ALIVE:
            return

        # Cancel any active freeze task involving this player
        if player.id in self.freeze_tasks:
            t = self.freeze_tasks.pop(player.id)
            if not t.done():
                t.cancel()
        player.is_frozen = False
        player.frozen_position = None

        # Record frozen elimination metrics before transition to ghost flight
        player.elimination_position = list(player.position)
        player.elimination_distance = round(max(0.0, START_Z - player.position[2]), 1)
        player.last_elimination_distance = player.elimination_distance
        player.last_elimination_reason = reason
        player.status = PlayerStatus.ELIMINATED
        player.is_ghost = False  # Stays false during collapse animation!
        player.elimination_reason = reason
        player.speed = 0.0
        player.is_moving = False

        shot_origin = [0.0, 4.2, DOLL_Z + 0.8]
        logger.info(f"[Room {self.room_code}] Player {player.name} (#{player.number}) ELIMINATED: {reason}")

        payload = PlayerEliminatedPayload(
            player_id=player.id,
            player_name=player.name,
            player_number=player.number,
            reason=reason,
            alive_count=self.alive_count,
            eliminated_count=self.eliminated_count,
            elimination_position=player.elimination_position,
            shot_origin=shot_origin,
            match_generation=self.match_generation,
        )
        await self.broadcast({
            "type": WebSocketAction.PLAYER_ELIMINATED,
            "payload": payload.model_dump(),
        })

        # Transition to Ghost Mode after natural collapse animation (1.4s delay)
        # Cancel any existing ghost task for this player
        if player.id in self.ghost_tasks:
            t = self.ghost_tasks.pop(player.id)
            if not t.done():
                t.cancel()

        gen_at_elimination = self.match_generation
        async def activate_ghost_mode_after_collapse():
            try:
                await asyncio.sleep(1.4)
                if (
                    player.status == PlayerStatus.ELIMINATED
                    and self.match_generation == gen_at_elimination
                    and self.is_active
                    and not self.is_closing
                ):
                    player.is_ghost = True
                    player.position[1] = 2.5
                    ghost_payload = GhostModeActivatedPayload(
                        player_id=player.id,
                        position=list(player.position),
                        alive_count=self.alive_count,
                        match_generation=self.match_generation,
                    )
                    await self.broadcast({
                        "type": WebSocketAction.GHOST_MODE_ACTIVATED,
                        "payload": ghost_payload.model_dump(),
                    })
            except asyncio.CancelledError:
                pass
            finally:
                self.ghost_tasks.pop(player.id, None)

        ghost_task = self.schedule_task(activate_ghost_mode_after_collapse())
        if ghost_task:
            self.ghost_tasks[player.id] = ghost_task
        self._check_match_completion()

    async def _finish_player(self, player: RoomPlayer):
        # Cancel any active freeze task involving this player
        if player.id in self.freeze_tasks:
            t = self.freeze_tasks.pop(player.id)
            if not t.done():
                t.cancel()
        player.is_frozen = False
        player.frozen_until = 0.0
        player.frozen_position = None

        self.finished_count += 1
        player.status = PlayerStatus.FINISHED
        player.finish_rank = self.finished_count
        player.finish_time = round(MATCH_DURATION_SECONDS - self.match_time_remaining, 2)
        player.speed = 0.0
        player.is_moving = False

        logger.info(f"[Room {self.room_code}] Player {player.name} FINISHED! Rank: {player.finish_rank}, Time: {player.finish_time}s")

        payload = PlayerFinishedPayload(
            player_id=player.id,
            player_name=player.name,
            player_number=player.number,
            rank=player.finish_rank,
            finish_time=player.finish_time,
            alive_count=self.alive_count,
            eliminated_count=self.eliminated_count,
            match_generation=self.match_generation,
        )
        await self.broadcast({
            "type": WebSocketAction.PLAYER_FINISHED,
            "payload": payload.model_dump(),
        })

        self._check_match_completion()

    def _check_match_completion(self):
        """Checks if all players are resolved (finished or eliminated)."""
        if self.status != RoomStatus.IN_PROGRESS and self.status != RoomStatus.COUNTDOWN:
            return

        if self.alive_count == 0:
            match_gen = self.match_generation
            async def delayed_end_match():
                await asyncio.sleep(1.6)
                if (
                    self.match_generation == match_gen
                    and (self.status == RoomStatus.IN_PROGRESS or self.status == RoomStatus.COUNTDOWN)
                    and self.alive_count == 0
                ):
                    self._end_match("ALL_RESOLVED")
            self.schedule_task(delayed_end_match())

    def _end_match(self, reason: str):
        # Idempotency guard (GAME-001)
        if self.status == RoomStatus.FINISHED and self.game_phase == "MATCH_OVER":
            return

        self.status = RoomStatus.FINISHED
        self.game_phase = "MATCH_OVER"

        def get_elim_dist(p: RoomPlayer) -> float:
            if p.elimination_distance is not None:
                return p.elimination_distance
            if p.last_elimination_distance is not None:
                return p.last_elimination_distance
            return round(max(0.0, START_Z - p.position[2]), 1)

        # Three-tier ranking order (RULE 6):
        # 1. Finishers ordered by finish time.
        # 2. Unfinished players at timeout ranked by progress (who survived until timeout).
        # 3. Previously eliminated players ranked by progress before elimination.
        # Preserve distinction between timeout eliminations and earlier eliminations.
        finishers = sorted(
            [p for p in self.players.values() if p.status == PlayerStatus.FINISHED],
            key=lambda p: (p.finish_time if p.finish_time is not None else 999.0, p.number, p.id),
        )

        timeout_players = []
        earlier_eliminations = []

        for p in self.players.values():
            if p.status == PlayerStatus.FINISHED:
                continue
            if p.status == PlayerStatus.ALIVE:
                p.status = PlayerStatus.ELIMINATED
                p.elimination_reason = "Time expired"
                p.speed = 0.0
                p.is_moving = False
                p.elimination_position = list(p.position)
                p.elimination_distance = get_elim_dist(p)
                timeout_players.append(p)
            else:
                earlier_eliminations.append(p)

        timeout_sorted = sorted(
            timeout_players,
            key=lambda p: (-get_elim_dist(p), p.number, p.id),
        )

        earlier_sorted = sorted(
            earlier_eliminations,
            key=lambda p: (-get_elim_dist(p), p.number, p.id),
        )

        leaderboard: List[LeaderboardEntry] = []
        current_rank = 1

        # 1. Finishers ordered by finish time
        for p in finishers:
            dist_traveled = round(max(0.0, START_Z - p.position[2]), 1)
            p.finish_rank = current_rank
            leaderboard.append(
                LeaderboardEntry(
                    rank=current_rank,
                    player_id=p.id,
                    name=p.name,
                    number=p.number,
                    status=p.status,
                    finish_time=p.finish_time,
                    distance_traveled=dist_traveled,
                )
            )
            current_rank += 1

        # 2. Unfinished players at timeout ranked by progress
        for p in timeout_sorted:
            dist_traveled = get_elim_dist(p)
            p.finish_rank = current_rank
            leaderboard.append(
                LeaderboardEntry(
                    rank=current_rank,
                    player_id=p.id,
                    name=p.name,
                    number=p.number,
                    status=PlayerStatus.ELIMINATED,
                    distance_traveled=dist_traveled,
                    elimination_reason="Time expired",
                )
            )
            current_rank += 1

        # 3. Previously eliminated players ranked by progress before elimination
        for p in earlier_sorted:
            dist_traveled = get_elim_dist(p)
            p.finish_rank = current_rank
            leaderboard.append(
                LeaderboardEntry(
                    rank=current_rank,
                    player_id=p.id,
                    name=p.name,
                    number=p.number,
                    status=PlayerStatus.ELIMINATED,
                    distance_traveled=dist_traveled,
                    elimination_reason=p.elimination_reason or p.last_elimination_reason or "Eliminated",
                )
            )
            current_rank += 1

        total_eliminated = len(timeout_sorted) + len(earlier_sorted)
        payload = MatchEndedPayload(
            reason=reason,
            leaderboard=leaderboard,
            winners_count=len(finishers),
            eliminated_count=total_eliminated,
            match_generation=self.match_generation,
        )

        logger.info(f"[Room {self.room_code}] Match ENDED ({reason}). Winners: {len(finishers)}, Eliminated: {total_eliminated}, Participants: {len(leaderboard)}")

        self.leaderboard = leaderboard
        self.schedule_task(
            self.broadcast({
                "type": WebSocketAction.MATCH_ENDED,
                "payload": payload.model_dump(),
            })
        )

    def reset_to_lobby(self, initiating_player_id: str):
        """Resets room back to lobby state for rematch."""
        if initiating_player_id != self.host_id:
            raise PermissionError("Only the host can reset the room to lobby")

        if self.status in (RoomStatus.IN_PROGRESS, RoomStatus.COUNTDOWN):
            raise ValueError("Cannot reset or rematch while a trial is actively in progress. The trial must conclude first.")

        if self.game_loop_task and not self.game_loop_task.done():
            self.game_loop_task.cancel()

        self.status = RoomStatus.LOBBY
        self.game_phase = "WAITING"
        self.match_time_remaining = MATCH_DURATION_SECONDS
        self.finished_count = 0
        self.leaderboard = None
        self.detection_armed = False
        self.scanning_start_time = 0.0
        self.detection_armed_time = 0.0
        self.surveillance_end_time = 0.0

        # Clear active freeze tasks and effects
        self.cleanup_all_freezes()

        # Cancel any pending ghost activation tasks
        for t in self.ghost_tasks.values():
            if not t.done():
                t.cancel()
        self.ghost_tasks.clear()

        # Only prune disconnected players whose 20s grace period has expired
        now = time.time()
        for pid, player in list(self.players.items()):
            if not player.is_connected and player.disconnected_at and (now - player.disconnected_at >= 20.0):
                self.remove_player(pid)

        for player in self.players.values():
            player.reset_for_lobby()

        self.schedule_task(
            self.broadcast({
                "type": WebSocketAction.ROOM_RESET,
                "payload": self.get_room_state_update().model_dump(),
            })
        )

    async def _room_game_loop(self):
        """Authoritative 30Hz server game loop updating match timers, phases, and snapshots (NET-003)."""
        tick_interval = 1.0 / max(10, settings.GAME_TICK_RATE_HZ)  # 30 Hz (~0.0333s)
        snapshot_interval = 0.05  # Broadcast transforms at 20Hz (NET-003)
        last_snapshot_time = 0.0

        try:
            # 1. Countdown Phase (3, 2, 1)
            for sec in range(PRE_GAME_COUNTDOWN_SECONDS, 0, -1):
                self.countdown_seconds = sec
                snapshots = [p.to_snapshot_dict() for p in self.players.values()]
                await self.broadcast({
                    "type": WebSocketAction.MATCH_STARTING,
                    "payload": {
                        "countdown_seconds": sec,
                        "match_generation": self.match_generation,
                        "snapshots": snapshots,
                    },
                })
                await asyncio.sleep(1.0)

            # Broadcast final 0 cue ("SURVIVE!" / start chime)
            self.countdown_seconds = 0
            snapshots = [p.to_snapshot_dict() for p in self.players.values()]
            await self.broadcast({
                "type": WebSocketAction.MATCH_STARTING,
                "payload": {
                    "countdown_seconds": 0,
                    "match_generation": self.match_generation,
                    "snapshots": snapshots,
                },
            })

            # 2. Enter Active Match
            self.status = RoomStatus.IN_PROGRESS
            await self._transition_to_green_light()

            while self.status == RoomStatus.IN_PROGRESS and self.is_active:
                loop_start = time.time()

                # Deduct match timer
                self.match_time_remaining = max(0.0, self.match_time_remaining - tick_interval)
                if self.match_time_remaining <= 0.0:
                    self._end_match("TIME_EXPIRED")
                    break

                # Phase transitions
                now = time.time()

                # Authoritative Freeze Expiration Check across all contestants
                for p in list(self.players.values()):
                    if p.is_frozen and now >= p.frozen_until:
                        await self._unfreeze_player(p)

                # Check for timed-out disconnected players (20s disconnect timeout)
                for p in list(self.players.values()):
                    if not p.is_connected and p.disconnected_at and (now - p.disconnected_at > 20.0):
                        if p.status == PlayerStatus.ALIVE:
                            await self._eliminate_player(p, "Disconnected from arena (timeout)")
                        # Immediately remove timed-out player so ghost avatars do not linger
                        pid = p.id
                        new_host = self.remove_player(pid)
                        await self.broadcast({
                            "type": WebSocketAction.PLAYER_LEFT,
                            "payload": {
                                "player_id": pid,
                                "new_host_id": new_host,
                                "room_state": self.get_room_state_update().model_dump(),
                            },
                        })

                # Check if all players have disconnected from room
                if len(self.players) > 0 and all(not p.is_connected for p in self.players.values()):
                    logger.info(f"[Room {self.room_code}] All contestants disconnected. Ending match.")
                    self.cleanup()
                    if self.on_room_empty:
                        try:
                            cb_res = self.on_room_empty(self.room_code)
                            if asyncio.iscoroutine(cb_res):
                                asyncio.create_task(cb_res)
                        except Exception as e:
                            logger.debug(f"Error in on_room_empty callback: {e}")
                    break

                if self.game_phase == "GREEN_LIGHT":
                    if now >= self.phase_ends_at:
                        await self._transition_to_red_light()
                elif self.game_phase == "RED_LIGHT":
                    # Sequence rule:
                    # 1. Detection remains DISABLED while doll is turning (now < self.scanning_start_time)
                    # 2. Scanning sound and detection activate simultaneously when turn completes (Rule 3)
                    if not self.detection_armed and now >= self.detection_armed_time and now < self.surveillance_end_time:
                        if now < self.phase_ends_at:
                            self.detection_armed = True
                            # Record starting positions at the exact moment surveillance arms
                            for p in self.players.values():
                                if p.status == PlayerStatus.ALIVE:
                                    p.red_armed_position = list(p.position)

                    # 3. Detection disables immediately when surveillance ends (now >= self.surveillance_end_time)
                    if self.detection_armed and now >= self.surveillance_end_time:
                        self.detection_armed = False

                    # 4. Next Green Light starts only after the doll finishes turning away (now >= self.phase_ends_at)
                    if now >= self.phase_ends_at:
                        self.detection_armed = False
                        await self._transition_to_green_light()

                # Broadcast snapshots periodically
                if now - last_snapshot_time >= snapshot_interval:
                    last_snapshot_time = now
                    snapshots = [p.to_snapshot_dict() for p in self.players.values() if p.status != PlayerStatus.WAITING]

                    await self.broadcast({
                        "type": WebSocketAction.PLAYER_SNAPSHOTS,
                        "payload": {
                            "snapshots": snapshots,
                            "match_time_remaining": round(self.match_time_remaining, 1),
                            "game_phase": self.game_phase,
                            "match_generation": self.match_generation,
                        },
                    })

                elapsed = time.time() - loop_start
                await asyncio.sleep(max(0.005, tick_interval - elapsed))

        except asyncio.CancelledError:
            logger.debug(f"[Room {self.room_code}] Game loop cancelled.")
        except Exception as e:
            logger.error(f"[Room {self.room_code}] Error in game loop: {e}", exc_info=True)

    async def _transition_to_green_light(self):
        self.game_phase = "GREEN_LIGHT"
        self.detection_armed = False
        self.scanning_start_time = 0.0
        self.detection_armed_time = 0.0
        self.surveillance_end_time = 0.0

        # Refresh player timing & reset burst credits on phase entry to prevent silent leap hoarding
        now = time.time()
        for p in self.players.values():
            p.last_update_server_time = now
            p.burst_credit = 0.0

        # Randomize Phrase 2 playback rate among [0.75, 1.0, 1.25, 1.50, 1.75]
        # Exact measured syllables from supplied audio:
        # Phrase 1 ("Mugunghwa kkochi") is always 1.0x (2.08s base)
        # Phrase 2 ("pieot seumnida") is 2.36s base / playback_rate
        phrase2_rate = random.choice(TEMPO_PRESETS)
        self.playback_rate = phrase2_rate
        self.phrase_index = 1

        # The supplied recording plays exactly ONCE per Green Light cycle (never repeats)
        singing_duration = 2.08 + (2.36 / phrase2_rate)
        duration = round(singing_duration, 2)
        self.phase_ends_at = time.time() + duration

        payload = MatchPhaseChangePayload(
            phase="GREEN_LIGHT",
            duration=duration,
            phrase_index=1,
            playback_rate=phrase2_rate,
            turn_duration=DOLL_TURN_DURATION_SECONDS,
            watching_duration=round(random.uniform(DOLL_WATCHING_MIN_SECONDS, DOLL_WATCHING_MAX_SECONDS), 3),
            grace_period=0.0,
            server_time=time.time(),
            match_generation=self.match_generation,
        )

        logger.debug(f"[Room {self.room_code}] Green light started ({duration:.2f}s, single play, rate={phrase2_rate})")
        await self.broadcast({
            "type": WebSocketAction.MATCH_PHASE_CHANGE,
            "payload": payload.model_dump(),
        })

    async def _transition_to_red_light(self):
        self.game_phase = "RED_LIGHT"
        now = time.time()
        self.red_light_turn_start = now
        self.detection_armed = False

        # Refresh player timing & reset burst credits on phase entry
        for p in self.players.values():
            p.last_update_server_time = now
            p.burst_credit = 0.0

        # Doll watches players for randomized duration strictly between 2.5 and 3.0 seconds (target average: 2.75s)
        watching_duration = random.uniform(DOLL_WATCHING_MIN_SECONDS, DOLL_WATCHING_MAX_SECONDS)
        watching_duration = min(DOLL_WATCHING_MAX_SECONDS, max(DOLL_WATCHING_MIN_SECONDS, watching_duration))
        self.watching_duration = watching_duration

        # Sequence rule:
        # 1. Red Light begins at t=0.00s. Doll turns towards players over 0.30s.
        # 2. Scanning sound and authoritative movement detection begin simultaneously when turn completes (t=0.30s).
        # 3. No arbitrary 0.15s delay (Rule 3).
        # 4. Surveillance continues for 2.5–3.0s measured from scanning start.
        # 5. Detection disables immediately when surveillance ends (t = scanning_start + watching_duration).
        self.scanning_start_time = self.red_light_turn_start + DOLL_TURN_DURATION_SECONDS
        self.detection_armed_time = self.scanning_start_time
        self.surveillance_end_time = self.scanning_start_time + self.watching_duration

        # Total Red Light period = 0.30s (turn) + watching_duration (2.5–3.0s) + 0.40s (turn away)
        total_duration = DOLL_TURN_DURATION_SECONDS + watching_duration + DOLL_TURN_AWAY_DURATION_SECONDS
        self.phase_ends_at = self.red_light_turn_start + total_duration

        payload = MatchPhaseChangePayload(
            phase="RED_LIGHT",
            duration=round(total_duration, 3),
            phrase_index=2,
            playback_rate=self.playback_rate,
            turn_duration=DOLL_TURN_DURATION_SECONDS,
            watching_duration=round(watching_duration, 3),
            grace_period=0.0,
            server_time=now,
            scanning_start_time=round(self.scanning_start_time, 3),
            detection_armed_time=round(self.detection_armed_time, 3),
            surveillance_end_time=round(self.surveillance_end_time, 3),
            match_generation=self.match_generation,
        )

        logger.debug(f"[Room {self.room_code}] Red light started (turn={DOLL_TURN_DURATION_SECONDS}s, scan_start={self.scanning_start_time:.2f}, armed={self.detection_armed_time:.2f}, watch={watching_duration:.2f}s, total={total_duration:.2f}s)")
        await self.broadcast({
            "type": WebSocketAction.MATCH_PHASE_CHANGE,
            "payload": payload.model_dump(),
        })

    async def async_cleanup(self):
        """Asynchronously and cleanly terminates all background tasks and clears connections (NET-002)."""
        if self.is_closing:
            return
        self.is_closing = True
        self.is_active = False

        current_task = None
        try:
            current_task = asyncio.current_task()
        except RuntimeError:
            pass

        tasks_to_cancel = [t for t in self._background_tasks if t != current_task and not t.done()]
        if self.game_loop_task and self.game_loop_task != current_task and not self.game_loop_task.done():
            tasks_to_cancel.append(self.game_loop_task)

        for task in tasks_to_cancel:
            task.cancel()

        if tasks_to_cancel:
            try:
                await asyncio.gather(*tasks_to_cancel, return_exceptions=True)
            except Exception as e:
                logger.debug(f"[Room {self.room_code}] Error awaiting cancelled tasks: {e}")

        self._background_tasks.clear()
        self.players.clear()
        self.cleanup_all_freezes()

    def cleanup(self):
        """Synchronously cancels outstanding background tasks (NET-002)."""
        self.is_closing = True
        self.is_active = False

        current_task = None
        try:
            current_task = asyncio.current_task()
        except RuntimeError:
            pass

        tasks_to_cancel = [t for t in self._background_tasks if t != current_task and not t.done()]
        if self.game_loop_task and self.game_loop_task != current_task and not self.game_loop_task.done():
            tasks_to_cancel.append(self.game_loop_task)

        for task in tasks_to_cancel:
            task.cancel()

        self._background_tasks.clear()
        self.players.clear()
        self.cleanup_all_freezes()

import asyncio
import json
import logging
import math
import random
import time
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
    PlayerFinishedPayload,
    MatchEndedPayload,
    LeaderboardEntry,
)
from server.app.config import settings

logger = logging.getLogger("last_step.room")

# Game Arena & Timing Constants (Matching gameConfig.ts)
START_Z = 36.0
FINISH_LINE_Z = -104.0
ARENA_MIN_X = -17.5
ARENA_MAX_X = 17.5
ARENA_MIN_Z = -116.5
ARENA_MAX_Z = 41.5

MATCH_DURATION_SECONDS = 300.0  # 5 minutes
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

MAX_ALLOWED_SPEED = 15.0  # Max sprint (10.4 m/s) + network latency jitter buffer
ELIMINATION_SPEED_THRESHOLD = 0.15
ELIMINATION_DISPLACEMENT_THRESHOLD = 0.04

SURVIVOR_NUMBERS = [456, 218, 67, 1, 199, 101, 212, 240, 69, 70, 322, 96]
TEMPO_PRESETS = [0.75, 1.0, 1.25, 1.50, 1.75]


class RoomPlayer:
    def __init__(self, player_id: str, name: str, number: int, websocket: WebSocket, is_host: bool = False):
        self.id = player_id
        self.name = name
        self.number = number
        self.websocket = websocket
        self.is_host = is_host
        self.is_ready = False
        self.is_connected = True
        self.disconnected_at: Optional[float] = None
        self.last_sequence = 0
        self.last_transform_server_time = 0.0
        self.status = PlayerStatus.WAITING

        # Transform (start line, facing downfield towards -Z)
        # Stagger spawn X based on number
        offset_x = ((number % 6) - 2.5) * 4.0
        self.position = [offset_x, 0.0, START_Z]
        self.rotation = math.pi
        self.speed = 0.0
        self.is_moving = False
        self.is_running = False
        self.is_jumping = False
        self.is_grounded = True

        # Anti-cheat & surveillance tracking
        self.last_update_server_time = time.time()
        self.red_armed_position = [offset_x, 0.0, START_Z]

        # Results
        self.finish_rank: Optional[int] = None
        self.finish_time: Optional[float] = None
        self.elimination_reason: Optional[str] = None

    def reset_for_match(self):
        self.status = PlayerStatus.ALIVE
        offset_x = ((self.number % 6) - 2.5) * 4.0
        self.position = [offset_x, 0.0, START_Z]
        self.rotation = math.pi
        self.speed = 0.0
        self.is_moving = False
        self.is_running = False
        self.is_jumping = False
        self.is_grounded = True
        self.last_update_server_time = time.time()
        self.red_armed_position = [offset_x, 0.0, START_Z]
        self.finish_rank = None
        self.finish_time = None
        self.elimination_reason = None

    def reset_for_lobby(self):
        self.status = PlayerStatus.WAITING
        self.is_ready = False
        offset_x = ((self.number % 6) - 2.5) * 4.0
        self.position = [offset_x, 0.0, START_Z]
        self.rotation = math.pi
        self.speed = 0.0
        self.is_moving = False
        self.is_running = False
        self.is_jumping = False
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
            status=self.status,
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
            status=self.status,
            finish_rank=self.finish_rank,
        )


class GameRoom:
    def __init__(self, room_code: str, host_id: str, max_players: int = 12):
        self.room_code = room_code
        self.host_id = host_id
        self.max_players = min(12, max(2, max_players))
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

        self.finished_count = 0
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
            return None
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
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
        return sum(1 for p in self.players.values() if p.status == PlayerStatus.ALIVE)

    @property
    def eliminated_count(self) -> int:
        return sum(1 for p in self.players.values() if p.status == PlayerStatus.ELIMINATED)

    def get_next_available_number(self) -> int:
        used_numbers = {p.number for p in self.players.values()}
        for num in SURVIVOR_NUMBERS:
            if num not in used_numbers:
                return num
        return len(self.players) + 1

    def add_player(self, player_id: str, name: str, websocket: WebSocket) -> RoomPlayer:
        if self.is_full:
            raise ValueError("Room is at maximum capacity (12 players)")
        if self.status != RoomStatus.LOBBY:
            raise ValueError("Match is already in progress in this room")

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

        leaving_player = self.players.pop(player_id)
        new_host_id: Optional[str] = None

        if leaving_player.is_host and self.players:
            # Transfer host to the next remaining player
            first_remaining = next(iter(self.players.values()))
            first_remaining.is_host = True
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
            logger.info(f"[Room {self.room_code}] Player {player.name} ({player.id}) disconnected (status={player.status.value})")

    def reconnect_player(self, player_id: str, new_websocket: WebSocket) -> Optional[RoomPlayer]:
        """Rebinds reconnected player's websocket while preserving their exact match status."""
        player = self.players.get(player_id)
        if not player:
            return None
        player.websocket = new_websocket
        player.is_connected = True
        player.disconnected_at = None
        logger.info(f"[Room {self.room_code}] Player {player.name} ({player.id}) reconnected (status={player.status.value})")
        return player

    def set_player_ready(self, player_id: str, is_ready: bool):
        if player_id in self.players and self.status == RoomStatus.LOBBY:
            self.players[player_id].is_ready = is_ready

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
            match_time_remaining=round(self.match_time_remaining, 1),
            game_phase=self.game_phase,
            phase_elapsed_seconds=phase_elapsed,
            scanning_start_time=round(self.scanning_start_time, 3) if self.scanning_start_time else None,
            detection_armed_time=round(self.detection_armed_time, 3) if self.detection_armed_time else None,
            surveillance_end_time=round(self.surveillance_end_time, 3) if self.surveillance_end_time else None,
            detection_armed=self.detection_armed,
            scanning_active=scanning_active,
        )

    async def start_match(self, initiating_player_id: str) -> bool:
        """Host initiates match start. Requires at least 2 players."""
        if initiating_player_id != self.host_id:
            raise PermissionError("Only the room host can start the match")
        if len(self.players) < 2:
            raise ValueError("At least 2 players are required to start a match")
        if self.status != RoomStatus.LOBBY:
            raise ValueError("Match is already in progress or completed")

        self.status = RoomStatus.COUNTDOWN
        self.game_phase = "COUNTDOWN"
        self.countdown_seconds = PRE_GAME_COUNTDOWN_SECONDS
        self.match_time_remaining = MATCH_DURATION_SECONDS
        self.finished_count = 0

        # Reset all player states
        for player in self.players.values():
            player.reset_for_match()

        # Start room game loop
        if self.game_loop_task and not self.game_loop_task.done():
            self.game_loop_task.cancel()
        self.game_loop_task = self.schedule_task(self._room_game_loop())
        return True

    async def handle_player_transform(self, player_id: str, payload: PlayerTransformPayload):
        """Processes player transform update with server-side speed and boundary anti-cheat."""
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

        # Ignore transforms if player is already eliminated or finished
        if player.status != PlayerStatus.ALIVE:
            return

        # Anti-cheat: Speed & Displacement validation (PHYS-001)
        prev_pos = player.position
        new_x, new_y, new_z = payload.position

        dx = new_x - prev_pos[0]
        dz = new_z - prev_pos[2]
        horizontal_dist = math.hypot(dx, dz)
        implied_speed = horizontal_dist / dt

        if implied_speed > MAX_ALLOWED_SPEED:
            logger.warning(
                f"[Anti-Cheat PHYS-001] Speed limit violation by {player.name} "
                f"({implied_speed:.1f} m/s > {MAX_ALLOWED_SPEED}, dt={dt:.3f}s). Clamping."
            )
            if horizontal_dist > 8.0:
                # Extreme teleportation jump -> completely reject displacement
                new_x = prev_pos[0]
                new_z = prev_pos[2]
            else:
                max_allowed_dist = MAX_ALLOWED_SPEED * dt
                ratio = max_allowed_dist / max(0.0001, horizontal_dist)
                new_x = prev_pos[0] + dx * ratio
                new_z = prev_pos[2] + dz * ratio

        # Boundary & height clamping (PHYS-001)
        clamped_x = max(ARENA_MIN_X, min(ARENA_MAX_X, new_x))
        clamped_z = max(ARENA_MIN_Z, min(ARENA_MAX_Z, new_z))
        clamped_y = max(0.0, min(3.0, new_y))

        # Check movement violation during armed RED LIGHT
        # Sequence rule: Detection is only armed strictly between detection_armed_time (scanning_start + 150ms)
        # and surveillance_end_time (scanning_start + watching_duration).
        if (
            self.game_phase == "RED_LIGHT"
            and self.detection_armed
            and (self.detection_armed_time == 0.0 or now >= self.detection_armed_time)
            and (self.surveillance_end_time == 0.0 or now < self.surveillance_end_time)
        ):
            disp_from_arm = math.hypot(
                clamped_x - player.red_armed_position[0],
                clamped_z - player.red_armed_position[2],
            )
            if disp_from_arm > ELIMINATION_DISPLACEMENT_THRESHOLD or payload.speed > ELIMINATION_SPEED_THRESHOLD:
                # Elimination!
                await self._eliminate_player(
                    player,
                    f"Movement detected during surveillance ({payload.speed:.2f} m/s, {disp_from_arm:.3f}m disp)",
                )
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

    async def _eliminate_player(self, player: RoomPlayer, reason: str):
        player.status = PlayerStatus.ELIMINATED
        player.elimination_reason = reason
        player.speed = 0.0
        player.is_moving = False

        logger.info(f"[Room {self.room_code}] Player {player.name} (#{player.number}) ELIMINATED: {reason}")

        payload = PlayerEliminatedPayload(
            player_id=player.id,
            player_name=player.name,
            player_number=player.number,
            reason=reason,
            alive_count=self.alive_count,
            eliminated_count=self.eliminated_count,
            elimination_position=list(player.position),
        )
        await self.broadcast({
            "type": WebSocketAction.PLAYER_ELIMINATED,
            "payload": payload.model_dump(),
        })

        self._check_match_completion()

    async def _finish_player(self, player: RoomPlayer):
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
            self._end_match("ALL_RESOLVED")

    def _end_match(self, reason: str):
        # Idempotency guard (GAME-001)
        if self.status == RoomStatus.FINISHED and self.game_phase == "MATCH_OVER":
            return

        self.status = RoomStatus.FINISHED
        self.game_phase = "MATCH_OVER"

        # Resolve all remaining ALIVE players on match end (e.g. TIME_EXPIRED) (GAME-001)
        for p in self.players.values():
            if p.status == PlayerStatus.ALIVE:
                p.status = PlayerStatus.ELIMINATED
                p.elimination_reason = "Time expired"
                p.speed = 0.0
                p.is_moving = False

        # Construct leaderboard
        # Ranked finishers first, then eliminated
        finishers = sorted(
            [p for p in self.players.values() if p.status == PlayerStatus.FINISHED],
            key=lambda p: (p.finish_rank or 999, p.finish_time or 999),
        )
        # Sort eliminated by proximity to finish line (-Z is closer to finish)
        eliminated = sorted(
            [p for p in self.players.values() if p.status == PlayerStatus.ELIMINATED],
            key=lambda p: p.position[2],
        )

        leaderboard: List[LeaderboardEntry] = []
        for p in finishers:
            leaderboard.append(
                LeaderboardEntry(
                    rank=p.finish_rank,
                    player_id=p.id,
                    name=p.name,
                    number=p.number,
                    status=p.status,
                    finish_time=p.finish_time,
                )
            )

        for p in eliminated:
            leaderboard.append(
                LeaderboardEntry(
                    rank=None,
                    player_id=p.id,
                    name=p.name,
                    number=p.number,
                    status=p.status,
                    elimination_reason=p.elimination_reason or "Eliminated",
                )
            )

        payload = MatchEndedPayload(
            reason=reason,
            leaderboard=leaderboard,
            winners_count=len(finishers),
            eliminated_count=len(eliminated),
        )

        logger.info(f"[Room {self.room_code}] Match ENDED ({reason}). Winners: {len(finishers)}, Eliminated: {len(eliminated)}, Participants: {len(leaderboard)}")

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

        if self.game_loop_task and not self.game_loop_task.done():
            self.game_loop_task.cancel()

        self.status = RoomStatus.LOBBY
        self.game_phase = "WAITING"
        self.match_time_remaining = MATCH_DURATION_SECONDS
        self.finished_count = 0
        self.detection_armed = False
        self.scanning_start_time = 0.0
        self.detection_armed_time = 0.0
        self.surveillance_end_time = 0.0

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
                await self.broadcast({
                    "type": WebSocketAction.MATCH_STARTING,
                    "payload": {"countdown_seconds": sec},
                })
                await asyncio.sleep(1.0)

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

                # Check for timed-out disconnected players (20s disconnect timeout)
                for p in list(self.players.values()):
                    if not p.is_connected and p.disconnected_at and (now - p.disconnected_at > 20.0):
                        if p.status == PlayerStatus.ALIVE:
                            await self._eliminate_player(p, "Disconnected from arena (timeout)")
                        p.disconnected_at = None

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
                    # 1. Detection remains DISABLED before scanning starts (now < self.scanning_start_time)
                    # 2. Detection remains DISABLED during the first 150ms of scanning (now < self.detection_armed_time)
                    # 3. Detection activates at t = 0.45s (now >= self.detection_armed_time)
                    if not self.detection_armed and now >= self.detection_armed_time and now < self.surveillance_end_time:
                        if now < self.phase_ends_at:
                            self.detection_armed = True
                            # Record starting positions at the exact moment surveillance arms (t = 0.45s)
                            for p in self.players.values():
                                if p.status == PlayerStatus.ALIVE:
                                    p.red_armed_position = list(p.position)

                    # 4. Detection disables immediately when surveillance ends (now >= self.surveillance_end_time)
                    if self.detection_armed and now >= self.surveillance_end_time:
                        self.detection_armed = False

                    # 5. Next Green Light starts only after the doll finishes turning away (now >= self.phase_ends_at)
                    if now >= self.phase_ends_at:
                        self.detection_armed = False
                        await self._transition_to_green_light()

                # Broadcast snapshots periodically
                if now - last_snapshot_time >= snapshot_interval:
                    last_snapshot_time = now
                    snapshots = [p.to_snapshot().model_dump() for p in self.players.values()]
                    await self.broadcast({
                        "type": WebSocketAction.PLAYER_SNAPSHOTS,
                        "payload": {
                            "snapshots": snapshots,
                            "match_time_remaining": round(self.match_time_remaining, 1),
                            "game_phase": self.game_phase,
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
            grace_period=POST_TURN_GRACE_PERIOD_SECONDS,
            server_time=time.time(),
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

        # Doll watches players for randomized duration strictly between 2.5 and 3.0 seconds (target average: 2.75s)
        watching_duration = random.uniform(DOLL_WATCHING_MIN_SECONDS, DOLL_WATCHING_MAX_SECONDS)
        watching_duration = min(DOLL_WATCHING_MAX_SECONDS, max(DOLL_WATCHING_MIN_SECONDS, watching_duration))
        self.watching_duration = watching_duration

        # Sequence rule:
        # 1. Red Light begins at t=0.00s. Doll turns towards players over 0.30s.
        # 2. Scanning sound starts immediately at t=0.30s when turn completes.
        # 3. Movement detection remains DISABLED for exactly 0.15s after scanning starts.
        # 4. Movement detection activates at t=0.45s (scanning_start + 150ms).
        # 5. Surveillance continues for 2.5–3.0s measured from scanning start.
        # 6. Detection disables immediately when surveillance ends (t = scanning_start + watching_duration).
        self.scanning_start_time = self.red_light_turn_start + DOLL_TURN_DURATION_SECONDS
        self.detection_armed_time = self.scanning_start_time + POST_TURN_GRACE_PERIOD_SECONDS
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
            grace_period=POST_TURN_GRACE_PERIOD_SECONDS,
            server_time=now,
            scanning_start_time=round(self.scanning_start_time, 3),
            detection_armed_time=round(self.detection_armed_time, 3),
            surveillance_end_time=round(self.surveillance_end_time, 3),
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

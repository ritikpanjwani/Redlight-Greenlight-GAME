import asyncio
import json
import logging
import math
import random
import time
from typing import Dict, Optional, List, Tuple, Any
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
        self.watching_duration = 2.75
        self.detection_armed = False

        self.finished_count = 0
        self.game_loop_task: Optional[asyncio.Task] = None
        self.is_active = True
        self._lock = asyncio.Lock()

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
        return RoomStateUpdate(
            room_code=self.room_code,
            host_id=self.host_id,
            status=self.status,
            players=[p.to_summary() for p in self.players.values()],
            max_players=self.max_players,
            match_time_remaining=round(self.match_time_remaining, 1),
            game_phase=self.game_phase,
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
        self.game_loop_task = asyncio.create_task(self._room_game_loop())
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

        # Anti-cheat: Speed validation
        prev_pos = player.position
        new_x, new_y, new_z = payload.position

        dx = new_x - prev_pos[0]
        dz = new_z - prev_pos[2]
        horizontal_dist = math.hypot(dx, dz)
        implied_speed = horizontal_dist / dt

        if implied_speed > MAX_ALLOWED_SPEED and dt > 0.05:
            # Teleport / speed violation detected -> reject displacement and clamp
            logger.warning(f"Speed limit violation by {player.name} ({implied_speed:.1f} m/s > {MAX_ALLOWED_SPEED}). Clamping.")
            max_allowed_dist = MAX_ALLOWED_SPEED * dt
            ratio = max_allowed_dist / horizontal_dist
            new_x = prev_pos[0] + dx * ratio
            new_z = prev_pos[2] + dz * ratio

        # Boundary clamping
        clamped_x = max(ARENA_MIN_X, min(ARENA_MAX_X, new_x))
        clamped_z = max(ARENA_MIN_Z, min(ARENA_MAX_Z, new_z))
        clamped_y = max(0.0, min(10.0, new_y))

        # Check movement violation during armed RED LIGHT
        if self.game_phase == "RED_LIGHT" and self.detection_armed:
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
        self.status = RoomStatus.FINISHED
        self.game_phase = "MATCH_OVER"

        # Construct leaderboard
        # Ranked finishers first, then eliminated, then waiting
        finishers = sorted(
            [p for p in self.players.values() if p.status == PlayerStatus.FINISHED],
            key=lambda p: (p.finish_rank or 999, p.finish_time or 999),
        )
        eliminated = [p for p in self.players.values() if p.status == PlayerStatus.ELIMINATED]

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
                    elimination_reason=p.elimination_reason,
                )
            )

        payload = MatchEndedPayload(
            reason=reason,
            leaderboard=leaderboard,
            winners_count=len(finishers),
            eliminated_count=len(eliminated),
        )

        logger.info(f"[Room {self.room_code}] Match ENDED. Winners: {len(finishers)}, Eliminated: {len(eliminated)}")

        asyncio.create_task(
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

        for player in self.players.values():
            player.reset_for_lobby()

        asyncio.create_task(
            self.broadcast({
                "type": WebSocketAction.ROOM_RESET,
                "payload": self.get_room_state_update().model_dump(),
            })
        )

    async def _room_game_loop(self):
        """Authoritative 20Hz server game loop updating match timers, phases, and snapshots."""
        tick_interval = 0.05  # 20 Hz
        snapshot_interval = 0.1  # Broadcast transforms at 10Hz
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
                    break

                if self.game_phase == "GREEN_LIGHT":
                    if now >= self.phase_ends_at:
                        await self._transition_to_red_light()
                elif self.game_phase == "RED_LIGHT":
                    # Check doll turn + grace period + surveillance end
                    time_in_red = now - self.red_light_turn_start
                    grace_end = DOLL_TURN_DURATION_SECONDS + POST_TURN_GRACE_PERIOD_SECONDS
                    surveillance_end = DOLL_TURN_DURATION_SECONDS + self.watching_duration

                    if not self.detection_armed and time_in_red >= grace_end and time_in_red < surveillance_end:
                        if now < self.phase_ends_at:
                            self.detection_armed = True
                            # Record starting positions at the exact moment surveillance arms
                            for p in self.players.values():
                                if p.status == PlayerStatus.ALIVE:
                                    p.red_armed_position = list(p.position)

                    if self.detection_armed and time_in_red >= surveillance_end:
                        # Surveillance period has ended! Immediately disarm detection while doll turns away
                        self.detection_armed = False

                    if now >= self.phase_ends_at:
                        # Doll has finished turning away! Disarm detection and transition to Green Light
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
        self.red_light_turn_start = time.time()
        self.detection_armed = False

        # Doll watches players for randomized duration strictly between 2.5 and 3.0 seconds (target average: 2.75s)
        watching_duration = random.uniform(DOLL_WATCHING_MIN_SECONDS, DOLL_WATCHING_MAX_SECONDS)
        watching_duration = min(DOLL_WATCHING_MAX_SECONDS, max(DOLL_WATCHING_MIN_SECONDS, watching_duration))
        self.watching_duration = watching_duration

        # Total Red Light period = 0.30s (turn duration) + watching_duration (2.5–3.0s) + 0.40s (turn away duration)
        total_duration = DOLL_TURN_DURATION_SECONDS + watching_duration + DOLL_TURN_AWAY_DURATION_SECONDS
        self.phase_ends_at = time.time() + total_duration

        payload = MatchPhaseChangePayload(
            phase="RED_LIGHT",
            duration=round(total_duration, 3),
            phrase_index=2,
            playback_rate=self.playback_rate,
            turn_duration=DOLL_TURN_DURATION_SECONDS,
            watching_duration=round(watching_duration, 3),
            grace_period=POST_TURN_GRACE_PERIOD_SECONDS,
            server_time=time.time(),
        )

        logger.debug(f"[Room {self.room_code}] Red light started (turn={DOLL_TURN_DURATION_SECONDS}s, watch={watching_duration:.2f}s, total={total_duration:.2f}s)")
        await self.broadcast({
            "type": WebSocketAction.MATCH_PHASE_CHANGE,
            "payload": payload.model_dump(),
        })

    def cleanup(self):
        self.is_active = False
        if self.game_loop_task and not self.game_loop_task.done():
            self.game_loop_task.cancel()
        self.players.clear()

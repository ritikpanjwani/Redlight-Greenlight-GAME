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
# Walk speed is 5.2 m/s; max sprint is 10.5 m/s.
MAX_SPRINT_SPEED = 10.8  # m/s (allows 10.5 m/s + 3% margin for float/sub-step math)
WALK_SPEED = 5.2  # m/s
EXHAUSTED_SPEED = 6.0  # m/s (cap when server-side stamina is depleted)
MAX_BURST_CREDIT = 1.6  # meters (~150ms buffer to absorb network jitter/bursts without rubberbanding)
MAX_TELEPORT_DISTANCE = 8.0  # meters in single update; any displacement > 8m is rejected outright
STAMINA_DRAIN_PER_SEC = 24.0
STAMINA_RECOVER_PER_SEC = 16.0
MAX_ALLOWED_SPEED = MAX_SPRINT_SPEED  # Backward-compatible alias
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

    def reset_for_match(self):
        self.status = PlayerStatus.ALIVE
        self.is_ghost = False
        self.elimination_position = None
        self.elimination_distance = None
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

    def reset_for_lobby(self):
        self.status = PlayerStatus.WAITING
        self.is_ghost = False
        self.elimination_position = None
        self.elimination_distance = None
        self.is_ready = False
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
            finish_rank=self.finish_rank,
            finish_time=self.finish_time,
            elimination_reason=self.elimination_reason,
        )

    def to_snapshot(self, interaction_role: Optional[str] = None) -> PlayerSnapshotItem:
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
            finish_rank=self.finish_rank,
            interaction_role=interaction_role,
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

        # Grab & Throw Interaction Management (Phase 3)
        self.active_interactions: Dict[str, Dict[str, Any]] = {}
        self.player_active_interaction: Dict[str, str] = {}
        self.player_grab_cooldowns: Dict[str, float] = {}
        self.player_stumble_until: Dict[str, float] = {}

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

        # Clean up any active grab interaction involving this player
        if player_id in self.player_active_interaction:
            self.schedule_task(self.cancel_player_interaction(player_id, "Player left room"))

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
            if player_id in self.player_active_interaction:
                self.schedule_task(self.cancel_player_interaction(player_id, "Player disconnected"))
            logger.info(f"[Room {self.room_code}] Player {player.name} ({player.id}) disconnected (status={player.status.value})")

    def reconnect_player(self, player_id: str, new_websocket: WebSocket) -> Optional[RoomPlayer]:
        """Rebinds reconnected player's websocket while preserving their exact match status."""
        player = self.players.get(player_id)
        if not player:
            return None
        player.websocket = new_websocket
        player.is_connected = True
        player.disconnected_at = None
        player.last_update_server_time = time.time()
        player.last_transform_server_time = time.time()
        player.burst_credit = MAX_BURST_CREDIT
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
        if self.game_phase == "MATCH_OVER":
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

        # Grab restraint enforcement: grabbed target position is server-constrained to attacker front
        if player_id in self.player_active_interaction:
            iid = self.player_active_interaction[player_id]
            inter = self.active_interactions.get(iid)
            if inter and inter.get("target_id") == player_id:
                attacker = self.players.get(inter["attacker_id"])
                if attacker:
                    att_rot = attacker.rotation
                    payload.position = (
                        attacker.position[0] + math.sin(att_rot) * 0.9,
                        attacker.position[1],
                        attacker.position[2] + math.cos(att_rot) * 0.9,
                    )
                else:
                    payload.position = player.position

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

            # Jump indicators distinguishing intentional jumping from physics settling:
            # - Client-reported jump flag: payload.is_jumping
            # - Upward takeoff / vertical rise from baseline exceeding settling threshold (> 0.05m)
            # - Airborne motion above ground level (clamped_y > 0.08m) with vertical velocity
            # - Rapid step displacement (> 0.04m) with high implied vertical speed (> 0.25 m/s)
            is_jumping_action = (
                payload.is_jumping
                or (v_disp_from_arm > 0.05 and (clamped_y > 0.06 or implied_v_speed > 0.20))
                or (v_step_dist > 0.04 and implied_v_speed > 0.25)
                or (clamped_y > 0.08 and (not payload.is_grounded or implied_v_speed > 0.15))
            )

            is_horizontal_violation = (
                h_disp_from_arm > ELIMINATION_DISPLACEMENT_THRESHOLD
                or h_speed > ELIMINATION_SPEED_THRESHOLD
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
                    reason = (
                        f"Moving shadow detected by surveillance while behind cover "
                        f"({vis.shadow_exposed_reason or 'shadow exposed to surveillance'})"
                    )
                    await self._eliminate_player(player, reason)
                    return
                else:
                    # Directly visible or exposed outside cover
                    if is_vertical_violation and not is_horizontal_violation:
                        reason = (
                            f"Jumping detected during surveillance "
                            f"(v_speed={implied_v_speed:.2f} m/s, v_disp={v_disp_from_arm:.3f}m, y={clamped_y:.2f}m)"
                        )
                    else:
                        reason = (
                            f"Movement detected during surveillance "
                            f"({h_speed:.2f} m/s, {h_disp_from_arm:.3f}m disp)"
                        )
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

    async def handle_grab_request(self, attacker_id: str, target_id: str):
        """Authoritative grab initiation validation and execution (Phase 3)."""
        now = time.time()
        attacker = self.players.get(attacker_id)
        if not attacker:
            return

        async def reject(reason: str):
            if attacker.websocket:
                try:
                    await attacker.websocket.send_text(
                        json.dumps({
                            "type": WebSocketAction.GRAB_REJECTED,
                            "payload": {"target_id": target_id, "reason": reason},
                        })
                    )
                except Exception:
                    pass

        # 1. Match state check
        status_str = self.status.value if hasattr(self.status, "value") else str(self.status)
        if status_str != "in_progress":
            await reject("Match is not in progress")
            return

        # 2. Phase check: Grabbing only permitted when doll is looking away (GREEN_LIGHT)
        if self.game_phase != "GREEN_LIGHT":
            await reject("Cannot grab during Red Light surveillance")
            return

        # 3. Attacker state check
        if attacker.status != PlayerStatus.ALIVE:
            await reject("Only active alive contestants can initiate grabs")
            return

        if attacker_id in self.player_active_interaction:
            await reject("You are already engaged in an active interaction")
            return

        # Cooldown check (5.0s)
        if now < self.player_grab_cooldowns.get(attacker_id, 0.0):
            rem = self.player_grab_cooldowns[attacker_id] - now
            await reject(f"Grab ability is on cooldown ({rem:.1f}s remaining)")
            return

        # 4. Target validation
        target = self.players.get(target_id)
        if not target:
            await reject("Target player does not exist in room")
            return

        if target_id == attacker_id:
            await reject("Cannot grab yourself")
            return

        if target.status != PlayerStatus.ALIVE:
            await reject("Target is eliminated or finished")
            return

        if target_id in self.player_active_interaction:
            await reject("Target is already being held or interacting")
            return

        # 5. Authoritative distance check (1.0m to 1.6m range, with 0.8m - 1.8m network tolerance)
        ax, ay, az = attacker.position
        tx, ty, tz = target.position
        dist = math.hypot(tx - ax, tz - az)

        if dist < 0.8:
            await reject("Too close to target (minimum 0.8m)")
            return
        if dist > 1.8:
            await reject(f"Target out of grab range ({dist:.2f}m > 1.8m)")
            return

        # 6. Direction & Rear Orientation check
        dir_to_target_x = (tx - ax) / dist
        dir_to_target_z = (tz - az) / dist

        att_forward_x = math.sin(attacker.rotation)
        att_forward_z = math.cos(attacker.rotation)
        att_facing_dot = att_forward_x * dir_to_target_x + att_forward_z * dir_to_target_z

        if att_facing_dot < 0.40:
            await reject("You must be facing towards the target to grab them")
            return

        # Target facing direction
        tgt_forward_x = math.sin(target.rotation)
        tgt_forward_z = math.cos(target.rotation)
        tgt_rear_dot = tgt_forward_x * dir_to_target_x + tgt_forward_z * dir_to_target_z

        # Both facing in a similar forward direction means attacker is behind target's back
        if tgt_rear_dot < 0.20:
            await reject("Must grab target from behind their back")
            return

        # 7. Environmental line of sight check (no wall between attacker and target)
        for box in STATIC_OBSTACLES:
            if intersect_segment_aabb((ax, 1.0, az), (tx, 1.0, tz), box):
                await reject("Cannot grab through an obstacle or barrier")
                return

        # All checks passed! Create authoritative interaction
        interaction_id = f"grab_{int(now * 1000)}_{random.randint(1000, 9999)}"
        duration = 2.0  # Maximum 2.0s hold duration
        expires_at = now + duration

        interaction = {
            "id": interaction_id,
            "attacker_id": attacker_id,
            "target_id": target_id,
            "started_at": now,
            "expires_at": expires_at,
        }

        self.active_interactions[interaction_id] = interaction
        self.player_active_interaction[attacker_id] = interaction_id
        self.player_active_interaction[target_id] = interaction_id

        # Schedule automatic hold timeout (auto-throw forward on 2.0s expiry)
        async def auto_expire():
            try:
                await asyncio.sleep(duration)
                if interaction_id in self.active_interactions:
                    await self.handle_throw_request(attacker_id, interaction_id, None)
            except asyncio.CancelledError:
                pass

        task = self.schedule_task(auto_expire())
        interaction["task"] = task

        # Broadcast GRAB_ACCEPTED to room
        await self.broadcast({
            "type": WebSocketAction.GRAB_ACCEPTED,
            "payload": {
                "interaction_id": interaction_id,
                "attacker_id": attacker_id,
                "target_id": target_id,
                "attacker_name": attacker.name,
                "target_name": target.name,
                "duration": duration,
                "expires_at": expires_at,
            },
        })
        logger.info(f"[Room {self.room_code}] Grab accepted: {attacker.name} grabbed {target.name} (id={interaction_id})")

    async def handle_throw_request(
        self,
        attacker_id: str,
        interaction_id: str,
        throw_dir: Optional[List[float]] = None,
    ):
        """Authoritative throw execution applying controlled server impulse (Phase 3)."""
        now = time.time()
        interaction = self.active_interactions.get(interaction_id)
        if not interaction:
            return

        if interaction["attacker_id"] != attacker_id:
            logger.warning(f"[Room {self.room_code}] Unauthorized throw attempt by {attacker_id}")
            return

        # Cancel auto-expire task
        task = interaction.get("task")
        if task and not task.done():
            task.cancel()

        target_id = interaction["target_id"]
        attacker = self.players.get(attacker_id)
        target = self.players.get(target_id)

        # Clear active interaction references
        self.active_interactions.pop(interaction_id, None)
        self.player_active_interaction.pop(attacker_id, None)
        self.player_active_interaction.pop(target_id, None)

        # 5.0s interaction cooldown on attacker
        self.player_grab_cooldowns[attacker_id] = now + 5.0

        if not target or target.status != PlayerStatus.ALIVE:
            await self.broadcast({
                "type": WebSocketAction.INTERACTION_COMPLETED,
                "payload": {"interaction_id": interaction_id},
            })
            return

        # Calculate controlled throw impulse
        att_rot = attacker.rotation if attacker else math.pi
        forward_x = math.sin(att_rot)
        forward_z = math.cos(att_rot)

        if throw_dir and len(throw_dir) >= 3:
            tdx, _, tdz = throw_dir[0], 0.0, throw_dir[2]
            tlen = math.hypot(tdx, tdz)
            if tlen > 0.1:
                tdx /= tlen
                tdz /= tlen
                dot = forward_x * tdx + forward_z * tdz
                if dot > 0.20:
                    forward_x = tdx
                    forward_z = tdz

        throw_speed = 6.0  # Controlled 6.0 m/s throw velocity
        throw_impulse = (forward_x * throw_speed, 1.5, forward_z * throw_speed)
        stumble_duration = 0.8
        self.player_stumble_until[target_id] = now + stumble_duration

        await self.broadcast({
            "type": WebSocketAction.THROW_RESULT,
            "payload": {
                "interaction_id": interaction_id,
                "attacker_id": attacker_id,
                "target_id": target_id,
                "impulse": throw_impulse,
                "stumble_duration": stumble_duration,
            },
        })
        logger.info(f"[Room {self.room_code}] Throw completed: {attacker_id} threw {target_id} impulse={throw_impulse}")

    async def cancel_interaction(self, interaction_id: str, reason: str):
        """Cancels active grab interaction and releases both players."""
        interaction = self.active_interactions.pop(interaction_id, None)
        if not interaction:
            return

        task = interaction.get("task")
        if task and not task.done():
            task.cancel()

        self.player_active_interaction.pop(interaction["attacker_id"], None)
        self.player_active_interaction.pop(interaction["target_id"], None)

        await self.broadcast({
            "type": WebSocketAction.INTERACTION_CANCELLED,
            "payload": {"interaction_id": interaction_id, "reason": reason},
        })
        logger.info(f"[Room {self.room_code}] Interaction {interaction_id} cancelled: {reason}")

    async def cancel_player_interaction(self, player_id: str, reason: str):
        interaction_id = self.player_active_interaction.get(player_id)
        if interaction_id:
            await self.cancel_interaction(interaction_id, reason)

    async def cleanup_all_interactions(self, reason: str = "Phase changed"):
        ids = list(self.active_interactions.keys())
        for i_id in ids:
            await self.cancel_interaction(i_id, reason)

    async def _eliminate_player(self, player: RoomPlayer, reason: str):
        # Prevent duplicate elimination processing for already eliminated/finished player
        if player.status != PlayerStatus.ALIVE:
            return

        # Cancel any active interactions involving this player
        await self.cancel_player_interaction(player.id, "Player eliminated")

        # Record frozen elimination metrics before transition to ghost flight
        player.elimination_position = list(player.position)
        player.elimination_distance = round(max(0.0, START_Z - player.position[2]), 1)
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
        )
        await self.broadcast({
            "type": WebSocketAction.PLAYER_ELIMINATED,
            "payload": payload.model_dump(),
        })

        # Transition to Ghost Mode after natural collapse animation (1.4s delay)
        async def activate_ghost_mode_after_collapse():
            await asyncio.sleep(1.4)
            if player.status == PlayerStatus.ELIMINATED:
                player.is_ghost = True
                player.position[1] = 2.5
                ghost_payload = GhostModeActivatedPayload(
                    player_id=player.id,
                    position=list(player.position),
                    alive_count=self.alive_count,
                )
                await self.broadcast({
                    "type": WebSocketAction.GHOST_MODE_ACTIVATED,
                    "payload": ghost_payload.model_dump(),
                })

        self.schedule_task(activate_ghost_mode_after_collapse())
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
            async def delayed_end_match():
                await asyncio.sleep(1.6)
                if (self.status == RoomStatus.IN_PROGRESS or self.status == RoomStatus.COUNTDOWN) and self.alive_count == 0:
                    self._end_match("ALL_RESOLVED")
            self.schedule_task(delayed_end_match())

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
                p.elimination_position = list(p.position)
                p.elimination_distance = round(max(0.0, START_Z - p.position[2]), 1)

        # Construct server-authoritative leaderboard & podium rankings:
        # Rule 1: Players who crossed the finish line rank above players who did not.
        # Rule 2: Among finishers, rank by fastest completion time (with number, id tie-breaker).
        finishers = sorted(
            [p for p in self.players.values() if p.status == PlayerStatus.FINISHED],
            key=lambda p: (p.finish_time if p.finish_time is not None else 999.0, p.number, p.id),
        )

        def get_elim_dist(p: RoomPlayer) -> float:
            if p.elimination_distance is not None:
                return p.elimination_distance
            return round(max(0.0, START_Z - p.position[2]), 1)

        # Rule 3: Among unfinished players, rank by greatest distance travelled (start Z=36.0 -> finish Z=-154.0).
        # Larger elimination_distance = closer to finish line = greater distance travelled.
        # Rule 4: Consistent tie-breaker for equal results (p.number, p.id).
        unfinished = sorted(
            [p for p in self.players.values() if p.status != PlayerStatus.FINISHED],
            key=lambda p: (-get_elim_dist(p), p.number, p.id),
        )

        leaderboard: List[LeaderboardEntry] = []
        current_rank = 1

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

        for p in unfinished:
            dist_traveled = get_elim_dist(p)
            leaderboard.append(
                LeaderboardEntry(
                    rank=current_rank,
                    player_id=p.id,
                    name=p.name,
                    number=p.number,
                    status=PlayerStatus.ELIMINATED,
                    distance_traveled=dist_traveled,
                    elimination_reason=p.elimination_reason or ("Time expired" if reason == "TIME_EXPIRED" else "Eliminated"),
                )
            )
            current_rank += 1

        payload = MatchEndedPayload(
            reason=reason,
            leaderboard=leaderboard,
            winners_count=len(finishers),
            eliminated_count=len(unfinished),
        )

        logger.info(f"[Room {self.room_code}] Match ENDED ({reason}). Winners: {len(finishers)}, Eliminated: {len(unfinished)}, Participants: {len(leaderboard)}")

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

        # Reset interactions and cooldowns (Phase 3)
        self.active_interactions.clear()
        self.player_active_interaction.clear()
        self.player_grab_cooldowns.clear()
        self.player_stumble_until.clear()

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

            # Broadcast final 0 cue ("SURVIVE!" / start chime)
            self.countdown_seconds = 0
            await self.broadcast({
                "type": WebSocketAction.MATCH_STARTING,
                "payload": {"countdown_seconds": 0},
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
                    snapshots = []
                    for p in self.players.values():
                        role = None
                        if p.id in self.player_active_interaction:
                            iid = self.player_active_interaction[p.id]
                            inter = self.active_interactions.get(iid)
                            if inter:
                                role = "attacker" if inter.get("attacker_id") == p.id else "target"
                        elif now < self.player_stumble_until.get(p.id, 0.0):
                            role = "stumbling"
                        snapshots.append(p.to_snapshot(interaction_role=role).model_dump())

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
            grace_period=POST_TURN_GRACE_PERIOD_SECONDS,
            server_time=time.time(),
        )

        logger.debug(f"[Room {self.room_code}] Green light started ({duration:.2f}s, single play, rate={phrase2_rate})")
        await self.broadcast({
            "type": WebSocketAction.MATCH_PHASE_CHANGE,
            "payload": payload.model_dump(),
        })

    async def _transition_to_red_light(self):
        # Cancel any active grab interactions immediately when Red Light begins (Phase 3)
        await self.cleanup_all_interactions("Surveillance began")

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
        self.active_interactions.clear()
        self.player_active_interaction.clear()
        self.player_grab_cooldowns.clear()
        self.player_stumble_until.clear()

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
        self.active_interactions.clear()
        self.player_active_interaction.clear()
        self.player_grab_cooldowns.clear()
        self.player_stumble_until.clear()

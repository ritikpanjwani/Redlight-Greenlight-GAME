from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any, Tuple
from enum import Enum


class WebSocketAction(str, Enum):
    # Core Heartbeat
    PING = "PING"
    PONG = "PONG"
    ERROR = "ERROR"

    # Lobby & Room Management
    CREATE_ROOM = "CREATE_ROOM"
    JOIN_ROOM = "JOIN_ROOM"
    LEAVE_ROOM = "LEAVE_ROOM"
    RECONNECT_ROOM = "RECONNECT_ROOM"
    RECONNECTED = "RECONNECTED"
    SET_READY = "SET_READY"
    START_MATCH = "START_MATCH"
    UPDATE_NAME = "UPDATE_NAME"

    # Room Events (Server -> Client)
    ROOM_JOINED = "ROOM_JOINED"
    ROOM_STATE_UPDATE = "ROOM_STATE_UPDATE"
    PLAYER_JOINED = "PLAYER_JOINED"
    PLAYER_LEFT = "PLAYER_LEFT"
    HOST_CHANGED = "HOST_CHANGED"

    # Match Events
    MATCH_STARTING = "MATCH_STARTING"
    MATCH_PHASE_CHANGE = "MATCH_PHASE_CHANGE"
    PLAYER_UPDATE = "PLAYER_UPDATE"
    PLAYER_SNAPSHOTS = "PLAYER_SNAPSHOTS"
    PLAYER_ELIMINATED = "PLAYER_ELIMINATED"
    PLAYER_FINISHED = "PLAYER_FINISHED"
    MATCH_ENDED = "MATCH_ENDED"
    ROOM_RESET = "ROOM_RESET"

    # Grab & Throw Interaction Events (Phase 3)
    GRAB_REQUEST = "GRAB_REQUEST"
    GRAB_ACCEPTED = "GRAB_ACCEPTED"
    GRAB_REJECTED = "GRAB_REJECTED"
    GRAB_STATE_UPDATE = "GRAB_STATE_UPDATE"
    THROW_REQUEST = "THROW_REQUEST"
    THROW_RESULT = "THROW_RESULT"
    INTERACTION_CANCELLED = "INTERACTION_CANCELLED"
    INTERACTION_COMPLETED = "INTERACTION_COMPLETED"

    # Ghost Mode Events
    GHOST_MODE_ACTIVATED = "GHOST_MODE_ACTIVATED"


class PlayerStatus(str, Enum):
    WAITING = "waiting"
    ALIVE = "alive"
    ELIMINATED = "eliminated"
    FINISHED = "finished"
    GHOST = "ghost"


class RoomStatus(str, Enum):
    LOBBY = "lobby"
    COUNTDOWN = "countdown"
    IN_PROGRESS = "in_progress"
    FINISHED = "finished"


class PlayerSummary(BaseModel):
    id: str
    name: str
    number: int
    is_host: bool = False
    is_ready: bool = False
    is_connected: bool = True
    status: PlayerStatus = PlayerStatus.WAITING
    finish_rank: Optional[int] = None
    finish_time: Optional[float] = None
    elimination_reason: Optional[str] = None


class RoomStateUpdate(BaseModel):
    room_code: str
    host_id: str
    status: RoomStatus
    players: List[PlayerSummary]
    max_players: int = 12
    match_time_remaining: float = 180.0
    game_phase: str = "WAITING"
    phase_elapsed_seconds: Optional[float] = None
    scanning_start_time: Optional[float] = None
    detection_armed_time: Optional[float] = None
    surveillance_end_time: Optional[float] = None
    detection_armed: bool = False
    scanning_active: bool = False


class PlayerTransformPayload(BaseModel):
    position: Tuple[float, float, float]
    rotation: float
    speed: float = 0.0
    is_moving: bool = False
    is_running: bool = False
    is_jumping: bool = False
    is_grounded: bool = True
    timestamp: float = 0.0
    sequence: int = 0


class PlayerSnapshotItem(BaseModel):
    id: str
    name: str
    number: int
    position: Tuple[float, float, float]
    rotation: float
    speed: float
    is_moving: bool
    is_running: bool
    is_jumping: bool
    is_connected: bool = True
    status: PlayerStatus
    finish_rank: Optional[int] = None
    interaction_role: Optional[str] = None


class MatchPhaseChangePayload(BaseModel):
    phase: str  # "GREEN_LIGHT" | "RED_LIGHT"
    duration: float
    phrase_index: int = 1  # 1 (Line 1 tempo locked) | 2 (Line 2 randomized)
    playback_rate: float = 1.0
    turn_duration: float = 0.30  # Fast 0.30s mechanical turn towards contestants
    watching_duration: float = 2.75  # Randomized watching surveillance window (2.5 - 3.0s)
    grace_period: float = 0.15  # 150ms settling grace period starting when scanning begins
    server_time: float
    scanning_start_time: Optional[float] = None
    detection_armed_time: Optional[float] = None
    surveillance_end_time: Optional[float] = None


class PlayerEliminatedPayload(BaseModel):
    player_id: str
    player_name: str
    player_number: int
    reason: str
    alive_count: int
    eliminated_count: int
    elimination_position: Optional[List[float]] = None
    shot_origin: Optional[List[float]] = None


class GhostModeActivatedPayload(BaseModel):
    player_id: str
    position: List[float]
    alive_count: int


class PlayerFinishedPayload(BaseModel):
    player_id: str
    player_name: str
    player_number: int
    rank: int
    finish_time: float
    alive_count: int
    eliminated_count: int


class LeaderboardEntry(BaseModel):
    rank: Optional[int] = None
    player_id: str
    name: str
    number: int
    status: PlayerStatus
    finish_time: Optional[float] = None
    distance_traveled: Optional[float] = None
    elimination_reason: Optional[str] = None


class MatchEndedPayload(BaseModel):
    reason: str  # "ALL_RESOLVED" | "TIME_EXPIRED"
    leaderboard: List[LeaderboardEntry]
    winners_count: int
    eliminated_count: int


# Phase 3: Multiplayer Grab and Throw Schemas
class GrabRequestPayload(BaseModel):
    target_id: str


class GrabAcceptedPayload(BaseModel):
    interaction_id: str
    attacker_id: str
    target_id: str
    attacker_name: str
    target_name: str
    duration: float = 2.0
    expires_at: float


class GrabRejectedPayload(BaseModel):
    target_id: str
    reason: str


class ThrowRequestPayload(BaseModel):
    interaction_id: str
    throw_direction: Optional[Tuple[float, float, float]] = None


class ThrowResultPayload(BaseModel):
    interaction_id: str
    attacker_id: str
    target_id: str
    impulse: Tuple[float, float, float]
    stumble_duration: float = 0.8


class InteractionCancelledPayload(BaseModel):
    interaction_id: str
    reason: str


class InteractionCompletedPayload(BaseModel):
    interaction_id: str


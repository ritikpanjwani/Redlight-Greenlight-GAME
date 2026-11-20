import re
from pydantic import BaseModel, Field, field_validator
from typing import Optional, List
from datetime import datetime, timezone


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


PLAYER_NAME_REGEX = re.compile(r"^[a-zA-Z0-9 _-]+$")


def validate_player_name(v: str) -> str:
    """Validates player names strictly (SEC-002 & Phase 1):
    - 2-16 characters after stripping leading/trailing whitespace
    - Only letters, numbers, spaces, underscores, and hyphens
    - Rejects empty, whitespace-only, HTML tags, scripts, and special characters
    """
    if not isinstance(v, str):
        raise ValueError("Player name must be a string")
    stripped = v.strip()
    if not stripped:
        raise ValueError("Player name cannot be empty or whitespace-only")
    if len(stripped) < 2 or len(stripped) > 16:
        raise ValueError(f"Player name must be between 2 and 16 characters (got {len(stripped)})")
    if not PLAYER_NAME_REGEX.match(stripped):
        raise ValueError("Player name may only contain letters, numbers, spaces, underscores, and hyphens")
    return stripped


class ServerHealthResponse(BaseModel):
    status: str = Field(default="ok", description="Server status indicator")
    service: str = Field(default="last-step-backend", description="Service identifier")
    version: str = Field(default="1.0.0", description="Backend version")
    timestamp: datetime = Field(default_factory=utc_now)
    active_connections: int = Field(default=0)


class RoomInfoPreview(BaseModel):
    room_code: str
    host_name: str
    player_count: int
    max_players: int = 12
    status: str = "waiting"  # waiting | countdown | active | completed
    is_public: bool = True
    created_at: datetime = Field(default_factory=utc_now)


class CreateRoomRequest(BaseModel):
    player_name: str = Field(default="Contestant 456")
    max_players: Optional[int] = Field(default=12, ge=2, le=12)
    is_public: bool = Field(default=False)

    @field_validator("player_name")
    @classmethod
    def check_player_name(cls, v: str) -> str:
        return validate_player_name(v)


class JoinRoomRequest(BaseModel):
    room_code: str = Field(min_length=4, max_length=8)
    player_name: str = Field(default="Contestant 456")

    @field_validator("player_name")
    @classmethod
    def check_player_name(cls, v: str) -> str:
        return validate_player_name(v)

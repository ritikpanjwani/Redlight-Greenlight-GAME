from pydantic import BaseModel, Field
from typing import Optional, List
from datetime import datetime, timezone


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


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
    created_at: datetime = Field(default_factory=utc_now)


class CreateRoomRequest(BaseModel):
    player_name: str = Field(min_length=2, max_length=20)
    max_players: Optional[int] = Field(default=12, ge=2, le=12)


class JoinRoomRequest(BaseModel):
    room_code: str = Field(min_length=4, max_length=8)
    player_name: str = Field(min_length=2, max_length=20)

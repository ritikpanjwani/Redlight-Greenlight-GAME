import logging
from datetime import datetime, timezone
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException
from server.app.schemas.room import (
    ServerHealthResponse,
    RoomInfoPreview,
    CreateRoomRequest,
    JoinRoomRequest,
)
from server.app.api.websockets import manager
from server.app.config import settings

logger = logging.getLogger("last_step.routes")
router = APIRouter()


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


@router.get("/health", response_model=ServerHealthResponse)
async def health_check():
    return ServerHealthResponse(
        status="ok",
        service="last-step-backend",
        version="1.0.0",
        timestamp=utc_now(),
        active_connections=manager.connection_count,
    )


@router.get("/info")
async def server_info():
    return {
        "title": "LAST STEP Game Server",
        "version": "1.0.0",
        "phase": 1,
        "max_players_per_room": settings.MAX_PLAYERS_PER_ROOM,
        "tick_rate_hz": settings.GAME_TICK_RATE_HZ,
        "active_ws_connections": manager.connection_count,
        "environment": settings.ENVIRONMENT,
    }


@router.get("/rooms", response_model=list[RoomInfoPreview])
async def list_available_rooms():
    """Returns preview list of simulated active lobby rooms for interface testing."""
    return [
        RoomInfoPreview(
            room_code="SURV88",
            host_name="ApexRunner",
            player_count=4,
            max_players=12,
            status="waiting",
        ),
        RoomInfoPreview(
            room_code="RED456",
            host_name="Eliminator_01",
            player_count=7,
            max_players=12,
            status="waiting",
        ),
    ]


@router.post("/rooms/create")
async def preview_create_room(req: CreateRoomRequest):
    """Validates room creation request (Phase 1 preview)."""
    import random
    import string
    generated_code = "".join(random.choices(string.ascii_uppercase + string.digits, k=6))
    return {
        "success": True,
        "message": "Room initialized for preview",
        "room_code": generated_code,
        "host": req.player_name,
        "max_players": req.max_players or 12,
        "note": "Multiplayer room synchronization activates in Phase 2",
    }


@router.post("/rooms/join")
async def preview_join_room(req: JoinRoomRequest):
    """Validates room join code request (Phase 1 preview)."""
    if len(req.room_code) < 4:
        raise HTTPException(status_code=400, detail="Room code is too short")
    return {
        "success": True,
        "message": f"Successfully validated room {req.room_code}",
        "room_code": req.room_code.upper(),
        "player_name": req.player_name,
        "note": "Multiplayer room synchronization activates in Phase 2",
    }


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    # Send welcome handshake
    await manager.send_personal_message(
        {
            "type": "CONNECTION_ESTABLISHED",
            "message": "Connected to LAST STEP game gateway",
            "active_clients": manager.connection_count,
        },
        websocket,
    )

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type", "UNKNOWN")

            if msg_type == "PING":
                await manager.send_personal_message(
                    {
                        "type": "PONG",
                        "timestamp": utc_now().isoformat(),
                        "echo": data.get("payload"),
                    },
                    websocket,
                )
            elif msg_type == "CHAT_PREVIEW":
                await manager.send_personal_message(
                    {
                        "type": "CHAT_ECHO",
                        "sender": data.get("sender", "Anonymous"),
                        "text": data.get("text", ""),
                    },
                    websocket,
                )
            else:
                await manager.send_personal_message(
                    {
                        "type": "ACK",
                        "received_type": msg_type,
                    },
                    websocket,
                )
    except WebSocketDisconnect:
        manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        manager.disconnect(websocket)

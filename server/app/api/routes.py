import logging
import time
import ipaddress
from datetime import datetime, timezone
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, HTTPException, Response
from server.app.schemas.room import (
    ServerHealthResponse,
    RoomInfoPreview,
    CreateRoomRequest,
    JoinRoomRequest,
    validate_player_name,
)
from server.app.schemas.protocol import (
    WebSocketAction,
    PlayerTransformPayload,
)
from server.app.api.websockets import manager
from server.app.game.manager import room_manager
from server.app.config import settings

logger = logging.getLogger("last_step.routes")
router = APIRouter()

# In-memory sliding window rate-limiter: IP -> list of connection timestamps (SEC-003)
_ws_connection_timestamps: dict[str, list[float]] = {}
WS_RATE_LIMIT_PER_MINUTE = 60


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
        "title": "GREEN LIGHT AND RED LIGHT Game Server",
        "version": "1.0.0",
        "phase": 1,
        "multiplayer_phase": 3,
        "max_players_per_room": settings.MAX_PLAYERS_PER_ROOM,
        "tick_rate_hz": settings.GAME_TICK_RATE_HZ,
        "active_ws_connections": manager.connection_count,
        "active_rooms": len(room_manager.rooms),
        "environment": settings.ENVIRONMENT,
    }


@router.get("/rooms", response_model=list[RoomInfoPreview])
async def list_available_rooms(response: Response):
    """Returns actual active public lobby rooms managed by the backend with no-cache headers (UI-001/PHASE-2)."""
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    try:
        active_rooms = room_manager.get_active_rooms_summary()
        return [
            RoomInfoPreview(
                room_code=r["room_code"],
                host_name=r["host_name"],
                player_count=r["player_count"],
                max_players=r["max_players"],
                status=r["status"],
                is_public=r.get("is_public", True),
            )
            for r in active_rooms
        ]
    except Exception as e:
        logger.error(f"Error listing available public rooms: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail="Failed to retrieve available public rooms")


@router.post("/rooms/create")
async def preview_create_room(req: CreateRoomRequest):
    """Validates room creation request and generates a unique room code."""
    generated_code = room_manager.generate_room_code()
    return {
        "success": True,
        "message": "Room initialized for multiplayer",
        "room_code": generated_code,
        "host": req.player_name,
        "max_players": req.max_players or 12,
        "is_public": req.is_public,
        "note": "Connect to WebSocket to complete lobby creation",
    }


@router.post("/rooms/join")
async def preview_join_room(req: JoinRoomRequest):
    """Validates room join code request before connection."""
    code = req.room_code.strip().upper()
    if len(code) < 4:
        raise HTTPException(status_code=400, detail="Please enter a valid room code.")

    room = room_manager.get_room(code)
    if not room:
        raise HTTPException(status_code=404, detail="Room doesn't exist.")

    if room.is_full:
        raise HTTPException(status_code=400, detail="Room Full.")

    status_val = room.status.value if hasattr(room.status, "value") else str(room.status)
    if status_val != "lobby":
        raise HTTPException(status_code=400, detail="Match in Progress.")

    return {
        "success": True,
        "message": f"Successfully validated room {code}",
        "room_code": code,
        "player_name": req.player_name,
    }


def extract_client_ip(websocket: WebSocket) -> str:
    """Extracts rate-limit client IP using peer host by default,
    only reading X-Forwarded-For if connection originates from an explicitly configured trusted proxy (SEC-003).
    """
    peer_ip = "127.0.0.1"
    if websocket.client and websocket.client.host:
        peer_ip = websocket.client.host

    # Only inspect X-Forwarded-For if immediate peer is an explicitly configured trusted proxy
    if peer_ip in settings.trusted_proxy_list:
        forwarded = websocket.headers.get("x-forwarded-for")
        if forwarded:
            # Parse comma-separated list and validate each candidate IP address
            for candidate in forwarded.split(","):
                clean_ip = candidate.strip()
                if clean_ip:
                    try:
                        ipaddress.ip_address(clean_ip)
                        return clean_ip
                    except ValueError:
                        continue

    return peer_ip


@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    client_ip = extract_client_ip(websocket)

    now = time.time()
    history = _ws_connection_timestamps.setdefault(client_ip, [])
    _ws_connection_timestamps[client_ip] = [t for t in history if now - t < 60.0]

    if client_ip != "testclient" and len(_ws_connection_timestamps[client_ip]) >= WS_RATE_LIMIT_PER_MINUTE:
        logger.warning(f"WebSocket rate limit exceeded for {client_ip} (SEC-003)")
        await websocket.close(code=1008, reason="Rate limit exceeded. Try again in 60s.")
        return

    _ws_connection_timestamps[client_ip].append(now)
    await manager.connect(websocket)

    # Send welcome handshake
    await manager.send_personal_message(
        {
            "type": "CONNECTION_ESTABLISHED",
            "message": "Connected to GREEN LIGHT AND RED LIGHT game gateway",
            "active_clients": manager.connection_count,
        },
        websocket,
    )

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type", "UNKNOWN")
            payload = data.get("payload", {})

            if msg_type == WebSocketAction.PING or msg_type == "PING":
                await manager.send_personal_message(
                    {
                        "type": "PONG",
                        "timestamp": utc_now().isoformat(),
                        "echo": payload if isinstance(payload, (str, int)) else data.get("payload"),
                    },
                    websocket,
                )

            elif msg_type == WebSocketAction.CREATE_ROOM:
                raw_name = str(payload.get("player_name") or "Contestant 456")
                try:
                    max_players = int(payload.get("max_players", 12))
                except (ValueError, TypeError):
                    max_players = 12
                try:
                    player_name = validate_player_name(raw_name)
                    is_public = bool(payload.get("is_public", False))
                    room, player = await room_manager.create_room(
                        player_name=player_name, websocket=websocket, max_players=max_players, is_public=is_public
                    )
                    await manager.send_personal_message(
                        {
                            "type": WebSocketAction.ROOM_JOINED,
                            "payload": {
                                "room_code": room.room_code,
                                "player_id": player.id,
                                "reconnect_token": player.reconnect_token,
                                "is_host": True,
                                "player_name": player.name,
                                "player_number": player.number,
                                "room_state": room.get_room_state_update().model_dump(),
                            },
                        },
                        websocket,
                    )
                except ValueError as ve:
                    logger.warning(f"Invalid player name in create_room: {ve}")
                    await manager.send_personal_message(
                        {
                            "type": WebSocketAction.ERROR,
                            "payload": {"message": str(ve), "code": "INVALID_PLAYER_NAME"},
                        },
                        websocket,
                    )
                except Exception as e:
                    logger.error(f"Failed to create room: {e}")
                    await manager.send_personal_message(
                        {
                            "type": WebSocketAction.ERROR,
                            "payload": {"message": str(e), "code": "CREATE_ROOM_FAILED"},
                        },
                        websocket,
                    )

            elif msg_type == WebSocketAction.JOIN_ROOM:
                room_code = str(payload.get("room_code") or "").strip().upper()
                raw_name = str(payload.get("player_name") or "Contestant 456")
                try:
                    player_name = validate_player_name(raw_name)
                    room, player = await room_manager.join_room(
                        room_code=room_code, player_name=player_name, websocket=websocket
                    )
                    # Notify joining player
                    await manager.send_personal_message(
                        {
                            "type": WebSocketAction.ROOM_JOINED,
                            "payload": {
                                "room_code": room.room_code,
                                "player_id": player.id,
                                "reconnect_token": player.reconnect_token,
                                "is_host": player.is_host,
                                "player_name": player.name,
                                "player_number": player.number,
                                "room_state": room.get_room_state_update().model_dump(),
                            },
                        },
                        websocket,
                    )
                    # Broadcast to other players in room
                    await room.broadcast(
                        {
                            "type": WebSocketAction.PLAYER_JOINED,
                            "payload": {
                                "player": player.to_summary().model_dump(),
                                "room_state": room.get_room_state_update().model_dump(),
                            },
                        },
                        exclude_id=player.id,
                    )
                except ValueError as ve:
                    err_text = str(ve)
                    if "does not exist" in err_text or "not exist" in err_text:
                        display_msg = "Room doesn't exist."
                    elif "is full" in err_text or "full" in err_text.lower():
                        display_msg = "Room Full."
                    elif "already in progress" in err_text or "in progress" in err_text.lower():
                        display_msg = "Match in Progress."
                    elif "Player name" in err_text:
                        display_msg = err_text
                    else:
                        display_msg = err_text

                    err_code = "INVALID_PLAYER_NAME" if "Player name" in err_text else "JOIN_ROOM_FAILED"
                    logger.warning(f"Validation failure in join_room: {display_msg} (code={err_code})")
                    await manager.send_personal_message(
                        {
                            "type": WebSocketAction.ERROR,
                            "payload": {"message": display_msg, "code": err_code},
                        },
                        websocket,
                    )
                except Exception as e:
                    err_text = str(e)
                    if "does not exist" in err_text or "not exist" in err_text:
                        display_msg = "Room doesn't exist."
                    elif "is full" in err_text or "full" in err_text.lower():
                        display_msg = "Room Full."
                    elif "already in progress" in err_text or "in progress" in err_text.lower():
                        display_msg = "Match in Progress."
                    else:
                        display_msg = "Unable to join room. Please check the code and try again."

                    logger.warning(f"Failed to join room '{room_code}': {display_msg} ({e})")
                    await manager.send_personal_message(
                        {
                            "type": WebSocketAction.ERROR,
                            "payload": {"message": display_msg, "code": "JOIN_ROOM_FAILED"},
                        },
                        websocket,
                    )

            elif msg_type == "RECONNECT_ROOM" or msg_type == WebSocketAction.RECONNECT_ROOM:
                room_code = str(payload.get("room_code") or "").strip().upper()
                player_id = str(payload.get("player_id") or "").strip()
                reconnect_token = str(payload.get("reconnect_token") or "").strip() or None

                try:
                    room, player = await room_manager.reconnect_player(
                        room_code, player_id, websocket, reconnect_token=reconnect_token
                    )
                    room_state_update = room.get_room_state_update()
                    now = time.time()
                    await manager.send_personal_message(
                        {
                            "type": WebSocketAction.RECONNECTED,
                            "payload": {
                                "player_id": player.id,
                                "player_name": player.name,
                                "player_number": player.number,
                                "reconnect_token": player.reconnect_token,
                                "is_host": player.is_host,
                                "status": (PlayerStatus.GHOST if player.is_ghost else player.status).value,
                                "is_frozen": player.is_frozen,
                                "frozen_until": round(player.frozen_until, 3) if player.is_frozen else 0.0,
                                "frozen_remaining_seconds": max(0.0, round(player.frozen_until - now, 2)) if player.is_frozen else 0.0,
                                "game_phase": room.game_phase,
                                "match_time_remaining": round(room.match_time_remaining, 1),
                                "server_time": now,
                                "phase_elapsed_seconds": room_state_update.phase_elapsed_seconds,
                                "room_state": room_state_update.model_dump(),
                            },
                        },
                        websocket,
                    )
                except Exception as e:
                    logger.warning(f"Reconnection failed for {player_id} in {room_code}: {e}")
                    await manager.send_personal_message(
                        {
                            "type": WebSocketAction.ERROR,
                            "payload": {"message": str(e), "code": "RECONNECT_FAILED"},
                        },
                        websocket,
                    )

            elif msg_type == WebSocketAction.LEAVE_ROOM:
                player_id = room_manager.get_player_id_by_ws(websocket)
                if player_id:
                    await room_manager.leave_player(player_id)
                await manager.send_personal_message(
                    {"type": "ROOM_LEFT", "payload": {"success": True}},
                    websocket,
                )

            elif msg_type == WebSocketAction.SET_READY:
                player_id = room_manager.get_player_id_by_ws(websocket)
                if player_id:
                    room = room_manager.get_room_by_player_id(player_id)
                    if room:
                        is_ready = payload.get("is_ready", True)
                        room.set_player_ready(player_id, is_ready)
                        await room.broadcast({
                            "type": WebSocketAction.ROOM_STATE_UPDATE,
                            "payload": room.get_room_state_update().model_dump(),
                        })

            elif msg_type == WebSocketAction.UPDATE_NAME or msg_type == "UPDATE_NAME":
                player_id = room_manager.get_player_id_by_ws(websocket)
                if player_id:
                    room = room_manager.get_room_by_player_id(player_id)
                    if room:
                        raw_name = payload.get("player_name", "")
                        try:
                            clean_name = validate_player_name(raw_name)
                            player = room.players.get(player_id)
                            if player:
                                player.name = clean_name
                                await room.broadcast({
                                    "type": WebSocketAction.ROOM_STATE_UPDATE,
                                    "payload": room.get_room_state_update().model_dump(),
                                })
                        except ValueError as ve:
                            await manager.send_personal_message(
                                {
                                    "type": WebSocketAction.ERROR,
                                    "payload": {"message": str(ve), "code": "INVALID_PLAYER_NAME"},
                                },
                                websocket,
                            )

            elif msg_type == WebSocketAction.START_MATCH:
                player_id = room_manager.get_player_id_by_ws(websocket)
                room = room_manager.get_room_by_player_id(player_id) if player_id else None
                if not player_id or not room:
                    await manager.send_personal_message(
                        {
                            "type": WebSocketAction.ERROR,
                            "payload": {"message": "You are not in an active room", "code": "NOT_IN_ROOM"},
                        },
                        websocket,
                    )
                else:
                    try:
                        await room.start_match(player_id)
                    except Exception as e:
                        logger.warning(f"Start match error in room {room.room_code}: {e}")
                        await manager.send_personal_message(
                            {
                                "type": WebSocketAction.ERROR,
                                "payload": {"message": str(e), "code": "START_MATCH_FAILED"},
                            },
                            websocket,
                        )

            elif msg_type == WebSocketAction.PLAYER_UPDATE:
                player_id = room_manager.get_player_id_by_ws(websocket)
                if player_id:
                    room = room_manager.get_room_by_player_id(player_id)
                    if room:
                        status_str = room.status.value if hasattr(room.status, "value") else str(room.status)
                        if status_str in ("in_progress", "countdown"):
                            try:
                                transform = PlayerTransformPayload(**payload)
                                await room.handle_player_transform(player_id, transform)
                            except Exception as e:
                                logger.debug(f"Invalid transform payload: {e}")

            elif msg_type == WebSocketAction.FREEZE_REQUEST or msg_type == "FREEZE_REQUEST":
                player_id = room_manager.get_player_id_by_ws(websocket)
                if player_id:
                    room = room_manager.get_room_by_player_id(player_id)
                    if room:
                        target_id = payload.get("target_id", "")
                        await room.handle_freeze_request(player_id, target_id)

            elif msg_type == WebSocketAction.SET_ROOM_VISIBILITY or msg_type == "SET_ROOM_VISIBILITY":
                player_id = room_manager.get_player_id_by_ws(websocket)
                if player_id:
                    room = room_manager.get_room_by_player_id(player_id)
                    if room:
                        is_public = bool(payload.get("is_public", False))
                        try:
                            room.set_room_visibility(player_id, is_public)
                        except Exception as e:
                            await manager.send_personal_message(
                                {
                                    "type": WebSocketAction.ERROR,
                                    "payload": {"message": str(e), "code": "VISIBILITY_FAILED"},
                                },
                                websocket,
                            )

            elif msg_type in (WebSocketAction.RETURN_TO_LOBBY, "RETURN_TO_LOBBY", "PLAYER_RETURN_TO_LOBBY"):
                player_id = room_manager.get_player_id_by_ws(websocket)
                if player_id:
                    room = room_manager.get_room_by_player_id(player_id)
                    if room:
                        room.player_return_to_lobby(player_id)

            elif msg_type in ("REMATCH_REQUEST", "RESET_TO_LOBBY", "RESET_ROOM"):
                player_id = room_manager.get_player_id_by_ws(websocket)
                if player_id:
                    room = room_manager.get_room_by_player_id(player_id)
                    if room:
                        try:
                            if player_id == room.host_id:
                                room.reset_to_lobby(player_id)
                            else:
                                room.player_return_to_lobby(player_id)
                        except ValueError as ve:
                            logger.warning(f"Premature rematch/reset rejected in room {room.room_code}: {ve}")
                            await manager.send_personal_message(
                                {
                                    "type": WebSocketAction.ERROR,
                                    "payload": {"message": str(ve), "code": "REMATCH_PREMATURE_REJECTED"},
                                },
                                websocket,
                            )
                        except Exception as e:
                            logger.warning(f"Reset error in room {room.room_code}: {e}")
                            await manager.send_personal_message(
                                {
                                    "type": WebSocketAction.ERROR,
                                    "payload": {"message": str(e), "code": "RESET_FAILED"},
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
        await room_manager.handle_disconnect(websocket)
        manager.disconnect(websocket)
    except Exception as e:
        logger.error(f"WebSocket error: {e}")
        await room_manager.handle_disconnect(websocket)
        manager.disconnect(websocket)

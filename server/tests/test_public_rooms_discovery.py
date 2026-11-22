import pytest
from httpx import AsyncClient, ASGITransport
from server.app.main import app
from server.app.game.manager import room_manager
from server.app.config import settings


@pytest.mark.anyio
async def test_public_rooms_discovery_filters_private_rooms():
    """Verify that public rooms are listed in /api/rooms and private rooms are strictly excluded."""
    # Create a mock public room and a mock private room directly in manager
    pub_room_code = room_manager.generate_room_code()
    priv_room_code = room_manager.generate_room_code()

    from server.app.game.room import GameRoom

    pub_room = GameRoom(room_code=pub_room_code, host_id="host_pub", max_players=8, is_public=True)
    pub_room.add_player("host_pub", "PublicHost", None)

    priv_room = GameRoom(room_code=priv_room_code, host_id="host_priv", max_players=6, is_public=False)
    priv_room.add_player("host_priv", "PrivateHost", None)

    room_manager.rooms[pub_room_code] = pub_room
    room_manager.rooms[priv_room_code] = priv_room

    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            res = await client.get("/api/rooms")
            assert res.status_code == 200
            rooms = res.json()
            assert isinstance(rooms, list)

            room_codes = [r["room_code"] for r in rooms]
            assert pub_room_code in room_codes, "Public room must be visible in discovery"
            assert priv_room_code not in room_codes, "Private room must NEVER be visible in public discovery"

            pub_entry = next(r for r in rooms if r["room_code"] == pub_room_code)
            assert pub_entry["host_name"] == "PublicHost"
            assert pub_entry["player_count"] == 1
            assert pub_entry["max_players"] == 8
            assert pub_entry["is_public"] is True
            assert pub_entry["status"] == "lobby"
    finally:
        room_manager.rooms.pop(pub_room_code, None)
        room_manager.rooms.pop(priv_room_code, None)


@pytest.mark.anyio
async def test_cors_allows_deployed_frontend_platforms():
    """Verify that CORS middleware allows standard frontend hosting platforms (Vercel, Netlify, Render, Railway, Pages)."""
    test_origins = [
        "https://laststep.vercel.app",
        "https://my-game.netlify.app",
        "https://laststep-frontend.onrender.com",
        "https://my-app.up.railway.app",
        "https://laststep.pages.dev",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
        for origin in test_origins:
            # 1. Preflight OPTIONS request
            options_res = await client.options(
                "/api/rooms",
                headers={
                    "Origin": origin,
                    "Access-Control-Request-Method": "GET",
                    "Access-Control-Request-Headers": "Cache-Control",
                },
            )
            assert options_res.status_code == 200, f"OPTIONS failed for {origin}"
            assert options_res.headers.get("access-control-allow-origin") == origin, (
                f"Missing Access-Control-Allow-Origin header for {origin}"
            )
            assert options_res.headers.get("access-control-allow-credentials") == "true"

            # 2. Actual GET request
            get_res = await client.get(
                "/api/rooms",
                headers={"Origin": origin},
            )
            assert get_res.status_code == 200
            assert get_res.headers.get("access-control-allow-origin") == origin
            assert get_res.headers.get("access-control-allow-credentials") == "true"


@pytest.mark.anyio
async def test_rooms_api_response_headers_and_structure():
    """Verify response headers (no-cache) and expected payload structure."""
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
        res = await client.get("/api/rooms")
        assert res.status_code == 200
        assert "no-cache" in res.headers.get("cache-control", "").lower()
        assert "no-store" in res.headers.get("cache-control", "").lower()
        assert res.headers.get("content-type", "").startswith("application/json")
        data = res.json()
        assert isinstance(data, list)

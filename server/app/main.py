import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from server.app.config import settings
from server.app.api.routes import router as api_router

# Configure logging
logging.basicConfig(
    level=logging.INFO if settings.DEBUG else logging.WARNING,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("last_step")


@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info(f"Starting GREEN LIGHT AND RED LIGHT Game Server (Env: {settings.ENVIRONMENT})")
    logger.info(f"Allowed CORS origins: {settings.cors_origin_list}")
    yield
    logger.info("Shutting down GREEN LIGHT AND RED LIGHT Game Server...")


app = FastAPI(
    title="GREEN LIGHT AND RED LIGHT - Survival Game Server",
    description="Backend API and WebSocket Gateway for the GREEN LIGHT AND RED LIGHT 3D Multiplayer Game",
    version="1.0.0",
    lifespan=lifespan,
)

# Configure CORS - Explicit allowed origins + standard hosting platforms + LAN & tunnel regex without wildcard credentials vulnerability (SEC-001)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=(
        r"^https?://([a-zA-Z0-9-]+\.)*("
        r"vercel\.app|netlify\.app|onrender\.com|railway\.app|fly\.dev|"
        r"pages\.dev|github\.io|localhost|127\.0\.0\.1|"
        r"ngrok(-free)?\.app|loca\.lt|trycloudflare\.com"
        r")(:\d+)?$"
        r"|^https?://(192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$"
    ),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS", "PATCH"],
    allow_headers=["*"],
)

# Include API routes
app.include_router(api_router, prefix="/api")


@app.get("/")
async def root():
    return {
        "game": "GREEN LIGHT AND RED LIGHT",
        "status": "online",
        "docs_url": "/docs",
        "health_check": "/api/health",
        "websocket_endpoint": "/api/ws",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("server.app.main:app", host=settings.HOST, port=settings.PORT, reload=settings.DEBUG)

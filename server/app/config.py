import os
from typing import List, Optional
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    HOST: str = "0.0.0.0"
    PORT: int = 8001
    DEBUG: bool = True
    ENVIRONMENT: str = "development"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000,http://localhost:4173,http://127.0.0.1:4173"
    ALLOWED_ORIGINS: Optional[str] = None
    TRUSTED_PROXIES: str = "127.0.0.1,::1,testclient"
    MAX_PLAYERS_PER_ROOM: int = 12
    GAME_TICK_RATE_HZ: int = 30

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @property
    def cors_origin_list(self) -> List[str]:
        raw_origins = self.ALLOWED_ORIGINS or self.CORS_ORIGINS
        origins = []
        for origin in raw_origins.split(","):
            cleaned = origin.strip().rstrip("/")
            if cleaned and cleaned not in origins:
                origins.append(cleaned)
        return origins

    @property
    def trusted_proxy_list(self) -> List[str]:
        raw_proxies = self.TRUSTED_PROXIES or ""
        proxies = []
        for p in raw_proxies.split(","):
            cleaned = p.strip()
            if cleaned and cleaned not in proxies:
                proxies.append(cleaned)
        return proxies


settings = Settings()

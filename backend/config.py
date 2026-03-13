from __future__ import annotations

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

@dataclass(slots=True)
class Settings:
    app_name: str
    api_prefix: str
    jwt_secret: str
    jwt_algorithm: str
    access_token_minutes: int
    base_dir: Path
    storage_dir: Path
    uploads_dir: Path
    exports_dir: Path
    workspaces_dir: Path
    auth_db_path: Path
    cors_origins: list[str]


@lru_cache
def get_settings() -> Settings:
    base_dir = Path(__file__).resolve().parents[1]
    storage_dir = base_dir / "storage"
    settings = Settings(
        app_name="MMM Platform",
        api_prefix="/api/v1",
        jwt_secret=os.getenv("MMM_JWT_SECRET", "mmm-dev-secret-0123456789-long-secret"),
        jwt_algorithm="HS256",
        access_token_minutes=int(os.getenv("MMM_ACCESS_TOKEN_MINUTES", str(24 * 60))),
        base_dir=base_dir,
        storage_dir=storage_dir,
        uploads_dir=storage_dir / "uploads",
        exports_dir=storage_dir / "exports",
        workspaces_dir=storage_dir / "workspaces",
        auth_db_path=storage_dir / "mmm_auth.sqlite",
        cors_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    )
    settings.storage_dir.mkdir(parents=True, exist_ok=True)
    settings.uploads_dir.mkdir(parents=True, exist_ok=True)
    settings.exports_dir.mkdir(parents=True, exist_ok=True)
    settings.workspaces_dir.mkdir(parents=True, exist_ok=True)
    return settings

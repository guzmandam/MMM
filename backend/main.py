from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.auth.router import router as auth_router
from backend.config import get_settings
from backend.db.sqlite_init import initialize_sqlite
from backend.mmm.router import router as mmm_router
from backend.projects.router import router as project_router


def create_app() -> FastAPI:
    settings = get_settings()
    initialize_sqlite(settings.auth_db_path)

    app = FastAPI(title=settings.app_name)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth_router, prefix=settings.api_prefix)
    app.include_router(project_router, prefix=settings.api_prefix)
    app.include_router(mmm_router, prefix=settings.api_prefix)

    @app.get("/health")
    def healthcheck():
        return {"ok": True, "status": "healthy"}

    return app


app = create_app()

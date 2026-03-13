from __future__ import annotations

from contextlib import contextmanager

from fastapi import Depends, Header, HTTPException, status

from backend.auth.schemas import UserResponse
from backend.auth.service import decode_access_token, get_current_user as resolve_current_user
from backend.auth.sqlite_repo import AuthRepository
from backend.config import Settings, get_settings
from backend.mmm.common.duckdb_manager import DuckDBManager


def get_auth_repo(settings: Settings = Depends(get_settings)) -> AuthRepository:
    return AuthRepository(settings.auth_db_path)


def get_duckdb_manager(settings: Settings = Depends(get_settings)) -> DuckDBManager:
    return DuckDBManager(settings.workspaces_dir)


def get_current_user(
    authorization: str | None = Header(default=None),
    repo: AuthRepository = Depends(get_auth_repo),
    settings: Settings = Depends(get_settings),
) -> UserResponse:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    token = authorization.removeprefix("Bearer ").strip()
    return resolve_current_user(repo, settings, token)


@contextmanager
def _workspace_context(user_id: str, manager: DuckDBManager):
    with manager.connection(user_id) as conn:
        yield conn


def get_workspace_connection(
    user: UserResponse = Depends(get_current_user),
    manager: DuckDBManager = Depends(get_duckdb_manager),
):
    with manager.connection(user.id) as conn:
        yield conn


def get_token_payload(
    authorization: str | None = Header(default=None),
    settings: Settings = Depends(get_settings),
) -> dict:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    token = authorization.removeprefix("Bearer ").strip()
    return decode_access_token(settings, token)

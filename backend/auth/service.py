from __future__ import annotations

import hashlib
import hmac
import os
import uuid
from datetime import UTC, datetime, timedelta

import jwt
from fastapi import HTTPException, status

from backend.auth.schemas import UserResponse
from backend.auth.sqlite_repo import AuthRepository
from backend.config import Settings


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return f"{salt.hex()}:{derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    salt_hex, hash_hex = stored_hash.split(":")
    salt = bytes.fromhex(salt_hex)
    derived = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, 120_000)
    return hmac.compare_digest(derived.hex(), hash_hex)


def create_access_token(settings: Settings, user_id: str, session_id: str) -> str:
    now = datetime.now(UTC)
    expires_at = now + timedelta(minutes=settings.access_token_minutes)
    payload = {
        "sub": user_id,
        "jti": session_id,
        "iat": int(now.timestamp()),
        "exp": int(expires_at.timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(settings: Settings, token: str) -> dict:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    except jwt.InvalidTokenError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token") from exc


def register_user(repo: AuthRepository, email: str, display_name: str, password: str) -> UserResponse:
    if repo.get_user_by_email(email):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")
    record = repo.create_user(str(uuid.uuid4()), email, display_name, hash_password(password))
    return UserResponse(id=record.id, email=record.email, display_name=record.display_name)


def login_user(repo: AuthRepository, settings: Settings, email: str, password: str) -> tuple[str, UserResponse]:
    record = repo.get_user_by_email(email)
    if not record or not verify_password(password, record.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    session_id = str(uuid.uuid4())
    expires_at = datetime.now(UTC) + timedelta(minutes=settings.access_token_minutes)
    repo.create_session(session_id, record.id, expires_at)
    token = create_access_token(settings, record.id, session_id)
    user = UserResponse(id=record.id, email=record.email, display_name=record.display_name)
    return token, user


def get_current_user(repo: AuthRepository, settings: Settings, token: str) -> UserResponse:
    payload = decode_access_token(settings, token)
    if not repo.is_session_valid(payload["jti"]):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Session expired")
    record = repo.get_user_by_id(payload["sub"])
    if not record:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return UserResponse(id=record.id, email=record.email, display_name=record.display_name)

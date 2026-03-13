from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime

from backend.db.sqlite_init import sqlite_connection


@dataclass(slots=True)
class UserRecord:
    id: str
    email: str
    display_name: str
    password_hash: str


class AuthRepository:
    def __init__(self, db_path):
        self.db_path = db_path

    def create_user(self, user_id: str, email: str, display_name: str, password_hash: str) -> UserRecord:
        with sqlite_connection(self.db_path) as conn:
            conn.execute(
                """
                INSERT INTO users (id, email, display_name, password_hash)
                VALUES (?, ?, ?, ?)
                """,
                (user_id, email, display_name, password_hash),
            )
        return UserRecord(id=user_id, email=email, display_name=display_name, password_hash=password_hash)

    def get_user_by_email(self, email: str) -> UserRecord | None:
        with sqlite_connection(self.db_path) as conn:
            row = conn.execute(
                "SELECT id, email, display_name, password_hash FROM users WHERE email = ?",
                (email,),
            ).fetchone()
        if not row:
            return None
        return UserRecord(**dict(row))

    def get_user_by_id(self, user_id: str) -> UserRecord | None:
        with sqlite_connection(self.db_path) as conn:
            row = conn.execute(
                "SELECT id, email, display_name, password_hash FROM users WHERE id = ?",
                (user_id,),
            ).fetchone()
        if not row:
            return None
        return UserRecord(**dict(row))

    def create_session(self, session_id: str, user_id: str, expires_at: datetime) -> None:
        with sqlite_connection(self.db_path) as conn:
            conn.execute(
                """
                INSERT INTO sessions (id, user_id, expires_at)
                VALUES (?, ?, ?)
                """,
                (session_id, user_id, expires_at.isoformat()),
            )

    def revoke_session(self, session_id: str) -> None:
        with sqlite_connection(self.db_path) as conn:
            conn.execute("UPDATE sessions SET revoked = 1 WHERE id = ?", (session_id,))

    def is_session_valid(self, session_id: str) -> bool:
        with sqlite_connection(self.db_path) as conn:
            row = conn.execute(
                """
                SELECT id
                FROM sessions
                WHERE id = ?
                  AND revoked = 0
                  AND expires_at > datetime('now')
                """,
                (session_id,),
            ).fetchone()
        return row is not None

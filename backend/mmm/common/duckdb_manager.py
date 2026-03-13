from __future__ import annotations

import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

import duckdb

from backend.db.duckdb_init import initialize_duckdb_connection


class DuckDBManager:
    _locks_guard = threading.Lock()
    _workspace_locks: dict[str, threading.RLock] = {}

    def __init__(self, base_dir: Path) -> None:
        self.base_dir = base_dir
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def workspace_path(self, user_id: str) -> Path:
        return self.base_dir / f"{user_id}.duckdb"

    @classmethod
    def _get_workspace_lock(cls, user_id: str) -> threading.RLock:
        with cls._locks_guard:
            lock = cls._workspace_locks.get(user_id)
            if lock is None:
                lock = threading.RLock()
                cls._workspace_locks[user_id] = lock
            return lock

    @contextmanager
    def connection(self, user_id: str) -> Iterator[duckdb.DuckDBPyConnection]:
        db_path = self.workspace_path(user_id)
        workspace_lock = self._get_workspace_lock(user_id)
        with workspace_lock:
            conn = duckdb.connect(str(db_path))
            try:
                initialize_duckdb_connection(conn)
                yield conn
            finally:
                conn.close()

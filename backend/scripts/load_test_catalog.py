#!/usr/bin/env python3
"""Load the labelled test goods once (owner order 2026-12-23) and switch them on.

Runs at container start. Does nothing in production, in tests, or when the goods were loaded before, so switching the
test catalog off in the admin API stays off after a restart. Usage: python -m scripts.load_test_catalog [--force]
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import load_settings  # noqa: E402
from app.core.db import make_backend  # noqa: E402
from app.core.migrator import _split_pg_statements  # noqa: E402
from app.services import test_catalog  # noqa: E402

DATA = Path(test_catalog.__file__).with_name("test_catalog.sql")


def load(db) -> dict | None:
    with db.write_transaction() as conn:
        if conn.execute("SELECT COUNT(*) AS n FROM test_catalog").fetchone()["n"]:
            return None
        for statement in _split_pg_statements(DATA.read_text(encoding="utf-8")):
            conn.execute(statement)
        return test_catalog.switch(conn, True)


def main() -> int:
    if os.environ.get("APP_ENV") != "staging" and "--force" not in sys.argv:
        print("test catalog: skipped (only on the staging-mode site)")
        return 0
    result = load(make_backend(load_settings().database_url))
    print("test catalog:", result or "already loaded")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

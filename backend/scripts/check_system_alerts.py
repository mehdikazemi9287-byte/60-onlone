#!/usr/bin/env python3
"""Send the technical alerts whose rule was reached (system_alert_rules). Safe to run repeatedly: one notice per rule and window."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import load_settings  # noqa: E402
from app.core.db import Database, make_backend  # noqa: E402
from app.services import site_ops_service  # noqa: E402


def main() -> int:
    settings = load_settings()
    db = make_backend(settings.database_url)
    with db.write_transaction() as conn:
        sent = site_ops_service.check_alerts(conn)
    print(f"sent {sent} alert(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

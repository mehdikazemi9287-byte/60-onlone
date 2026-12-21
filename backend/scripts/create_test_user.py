#!/usr/bin/env python3
"""Create a QA test customer (no SMS needed).  python -m scripts.create_test_user [email] ["full name"]
A random password is generated and printed ONCE on the server terminal; nothing is stored elsewhere.
An existing user is never changed or deleted (the command just reports it)."""
from __future__ import annotations

import secrets
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import load_settings  # noqa: E402
from app.core.db import make_backend  # noqa: E402
from app.core.errors import ConflictError  # noqa: E402
from app.services import auth_service  # noqa: E402


def main(argv: list[str]) -> int:
    email = argv[0] if argv else "qa-test@60online.ir"
    name = argv[1] if len(argv) > 1 else "کاربر آزمون QA"
    db = make_backend(load_settings().database_url)
    pw = secrets.token_urlsafe(16)
    try:
        auth_service.register(db, email=email, password=pw, full_name=name, role="customer")
    except ConflictError:
        print("کاربر با این ایمیل از قبل هست؛ چیزی تغییر نکرد")
        return 0
    print(f"کاربر آزمون ساخته شد\nایمیل: {email}\nرمز (فقط همین یک بار): {pw}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

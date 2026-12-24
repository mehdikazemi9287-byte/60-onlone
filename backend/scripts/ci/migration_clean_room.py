"""CI: migrations from empty DB — FK + integrity + idempotency (SQLite)."""
import sys, tempfile
sys.path.insert(0, ".")
from app.core.db import make_backend
from app.core.migrator import upgrade, current_version
tmp = tempfile.mkdtemp()
db = make_backend(f"sqlite:///{tmp}/ci.db")
first = upgrade(db)
with db.read_transaction() as conn:
    fk = conn.execute("PRAGMA foreign_key_check").fetchall()
    integrity = conn.execute("PRAGMA integrity_check").fetchall()
head = current_version(db)
second = upgrade(db)
assert len(fk) == 0, f"FK violations: {fk[:5]}"
assert integrity[0][0] == "ok", f"Integrity: {integrity}"
assert second == [], f"Non-idempotent migrations: {second}"
print(f"Migrations: {len(first)} applied, head={head}, FK=0, idempotent=OK")

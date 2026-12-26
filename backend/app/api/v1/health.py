"""Health, liveness, and readiness endpoints — Phase 8 Observability.

Three endpoints:
  GET /api/v1/health         — combined liveness + readiness (backward compat)
  GET /api/v1/health/live    — liveness probe: is the process alive?
  GET /api/v1/health/ready   — readiness probe: can the service handle traffic?
                               Checks DB reachability and migration version.
  GET /api/v1/metrics        — admin-only Prometheus-compatible text metrics

Readiness correctness (Blocker 5):
  - Determines the expected migration head from the migration directory.
  - Returns 503 if DB schema is behind expected head.
  - Returns 503 if migration metadata is corrupt or DB is unreachable.
  - NEVER exposes raw exception text in responses.
"""
from __future__ import annotations

import json
import logging
import os
import re

from flask import Blueprint, current_app, jsonify, request

from app.core.deps import get_db, require_auth
from app.core.migrator import MIGRATIONS_DIR, current_version, discover

logger = logging.getLogger(__name__)

bp = Blueprint("health", __name__, url_prefix="/api/v1")


def _expected_head() -> str | None:
    """Return the highest migration version from the migrations directory.

    Returns None if the directory is empty or an error occurs.
    Raises on truly unexpected errors so readiness can return 503.
    """
    migrations = discover(MIGRATIONS_DIR)
    if not migrations:
        return None
    # discover() returns sorted list; last element is highest version
    return migrations[-1][0]


def _runtime_modes() -> dict:
    """Non-secret runtime switches an operator must be able to see at a glance."""
    from app.adapters.logistics.registry import mock_carrier_status
    from app.core.deps import get_settings
    from app.services.checkout_service import card_payment_mode
    settings = get_settings()
    return {
        "environment": settings.app_env,
        "payment": {"card_provider": settings.payment_provider,
                    "card_mode": card_payment_mode(settings.payment_provider)},
        "mock_carrier": mock_carrier_status(),
    }


_SHA_RE = re.compile(r"^[0-9a-f]{7,40}$")


def _build_sha() -> str:
    """Git commit the running container was deployed from (env GIT_SHA, set by
    deploy/sqlite-upgrade.sh). Anything that is not a hex commit id reads "unknown"."""
    value = (os.environ.get("GIT_SHA") or "").strip().lower()
    return value if _SHA_RE.match(value) else "unknown"


_REASON_RE = re.compile(r"^[A-Za-z0-9_.:;> -]{1,900}$")
_REHEARSAL_RE = re.compile(r"^(passed|failed-[a-z]{1,12})-\d{8}$")


def _database_facts(db) -> dict:
    """Engine name and the one-word result of the last PostgreSQL rehearsal (deploy/pg-rehearsal.sh)."""
    facts = {"database_engine": "postgresql" if type(db).__name__ == "PostgreSQLBackend" else "sqlite"}
    if facts["database_engine"] == "postgresql":  # last nightly dump: "ok-<date>" or "failed-<date>" (deploy/pg-live.sh nightly); absent before the first one
        try:
            with open(os.environ.get("PG_BACKUP_STATUS", "/data/ops/pg-backup.status"), encoding="ascii") as f:
                word = f.read(32).strip()
            if re.fullmatch(r"(ok|failed)-\d{8}", word):
                facts["pg_backup"] = word
        except (OSError, ValueError):
            pass
    try:
        with open(os.environ.get("PG_REHEARSAL_STATUS", "/data/ops/pg-rehearsal.status"), encoding="ascii") as f:
            word = f.read(64).strip()
        if _REHEARSAL_RE.match(word):
            facts["pg_rehearsal"] = word
        if word.startswith("failed-data-"):
            with open(f.name + ".reason", encoding="ascii") as f:  # names and counts only, see sqlite_to_pg_data.diagnose
                reason = f.read(1000).strip()
            if _REASON_RE.match(reason):
                facts["pg_rehearsal_reason"] = reason
    except (OSError, ValueError):
        pass
    return facts


def _pooya_sync(db) -> dict:
    """Last pooyapro.com run (scripts/sync_pooya_protein.py): when, and either its counts or the kind of error. Absent until a run is recorded."""
    r = db.query_one("SELECT entity_id, metadata_json, created_at FROM audit_logs WHERE action='catalog.pooya_sync' ORDER BY id DESC LIMIT 1")
    if not r:
        return {}
    meta = json.loads(r["metadata_json"] or "{}")
    return {"pooya_sync": {"at": r["created_at"], "ok": r["entity_id"] == "run", **{k: meta[k] for k in ("site", "added", "priced", "error") if k in meta}}}


@bp.get("/health")
def health():
    """Combined health check — backward compatible."""
    try:
        db = get_db()
        db.query_one("SELECT 1")
        schema_version = current_version(db)
        return jsonify(
            {
                "status": "ok",
                "database": "reachable",
                "schema_version": schema_version,
                **_database_facts(db),
                **_runtime_modes(),
                "build_sha": _build_sha(),
                **_pooya_sync(db),
            }
        )
    except Exception:
        logger.exception("health check failed")
        return jsonify({"status": "error", "database": "unreachable"}), 503


@bp.get("/health/live")
def liveness():
    """Liveness probe.

    Returns 200 if the process is alive and Flask is responding.
    Does NOT check the database — a DB outage should not cause a container restart.
    """
    return jsonify({"status": "alive"})


@bp.get("/health/ready")
def readiness():
    """Readiness probe.

    Returns 200 only when the service is ready to handle traffic:
      - Database is reachable
      - Schema is at the expected migration head (not behind)

    Returns 503 if:
      - DB is unreachable
      - Schema version is behind expected head
      - Migration metadata is corrupt or missing
      - Expected head cannot be determined

    NEVER exposes raw exception text (Blocker 3).
    """
    try:
        db = get_db()
        # Verify DB is reachable
        try:
            db.query_one("SELECT 1")
        except Exception:
            logger.exception("readiness: DB unreachable")
            return jsonify({"status": "not_ready", "reason": "database_unreachable"}), 503

        # Determine expected head from migration directory
        try:
            expected = _expected_head()
        except Exception:
            logger.exception("readiness: failed to discover migration head")
            return jsonify({"status": "not_ready", "reason": "migration_discovery_failed"}), 503

        if expected is None:
            logger.error("readiness: no migrations found in directory")
            return jsonify({"status": "not_ready", "reason": "no_migrations_found"}), 503

        # Get current applied version
        try:
            actual = current_version(db)
        except Exception:
            logger.exception("readiness: failed to read schema_migrations")
            return jsonify({"status": "not_ready", "reason": "migration_metadata_corrupt"}), 503

        if actual is None or actual < expected:
            logger.warning(
                "readiness: schema behind — actual=%s expected=%s", actual, expected
            )
            return jsonify({
                "status": "not_ready",
                "reason": "schema_behind",
                "schema_version": actual,
                "expected_version": expected,
            }), 503

        return jsonify({
            "status": "ready",
            "schema_version": actual,
            "expected_version": expected,
        })

    except Exception:
        logger.exception("readiness: unexpected error")
        return jsonify({"status": "not_ready", "reason": "internal_error"}), 503


@bp.get("/metrics")
@require_auth("admin")
def metrics_endpoint():
    """Prometheus-compatible text metrics — admin only.

    Sensitive operational data. Protected by admin role requirement.
    """
    m = current_app.extensions.get("metrics")
    if m is None:
        return "# no metrics collector configured\n", 200, {"Content-Type": "text/plain; charset=utf-8"}
    return m.text_export(), 200, {"Content-Type": "text/plain; charset=utf-8"}

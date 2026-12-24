"""Internal staff roles, login unlock and second-factor reset (super-admin console).

Super-admin = users.role 'admin' (unchanged). Staff roles live in staff_role_assignments and are
granted/revoked here with a reason; every change is written to audit_logs in the same transaction.
"""
from __future__ import annotations

from flask import Blueprint, current_app, jsonify, request

from app.core import staff_access
from app.core.deps import client_ip, current_user, get_db, require_auth, still_authorized
from app.core.errors import ConflictError, NotFoundError, PermissionError_, ValidationError
from app.services import audit_service, auth_service, mfa_service, staff_account_service
from app.services.revocation_service import invalidate_all_tokens_for_user

bp = Blueprint("admin_staff", __name__, url_prefix="/api/v1/admin")

STAFF_ELIGIBLE_PLATFORM_ROLES = ("customer", "employee")


def _body() -> dict:
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    return d


def _reason(d: dict) -> str:
    r = d.get("reason")
    if not isinstance(r, str) or not 3 <= len(r.strip()) <= 500:
        raise ValidationError("دلیل تغییر الزامی است (۳ تا ۵۰۰ نویسه)")
    return r.strip()


def _user(conn, uid: int):
    row = conn.execute("SELECT id, email, full_name, role, is_active FROM users WHERE id = ?", (uid,)).fetchone()
    if row is None:
        raise NotFoundError("کاربر یافت نشد")
    return row


def _detail(conn, row) -> dict:
    uid = int(row["id"])
    return {
        "user": {k: row[k] for k in ("id", "email", "full_name", "role")} | {"is_active": bool(row["is_active"])},
        "staff_roles": staff_access.active_staff_roles(conn, uid),
        "has_staff_login": conn.execute("SELECT 1 FROM staff_logins WHERE user_id=?", (uid,)).fetchone() is not None,
        "warnings": staff_access.conflicts(staff_access.active_staff_roles(conn, uid)),
        "super_admin": row["role"] == "admin",
        "mfa": mfa_service.status(conn, uid),
        "login_lockout": auth_service.lockout_status(conn, uid),
    }


def staff_guide() -> list[dict]:
    return [{"code": k, "label": v, "may": staff_access.ROLE_GUIDE[k][0], "may_not": staff_access.ROLE_GUIDE[k][1],
             "conflicts": [{"with": b if a == k else a, "why": why} for a, b, why in staff_access.CONFLICTS if k in (a, b)]}
            for k, v in staff_access.STAFF_ROLES.items()]


@bp.get("/staff")
@require_auth("admin")
def staff_overview():
    with get_db().read_transaction() as conn:
        admins = conn.execute("SELECT id, email, full_name, role, is_active FROM users WHERE role = 'admin' "
                              "ORDER BY full_name").fetchall()
        staff = conn.execute(
            "SELECT u.id, u.email, u.full_name, u.role, u.is_active FROM users u WHERE EXISTS ("
            "SELECT 1 FROM staff_role_assignments s WHERE s.user_id = u.id AND s.revoked_at IS NULL) "
            "ORDER BY u.full_name").fetchall()
        return jsonify({
            "roles": staff_guide(),
            "super_admin_label": staff_access.SUPER_ADMIN_LABEL,
            "super_admins": [_detail(conn, r) for r in admins],
            "staff": [_detail(conn, r) for r in staff],
        })


@bp.get("/staff/invites")
@require_auth("admin")
def staff_invites():
    with get_db().read_transaction() as conn:
        return jsonify({"items": staff_account_service.pending(conn)})


@bp.post("/staff/invites")
@require_auth("admin")
def staff_invite():
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        return jsonify(staff_account_service.invite(conn, actor=current_user()["id"], data=_body(), ip=client_ip())), 201


@bp.post("/staff/invites/<int:invite_id>/revoke")
@require_auth("admin")
def staff_invite_revoke(invite_id: int):
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        staff_account_service.revoke(conn, actor=current_user()["id"], invite_id=invite_id, ip=client_ip())
    return jsonify({"revoked": True})


@bp.post("/staff/users/<int:uid>/password-link")
@require_auth("admin")
def staff_password_link(uid: int):
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        return jsonify(staff_account_service.reset(conn, actor=current_user()["id"], user_id=uid, ip=client_ip())), 201


def _matrix(conn) -> dict:
    rules = [(r.rule, m) for r in current_app.url_map.iter_rules() for m in (r.methods or ()) if m not in ("HEAD", "OPTIONS")]
    return staff_access.matrix(conn, rules)


@bp.get("/staff/matrix")
@require_auth("admin")
def staff_matrix():
    with get_db().read_transaction() as conn:
        return jsonify(_matrix(conn))


@bp.put("/staff/matrix")
@require_auth("admin")
def staff_matrix_set():
    d = _body()
    role, area, level, reason = d.get("role"), d.get("area"), d.get("level"), _reason(d)
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        cell = next((r["cells"].get(area) for r in _matrix(conn)["roles"] if r["code"] == role and r["editable"]), None)
        if cell is None or level not in staff_access.LEVELS or (level == "full" and cell["standard"] == "view"):
            raise ValidationError("این تغییر ممکن نیست؛ جدول فقط دسترسی نقش را کم یا به حالت اصلی برمی‌گرداند")
        conn.execute("DELETE FROM staff_role_limits WHERE role=? AND area=?", (role, area))
        if level != cell["standard"]:
            conn.execute("INSERT INTO staff_role_limits (role, area, level, updated_by) VALUES (?,?,?,?)", (role, area, level, current_user()["id"]))
        audit_service.record(conn, action="staff.role_limit_changed", entity_type="staff_role", entity_id=role, actor_user_id=current_user()["id"],
                             ip_address=client_ip(), metadata={"area": area, "from": cell["level"], "to": level, "reason": reason})
        return jsonify(_matrix(conn))


LOGIN_EVENTS = {"user.logged_in": "ورود موفق", "user.login_failed": "رمز اشتباه", "user.login_locked": "قفل شدن حساب",
                "user.login_unlocked": "باز کردن قفل", "user.sessions_ended": "خروج از همهٔ دستگاه‌ها"}


@bp.get("/staff/logins")
@require_auth("admin")
def staff_logins():
    """Sign-in history of super-admins and staff only (customers are not listed), newest first."""
    who = request.args.get("user_id")
    if who is not None and not who.isdecimal():
        raise ValidationError("کاربر نامعتبر است")
    marks = ",".join("?" for _ in LOGIN_EVENTS)
    args: list = list(LOGIN_EVENTS)
    if who:
        args.append(who)
    with get_db().read_transaction() as conn:
        rows = conn.execute(
            f"SELECT l.id, l.action, l.ip_address, l.created_at, u.id AS user_id, u.full_name FROM audit_logs l "
            f"JOIN users u ON l.entity_id = CAST(u.id AS TEXT) WHERE l.entity_type = 'user' AND l.action IN ({marks}) "
            "AND (u.role = 'admin' OR EXISTS (SELECT 1 FROM staff_role_assignments s WHERE s.user_id = u.id AND s.revoked_at IS NULL)) "
            + ("AND l.entity_id = ? " if who else "") + "ORDER BY l.id DESC LIMIT 100", args).fetchall()
    return jsonify({"items": [{**{k: r[k] for k in ("id", "user_id", "full_name", "ip_address", "created_at", "action")},
                               "action_fa": LOGIN_EVENTS[r["action"]]} for r in rows]})


@bp.post("/staff/users/<int:uid>/end-sessions")
@require_auth("admin")
def staff_end_sessions(uid: int):
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        _user(conn, uid)
        if uid == current_user()["id"]:
            raise ConflictError("برای حساب خودتان از «تغییر رمز من» استفاده کنید")
        audit_service.record(conn, action="user.sessions_ended", entity_type="user", entity_id=uid,
                             actor_user_id=current_user()["id"], ip_address=client_ip(), metadata={})
    invalidate_all_tokens_for_user(get_db(), user_id=uid)
    return jsonify({"ended": True})


@bp.get("/staff/users/<int:uid>")
@require_auth("admin")
def staff_user(uid: int):
    with get_db().read_transaction() as conn:
        return jsonify(_detail(conn, _user(conn, uid)))


@bp.put("/staff/users/<int:uid>/roles")
@require_auth("admin")
def staff_set_roles(uid: int):
    d = _body()
    reason = _reason(d)
    roles = d.get("roles")
    if not isinstance(roles, list) or any(r not in staff_access.STAFF_ROLES for r in roles):
        raise ValidationError("فهرست نقش‌ها نامعتبر است", details={"allowed": list(staff_access.STAFF_ROLES)})
    if d.get("confirm_scope") is not True:
        raise ValidationError("تأیید محدودهٔ دسترسی لازم است")
    wanted = set(roles)
    actor = current_user()["id"]
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        row = _user(conn, uid)
        if uid == actor:
            raise ConflictError("تغییر نقش‌های حساب جاری از این صفحه مجاز نیست")
        current = set(staff_access.active_staff_roles(conn, uid))
        expected = d.get("expected_roles")
        if not isinstance(expected, list) or set(expected) != current:
            raise ConflictError("نقش‌های این کاربر تغییر کرده است؛ دوباره بارگذاری کنید")
        if wanted and row["role"] not in STAFF_ELIGIBLE_PLATFORM_ROLES:
            raise ValidationError("نقش کارکنان فقط به حساب مشتری یا کارمند داده می‌شود (مدیر ارشد همه‌چیز را دارد)")
        if wanted and not row["is_active"]:
            raise ValidationError("حساب غیرفعال نقش نمی‌گیرد")
        for role in sorted(wanted - current):
            conn.execute("INSERT INTO staff_role_assignments (user_id, role, granted_by, reason) VALUES (?,?,?,?)",
                         (uid, role, actor, reason))
        for role in sorted(current - wanted):
            conn.execute("UPDATE staff_role_assignments SET revoked_by = ?, revoked_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') "
                         "WHERE user_id = ? AND role = ? AND revoked_at IS NULL", (actor, uid, role))
        if wanted != current:
            audit_service.record(conn, action="user.staff_roles_changed", entity_type="user", entity_id=uid,
                                 actor_user_id=actor, ip_address=client_ip(),
                                 metadata={"before": sorted(current), "after": sorted(wanted), "reason": reason,
                                           "warnings": staff_access.conflicts(wanted)})
        return jsonify(_detail(conn, row))


@bp.post("/users/<int:uid>/unlock")
@require_auth("admin")  # super-admin or support staff (core.staff_access)
def user_unlock(uid: int):
    reason = _reason(_body())
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        out = auth_service.unlock(conn, user_id=uid, actor_user_id=current_user()["id"], reason=reason,
                                  ip_address=client_ip())
    return jsonify({"login_lockout": out})


@bp.post("/users/<int:uid>/mfa/reset")
@require_auth("admin")
def user_mfa_reset(uid: int):
    d = _body()
    reason = _reason(d)
    if d.get("confirm_scope") is not True:
        raise ValidationError("تأیید بازنشانی لازم است")
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        _user(conn, uid)
        mfa_service.reset(conn, user_id=uid, actor_user_id=current_user()["id"], reason=reason, ip_address=client_ip())
        out = mfa_service.status(conn, uid)
    # A reset is for a lost or compromised factor: end every session that account already holds,
    # including ones that passed the old factor.
    from app.services.revocation_service import invalidate_all_tokens_for_user
    invalidate_all_tokens_for_user(get_db(), user_id=uid)
    return jsonify({"mfa": out})

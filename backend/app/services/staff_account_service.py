"""Accounts for internal staff: the super-admin invites, the person sets their own password from a one-time link.

* The link token is shown once and only its hash is stored; it expires after 7 days and works once.
* The admin never sees or sets a password. A reset is the same kind of link for an existing staff account.
* Staff sign in with their mobile number and password (``staff_logins``). The number comes from the admin, so an
  ordinary customer who types somebody else's number into their profile cannot become a staff login.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import secrets

from app.core import staff_access
from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.core.security import hash_password
from app.services import audit_service
from app.services.auth_service import _LATIN_DIGITS, MIN_PASSWORD_LENGTH

VALID_DAYS = 7
EMAIL_DOMAIN = "users.60online.invalid"
_MOBILE = re.compile(r"^09\d{9}$")


def _now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc)


def _iso(t: dt.datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def mobile(value) -> str:
    v = re.sub(r"[\s\-]", "", value.translate(_LATIN_DIGITS)) if isinstance(value, str) else ""
    if v.startswith("+98"):
        v = "0" + v[3:]
    if not _MOBILE.fullmatch(v):
        raise ValidationError("شمارهٔ همراه باید ۱۱ رقم و با ۰۹ شروع شود", details={"field": "phone"})
    return v


def email_for_login(db, identifier: str) -> str:
    """A staff mobile number becomes that account's login e-mail; anything else is returned unchanged."""
    v = re.sub(r"[\s\-]", "", (identifier or "").translate(_LATIN_DIGITS))
    if not _MOBILE.fullmatch(v):
        return identifier
    row = db.query_one("SELECT u.email FROM staff_logins l JOIN users u ON u.id=l.user_id WHERE l.phone=?", (v,))
    return row["email"] if row else identifier


def _roles(value) -> list[str]:
    if not isinstance(value, list) or not value or any(r not in staff_access.STAFF_ROLES for r in value):
        raise ValidationError("دست‌کم یک نقش معتبر انتخاب کنید", details={"field": "roles"})
    return sorted(set(value))


def _issue(conn, *, name: str, phone: str, roles: list[str], actor: int, user_id: int | None) -> str:
    token = secrets.token_urlsafe(32)
    conn.execute("UPDATE staff_invites SET revoked_at=? WHERE phone=? AND accepted_at IS NULL AND revoked_at IS NULL", (_iso(_now()), phone))
    conn.execute("INSERT INTO staff_invites (token_hash, full_name, phone, roles_json, user_id, is_reset, created_by, expires_at) "
                 "VALUES (?,?,?,?,?,?,?,?)", (_hash(token), name, phone, json.dumps(roles), user_id, int(user_id is not None), actor,
                                              _iso(_now() + dt.timedelta(days=VALID_DAYS))))
    return token


def invite(conn, *, actor: int, data: dict, ip: str | None) -> dict:
    name = data.get("full_name").strip() if isinstance(data.get("full_name"), str) else ""
    if not 2 <= len(name) <= 120:
        raise ValidationError("نام و نام خانوادگی را بنویسید", details={"field": "full_name"})
    phone, roles = mobile(data.get("phone")), _roles(data.get("roles"))
    if conn.execute("SELECT 1 FROM staff_logins WHERE phone=?", (phone,)).fetchone():
        raise ConflictError("این شماره قبلاً حساب همکار دارد؛ نقشش را از فهرست همکاران تغییر دهید", code="staff_exists")
    token = _issue(conn, name=name, phone=phone, roles=roles, actor=actor, user_id=None)
    audit_service.record(conn, action="staff.invited", entity_type="staff_invite", entity_id=phone[-4:], actor_user_id=actor, ip_address=ip,
                         metadata={"full_name": name, "roles": roles, "warnings": staff_access.conflicts(roles)})
    return {"token": token, "valid_days": VALID_DAYS, "warnings": staff_access.conflicts(roles)}


def reset(conn, *, actor: int, user_id: int, ip: str | None) -> dict:
    row = conn.execute("SELECT u.id, u.full_name, u.role, l.phone FROM users u JOIN staff_logins l ON l.user_id=u.id WHERE u.id=?", (user_id,)).fetchone()
    if row is None or row["role"] == "admin":
        raise NotFoundError("این حساب با لینک دعوت ساخته نشده است")
    token = _issue(conn, name=row["full_name"], phone=row["phone"], roles=staff_access.active_staff_roles(conn, user_id), actor=actor, user_id=user_id)
    audit_service.record(conn, action="staff.password_link", entity_type="user", entity_id=user_id, actor_user_id=actor, ip_address=ip, metadata={})
    return {"token": token, "valid_days": VALID_DAYS}


def revoke(conn, *, actor: int, invite_id: int, ip: str | None) -> None:
    n = conn.execute("UPDATE staff_invites SET revoked_at=? WHERE id=? AND accepted_at IS NULL AND revoked_at IS NULL", (_iso(_now()), invite_id)).rowcount
    if n != 1:
        raise ConflictError("این دعوت دیگر باز نیست")
    audit_service.record(conn, action="staff.invite_revoked", entity_type="staff_invite", entity_id=invite_id, actor_user_id=actor, ip_address=ip, metadata={})


def pending(conn) -> list[dict]:
    now = _iso(_now())
    return [{"id": r["id"], "full_name": r["full_name"], "phone": r["phone"], "roles": json.loads(r["roles_json"]), "is_reset": bool(r["is_reset"]),
             "expires_at": r["expires_at"], "expired": r["expires_at"] <= now}
            for r in conn.execute("SELECT * FROM staff_invites WHERE accepted_at IS NULL AND revoked_at IS NULL ORDER BY id DESC LIMIT 100")]


def _open(conn, token):
    row = conn.execute("SELECT * FROM staff_invites WHERE token_hash=?", (_hash(token),)).fetchone() if isinstance(token, str) and 20 <= len(token) <= 100 else None
    if row is None or row["accepted_at"] or row["revoked_at"] or row["expires_at"] <= _iso(_now()):
        raise NotFoundError("این لینک معتبر نیست یا مهلتش تمام شده است؛ از مدیر لینک تازه بگیرید", code="invite_invalid")
    return row


def preview(conn, token) -> dict:
    r = _open(conn, token)
    return {"full_name": r["full_name"], "phone_hint": "•••• " + r["phone"][-4:], "is_reset": bool(r["is_reset"]),
            "roles": [staff_access.STAFF_ROLES[x] for x in json.loads(r["roles_json"]) if x in staff_access.STAFF_ROLES]}


def check_password(password) -> str:
    if not isinstance(password, str) or not MIN_PASSWORD_LENGTH <= len(password) <= 200:
        raise ValidationError(f"رمز باید حداقل {MIN_PASSWORD_LENGTH} نویسه باشد", details={"field": "password"})
    if password.isdigit():
        raise ValidationError("رمز نباید فقط عدد باشد", details={"field": "password"})
    return password


def accept(conn, *, token, password, ip: str | None) -> dict:
    """Creates the account (or replaces the password on a reset) and closes the link in the same transaction."""
    r = _open(conn, token)
    hashed, now = hash_password(check_password(password)), _iso(_now())
    if conn.execute("UPDATE staff_invites SET accepted_at=? WHERE id=? AND accepted_at IS NULL", (now, r["id"])).rowcount != 1:
        raise ConflictError("این لینک همین الان استفاده شد")
    if r["user_id"]:
        uid = int(r["user_id"])
        if conn.execute("UPDATE users SET password_hash=? WHERE id=? AND is_active=1", (hashed, uid)).rowcount != 1:
            raise ConflictError("این حساب غیرفعال است")
        conn.execute("UPDATE login_lockouts SET failed_count=0, lock_level=0, locked_until=NULL WHERE user_id=?", (uid,))
    else:
        if conn.execute("SELECT 1 FROM staff_logins WHERE phone=?", (r["phone"],)).fetchone():
            raise ConflictError("این شماره قبلاً حساب همکار دارد", code="staff_exists")
        email = f"staff-{secrets.token_hex(10)}@{EMAIL_DOMAIN}"
        uid = conn.execute("INSERT INTO users (email, email_normalized, password_hash, full_name, phone, role) VALUES (?,?,?,?,?,'employee')",
                           (email, email, hashed, r["full_name"], r["phone"])).lastrowid
        conn.execute("INSERT INTO staff_logins (user_id, phone) VALUES (?,?)", (uid, r["phone"]))
        for role in json.loads(r["roles_json"]):
            conn.execute("INSERT INTO staff_role_assignments (user_id, role, granted_by, reason) VALUES (?,?,?,?)", (uid, role, r["created_by"], "دعوت همکار"))
        conn.execute("UPDATE staff_invites SET user_id=? WHERE id=?", (uid, r["id"]))
    audit_service.record(conn, action="staff.password_reset" if r["is_reset"] else "staff.joined", entity_type="user", entity_id=uid,
                         actor_user_id=uid, ip_address=ip, metadata={"roles": json.loads(r["roles_json"])})
    return {"user_id": uid, "phone": r["phone"], "is_reset": bool(r["is_reset"])}

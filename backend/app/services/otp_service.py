"""ورود با کد یک‌بارمصرف (OTP پیامکی).

- Codes: 6 digits, valid 2 minutes, stored only as HMAC-SHA256(secret, phone|code); max 5 wrong tries per code.
- Sending limits live in the database (safe across workers): 1 per phone per 60 s, 5 per phone per hour, 20 per IP per hour.
- No account enumeration: requesting a code answers the same for known and unknown numbers.
- OTP login trusts only users.phone_verified. A free-text users.phone is never linked automatically; a signed-in user
  proves their number with purpose='link'. An unknown verified number creates a customer account (name required).
"""
from __future__ import annotations

import datetime as _dt
import hashlib
import hmac
import re
import secrets
import sqlite3

from app.adapters.sms import ConsoleSms, SmsError, sender_from_env
from app.core.errors import ApiError, AuthenticationError, ConflictError, ValidationError
from app.core.security import hash_password
from app.services import audit_service

CODE_TTL_SECONDS = 120
MAX_ATTEMPTS = 5
RESEND_SECONDS = 60
PER_PHONE_HOUR = 5
PER_IP_HOUR = 20
SYNTHETIC_EMAIL_DOMAIN = "users.60online.invalid"  # never a real mailbox; never contains the phone number


def daily_sms_cap() -> int:
    import os
    try:
        return max(1, int(os.environ.get("OTP_DAILY_SMS_CAP", "3000")))
    except ValueError:
        return 3000
_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
_MOBILE = re.compile(r"^09\d{9}$")


class RateLimited(ApiError):
    status_code = 429
    code = "otp_rate_limited"


class SmsUnavailable(ApiError):
    status_code = 503
    code = "sms_unavailable"


def normalize_phone(raw) -> str:
    """Iranian mobile → 09xxxxxxxxx. Accepts +98 / 0098 / 98 / 9xxxxxxxxx and Persian digits."""
    s = re.sub(r"[\s\-()]", "", str(raw or "").translate(_DIGITS))
    for p in ("+98", "0098"):
        if s.startswith(p):
            s = "0" + s[len(p):]
    if s.startswith("98") and len(s) == 12:
        s = "0" + s[2:]
    if len(s) == 10 and s.startswith("9"):
        s = "0" + s
    if not _MOBILE.match(s):
        raise ValidationError("شمارهٔ موبایل معتبر نیست (مثل ۰۹۱۲۱۲۳۴۵۶۷)", code="invalid_phone")
    return s


def _now() -> _dt.datetime:
    return _dt.datetime.now(_dt.timezone.utc)


def _iso(t: _dt.datetime) -> str:
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def _hash(secret: str, phone: str, code: str) -> str:
    return hmac.new(secret.encode(), f"{phone}|{code}".encode(), hashlib.sha256).hexdigest()


def _console_allowed(app_env: str | None) -> bool:
    """The in-memory console sender sends nothing: only development/test may use it (never staging/production)."""
    return (app_env or "").strip().lower() in ("development", "test")


def reserve_code(conn: sqlite3.Connection, *, phone: str, secret: str, purpose: str = "login", user_id: int | None = None,
                 ip_address: str | None = None, production: bool = False, app_env: str | None = None, sender=None,
                 now: _dt.datetime | None = None) -> dict:
    """Phase 1, inside the DB transaction: limits, sender check, store the hashed challenge. No network call here.

    Returns a delivery plan for deliver_code(), which must run AFTER the transaction commits, so a slow SMS
    provider never holds the database write lock. The challenge already counts toward every limit, so a failed
    or retried delivery cannot be used to pump SMS.
    """
    phone = normalize_phone(phone)
    t = now or _now()
    hour_ago, minute_ago = _iso(t - _dt.timedelta(hours=1)), _iso(t - _dt.timedelta(seconds=RESEND_SECONDS))
    last = conn.execute("SELECT created_at FROM otp_challenges WHERE phone=? ORDER BY id DESC LIMIT 1", (phone,)).fetchone()
    if last and last["created_at"] > minute_ago:
        raise RateLimited("کمی صبر کن و دوباره درخواست کد بده", details={"retry_after_seconds": RESEND_SECONDS})
    if conn.execute("SELECT COUNT(*) FROM otp_challenges WHERE phone=? AND created_at>?", (phone, hour_ago)).fetchone()[0] >= PER_PHONE_HOUR:
        raise RateLimited("تعداد درخواست کد برای این شماره زیاد بوده؛ یک ساعت دیگر امتحان کن")
    if ip_address and conn.execute("SELECT COUNT(*) FROM otp_challenges WHERE ip_address=? AND created_at>?",
                                   (ip_address, hour_ago)).fetchone()[0] >= PER_IP_HOUR:
        raise RateLimited("تعداد درخواست‌ها زیاد بوده؛ بعداً امتحان کن")
    if conn.execute("SELECT COUNT(*) FROM otp_challenges WHERE created_at>?",
                    (_iso(t - _dt.timedelta(days=1)),)).fetchone()[0] >= daily_sms_cap():
        raise SmsUnavailable("ارسال پیامک موقتاً متوقف است؛ کمی بعد دوباره امتحان کن")  # SMS-pumping fuse
    silent = False
    if purpose == "link":
        owner = conn.execute("SELECT id FROM users WHERE phone_verified=?", (phone,)).fetchone()
        # Same answer either way (no account enumeration); no SMS is sent and verify_link refuses it later.
        silent = bool(owner and owner["id"] != user_id)
    try:
        sender = sender or sender_from_env()
    except SmsError as exc:
        raise SmsUnavailable(str(exc)) from exc
    console_refused = production or (app_env is not None and not _console_allowed(app_env))
    if console_refused and isinstance(sender, ConsoleSms):
        raise SmsUnavailable("سرویس پیامک روی سرور تنظیم نشده است")
    code = f"{secrets.randbelow(1_000_000):06d}"
    # Earlier unused codes for this phone stop working once a new one is issued.
    conn.execute("UPDATE otp_challenges SET consumed_at=? WHERE phone=? AND consumed_at IS NULL", (_iso(t), phone))
    conn.execute("INSERT INTO otp_challenges (phone, purpose, user_id, code_hash, ip_address, expires_at, created_at) VALUES (?,?,?,?,?,?,?)",
                 (phone, purpose, user_id, _hash(secret, phone, code), ip_address, _iso(t + _dt.timedelta(seconds=CODE_TTL_SECONDS)), _iso(t)))
    return {"phone": phone, "code": code, "silent": silent, "sender": sender}


def deliver_code(plan: dict) -> dict:
    """Phase 2, after commit: the provider call. "sent" is reported only once the provider accepted it."""
    if not plan["silent"]:
        try:
            plan["sender"].send_code(plan["phone"], plan["code"])
        except SmsError as exc:
            raise SmsUnavailable(str(exc)) from exc
    return {"sent": True, "expires_in_seconds": CODE_TTL_SECONDS, "resend_in_seconds": RESEND_SECONDS}


def request_code(conn: sqlite3.Connection, **kwargs) -> dict:
    """Reserve and deliver in one call. Only for callers that are not inside a write transaction (and tests);
    API routes use reserve_code() inside the transaction and deliver_code() after it."""
    return deliver_code(reserve_code(conn, **kwargs))


def claim_attempt(conn, *, phone, purpose: str, user_id: int | None = None, now=None) -> int:
    """Spend one try on the live code BEFORE comparing it, in its own committed transaction (the caller commits),
    so parallel guesses can never exceed MAX_ATTEMPTS. Returns the challenge id or raises otp_invalid."""
    phone = normalize_phone(phone)
    t = now or _now()
    ch = conn.execute("SELECT id, user_id FROM otp_challenges WHERE phone=? AND purpose=? AND consumed_at IS NULL "
                      "ORDER BY id DESC LIMIT 1", (phone, purpose)).fetchone()
    bad = AuthenticationError("کد واردشده درست نیست یا منقضی شده است", code="otp_invalid")
    if ch is None or (purpose == "link" and ch["user_id"] != user_id):
        raise bad
    took = conn.execute("UPDATE otp_challenges SET attempts=attempts+1 WHERE id=? AND attempts<? AND consumed_at IS NULL "
                        "AND expires_at>?", (ch["id"], MAX_ATTEMPTS, _iso(t)))
    if took.rowcount != 1:
        raise bad
    return int(ch["id"])


def _check(conn, *, challenge_id: int, phone: str, code: str, secret: str, now) -> sqlite3.Row:
    code = str(code or "").translate(_DIGITS).strip()
    bad = AuthenticationError("کد واردشده درست نیست یا منقضی شده است", code="otp_invalid")
    ch = conn.execute("SELECT * FROM otp_challenges WHERE id=? AND phone=? AND consumed_at IS NULL", (challenge_id, phone)).fetchone()
    if ch is None or ch["expires_at"] <= _iso(now):
        raise bad
    if not re.fullmatch(r"\d{6}", code) or not hmac.compare_digest(ch["code_hash"], _hash(secret, phone, code)):
        raise bad
    return ch


def verify_login(conn: sqlite3.Connection, *, challenge_id: int, phone: str, code: str, secret: str,
                 full_name: str | None = None, accept_terms: bool = False,
                 ip_address: str | None = None, now: _dt.datetime | None = None) -> tuple[int, bool]:
    """→ (user_id, created). Raises OtpWrong on a wrong code (see count_attempt)."""
    phone = normalize_phone(phone)
    t = now or _now()
    ch = _check(conn, challenge_id=challenge_id, phone=phone, code=code, secret=secret, now=t)
    row = conn.execute("SELECT id, is_active, role FROM users WHERE phone_verified=?", (phone,)).fetchone()
    created = False
    if row is None:
        name = (full_name or "").strip()
        if not 2 <= len(name) <= 120:
            # Code stays valid: the client asks for the name and verifies again.
            raise ValidationError("برای ساخت حساب، نام و نام خانوادگی را وارد کن", code="full_name_required")
        if accept_terms is not True:
            raise ValidationError("برای ساخت حساب، پذیرش قوانین و حریم خصوصی لازم است", code="terms_required")
        email = f"otp-{secrets.token_hex(10)}@{SYNTHETIC_EMAIL_DOMAIN}"
        try:
            uid = conn.execute("INSERT INTO users (email, email_normalized, password_hash, full_name, phone, phone_verified, role) "
                               "VALUES (?,?,?,?,?,?, 'customer')",
                               (email, email, hash_password(secrets.token_urlsafe(24)), name, phone, phone)).lastrowid
        except Exception as exc:  # sqlite3 / psycopg2 IntegrityError: a parallel verify just created this phone's account
            if type(exc).__name__ not in ("IntegrityError", "UniqueViolation"):
                raise
            raise ConflictError("این شماره همین الان ثبت شد؛ دوباره کد بگیر و وارد شو", code="otp_race") from exc
        created = True
        _record_signup_terms(conn, uid, ip_address)
        audit_service.record(conn, action="user.registered", entity_type="user", entity_id=uid, actor_user_id=uid,
                             metadata={"method": "otp", "role": "customer"}, ip_address=ip_address)
    else:
        uid = row["id"]
        if not row["is_active"]:
            raise AuthenticationError("حساب کاربری غیرفعال است", code="account_disabled")
        if row["role"] != "customer" or conn.execute("SELECT 1 FROM supplier_users WHERE user_id=? LIMIT 1", (uid,)).fetchone():
            # Staff, admins and sellers: a SIM swap must not be enough to take over the account.
            raise AuthenticationError("این حساب فقط با رمز عبور وارد می‌شود", code="otp_not_allowed")
    conn.execute("UPDATE otp_challenges SET consumed_at=? WHERE id=?", (_iso(t), ch["id"]))
    from app.services import b2b_service
    b2b_service.claim_invites(conn, user_id=int(uid), phone=phone)  # business invitations for this number
    audit_service.record(conn, action="user.logged_in", entity_type="user", entity_id=uid, actor_user_id=uid,
                         metadata={"method": "otp"}, ip_address=ip_address)
    return int(uid), created


def verify_link(conn: sqlite3.Connection, *, challenge_id: int, user_id: int, phone: str, code: str, secret: str,
                ip_address: str | None = None, now: _dt.datetime | None = None) -> str:
    phone = normalize_phone(phone)
    t = now or _now()
    ch = _check(conn, challenge_id=challenge_id, phone=phone, code=code, secret=secret, now=t)
    owner = conn.execute("SELECT id FROM users WHERE phone_verified=?", (phone,)).fetchone()
    if owner and owner["id"] != user_id:
        raise ConflictError("این شماره به حساب دیگری متصل است", code="phone_taken")
    conn.execute("UPDATE users SET phone=?, phone_verified=? WHERE id=?", (phone, phone, user_id))
    from app.services import b2b_service
    b2b_service.claim_invites(conn, user_id=user_id, phone=phone)
    conn.execute("UPDATE otp_challenges SET consumed_at=? WHERE id=?", (_iso(t), ch["id"]))
    audit_service.record(conn, action="user.phone_verified", entity_type="user", entity_id=user_id, actor_user_id=user_id,
                         metadata={"phone_tail": phone[-4:]}, ip_address=ip_address)
    return phone


def _record_signup_terms(conn, user_id: int, ip_address: str | None) -> None:
    """Evidence that a phone-only account accepted the current buyer terms and privacy notice (if published)."""
    for doc in ("buyer_terms", "privacy"):
        d = conn.execute("SELECT id FROM legal_documents WHERE doc_key=? ORDER BY id DESC LIMIT 1", (doc,)).fetchone()
        if d is not None:
            conn.execute("INSERT INTO terms_acceptances (user_id, document_id, context, context_ref, ip_address) "
                         "VALUES (?,?, 'signup', 'otp', ?)", (user_id, d["id"], (ip_address or "")[:64] or None))

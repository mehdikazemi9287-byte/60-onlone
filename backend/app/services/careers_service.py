"""«همکاری با ما / استخدام» (migration 0092): job applications and business-partnership requests.

* Public form on /careers → ``submit``. Anonymous; the server normalizes the Iranian mobile (09xxxxxxxxx), checks
  every length, accepts an optional http(s) résumé/portfolio LINK (no file upload in v1) and requires consent.
* Abuse: a hidden honeypot field (``website``) silently accepts and stores nothing; per-mobile and per-IP daily caps
  (same pattern as pack-catalog requests, 0090). The global per-IP limiter in main.py applies too.
* Privacy: nothing personal goes to logs or audit metadata (only kind/category/status); the IP is stored for the rate
  limit and never returned by the admin API. Nothing is e-mailed or sent by SMS automatically.
* Staff queue: super-admin or the scoped 'support' staff role (core/staff_access.py) lists, filters and sets
  status/note. Categories and statuses are fixed labels, not business data.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone

from app.core.errors import ApiError, NotFoundError, ValidationError
from app.services import audit_service
from app.services.otp_service import normalize_phone

KINDS = {"job": "فرصت شغلی", "partner": "همکاری تجاری"}
JOB_CATEGORIES = {
    "marketer": "بازاریاب (پورسانتی)",
    "sales": "کارشناس فروش",
    "support": "پشتیبانی مشتریان",
    "finance": "مالی و حسابداری",
    "warehouse": "انبار و لجستیک",
    "content": "محتوا و گرافیک",
    "tech": "فنی و نرم‌افزار",
    "other": "سایر",
}
PARTNER_CATEGORIES = {
    "supplier": "تأمین‌کننده / فروشنده",
    "brand": "برند / تولیدکننده",
    "retail": "فروشگاه زنجیره‌ای / صنفی",
    "logistics": "لجستیک و حمل",
    "bulk_buyer": "سازمان / خریدار عمده",
    "other": "سایر",
}
CATEGORIES = {"job": JOB_CATEGORIES, "partner": PARTNER_CATEGORIES}
STATUSES = {"new": "جدید", "reviewing": "در حال بررسی", "contacted": "تماس گرفته شد", "rejected": "رد شده",
            "accepted": "پذیرفته شده"}
PER_MOBILE_DAY = 3
PER_IP_DAY = 10
PAGE_SIZE = 30
NOTE_MAX = 1000
MESSAGE_MAX = 2000
_EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$")
_URL = re.compile(r"^https?://[^\s/$.?#][^\s]*$", re.IGNORECASE)
_FA_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
_PUBLIC_FIELDS = ("id", "kind", "category", "full_name", "mobile", "email", "province", "city", "company_name", "message",
                  "link_url", "status", "admin_note", "reviewed_by_user_id", "consented_at", "created_at", "updated_at")


class TooManyApplications(ApiError):
    status_code = 429
    code = "careers_rate_limited"


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _text(data: dict, key: str, *, required: bool, lo: int = 1, hi: int = 200) -> str | None:
    v = data.get(key)
    if v is None or (isinstance(v, str) and not v.strip()):
        if required:
            raise ValidationError(f"فیلد {key} الزامی است", details={"field": key})
        return None
    if not isinstance(v, str) or not lo <= len(v.strip()) <= hi:
        raise ValidationError(f"طول {key} باید بین {lo} تا {hi} نویسه باشد", details={"field": key})
    return v.strip()


def meta() -> dict:
    return {"kinds": [{"code": k, "label": v} for k, v in KINDS.items()],
            "categories": {k: [{"code": c, "label": l} for c, l in cats.items()] for k, cats in CATEGORIES.items()},
            "statuses": [{"code": k, "label": v} for k, v in STATUSES.items()]}


# ── public ──

def submit(conn, *, data, ip_address: str | None) -> dict:
    if not isinstance(data, dict):
        raise ValidationError("بدنهٔ درخواست نامعتبر است")
    if data.get("website"):  # honeypot: invisible to people, bots fill it — accept silently, store nothing
        return {"received": True}
    if data.get("privacy_consent") is not True:
        raise ValidationError("برای ثبت درخواست، رضایت به تماس و نگهداری اطلاعات لازم است", code="consent_required")
    kind = data.get("kind")
    if kind not in KINDS:
        raise ValidationError("نوع درخواست نامعتبر است", details={"field": "kind", "allowed": list(KINDS)})
    category = data.get("category")
    if category not in CATEGORIES[kind]:
        raise ValidationError("زمینهٔ همکاری را انتخاب کنید", details={"field": "category", "allowed": list(CATEGORIES[kind])})
    full_name = _text(data, "full_name", required=True, lo=2, hi=120)
    mobile = normalize_phone(data.get("mobile"))
    email = _text(data, "email", required=False, lo=5, hi=254)
    if email and not _EMAIL.match(email):
        raise ValidationError("ایمیل نامعتبر است", details={"field": "email"})
    province = _text(data, "province", required=False, lo=2, hi=60)
    city = _text(data, "city", required=False, lo=2, hi=80)
    company = _text(data, "company_name", required=kind == "partner", lo=2, hi=160)
    message = _text(data, "message", required=False, hi=MESSAGE_MAX)
    link = _text(data, "link_url", required=False, lo=10, hi=500)
    if link:
        link = link.translate(_FA_DIGITS)
        if not _URL.match(link):
            raise ValidationError("پیوند رزومه/نمونه‌کار باید با http:// یا https:// شروع شود", details={"field": "link_url"})

    day_ago = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    if conn.execute("SELECT COUNT(*) FROM careers_applications WHERE mobile = ? AND created_at > ?",
                    (mobile, day_ago)).fetchone()[0] >= PER_MOBILE_DAY:
        raise TooManyApplications("درخواست شما با این شماره ثبت شده است؛ همکاران ما بررسی و تماس می‌گیرند.")
    if ip_address and conn.execute("SELECT COUNT(*) FROM careers_applications WHERE ip_address = ? AND created_at > ?",
                                   (ip_address, day_ago)).fetchone()[0] >= PER_IP_DAY:
        raise TooManyApplications("تعداد درخواست‌ها زیاد بوده؛ فردا دوباره امتحان کنید.")
    now = _now()
    rid = conn.execute(
        """INSERT INTO careers_applications (kind, category, full_name, mobile, email, province, city, company_name, message,
               link_url, ip_address, consented_at, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (kind, category, full_name, mobile, email, province, city, company, message, link, ip_address, now, now, now)).lastrowid
    # No personal data in audit metadata (name/mobile/email stay in the table only).
    audit_service.record(conn, action="careers_application.created", entity_type="careers_application", entity_id=rid,
                         metadata={"kind": kind, "category": category}, ip_address=ip_address)
    return {"received": True}


# ── staff ──

def _view(row) -> dict:
    d = {k: row[k] for k in _PUBLIC_FIELDS}
    return d | {"kind_fa": KINDS[row["kind"]], "category_fa": CATEGORIES[row["kind"]].get(row["category"], row["category"]),
                "status_fa": STATUSES[row["status"]]}


def _choice(value, allowed, field: str) -> str | None:
    if value in (None, ""):
        return None
    if value not in allowed:
        raise ValidationError(f"مقدار {field} نامعتبر است", details={field: ",".join(allowed)})
    return value


def admin_list(conn, *, args) -> dict:
    kind = _choice(args.get("kind"), KINDS, "kind")
    status = _choice(args.get("status"), STATUSES, "status")
    all_cats = set(JOB_CATEGORIES) | set(PARTNER_CATEGORIES)
    category = _choice(args.get("category"), CATEGORIES[kind] if kind else all_cats, "category")
    where, params = [], []
    for col, val in (("kind", kind), ("status", status), ("category", category)):
        if val:
            where.append(f"{col} = ?"); params.append(val)
    try:
        page = max(1, int(str(args.get("page") or 1).translate(_FA_DIGITS)))
    except ValueError:
        page = 1
    base = " FROM careers_applications" + (" WHERE " + " AND ".join(where) if where else "")
    total = conn.execute("SELECT COUNT(*)" + base, params).fetchone()[0]
    rows = conn.execute("SELECT *" + base + " ORDER BY id DESC LIMIT ? OFFSET ?",
                        [*params, PAGE_SIZE, (page - 1) * PAGE_SIZE]).fetchall()
    counts = {k: 0 for k in STATUSES}
    for r in conn.execute("SELECT status, COUNT(*) AS n FROM careers_applications GROUP BY status"):
        counts[r["status"]] = r["n"]
    return {"items": [_view(r) for r in rows], "total": total, "page": page, "page_size": PAGE_SIZE, "counts": counts,
            **meta()}


def admin_update(conn, *, actor: int, application_id: int, data, ip_address: str | None = None) -> dict:
    if not isinstance(data, dict):
        raise ValidationError("بدنهٔ درخواست نامعتبر است")
    status = data.get("status")
    if status not in STATUSES:
        raise ValidationError("وضعیت نامعتبر است", details={"status": ",".join(STATUSES)})
    note = data.get("note")
    if note is not None and (not isinstance(note, str) or len(note) > NOTE_MAX):
        raise ValidationError(f"یادداشت حداکثر {NOTE_MAX} نویسه است", details={"field": "note"})
    row = conn.execute("SELECT id, status FROM careers_applications WHERE id = ?", (application_id,)).fetchone()
    if not row:
        raise NotFoundError("درخواست یافت نشد")
    conn.execute("UPDATE careers_applications SET status = ?, admin_note = COALESCE(?, admin_note), reviewed_by_user_id = ?, "
                 "updated_at = ? WHERE id = ?", (status, (note or "").strip() or None, actor, _now(), application_id))
    audit_service.record(conn, action="careers_application.status", entity_type="careers_application", entity_id=application_id,
                         actor_user_id=actor, metadata={"from": row["status"], "to": status}, ip_address=ip_address)
    return _view(conn.execute("SELECT * FROM careers_applications WHERE id = ?", (application_id,)).fetchone())

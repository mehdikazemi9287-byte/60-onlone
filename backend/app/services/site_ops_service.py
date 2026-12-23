"""Timed home campaigns, server error log, alert rules and connected-services status (Stitch 032, 052, 058, 140)."""
from __future__ import annotations

import hashlib
import os
import re
import traceback
from datetime import datetime, timedelta, timezone

from app.core.errors import NotFoundError, ValidationError
from app.services import audit_service
from app.services.org_money_service import text

METRICS = {"server_errors": "خطای سرور", "login_failed": "ورود ناموفق", "sync_failed": "همگام‌سازی ناموفق"}
_LINK = re.compile(r"^/(search|category|products|packs|pack-builder|shops|pages|wholesale|bulk)([/?].*)?$")
_IMAGE = re.compile(r"^/api/v1/media/[0-9a-f-]{36}$")
_ISO = "%Y-%m-%dT%H:%M:%S.000Z"


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime(_ISO)


def now() -> datetime:
    return datetime.now(timezone.utc)


# ── campaigns ──
def _stamp(value, label: str) -> str:
    try:
        dt = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        raise ValidationError(f"{label} نامعتبر است") from None
    if dt.tzinfo is None:
        raise ValidationError(f"{label} نامعتبر است")
    return iso(dt)


def _campaign(r, at: str) -> dict:
    d = {k: r[k] for k in ("id", "title", "body", "button_label", "link", "image_url", "starts_at", "ends_at")}
    state = "off" if not r["is_live"] else "ended" if r["ends_at"] <= at else "scheduled" if r["starts_at"] > at else "live"
    return d | {"is_live": bool(r["is_live"]), "state": state}


def live_campaigns(conn) -> list[dict]:
    at = iso(now())
    return [{k: r[k] for k in ("id", "title", "body", "button_label", "link", "image_url", "ends_at")} for r in conn.execute(
        "SELECT c.* FROM site_campaigns c WHERE c.is_live=1 AND c.starts_at<=? AND c.ends_at>? ORDER BY c.starts_at DESC, c.id DESC LIMIT 5", (at, at))]


def campaigns(conn) -> list[dict]:
    at = iso(now())
    return [_campaign(r, at) for r in conn.execute("SELECT * FROM site_campaigns ORDER BY id DESC LIMIT 100")]


def save_campaign(conn, data: dict, actor: int, campaign_id: int | None = None) -> None:
    link, image = str(data.get("link") or "").strip(), str(data.get("image_url") or "").strip()
    if len(link) > 300 or not _LINK.match(link):
        raise ValidationError("مقصد باید یکی از صفحه‌های همین سایت باشد؛ مثل /category/tea یا /search?q=چای")
    if not _IMAGE.match(image) or not conn.execute("SELECT 1 FROM media_assets WHERE id=? AND status='public'", (image.rsplit("/", 1)[1],)).fetchone():
        raise ValidationError("یک عکس تأییدشده از کتابخانهٔ عکس انتخاب کنید")
    start, end = _stamp(data.get("starts_at"), "زمان شروع"), _stamp(data.get("ends_at"), "زمان پایان")
    if end <= start:
        raise ValidationError("پایان باید بعد از شروع باشد")
    v = (text(data.get("title"), "عنوان", 3, 80), text(data.get("body"), "متن", 0, 200) or "", text(data.get("button_label"), "متن دکمه", 2, 30), link, image, start, end)
    if campaign_id is None:
        campaign_id = conn.execute("INSERT INTO site_campaigns (title, body, button_label, link, image_url, starts_at, ends_at, created_by) VALUES (?,?,?,?,?,?,?,?)", (*v, actor)).lastrowid
    # An edit always goes back to «off», so nothing unseen reaches the home page.
    elif not conn.execute("UPDATE site_campaigns SET title=?, body=?, button_label=?, link=?, image_url=?, starts_at=?, ends_at=?, is_live=0, updated_at=? WHERE id=?", (*v, iso(now()), campaign_id)).rowcount:
        raise NotFoundError("کمپین یافت نشد")
    audit_service.record(conn, actor_user_id=actor, action="site_campaign.saved", entity_type="site_campaign", entity_id=str(campaign_id), metadata={"title": v[0]})


def switch_campaign(conn, campaign_id: int, live, actor: int) -> None:
    if not isinstance(live, bool):
        raise ValidationError("وضعیت نامعتبر است")
    if not conn.execute("UPDATE site_campaigns SET is_live=?, updated_at=? WHERE id=?", (int(live), iso(now()), campaign_id)).rowcount:
        raise NotFoundError("کمپین یافت نشد")
    audit_service.record(conn, actor_user_id=actor, action="site_campaign.published" if live else "site_campaign.stopped", entity_type="site_campaign", entity_id=str(campaign_id))


# ── errors and alerts ──
def record_error(conn, exc: BaseException, method: str, route: str) -> None:
    """Group by where the error happened. The exception text is left to the server log: it can hold personal data."""
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if "/app/" in f.filename.replace("\\", "/")]
    last = frames[-1] if frames else None
    place = f"{last.filename.replace(chr(92), '/').rsplit('/app/', 1)[1]}:{last.lineno}" if last else "?"
    kind = type(exc).__name__[:80]
    fp = hashlib.sha256(f"{method}|{route}|{kind}|{place}".encode()).hexdigest()
    at = iso(now())
    conn.execute("INSERT INTO system_errors (fingerprint, method, route, kind, place, hits, last_at) VALUES (?,?,?,?,?,1,?) "
                 "ON CONFLICT (fingerprint) DO UPDATE SET hits=system_errors.hits+1, last_at=excluded.last_at, status='open'", (fp, method[:10], route[:200], kind, place[:200], at))
    eid = conn.execute("SELECT id FROM system_errors WHERE fingerprint=?", (fp,)).fetchone()["id"]
    hour = iso(now() - timedelta(hours=1))
    if conn.execute("SELECT COUNT(*) n FROM system_error_hits WHERE error_id=? AND at>=?", (eid, hour)).fetchone()["n"] < 200:
        conn.execute("INSERT INTO system_error_hits (error_id, at) VALUES (?,?)", (eid, at))


def errors(conn, status: str) -> list[dict]:
    return [dict(r) for r in conn.execute("SELECT id, method, route, kind, place, hits, status, note, first_at, last_at FROM system_errors WHERE status=? ORDER BY last_at DESC LIMIT 100",
                                          ("resolved" if status == "resolved" else "open",))]


def resolve_error(conn, error_id: int, note, actor: int) -> None:
    if not conn.execute("UPDATE system_errors SET status='resolved', note=?, resolved_by=? WHERE id=? AND status='open'", (text(note, "شرح کار", 3, 300), actor, error_id)).rowcount:
        raise NotFoundError("خطای باز یافت نشد")
    audit_service.record(conn, actor_user_id=actor, action="system_error.resolved", entity_type="system_error", entity_id=str(error_id))


def _measure(conn, metric: str, since: str) -> int:
    sql = {"server_errors": "SELECT COUNT(*) n FROM system_error_hits WHERE at>=?",
           "login_failed": "SELECT COUNT(*) n FROM audit_logs WHERE action='user.login_failed' AND created_at>=?",
           "sync_failed": "SELECT COUNT(*) n FROM sync_runs WHERE status='failed' AND started_at>=?"}[metric]
    return int(conn.execute(sql, (since,)).fetchone()["n"])


def rules(conn) -> list[dict]:
    return [{"metric": r["metric"], "label": METRICS[r["metric"]], "threshold": r["threshold"], "window_minutes": r["window_minutes"], "is_on": bool(r["is_on"]),
             "last_alert_at": r["last_alert_at"], "now": _measure(conn, r["metric"], iso(now() - timedelta(minutes=r["window_minutes"])))}
            for r in conn.execute("SELECT * FROM system_alert_rules ORDER BY metric")]


def save_rule(conn, metric: str, data: dict, actor: int) -> None:
    t, w, on = data.get("threshold"), data.get("window_minutes"), data.get("is_on")
    if metric not in METRICS:
        raise NotFoundError("قاعده یافت نشد")
    if type(t) is not int or not 1 <= t <= 100000 or type(w) is not int or not 5 <= w <= 1440 or not isinstance(on, bool):
        raise ValidationError("آستانه باید عدد مثبت و بازه بین ۵ تا ۱۴۴۰ دقیقه باشد")
    conn.execute("UPDATE system_alert_rules SET threshold=?, window_minutes=?, is_on=?, updated_by=? WHERE metric=?", (t, w, int(on), actor, metric))
    audit_service.record(conn, actor_user_id=actor, action="system_alert.rule_saved", entity_type="system_alert_rule", entity_id=metric, metadata={"threshold": t, "window_minutes": w, "is_on": on})


def check_alerts(conn) -> int:
    """Run by the scheduler. One notice per rule per window, to super-admins and the technical desk."""
    from app.services import commerce_ops_service
    sent = 0
    for r in rules(conn):
        if not r["is_on"] or r["now"] < r["threshold"] or (r["last_alert_at"] or "") > iso(now() - timedelta(minutes=r["window_minutes"])):
            continue
        conn.execute("UPDATE system_alert_rules SET last_alert_at=? WHERE metric=?", (iso(now()), r["metric"]))
        people = conn.execute("SELECT id FROM users WHERE is_active=1 AND (role='admin' OR id IN (SELECT user_id FROM staff_role_assignments WHERE role='technical' AND revoked_at IS NULL))").fetchall()
        for u in people:
            commerce_ops_service.notify(conn, u["id"], "system_alert", f"هشدار: {r['label']}", f"{r['now']} مورد در {r['window_minutes']} دقیقهٔ گذشته (آستانه {r['threshold']}).", "/admin/technical")
        sent += 1
    return sent


def services(settings) -> list[dict]:
    """What the server is connected to. Only on/off and the provider name: never a key, not even part of one."""
    e = os.environ.get
    sms = (e("SMS_PROVIDER") or "").strip().lower()
    pay = settings.payment_provider
    truthy = lambda k: (e(k) or "").strip().lower() in ("1", "true", "yes", "on")
    row = lambda code, label, ok, detail: {"code": code, "label": label, "ok": bool(ok), "detail": detail}
    return [
        row("payment", "درگاه پرداخت", pay not in ("", "mock", "none", "disabled"), {"mock": "آزمایشی؛ پول واقعی جابه‌جا نمی‌شود"}.get(pay, pay or "تنظیم نشده")),
        row("sms", "پیامک و کد ورود", sms == "kavenegar" and bool(e("KAVENEGAR_API_KEY")), "کاوه‌نگار" if sms == "kavenegar" and e("KAVENEGAR_API_KEY") else "کلید سرویس پیامک روی سرور نیست"),
        row("vandapay", "ونداپی", truthy("VANDAPAY_ENABLED") and e("VANDAPAY_SECRET_KEY"), "وصل" if truthy("VANDAPAY_ENABLED") else "خاموش"),
        row("email", "ایمیل همکاری و استخدام", e("CAREERS_SMTP_HOST") or e("CAREERS_SMTP_USER"), "فرستندهٔ ایمیل تنظیم شده" if e("CAREERS_SMTP_HOST") or e("CAREERS_SMTP_USER") else "فرستندهٔ ایمیل تنظیم نشده"),
        row("vambi", "خوراک وامبی", e("VAMBI_FEED_TOKEN"), "فعال" if e("VAMBI_FEED_TOKEN") else "کلید خوراک تنظیم نشده"),
        row("mfa", "ورود دومرحله‌ای مدیران", settings.admin_mfa_enforce != "off", {"off": "اجباری نیست"}.get(settings.admin_mfa_enforce, "اجباری است")),
    ]

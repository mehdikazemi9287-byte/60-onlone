"""«فرصت نمایندگی» (migration 0121; docs/specs/B2B-CARD-REQUEST-BOOTH-2026-12-25-FA.md, 9-3).

* Only an admin writes and publishes an opportunity; a draft answers exactly like a missing one.
* A person applies signed in, sees only their own applications and hears about every change of status.
* A store joins the network map only from status «قرارداد», with the contract number (retail_network_service).
* Nothing personal goes into audit metadata; the IP only serves the daily cap and is never returned.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

from app.core.errors import ApiError, ConflictError, NotFoundError, ValidationError
from app.services import audit_service, retail_network_service as network
from app.services.commerce_ops_service import notify
from app.services.otp_service import normalize_phone

KINDS = {"pickup_store": "فروشگاه تحویل‌دهنده", "sales_agent": "نمایندهٔ فروش سازمانی", "distributor": "پخش استانی"}
NEEDS = {"experience": "سابقه", "space": "فضا", "vehicle": "خودروی پخش", "sales_staff": "نیروی فروش",
         "guarantee": "ضمانت", "capital": "سرمایه"}
OFFERS = {"training": "آموزش", "support": "پشتیبانی", "tiered_commission": "پورسانت پلکانی",
          "no_stock": "بدون نیاز به خرید و انبار کالا", "direct_shipping": "ارسال مستقیم به مشتری"}
OPP_STATUS = {"draft": "پیش‌نویس", "published": "منتشرشده", "closed": "بسته"}
OPP_MOVES = {"draft": ("published", "closed"), "published": ("closed",), "closed": ("published",)}
APP_STATUS = {"waiting": "در انتظار فرصت استان", "submitted": "ثبت‌شده", "reviewing": "در حال بررسی",
              "talking": "گفت‌وگو", "contract": "قرارداد", "active": "فعال", "rejected": "ردشده"}
APP_MOVES = {"waiting": (), "submitted": ("reviewing", "rejected"), "reviewing": ("talking", "rejected"),
             "talking": ("contract", "rejected"), "contract": ("active", "rejected"), "active": (), "rejected": ()}
OPEN = ("submitted", "reviewing", "talking", "contract", "active")
PER_USER_DAY, PER_IP_DAY, PAGE = 5, 20, 30


class TooMany(ApiError):
    status_code = 429
    code = "agency_rate_limited"


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _text(data: dict, key: str, label: str, hi: int, *, lo: int = 2, required: bool = False) -> str | None:
    v = data.get(key)
    v = v.strip() if isinstance(v, str) else v
    if v in (None, ""):
        if required:
            raise ValidationError(f"{label} را وارد کنید", details={"field": key})
        return None
    if not isinstance(v, str) or not lo <= len(v) <= hi:
        raise ValidationError(f"{label} باید بین {lo} تا {hi} نویسه باشد", details={"field": key})
    return v


def _dict(data) -> dict:
    if not isinstance(data, dict):
        raise ValidationError("بدنهٔ درخواست نامعتبر است")
    return data


def meta(conn) -> dict:
    opts = lambda d: [{"code": k, "label": v} for k, v in d.items()]
    return {"kinds": opts(KINDS), "needs": opts(NEEDS), "offers": opts(OFFERS),
            "provinces": [dict(r) for r in conn.execute("SELECT slug, name_fa AS name FROM network_provinces ORDER BY sort_order, id")]}


# ── opportunities ──
_OPP = ("SELECT o.*, p.slug AS province_slug, p.name_fa AS province_name FROM agency_opportunities o "
        "JOIN network_provinces p ON p.id=o.province_id")


def _opp_view(r, *, admin: bool = False) -> dict:
    needs, offers = json.loads(r["needs_json"]), json.loads(r["offers_json"])
    out = {"id": r["id"], "kind": r["kind"], "kind_fa": KINDS[r["kind"]], "title": r["title"], "goods": r["goods"],
           "province": {"slug": r["province_slug"], "name": r["province_name"]}, "cities": r["cities"],
           "exclusive": bool(r["exclusive"]), "status": r["status"], "status_fa": OPP_STATUS[r["status"]],
           # None = «لازم نیست» for a need, «در قرارداد مشخص می‌شود» for the commission.
           "needs": [{"code": k, "label": v, "value": needs.get(k)} for k, v in NEEDS.items()],
           "offers": [{"code": k, "label": OFFERS[k]} for k in OFFERS if k in offers], "commission": r["commission"]}
    if admin:
        out.update({"created_at": r["created_at"], "updated_at": r["updated_at"], "next": list(OPP_MOVES[r["status"]])})
    return out


def public_list(conn, *, province: str | None = None) -> list[dict]:
    sql, args = _OPP + " WHERE o.status='published'", []
    if province:
        sql += " AND o.province_id=?"
        args.append(network.resolve_province(conn, province)["id"])
    return [_opp_view(r) for r in conn.execute(sql + " ORDER BY p.sort_order, o.id DESC LIMIT 200", args)]


def public_one(conn, opp_id: int) -> dict:
    r = conn.execute(_OPP + " WHERE o.id=? AND o.status<>'draft'", (opp_id,)).fetchone()
    if r is None:
        raise NotFoundError("فرصت یافت نشد")
    return _opp_view(r)


def admin_list(conn) -> list[dict]:
    counts = {r["opportunity_id"]: r["n"] for r in conn.execute(
        "SELECT opportunity_id, COUNT(*) AS n FROM agency_applications WHERE opportunity_id IS NOT NULL GROUP BY opportunity_id")}
    return [{**_opp_view(r, admin=True), "applications": counts.get(r["id"], 0)} for r in conn.execute(_OPP + " ORDER BY o.id DESC LIMIT 300")]


def _opp_fields(conn, data) -> dict:
    d = _dict(data)
    if d.get("kind") not in KINDS:
        raise ValidationError("نوع فرصت را انتخاب کنید", details={"field": "kind"})
    needs, offers = d.get("needs") or {}, d.get("offers") or []
    if not isinstance(needs, dict) or set(needs) - set(NEEDS):
        raise ValidationError("شرایط نامعتبر است")
    if not isinstance(offers, list) or any(x not in OFFERS for x in offers):
        raise ValidationError("مزیت‌ها نامعتبر است")
    needs = {k: _text(needs, k, NEEDS[k], 200) for k in needs}
    return {"kind": d["kind"], "title": _text(d, "title", "عنوان", 140, lo=5, required=True), "goods": _text(d, "goods", "دستهٔ کالا", 200),
            "province_id": int(network.resolve_province(conn, d.get("province"))["id"]), "cities": _text(d, "cities", "شهرها", 300),
            "exclusive": int(d.get("exclusive") is True), "needs_json": json.dumps({k: v for k, v in needs.items() if v}, ensure_ascii=False),
            "offers_json": json.dumps([k for k in OFFERS if k in offers]), "commission": _text(d, "commission", "پورسانت", 200)}


def save(conn, *, actor: int, data, opp_id: int | None = None, ip: str | None = None) -> dict:
    f, now = _opp_fields(conn, data), _now()
    if opp_id is None:
        opp_id = conn.execute(f"INSERT INTO agency_opportunities ({', '.join(f)}, created_by, created_at, updated_at) VALUES ({', '.join('?' * (len(f) + 3))})",
                              (*f.values(), actor, now, now)).lastrowid
        action = "created"
    else:
        if not conn.execute(f"UPDATE agency_opportunities SET {', '.join(k + '=?' for k in f)}, updated_at=? WHERE id=?", (*f.values(), now, opp_id)).rowcount:
            raise NotFoundError("فرصت یافت نشد")
        action = "updated"
    audit_service.record(conn, action=f"agency_opportunity.{action}", entity_type="agency_opportunity", entity_id=opp_id, actor_user_id=actor, ip_address=ip)
    return _opp_view(conn.execute(_OPP + " WHERE o.id=?", (opp_id,)).fetchone(), admin=True)


def move(conn, *, actor: int, opp_id: int, status, ip: str | None = None) -> dict:
    r = conn.execute(_OPP + " WHERE o.id=?", (opp_id,)).fetchone()
    if r is None:
        raise NotFoundError("فرصت یافت نشد")
    if status not in OPP_MOVES[r["status"]]:
        raise ConflictError("این تغییر وضعیت ممکن نیست")
    conn.execute("UPDATE agency_opportunities SET status=?, updated_at=? WHERE id=?", (status, _now(), opp_id))
    audit_service.record(conn, action=f"agency_opportunity.{status}", entity_type="agency_opportunity", entity_id=opp_id, actor_user_id=actor, ip_address=ip)
    if status == "published" and r["status"] == "draft":  # told once, on the first publication
        for w in conn.execute("SELECT DISTINCT user_id FROM agency_applications WHERE status='waiting' AND province_id=?", (r["province_id"],)).fetchall():
            notify(conn, w["user_id"], "agency", f"فرصت نمایندگی تازه در استان {r['province_name']}", r["title"], f"/hamkari/forsat/{opp_id}")
    return _opp_view(conn.execute(_OPP + " WHERE o.id=?", (opp_id,)).fetchone(), admin=True)


# ── applications ──
_APP = ("SELECT a.*, o.title AS opportunity_title, o.kind AS kind, p.name_fa AS province_name, p.slug AS province_slug FROM agency_applications a "
        "JOIN network_provinces p ON p.id=a.province_id LEFT JOIN agency_opportunities o ON o.id=a.opportunity_id")


def _app_view(r, *, admin: bool = False) -> dict:
    out = {"id": r["id"], "opportunity_id": r["opportunity_id"], "title": r["opportunity_title"] or f"خبر فرصت استان {r['province_name']}",
           "province": r["province_name"], "city": r["city"], "status": r["status"], "status_fa": APP_STATUS[r["status"]],
           "note": r["note"], "created_at": r["created_at"], "updated_at": r["updated_at"]}
    if admin:
        store = r["kind"] == "pickup_store"
        out.update({k: r[k] for k in ("full_name", "mobile", "company_name", "experience", "message", "branch_id", "kind")})
        # A store becomes active only by joining the network with its contract number.
        out["next"] = [x for x in APP_MOVES[r["status"]] if not (store and x == "active")]
        out["can_join_network"] = store and r["status"] == "contract"
    return out


def _cap(conn, user_id: int, ip: str | None) -> None:
    since = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    for col, val, cap in (("user_id", user_id, PER_USER_DAY), ("ip_address", ip, PER_IP_DAY)):
        if val and conn.execute(f"SELECT COUNT(*) FROM agency_applications WHERE {col}=? AND created_at>?", (val, since)).fetchone()[0] >= cap:
            raise TooMany("تعداد درخواست‌های امروز زیاد بوده؛ فردا دوباره امتحان کنید.")


def apply(conn, *, user_id: int, data, ip: str | None) -> dict:
    d = _dict(data)
    if d.get("privacy_consent") is not True:
        raise ValidationError("برای ثبت درخواست، رضایت به تماس و نگهداری اطلاعات لازم است", code="consent_required")
    oid = d.get("opportunity_id")
    opp = conn.execute("SELECT id, title FROM agency_opportunities WHERE id=? AND status='published'", (oid,)).fetchone() if type(oid) is int else None
    if opp is None:
        raise NotFoundError("این فرصت باز نیست")
    f = {"full_name": _text(d, "full_name", "نام و نام خانوادگی", 120, required=True), "mobile": normalize_phone(d.get("mobile")),
         "company_name": _text(d, "company_name", "نام مجموعه", 160), "province_id": int(network.resolve_province(conn, d.get("province"))["id"]),
         "city": _text(d, "city", "شهر", 80, required=True), "experience": _text(d, "experience", "سابقه", 1000), "message": _text(d, "message", "توضیح", 2000)}
    marks = ",".join("?" * len(OPEN))
    if conn.execute(f"SELECT 1 FROM agency_applications WHERE user_id=? AND opportunity_id=? AND status IN ({marks})", (user_id, oid, *OPEN)).fetchone():
        raise ConflictError("برای این فرصت قبلاً درخواست داده‌اید", code="already_applied")
    _cap(conn, user_id, ip)
    now = _now()
    rid = conn.execute(f"INSERT INTO agency_applications (opportunity_id, user_id, {', '.join(f)}, ip_address, consented_at, created_at, updated_at) "
                       f"VALUES ({', '.join('?' * (len(f) + 6))})", (oid, user_id, *f.values(), ip, now, now, now)).lastrowid
    audit_service.record(conn, action="agency_application.created", entity_type="agency_application", entity_id=rid, metadata={"opportunity_id": oid})
    for a in conn.execute("SELECT id FROM users WHERE role='admin' AND is_active=1").fetchall():
        notify(conn, a["id"], "agency", "درخواست نمایندگی تازه", opp["title"], "/admin/agency")
    return _app_view(conn.execute(_APP + " WHERE a.id=?", (rid,)).fetchone())


def wait(conn, *, user_id: int, data, ip: str | None) -> dict:
    """«به من خبر بده» for a province without an open opportunity: the signed-in user only, no form."""
    pid = int(network.resolve_province(conn, _dict(data).get("province"))["id"])
    row = conn.execute("SELECT id FROM agency_applications WHERE user_id=? AND province_id=? AND status='waiting'", (user_id, pid)).fetchone()
    if row is None:
        _cap(conn, user_id, ip)
        now = _now()
        conn.execute("INSERT INTO agency_applications (user_id, province_id, status, ip_address, created_at, updated_at) VALUES (?,?,'waiting',?,?,?)",
                     (user_id, pid, ip, now, now))
    return {"waiting": True}


def mine(conn, user_id: int) -> list[dict]:
    return [_app_view(r) for r in conn.execute(_APP + " WHERE a.user_id=? ORDER BY a.id DESC LIMIT 50", (user_id,))]


def admin_applications(conn, *, status: str | None, page: int) -> dict:
    if status and status not in APP_STATUS:
        raise ValidationError("وضعیت نامعتبر است")
    where, args = (" WHERE a.status=?", [status]) if status else (" WHERE a.status<>'waiting'", [])
    total = conn.execute("SELECT COUNT(*) FROM agency_applications a" + where, args).fetchone()[0]
    rows = conn.execute(_APP + where + " ORDER BY a.id DESC LIMIT ? OFFSET ?", [*args, PAGE, (page - 1) * PAGE])
    counts = {r["status"]: r["n"] for r in conn.execute("SELECT status, COUNT(*) AS n FROM agency_applications GROUP BY status")}
    return {"items": [_app_view(r, admin=True) for r in rows], "total": total, "page": page, "page_size": PAGE, "counts": counts,
            "statuses": [{"code": k, "label": v} for k, v in APP_STATUS.items()]}


def _app(conn, app_id: int):
    r = conn.execute(_APP + " WHERE a.id=?", (app_id,)).fetchone()
    if r is None:
        raise NotFoundError("درخواست یافت نشد")
    return r


def _set(conn, r, *, actor: int, status: str, note: str | None, ip: str | None, branch_id: int | None = None) -> dict:
    conn.execute("UPDATE agency_applications SET status=?, note=?, handled_by=?, branch_id=COALESCE(?, branch_id), updated_at=? WHERE id=?",
                 (status, note, actor, branch_id, _now(), r["id"]))
    audit_service.record(conn, action="agency_application.status", entity_type="agency_application", entity_id=r["id"], actor_user_id=actor,
                         metadata={"from": r["status"], "to": status}, ip_address=ip)
    notify(conn, r["user_id"], "agency", f"درخواست نمایندگی: {APP_STATUS[status]}", note or r["opportunity_title"], "/hamkari/forsat")
    return _app_view(_app(conn, r["id"]), admin=True)


def decide(conn, *, actor: int, app_id: int, data, ip: str | None = None) -> dict:
    r, d = _app(conn, app_id), _dict(data)
    status = d.get("status")
    if status not in APP_MOVES[r["status"]]:
        raise ConflictError("این تغییر وضعیت ممکن نیست")
    if status == "active" and r["kind"] == "pickup_store":
        raise ConflictError("فروشگاه با «افزودن به شبکه» و شمارهٔ قرارداد فعال می‌شود", code="join_network_first")
    return _set(conn, r, actor=actor, status=status, note=_text(d, "note", "دلیل رد" if status == "rejected" else "پیام", 500, lo=3, required=status == "rejected"), ip=ip)


def join_network(conn, *, actor: int, app_id: int, data, ip: str | None = None) -> dict:
    """The one step that puts a store on the network map: only from «قرارداد», with the contract number."""
    r, d = _app(conn, app_id), _dict(data)
    if r["kind"] != "pickup_store" or r["status"] != "contract":
        raise ConflictError("فقط فروشگاه دارای قرارداد به شبکه اضافه می‌شود")
    ref = _text(d, "contract_reference", "شمارهٔ قرارداد", 120, required=True)
    name = r["company_name"] or r["full_name"]
    chain = network.create_chain(conn, {"slug": d.get("slug"), "name": name, "contract_status": "active", "contract_reference": ref}, actor_user_id=actor)
    branch = network.create_branch(conn, {"chain_slug": chain["slug"], "branch_code": "1", "title": name, "province": r["province_slug"], "city": r["city"],
                                          "address": _text(d, "address", "نشانی", 300), "contract_status": "active", "data_source": "contract", "source_reference": ref})
    return _set(conn, r, actor=actor, status="active", note=None, ip=ip, branch_id=int(branch["id"]))

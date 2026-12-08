"""Seasonal pack catalogs (کاتالوگ‌های فصلی — Stitch 57/58/59, migration 0090).

* A catalog is an admin-curated, ordered list of EXISTING packs (Yalda, Nowruz, Ramadan, ...). The public API
  resolves it at read time against ``pack_service._published`` — so only published, visible packs appear, in the
  admin's order; a catalog whose packs are all unpublished is not shown at all. Nothing is invented: titles,
  items, images and prices are the packs' own real data (prices = the same public pack price as /packs).
* The cover is one of the catalog's real packs (its first real item image) or none.
* «درخواست کاتالوگ»: an organization leaves its contact + occasion + quantity estimate; stored for the admin
  (lead). Nothing is e-mailed or sent by WhatsApp — no such integration exists. Rate limited per phone and IP.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone

from app.core.errors import ApiError, ConflictError, NotFoundError, ValidationError
from app.services import audit_service, pack_service
from app.services.otp_service import normalize_phone

SEASONS = {"yalda": "یلدا و زمستان", "nowruz": "نوروز و بهار", "ramadan": "ماه رمضان", "mehr": "بازگشایی مدارس و مهر",
           "summer": "تابستان", "winter": "زمستان", "other": "سایر مناسبت‌ها"}
STATUSES = ("draft", "published", "archived")
REQUEST_STATUSES = ("new", "contacted", "closed")
MAX_PACKS = 40
REQUESTS_PER_PHONE_DAY = 3
REQUESTS_PER_IP_DAY = 10
_SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{1,80}$")
_EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$")
_FA_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


class TooManyCatalogRequests(ApiError):
    status_code = 429
    code = "catalog_request_rate_limited"


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _text(data: dict, key: str, *, required: bool, lo: int = 1, hi: int = 200) -> str | None:
    v = data.get(key)
    if v is None or (isinstance(v, str) and not v.strip()):
        if required:
            raise ValidationError(f"فیلد {key} الزامی است", details={"field": key})
        return None
    if not isinstance(v, str) or not lo <= len(v.strip()) <= hi:
        raise ValidationError(f"مقدار {key} نامعتبر است", details={"field": key})
    return v.strip()


# ── public ──

def _published_map(conn) -> dict[int, dict]:
    return {p["id"]: p for p in pack_service._published(conn)}


def _resolve(conn, row, published: dict, *, full: bool) -> dict | None:
    ids = [int(x) for x in json.loads(row["pack_ids_json"] or "[]")]
    packs = []
    for pid in ids:
        p = published.get(pid)
        if p is None:
            continue
        items = pack_service._items(conn, pid)
        s = pack_service._summary(conn, p, items)
        if full:
            s = s | {"items": [{k: i[k] for k in ("title_fa", "brand_fa", "variant_label", "image_url", "quantity", "required",
                                                  "weight_g", "slug")} for i in items],
                     "description_fa": p["description_fa"]}
        packs.append(s)
    if not packs:
        return None
    cover = next((p for p in packs if p["id"] == row["cover_pack_id"]), None)
    keep = ("id", "slug", "title_fa", "kind_fa", "tier_fa", "occasion", "purpose_fa", "item_count", "unit_count", "image_url",
            "availability", "price_minor", "min_order_qty", "lead_time_days", "packaging_fa", "brands", "customizable", "items", "description_fa")
    return {"id": row["id"], "slug": row["slug"], "title_fa": row["title_fa"], "season": row["season"],
            "season_fa": SEASONS[row["season"]], "year_label": row["year_label"], "description_fa": row["description_fa"],
            "published_at": row["published_at"], "updated_at": row["updated_at"],
            "cover_image_url": cover["image_url"] if cover else None, "cover_pack_slug": cover["slug"] if cover else None,
            "pack_count": len(packs), "packs": [{k: p[k] for k in keep if k in p} for p in packs]}


def public_list(conn, *, season: str | None = None) -> dict:
    if season is not None and season not in SEASONS:
        raise ValidationError("مناسبت نامعتبر است", details={"season": list(SEASONS)})
    published = _published_map(conn)
    rows = conn.execute("SELECT * FROM pack_catalogs WHERE status = 'published' ORDER BY sort_order, id DESC").fetchall()
    out = []
    for r in rows:
        if season and r["season"] != season:
            continue
        v = _resolve(conn, r, published, full=False)
        if v:
            out.append(v)
    return {"items": out, "seasons": [{"code": k, "label": v} for k, v in SEASONS.items()]}


def public_detail(conn, slug: str) -> dict:
    row = conn.execute("SELECT * FROM pack_catalogs WHERE slug = ? AND status = 'published'", (slug,)).fetchone()
    v = _resolve(conn, row, _published_map(conn), full=True) if row else None
    if not v:
        raise NotFoundError("کاتالوگ یافت نشد")
    return v


def submit_request(conn, *, data: dict, user_id: int | None, ip_address: str | None) -> dict:
    if not isinstance(data, dict):
        raise ValidationError("بدنهٔ درخواست نامعتبر است")
    if data.get("privacy_consent") is not True:
        raise ValidationError("برای ثبت درخواست، رضایت به تماس و نگهداری اطلاعات لازم است", code="consent_required")
    if data.get("website"):  # honeypot field, invisible to people
        return {"received": True}
    phone = normalize_phone(data.get("phone"))
    day_ago = (datetime.now(timezone.utc) - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    if conn.execute("SELECT COUNT(*) FROM pack_catalog_requests WHERE phone = ? AND created_at > ?", (phone, day_ago)).fetchone()[0] \
            >= REQUESTS_PER_PHONE_DAY:
        raise TooManyCatalogRequests("درخواست شما ثبت شده است؛ همکاران ما تماس می‌گیرند.")
    if ip_address and conn.execute("SELECT COUNT(*) FROM pack_catalog_requests WHERE ip_address = ? AND created_at > ?",
                                   (ip_address, day_ago)).fetchone()[0] >= REQUESTS_PER_IP_DAY:
        raise TooManyCatalogRequests("تعداد درخواست‌ها زیاد بوده؛ فردا دوباره امتحان کنید.")
    org = _text(data, "organization_name", required=True, lo=2, hi=160)
    contact = _text(data, "contact_name", required=True, lo=2, hi=120)
    email = _text(data, "email", required=False, lo=5, hi=254)
    if email and not _EMAIL.match(email):
        raise ValidationError("ایمیل نامعتبر است", details={"field": "email"})
    occasion = data.get("occasion")
    if occasion not in SEASONS:
        raise ValidationError("مناسبت را انتخاب کنید", details={"field": "occasion", "allowed": list(SEASONS)})
    qty = data.get("quantity_estimate")
    if isinstance(qty, str) and qty.strip():
        q = qty.strip().translate(_FA_DIGITS).replace(",", "").replace("٬", "")
        qty = int(q) if q.isdigit() else -1
    if qty in (None, ""):
        qty = None
    elif isinstance(qty, bool) or not isinstance(qty, int) or not 1 <= qty <= 1_000_000:
        raise ValidationError("تعداد تقریبی نامعتبر است", details={"field": "quantity_estimate"})
    catalog_id = None
    if data.get("catalog_slug"):
        row = conn.execute("SELECT id FROM pack_catalogs WHERE slug = ? AND status = 'published'", (str(data["catalog_slug"]),)).fetchone()
        if not row:
            raise ValidationError("کاتالوگ انتخابی یافت نشد", details={"field": "catalog_slug"})
        catalog_id = row["id"]
    rid = conn.execute(
        """INSERT INTO pack_catalog_requests (catalog_id, organization_name, contact_name, phone, email, occasion, quantity_estimate,
               message, user_id, ip_address, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
        (catalog_id, org, contact, phone, email, occasion, qty, _text(data, "message", required=False, hi=1000), user_id, ip_address,
         _now(), _now())).lastrowid
    audit_service.record(conn, action="pack_catalog_request.created", entity_type="pack_catalog_request", entity_id=rid,
                         actor_user_id=user_id, metadata={"occasion": occasion}, ip_address=ip_address)
    return {"received": True}


# ── admin ──

def _admin_view(conn, row, published: dict) -> dict:
    ids = [int(x) for x in json.loads(row["pack_ids_json"] or "[]")]
    packs = []
    for pid in ids:
        p = conn.execute("SELECT id, slug, title_fa, status FROM packs WHERE id = ?", (pid,)).fetchone()
        if p:
            packs.append({"id": p["id"], "slug": p["slug"], "title_fa": p["title_fa"], "status": p["status"],
                          "visible": pid in published})
    return {k: row[k] for k in ("id", "slug", "title_fa", "season", "year_label", "description_fa", "cover_pack_id", "status",
                                "sort_order", "published_at", "created_at", "updated_at")} | {
        "season_fa": SEASONS[row["season"]], "packs": packs, "visible_pack_count": sum(1 for p in packs if p["visible"])}


def admin_list(conn) -> dict:
    published = _published_map(conn)
    rows = conn.execute("SELECT * FROM pack_catalogs ORDER BY sort_order, id DESC").fetchall()
    candidates = [{"id": p["id"], "slug": p["slug"], "title_fa": p["title_fa"], "occasion": p["occasion"]} for p in published.values()]
    return {"items": [_admin_view(conn, r, published) for r in rows], "packs": candidates,
            "seasons": [{"code": k, "label": v} for k, v in SEASONS.items()]}


def _pack_ids(conn, data: dict) -> list[int]:
    slugs = data.get("pack_slugs")
    if not isinstance(slugs, list) or len(slugs) > MAX_PACKS or not all(isinstance(s, str) for s in slugs):
        raise ValidationError(f"فهرست سبدهای آماده نامعتبر است (حداکثر {MAX_PACKS})")
    ids = []
    for s in slugs:
        row = conn.execute("SELECT id FROM packs WHERE slug = ? AND status = 'published'", (s,)).fetchone()
        if not row:
            raise ValidationError(f"سبد آماده‌ی «{s}» منتشرشده نیست؛ فقط سبدهای آماده‌ی منتشرشده در کاتالوگ می‌آیند")
        if row["id"] not in ids:
            ids.append(row["id"])
    return ids


def admin_save(conn, *, actor: int, data: dict, catalog_id: int | None = None) -> dict:
    if not isinstance(data, dict):
        raise ValidationError("بدنهٔ درخواست نامعتبر است")
    row = None
    if catalog_id is not None:
        row = conn.execute("SELECT * FROM pack_catalogs WHERE id = ?", (catalog_id,)).fetchone()
        if not row:
            raise NotFoundError("کاتالوگ یافت نشد")
    fields: dict = {}
    if catalog_id is None or "title_fa" in data:
        fields["title_fa"] = _text(data, "title_fa", required=True, lo=3, hi=160)
    if catalog_id is None or "season" in data:
        if data.get("season") not in SEASONS:
            raise ValidationError("مناسبت نامعتبر است", details={"season": list(SEASONS)})
        fields["season"] = data["season"]
    if "year_label" in data:
        fields["year_label"] = _text(data, "year_label", required=False, hi=20)
    if "description_fa" in data:
        fields["description_fa"] = _text(data, "description_fa", required=False, hi=1000)
    if "sort_order" in data:
        so = data["sort_order"]
        if isinstance(so, bool) or not isinstance(so, int) or not 0 <= so <= 100000:
            raise ValidationError("ترتیب نامعتبر است")
        fields["sort_order"] = so
    if catalog_id is None or "pack_slugs" in data:
        ids = _pack_ids(conn, data | ({} if "pack_slugs" in data else {"pack_slugs": []}))
        fields["pack_ids_json"] = json.dumps(ids)
    else:
        ids = [int(x) for x in json.loads(row["pack_ids_json"] or "[]")]
    if "cover_pack_slug" in data:
        cs = data["cover_pack_slug"]
        if cs in (None, ""):
            fields["cover_pack_id"] = None
        else:
            p = conn.execute("SELECT id FROM packs WHERE slug = ?", (str(cs),)).fetchone()
            if not p or p["id"] not in ids:
                raise ValidationError("جلد کاتالوگ باید یکی از سبدهای آماده‌ی همین کاتالوگ باشد")
            fields["cover_pack_id"] = p["id"]
    elif row is not None and row["cover_pack_id"] and row["cover_pack_id"] not in ids:
        fields["cover_pack_id"] = None
    if catalog_id is None:
        slug = data.get("slug")
        if not isinstance(slug, str) or not _SLUG.match(slug.strip()):
            raise ValidationError("شناسهٔ نشانی کاتالوگ باید با حروف کوچک لاتین، عدد و خط تیره باشد")
        if conn.execute("SELECT 1 FROM pack_catalogs WHERE slug = ?", (slug.strip(),)).fetchone():
            raise ConflictError("این شناسه قبلاً استفاده شده است")
        cols = ["slug", "created_by_user_id", "created_at", "updated_at"] + list(fields)
        now = _now()
        catalog_id = conn.execute(f"INSERT INTO pack_catalogs ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})",
                                  (slug.strip(), actor, now, now, *fields.values())).lastrowid
        action = "pack_catalog.created"
    else:
        if fields:
            conn.execute(f"UPDATE pack_catalogs SET {', '.join(f'{k} = ?' for k in fields)}, updated_at = ? WHERE id = ?",
                         (*fields.values(), _now(), catalog_id))
        action = "pack_catalog.updated"
    audit_service.record(conn, action=action, entity_type="pack_catalog", entity_id=catalog_id, actor_user_id=actor,
                         metadata={"fields": sorted(fields)})
    return _admin_view(conn, conn.execute("SELECT * FROM pack_catalogs WHERE id = ?", (catalog_id,)).fetchone(), _published_map(conn))


def admin_status(conn, *, actor: int, catalog_id: int, action: str) -> dict:
    row = conn.execute("SELECT * FROM pack_catalogs WHERE id = ?", (catalog_id,)).fetchone()
    if not row:
        raise NotFoundError("کاتالوگ یافت نشد")
    target = {"publish": "published", "unpublish": "draft", "archive": "archived"}.get(action)
    if not target:
        raise ValidationError("اقدام نامعتبر است")
    if row["status"] == target:
        raise ConflictError("کاتالوگ از قبل در این وضعیت است")
    published = _published_map(conn)
    if target == "published" and not any(int(x) in published for x in json.loads(row["pack_ids_json"] or "[]")):
        raise ConflictError("کاتالوگ دست‌کم یک سبد آماده‌ی منتشرشده و قابل نمایش لازم دارد", code="catalog_empty")
    now = _now()
    conn.execute("UPDATE pack_catalogs SET status = ?, published_at = CASE WHEN ? = 'published' THEN ? ELSE published_at END, "
                 "updated_at = ? WHERE id = ?", (target, target, now, now, catalog_id))
    audit_service.record(conn, action=f"pack_catalog.{action}", entity_type="pack_catalog", entity_id=catalog_id, actor_user_id=actor)
    return _admin_view(conn, conn.execute("SELECT * FROM pack_catalogs WHERE id = ?", (catalog_id,)).fetchone(), published)


def admin_requests(conn, *, status: str | None = None) -> dict:
    if status is not None and status not in REQUEST_STATUSES:
        raise ValidationError("وضعیت نامعتبر است")
    sql = """SELECT r.*, c.title_fa AS catalog_title FROM pack_catalog_requests r LEFT JOIN pack_catalogs c ON c.id = r.catalog_id"""
    rows = conn.execute(sql + (" WHERE r.status = ?" if status else "") + " ORDER BY r.id DESC LIMIT 500",
                        (status,) if status else ()).fetchall()
    return {"items": [{k: r[k] for k in r.keys() if k != "ip_address"} | {"occasion_fa": SEASONS.get(r["occasion"])} for r in rows]}


def admin_request_status(conn, *, actor: int, request_id: int, status: str, note: str | None) -> dict:
    if status not in REQUEST_STATUSES:
        raise ValidationError("وضعیت نامعتبر است")
    if note is not None and (not isinstance(note, str) or len(note) > 1000):
        raise ValidationError("یادداشت حداکثر ۱۰۰۰ نویسه است")
    row = conn.execute("SELECT id FROM pack_catalog_requests WHERE id = ?", (request_id,)).fetchone()
    if not row:
        raise NotFoundError("درخواست یافت نشد")
    conn.execute("UPDATE pack_catalog_requests SET status = ?, admin_note = COALESCE(?, admin_note), updated_at = ? WHERE id = ?",
                 (status, (note or "").strip() or None, _now(), request_id))
    audit_service.record(conn, action="pack_catalog_request.status", entity_type="pack_catalog_request", entity_id=request_id,
                         actor_user_id=actor, metadata={"status": status})
    return {k: v for k, v in dict(conn.execute("SELECT * FROM pack_catalog_requests WHERE id = ?", (request_id,)).fetchone()).items()
            if k != "ip_address"}

"""Customer product reviews and ratings (نظر و امتیاز خریداران — Stitch 78), table ``product_reviews`` (0087).

Rules
-----
* Only a verified purchaser may review: the user must own an order line for the product that was DELIVERED
  (its seller shipment ``fulfillment_orders.status = 'delivered'``, or the whole order is ``delivered``),
  and the order is not cancelled/refunded. The review is linked to that order line (``order_item_id``).
* One review per user per product (UNIQUE). Editing is allowed and always sends the review back to
  ``pending``; an identical resubmission changes nothing (natural idempotency of PUT).
* Public reads return ``approved`` reviews only, never user PII: the author is shown as first name + last
  initial at most (a name containing digits — e.g. a phone used as a name — falls back to «خریدار»).
  The aggregate (count, average, 1–5 histogram) is computed from approved reviews only.
  ``products.rating_x10`` is an internal admin score and is never used here.
* Abuse limits: title ≤ 120, body 10–2000 characters after normalisation; no links or phone numbers in the
  text; at most ``MAX_WRITES_PER_HOUR`` / ``MAX_WRITES_PER_DAY`` submissions per user (counted from the
  append-only audit log). Persian/Arabic-Indic digits are normalised (never stripped); Arabic ي/ك → ی/ک.
* Moderation (admin): approve / reject with a reason; the admin must send the ``edit_count`` they reviewed so
  a customer edit made in between is never approved unseen. Every write is audit-logged.
"""
from __future__ import annotations

import re
import sqlite3
import unicodedata

import json

from app.core.errors import ApiError, ConflictError, NotFoundError, PermissionError_, ValidationError
from app.services import audit_service

STATUSES = ("pending", "approved", "rejected")
STATUS_FA = {"pending": "در انتظار بررسی", "approved": "منتشرشده", "rejected": "ردشده"}
TITLE_MAX = 120
BODY_MIN, BODY_MAX = 10, 2000
REASON_MIN, REASON_MAX = 3, 300
MAX_WRITES_PER_HOUR = 5
MAX_WRITES_PER_DAY = 20
DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE = 10, 50
SORTS = {"newest": "r.id DESC", "highest": "r.rating DESC, r.id DESC", "lowest": "r.rating ASC, r.id DESC"}

# Quick strengths / weaknesses of the review form (Stitch 085). Fixed keys, so free text never bypasses moderation.
TAGS = {"quality": "کیفیت خوب", "packaging": "بسته‌بندی سالم", "on_time": "ارسال به‌موقع", "as_described": "مطابق توضیحات",
        "fresh": "تازه با تاریخ مناسب", "value": "ارزش خرید", "pricey": "قیمت بالا", "damaged": "نقص یا آسیب جزئی",
        "mismatch": "متفاوت با توضیحات", "late": "تأخیر در تحویل"}
MAX_TAGS, MAX_PHOTOS = 6, 3
PHOTO_SOURCE = "review-photo"
ANONYMOUS_FA = "خریدار ناشناس"

_TO_ASCII = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
# Text keeps Persian digits for display: Arabic-Indic and ASCII-in-Persian-text are unified to Persian.
_TEXT_MAP = str.maketrans({"ي": "ی", "ى": "ی", "ك": "ک", **{a: p for a, p in zip("٠١٢٣٤٥٦٧٨٩", "۰۱۲۳۴۵۶۷۸۹")}})
_LINK = re.compile(r"(https?://|www\.|\b[\w-]+\.(ir|com|net|org|io|me|co)\b)", re.IGNORECASE)
_PHONE = re.compile(r"(\+98|0098|0)?9\d{9}")
_SUBMIT_ACTION = "product_review.submitted"


class TooManyReviews(ApiError):
    status_code = 429
    code = "review_rate_limited"


# ----------------------------------------------------------------------------- normalisation / validation
def _clean_text(raw, *, field_fa: str, lo: int, hi: int) -> str:
    if raw is None:
        raw = ""
    if not isinstance(raw, str):
        raise ValidationError(f"{field_fa} نامعتبر است", code="invalid_review")
    t = unicodedata.normalize("NFC", raw).translate(_TEXT_MAP)
    # Drop control characters (keep newlines), collapse runs of spaces and of blank lines.
    t = "".join(ch for ch in t if ch == "\n" or unicodedata.category(ch)[0] != "C" or ch in "‌")
    t = "\n".join(" ".join(line.split()) for line in t.replace("\r", "").split("\n"))
    t = re.sub(r"\n{3,}", "\n\n", t).strip()
    if not lo <= len(t) <= hi:
        raise ValidationError(f"{field_fa} باید بین {lo} تا {hi} نویسه باشد", code="invalid_review",
                              details={"field": field_fa})
    probe = t.translate(_TO_ASCII).replace(" ", "").replace("-", "")
    if _LINK.search(t):
        raise ValidationError(f"در {field_fa} لینک یا نشانی سایت مجاز نیست", code="review_link_forbidden")
    if _PHONE.search(probe):
        raise ValidationError(f"در {field_fa} شمارهٔ تلفن ننویسید", code="review_phone_forbidden")
    return t


def parse_rating(raw) -> int:
    if isinstance(raw, bool):
        raise ValidationError("امتیاز باید عددی از ۱ تا ۵ باشد", code="invalid_rating")
    if isinstance(raw, str):
        s = raw.strip().translate(_TO_ASCII)
        raw = int(s) if s.isdigit() else None
    if not isinstance(raw, int) or not 1 <= raw <= 5:
        raise ValidationError("امتیاز باید عددی از ۱ تا ۵ باشد", code="invalid_rating")
    return raw


def validate(data) -> dict:
    if not isinstance(data, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    return {"rating": parse_rating(data.get("rating")),
            "title": _clean_text(data.get("title"), field_fa="عنوان", lo=0, hi=TITLE_MAX),
            "body": _clean_text(data.get("body"), field_fa="متن نظر", lo=BODY_MIN, hi=BODY_MAX)}


def _parse_extras(data: dict, current: dict) -> dict:
    """Tags / anonymous / photos. A key the client did not send keeps its current value."""
    out = dict(current)
    if "tags" in data:
        tags = data["tags"]
        if not isinstance(tags, list) or len(tags) > MAX_TAGS or any(not isinstance(t, str) or t not in TAGS for t in tags):
            raise ValidationError(f"حداکثر {MAX_TAGS} برچسب از فهرست انتخاب کنید", code="invalid_review")
        out["tags"] = [t for t in TAGS if t in tags]
    if "anonymous" in data:
        if not isinstance(data["anonymous"], bool):
            raise ValidationError("نمایش نام نامعتبر است", code="invalid_review")
        out["anonymous"] = data["anonymous"]
    if "photos" in data:
        photos = data["photos"]
        if not isinstance(photos, list) or len(photos) > MAX_PHOTOS or any(
                not isinstance(p, dict) or not isinstance(p.get("id") or p.get("data_base64"), str) for p in photos):
            raise ValidationError(f"حداکثر {MAX_PHOTOS} عکس مجاز است", code="invalid_review")
        if any(p.get("id") and p["id"] not in current["photos"] for p in photos):
            raise ValidationError("عکس انتخاب‌شده متعلق به این نظر نیست", code="invalid_review")
        out["photos"] = photos
    return out


def _extras(conn, review_id: int | None) -> dict:
    row = conn.execute("SELECT * FROM product_review_extras WHERE review_id = ?", (review_id,)).fetchone() if review_id else None
    photos = [r["asset_id"] for r in conn.execute(
        "SELECT asset_id FROM product_review_photos WHERE review_id = ? ORDER BY position", (review_id,))] if review_id else []
    return {"tags": json.loads(row["tags_json"]) if row else [], "anonymous": bool(row and row["is_anonymous"]), "photos": photos}


def _save_extras(conn, review_id: int, extras: dict, title: str) -> None:
    from app.api.v1.admin_media import store
    ids: list[str] = []
    for p in extras["photos"]:
        if isinstance(p, dict) and not p.get("id"):
            asset, _ = store(conn, p["data_base64"], "عکس خریدار", f"عکس خریدار از {title}"[:300], PHOTO_SOURCE)
            aid = asset["id"]
        else:
            aid = p["id"] if isinstance(p, dict) else p
        if aid not in ids:
            ids.append(aid)
    conn.execute("INSERT INTO product_review_extras (review_id, tags_json, is_anonymous) VALUES (?,?,?) "
                 "ON CONFLICT(review_id) DO UPDATE SET tags_json = excluded.tags_json, is_anonymous = excluded.is_anonymous",
                 (review_id, json.dumps(extras["tags"]), int(extras["anonymous"])))
    conn.execute("DELETE FROM product_review_photos WHERE review_id = ?", (review_id,))
    for i, aid in enumerate(ids):
        conn.execute("INSERT INTO product_review_photos (review_id, asset_id, position) VALUES (?,?,?)", (review_id, aid, i))


def _set_photo_visibility(conn, review_id: int, public: bool) -> None:
    """Review photos are public only while their review is. An image that also lives in the catalogue is left alone,
    and one shared with another published review stays visible."""
    now = "strftime('%Y-%m-%dT%H:%M:%fZ','now')"
    if public:
        conn.execute(f"UPDATE media_assets SET status = 'public', row_version = row_version + 1, updated_at = {now} "
                     "WHERE source_reference = ? AND status = 'private' "
                     "AND id IN (SELECT asset_id FROM product_review_photos WHERE review_id = ?)", (PHOTO_SOURCE, review_id))
    else:
        conn.execute(f"UPDATE media_assets SET status = 'private', row_version = row_version + 1, updated_at = {now} "
                     "WHERE source_reference = ? AND status = 'public' "
                     "AND id IN (SELECT asset_id FROM product_review_photos WHERE review_id = ?) "
                     "AND id NOT IN (SELECT ph.asset_id FROM product_review_photos ph JOIN product_reviews r ON r.id = ph.review_id "
                     "WHERE r.status = 'approved' AND r.id <> ?)", (PHOTO_SOURCE, review_id, review_id))


def _own_extras(conn, review_id: int) -> dict:
    """For the author and moderators: small previews, because an unpublished photo has no public address."""
    e = _extras(conn, review_id)
    thumbs = {r["id"]: r["thumbnail_data_uri"] for r in conn.execute(
        "SELECT a.id, a.thumbnail_data_uri FROM media_assets a JOIN product_review_photos p ON p.asset_id = a.id "
        "WHERE p.review_id = ?", (review_id,))}
    return {"tags": e["tags"], "tags_fa": [TAGS[t] for t in e["tags"] if t in TAGS], "anonymous": e["anonymous"],
            "photos": [{"id": a, "thumb": thumbs.get(a)} for a in e["photos"]]}


def display_name(full_name: str | None) -> str:
    """First name + last initial («مریم ر.»). Never the full name, email or phone."""
    parts = [p for p in str(full_name or "").translate(_TEXT_MAP).split() if p]
    if not parts or any(ch.isdigit() for ch in "".join(parts)) or "@" in "".join(parts):
        return "خریدار"
    first = parts[0][:20]
    return f"{first} {parts[-1][0]}." if len(parts) > 1 else first


def _page(page, page_size) -> tuple[int, int]:
    try:
        p = max(1, int(str(page or 1).translate(_TO_ASCII)))
        s = int(str(page_size or DEFAULT_PAGE_SIZE).translate(_TO_ASCII))
    except ValueError:
        raise ValidationError("شمارهٔ صفحه نامعتبر است")
    return p, max(1, min(s, MAX_PAGE_SIZE))


# ----------------------------------------------------------------------------- eligibility
_DELIVERED_LINES = """
    SELECT oi.id AS order_item_id, oi.product_id, oi.title_fa, oi.quantity, o.order_number, o.placed_at,
           (SELECT MAX(fo.delivered_at) FROM fulfillment_order_items foi
              JOIN fulfillment_orders fo ON fo.id = foi.fulfillment_order_id
             WHERE foi.order_item_id = oi.id AND fo.status = 'delivered') AS delivered_at
      FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.user_id = ? AND o.status NOT IN ('cancelled', 'refunded')
       AND (o.status = 'delivered' OR EXISTS (
            SELECT 1 FROM fulfillment_order_items foi JOIN fulfillment_orders fo ON fo.id = foi.fulfillment_order_id
             WHERE foi.order_item_id = oi.id AND fo.status = 'delivered'))
"""


def _delivered_line(conn: sqlite3.Connection, user_id: int, product_id: int) -> sqlite3.Row | None:
    return conn.execute(_DELIVERED_LINES + " AND oi.product_id = ? ORDER BY oi.id DESC LIMIT 1",
                        (user_id, product_id)).fetchone()


def _image(raw) -> str | None:
    import json
    try:
        urls = json.loads(raw) if raw else []
    except (TypeError, ValueError):
        return None
    return next((u for u in urls if isinstance(u, str) and u), None) if isinstance(urls, list) else None


def _own_view(conn, row) -> dict:
    return {**_own_extras(conn, row["id"]), "id": row["id"], "product_id": row["product_id"], "rating": row["rating"], "title": row["title"],
            "body": row["body"], "status": row["status"], "status_fa": STATUS_FA[row["status"]],
            "rejection_reason": row["rejection_reason"] if row["status"] == "rejected" else None,
            "edit_count": row["edit_count"], "created_at": row["created_at"], "updated_at": row["updated_at"]}


def _own_review(conn, user_id: int, product_id: int):
    return conn.execute("SELECT * FROM product_reviews WHERE user_id = ? AND product_id = ?",
                        (user_id, product_id)).fetchone()


def reviewable_items(conn: sqlite3.Connection, *, user_id: int, order_number: str | None = None) -> list[dict]:
    """The signed-in user's delivered order lines, one entry per product, with their review (if any)."""
    sql, args = _DELIVERED_LINES, [user_id]
    if order_number:
        sql += " AND o.order_number = ?"
        args.append(str(order_number)[:64])
    rows = conn.execute(sql + " ORDER BY oi.id DESC", args).fetchall()
    out, seen = [], set()
    for r in rows:
        if r["product_id"] in seen:
            continue
        seen.add(r["product_id"])
        p = conn.execute("SELECT p.slug, p.is_active, m.image_urls_json FROM products p "
                         "LEFT JOIN master_products m ON m.id = p.master_product_id WHERE p.id = ?",
                         (r["product_id"],)).fetchone()
        mine = _own_review(conn, user_id, r["product_id"])
        out.append({"product_id": r["product_id"], "title_fa": r["title_fa"], "quantity": r["quantity"],
                    "order_number": r["order_number"], "delivered_at": r["delivered_at"],
                    "product_slug": p["slug"] if p and p["is_active"] else None,
                    "image_url": _image(p["image_urls_json"]) if p else None,
                    "review": _own_view(conn, mine) if mine else None})
    return out


def my_review_state(conn: sqlite3.Connection, *, user_id: int, product_id: int) -> dict:
    line = _delivered_line(conn, user_id, product_id)
    mine = _own_review(conn, user_id, product_id)
    return {"product_id": product_id, "eligible": line is not None,
            "reason_fa": None if line else "فقط خریدارانی که این کالا را تحویل گرفته‌اند می‌توانند نظر بدهند.",
            "order_number": line["order_number"] if line else None,
            "review": _own_view(conn, mine) if mine else None}


def list_mine(conn: sqlite3.Connection, *, user_id: int) -> list[dict]:
    rows = conn.execute("SELECT r.*, oi.title_fa, p.slug FROM product_reviews r "
                        "JOIN order_items oi ON oi.id = r.order_item_id JOIN products p ON p.id = r.product_id "
                        "WHERE r.user_id = ? ORDER BY r.id DESC", (user_id,)).fetchall()
    return [{**_own_view(conn, r), "title_fa": r["title_fa"], "product_slug": r["slug"]} for r in rows]


# ----------------------------------------------------------------------------- customer write
def _check_rate(conn, user_id: int) -> None:
    hour = conn.execute("SELECT COUNT(*) FROM audit_logs WHERE actor_user_id = ? AND action = ? "
                        "AND datetime(created_at) >= datetime('now', '-1 hours')", (user_id, _SUBMIT_ACTION)).fetchone()[0]
    day = conn.execute("SELECT COUNT(*) FROM audit_logs WHERE actor_user_id = ? AND action = ? "
                       "AND datetime(created_at) >= datetime('now', '-24 hours')", (user_id, _SUBMIT_ACTION)).fetchone()[0]
    if hour >= MAX_WRITES_PER_HOUR or day >= MAX_WRITES_PER_DAY:
        raise TooManyReviews("تعداد ثبت/ویرایش نظر زیاد بوده است؛ کمی بعد دوباره امتحان کنید")


def submit(conn: sqlite3.Connection, *, user_id: int, product_id: int, data, ip_address: str | None = None) -> dict:
    """Create or edit the user's single review of a product. Any change returns it to 'pending'."""
    cleaned = validate(data)
    line = _delivered_line(conn, user_id, product_id)
    if line is None:
        raise PermissionError_("فقط خریدارانی که این کالا را تحویل گرفته‌اند می‌توانند نظر بدهند",
                               code="review_not_verified_purchase")
    current = _own_review(conn, user_id, product_id)
    old_extras = _extras(conn, current["id"] if current is not None else None)
    extras = _parse_extras(data, old_extras)
    same_extras = {**extras, "photos": [p.get("id") if isinstance(p, dict) else p for p in extras["photos"]]} == old_extras
    if current is not None and same_extras and all(current[k] == cleaned[k] for k in ("rating", "title", "body")):
        return {"review": _own_view(conn, current), "changed": False}
    _check_rate(conn, user_id)
    if current is None:
        try:
            cur = conn.execute(
                "INSERT INTO product_reviews (product_id, user_id, order_item_id, rating, title, body) "
                "VALUES (?,?,?,?,?,?)",
                (product_id, user_id, line["order_item_id"], cleaned["rating"], cleaned["title"], cleaned["body"]))
        except sqlite3.IntegrityError:  # a concurrent first submission won the UNIQUE race
            raise ConflictError("نظر شما همین حالا ثبت شد؛ صفحه را تازه کنید", code="review_exists")
        review_id = int(cur.lastrowid)
    else:
        review_id = int(current["id"])
        conn.execute(
            "UPDATE product_reviews SET rating = ?, title = ?, body = ?, order_item_id = ?, status = 'pending', "
            "rejection_reason = NULL, moderated_by = NULL, moderated_at = NULL, edit_count = edit_count + 1, "
            "updated_at = datetime('now') WHERE id = ? AND user_id = ?",
            (cleaned["rating"], cleaned["title"], cleaned["body"], line["order_item_id"], review_id, user_id))
        _set_photo_visibility(conn, review_id, False)
    _save_extras(conn, review_id, extras, line["title_fa"])
    audit_service.record(conn, action=_SUBMIT_ACTION, entity_type="product_review", entity_id=review_id,
                         actor_user_id=user_id, ip_address=ip_address,
                         metadata={"product_id": product_id, "order_item_id": line["order_item_id"],
                                   "rating": cleaned["rating"], "edit": current is not None})
    return {"review": _own_view(conn, _own_review(conn, user_id, product_id)), "changed": True}


# ----------------------------------------------------------------------------- public
def _resolve_public_product(conn, slug: str) -> int | None:
    """products.id for an active product slug; None for a visible inquiry-only publication (no reviews)."""
    row = conn.execute("SELECT id FROM products WHERE slug = ? AND is_active = 1", (slug,)).fetchone()
    if row is not None:
        return int(row["id"])
    if conn.execute("SELECT 1 FROM catalog_publications WHERE slug = ? AND is_visible = 1", (slug,)).fetchone():
        return None
    raise NotFoundError("محصول یافت نشد", code="product_not_found")


def summary(conn: sqlite3.Connection, product_id: int | None) -> dict:
    hist = {str(i): 0 for i in range(1, 6)}
    if product_id is not None:
        for r in conn.execute("SELECT rating, COUNT(*) AS n FROM product_reviews WHERE product_id = ? "
                              "AND status = 'approved' GROUP BY rating", (product_id,)):
            hist[str(int(r["rating"]))] = int(r["n"])
    count = sum(hist.values())
    total = sum(int(k) * v for k, v in hist.items())
    # Average rounded to one decimal with integer math (no float drift): e.g. 47 → 4.7.
    avg_x10 = (total * 10 * 2 + count) // (2 * count) if count else None
    return {"count": count, "average": (avg_x10 / 10) if avg_x10 is not None else None,
            "average_x10": avg_x10, "histogram": hist}


def public_list(conn: sqlite3.Connection, *, slug: str, page=1, page_size=None, sort="newest") -> dict:
    product_id = _resolve_public_product(conn, slug)
    p, size = _page(page, page_size)
    order = SORTS.get(sort or "newest")
    if order is None:
        raise ValidationError("ترتیب نامعتبر است")
    agg = summary(conn, product_id)
    items = []
    if product_id is not None and agg["count"]:
        rows = conn.execute(
            f"SELECT r.id, r.rating, r.title, r.body, r.created_at, r.edit_count, u.full_name "
            f"FROM product_reviews r JOIN users u ON u.id = r.user_id "
            f"WHERE r.product_id = ? AND r.status = 'approved' ORDER BY {order} LIMIT ? OFFSET ?",
            (product_id, size, (p - 1) * size)).fetchall()
        items = [{"id": r["id"], "rating": r["rating"], "title": r["title"], "body": r["body"],
                  "author": display_name(r["full_name"]), "verified_purchase": True,
                  "edited": r["edit_count"] > 0, "created_at": r["created_at"]} for r in rows]
        for it in items:
            e = _extras(conn, it["id"])
            if e["anonymous"]:
                it["author"] = ANONYMOUS_FA
            it["tags_fa"] = [TAGS[t] for t in e["tags"] if t in TAGS]
            it["photos"] = [f"/api/v1/media/{r['id']}" for r in conn.execute(
                "SELECT a.id FROM media_assets a JOIN product_review_photos p ON p.asset_id = a.id "
                "WHERE p.review_id = ? AND a.status = 'public' ORDER BY p.position", (it["id"],))]
    return {"product_id": product_id, "summary": agg, "items": items, "page": p, "page_size": size,
            "total": agg["count"], "pages": (agg["count"] + size - 1) // size if agg["count"] else 0}


# ----------------------------------------------------------------------------- admin moderation
def admin_list(conn: sqlite3.Connection, *, status: str | None = "pending", page=1, page_size=None) -> dict:
    p, size = _page(page, page_size)
    where, args = "", []
    if status:
        if status not in STATUSES:
            raise ValidationError("وضعیت نامعتبر است")
        where, args = "WHERE r.status = ?", [status]
    total = conn.execute(f"SELECT COUNT(*) FROM product_reviews r {where}", args).fetchone()[0]
    counts = {s: 0 for s in STATUSES}
    for r in conn.execute("SELECT status, COUNT(*) AS n FROM product_reviews GROUP BY status"):
        counts[r["status"]] = int(r["n"])
    rows = conn.execute(
        f"SELECT r.*, oi.title_fa, o.order_number, p.slug, u.full_name, m.full_name AS moderator_name "
        f"FROM product_reviews r JOIN order_items oi ON oi.id = r.order_item_id JOIN orders o ON o.id = oi.order_id "
        f"JOIN products p ON p.id = r.product_id JOIN users u ON u.id = r.user_id "
        f"LEFT JOIN users m ON m.id = r.moderated_by {where} ORDER BY r.id DESC LIMIT ? OFFSET ?",
        (*args, size, (p - 1) * size)).fetchall()
    items = [{**_own_view(conn, r), "rejection_reason": r["rejection_reason"], "title_fa": r["title_fa"],
              "product_slug": r["slug"], "order_number": r["order_number"], "user_id": r["user_id"],
              "customer_name": r["full_name"], "public_author": ANONYMOUS_FA if _extras(conn, r["id"])["anonymous"] else display_name(r["full_name"]),
              "moderated_at": r["moderated_at"], "moderator_name": r["moderator_name"]} for r in rows]
    return {"items": items, "counts": counts, "page": p, "page_size": size, "total": total,
            "pages": (total + size - 1) // size if total else 0}


def moderate(conn: sqlite3.Connection, *, review_id: int, actor_user_id: int, data,
             ip_address: str | None = None) -> dict:
    if not isinstance(data, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    decision = data.get("decision")
    if decision not in ("approve", "reject"):
        raise ValidationError("تصمیم باید approve یا reject باشد", code="invalid_decision")
    version = data.get("edit_count")
    if isinstance(version, bool) or not isinstance(version, int):
        raise ValidationError("نسخهٔ بررسی‌شده (edit_count) لازم است", code="version_required")
    row = conn.execute("SELECT * FROM product_reviews WHERE id = ?", (review_id,)).fetchone()
    if row is None:
        raise NotFoundError("نظر یافت نشد", code="review_not_found")
    if int(row["edit_count"]) != version:
        raise ConflictError("مشتری این نظر را بعد از بارگذاری شما ویرایش کرده است؛ دوباره بخوانید",
                            code="review_changed")
    target = "approved" if decision == "approve" else "rejected"
    reason = None
    if target == "rejected":
        reason = _clean_text(data.get("reason"), field_fa="دلیل رد", lo=REASON_MIN, hi=REASON_MAX)
    if row["status"] == target and (row["rejection_reason"] or None) == reason:
        return _own_view(conn, row) | {"rejection_reason": row["rejection_reason"]}
    conn.execute("UPDATE product_reviews SET status = ?, rejection_reason = ?, moderated_by = ?, "
                 "moderated_at = datetime('now') WHERE id = ? AND edit_count = ?",
                 (target, reason, actor_user_id, review_id, version))
    _set_photo_visibility(conn, review_id, target == "approved")
    audit_service.record(conn, action=f"product_review.{target}", entity_type="product_review", entity_id=review_id,
                         actor_user_id=actor_user_id, ip_address=ip_address,
                         metadata={"from": row["status"], "to": target, "edit_count": version,
                                   "product_id": row["product_id"], "reason": reason})
    new = conn.execute("SELECT * FROM product_reviews WHERE id = ?", (review_id,)).fetchone()
    return _own_view(conn, new) | {"rejection_reason": new["rejection_reason"]}

"""«جنس تازه» from a shop: the seller sends name, photos, price and stock; the catalogue team approves it.

Approval creates the catalogue product, its SKU and the seller's own offer in one transaction, or attaches the offer
to a product that is already in the catalogue, so the same item sold by two shops stays one page.
"""
from __future__ import annotations

import json

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import audit_service

STATUS_FA = {"submitted": "در انتظار بررسی", "needs_changes": "نیاز به اصلاح", "approved": "تأییدشده", "rejected": "ردشده"}
MAX_PHOTOS = 4


def _text(d: dict, key: str, label: str, limit: int, *, required: bool = True) -> str | None:
    v = d.get(key)
    v = " ".join(v.split()) if isinstance(v, str) and key != "description_fa" else (v.strip() if isinstance(v, str) else "")
    if not v and required:
        raise ValidationError(f"{label} را بنویسید", details={"field": key})
    if len(v) > limit:
        raise ValidationError(f"{label} طولانی است", details={"field": key})
    return v or None


def _int(v, label: str, key: str, low: int) -> int:
    if type(v) is not int or not low <= v <= 9_000_000_000_000_000:
        raise ValidationError(f"{label} را درست وارد کنید", details={"field": key})
    return v


def _category(conn, slug) -> str:
    if not isinstance(slug, str) or not conn.execute("SELECT 1 FROM categories WHERE slug=? AND level='category'", (slug,)).fetchone():
        raise ValidationError("دسته را از فهرست انتخاب کنید", details={"field": "category_slug"})
    return slug


def clean(conn, d: dict) -> dict:
    specs = d.get("specs") or {}
    if not isinstance(specs, dict) or len(specs) > 30 or any(not isinstance(k, str) or not isinstance(v, str) or not k.strip() or len(k) > 80 or len(v) > 300 for k, v in specs.items()):
        raise ValidationError("مشخصات نامعتبر است", details={"field": "specs"})
    return {"title_fa": _text(d, "title_fa", "نام کالا", 300), "brand": _text(d, "brand", "برند", 150), "model": _text(d, "model", "مدل یا اندازه", 300, required=False),
            "category_slug": _category(conn, d.get("category_slug")), "unit": _text(d, "unit", "واحد فروش", 50),
            "description_fa": _text(d, "description_fa", "توضیح", 5000, required=False),
            "specs_json": json.dumps({k.strip(): v.strip() for k, v in specs.items() if v.strip()}, ensure_ascii=False),
            "price_minor": _int(d.get("price_minor"), "قیمت", "price_minor", 1), "stock_quantity": _int(d.get("stock_quantity"), "موجودی", "stock_quantity", 0)}


def view(conn, r, *, staff: bool = False) -> dict:
    ids = json.loads(r["media_json"])
    photos = [dict(x) for i in ids for x in conn.execute("SELECT id, thumbnail_data_uri, status FROM media_assets WHERE id=?", (i,))]
    cat = conn.execute("SELECT name_fa FROM categories WHERE slug=?", (r["category_slug"],)).fetchone()
    out = {k: r[k] for k in ("id", "title_fa", "brand", "model", "category_slug", "unit", "description_fa", "price_minor", "stock_quantity", "status",
                             "review_note", "master_product_id", "row_version", "created_at", "updated_at")}
    out |= {"status_fa": STATUS_FA[r["status"]], "category_fa": cat["name_fa"] if cat else r["category_slug"], "specs": json.loads(r["specs_json"]),
            "photos": [{"id": p["id"], "thumb": p["thumbnail_data_uri"]} for p in photos]}
    if staff:
        s = conn.execute("SELECT id, shop_title, display_name, status FROM suppliers WHERE id=?", (r["supplier_id"],)).fetchone()
        out["shop"] = {"id": s["id"], "title": s["shop_title"] or s["display_name"], "status": s["status"]}
        if r["status"] == "submitted":
            out["similar"] = similar(conn, r)
    return out


def similar(conn, r) -> list[dict]:
    """Live products that share two words of the name, or the brand and one word: the reviewer may attach to one of them."""
    words = [w for w in dict.fromkeys(r["title_fa"].split()) if len(w) > 2][:6]
    rows = conn.execute("SELECT p.id AS product_id, m.canonical_name_fa AS title, m.brand FROM products p JOIN master_products m ON m.id=p.master_product_id "
                        "WHERE p.is_active=1 AND m.provenance='real' AND m.category=?", (r["category_slug"],)).fetchall()
    scored = [(sum(w in x["title"] for w in words) + ((x["brand"] or "") == r["brand"]), x) for x in rows]
    return [dict(x) for n, x in sorted(scored, key=lambda t: -t[0]) if n >= 2][:5]


def _get(conn, sid: int, supplier_id: int | None = None):
    r = conn.execute("SELECT * FROM seller_product_submissions WHERE id=?", (sid,)).fetchone()
    if r is None or (supplier_id is not None and r["supplier_id"] != supplier_id):
        raise NotFoundError("کالا پیدا نشد")
    return r


def listing(conn, *, supplier_id: int | None = None, status: str | None = None) -> list[dict]:
    if status is not None and status not in STATUS_FA:
        raise ValidationError("وضعیت نامعتبر است")
    where, args = ["1=1"], []
    if supplier_id is not None:
        where.append("supplier_id=?"); args.append(supplier_id)
    if status:
        where.append("status=?"); args.append(status)
    return [view(conn, r, staff=supplier_id is None) for r in conn.execute(
        "SELECT * FROM seller_product_submissions WHERE " + " AND ".join(where) + " ORDER BY id DESC LIMIT 100", args)]


def save(conn, *, supplier_id: int, actor: int, data: dict, media: list[str], submission_id: int | None = None) -> dict:
    sup = conn.execute("SELECT status, onboarding_stage FROM suppliers WHERE id=?", (supplier_id,)).fetchone()
    if sup["status"] != "active" or sup["onboarding_stage"] != "approved":
        raise ConflictError("بعد از تأیید غرفه می‌توانید کالا بگذارید", code="shop_not_approved")
    c = clean(conn, data)
    if not 1 <= len(media) <= MAX_PHOTOS:
        raise ValidationError(f"بین ۱ تا {MAX_PHOTOS} عکس لازم است", details={"field": "photos"})
    if submission_id is None:
        if conn.execute("SELECT COUNT(*) FROM seller_product_submissions WHERE supplier_id=? AND status='submitted'", (supplier_id,)).fetchone()[0] >= 200:
            raise ConflictError("۲۰۰ کالای شما در صف بررسی است؛ کمی صبر کنید")
        keys = list(c)
        submission_id = conn.execute(f"INSERT INTO seller_product_submissions (supplier_id, submitted_by, media_json, {', '.join(keys)}) "
                                     f"VALUES (?,?,?,{','.join('?' * len(keys))})", (supplier_id, actor, json.dumps(media), *c.values())).lastrowid
    else:
        r = _get(conn, submission_id, supplier_id)
        if r["status"] != "needs_changes":
            raise ConflictError("فقط کالایی که برای اصلاح برگشته قابل ویرایش است")
        conn.execute("UPDATE seller_product_submissions SET " + ", ".join(k + "=?" for k in c) + ", media_json=?, status='submitted', row_version=row_version+1, "
                     "updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?", (*c.values(), json.dumps(media), submission_id))
    return view(conn, _get(conn, submission_id))


def decide(conn, *, submission_id: int, actor: int, data: dict, ip: str | None) -> dict:
    from app.services.commerce_ops_service import notify
    r = _get(conn, submission_id)
    if data.get("expected_version") != r["row_version"] or r["status"] != "submitted":
        raise ConflictError("این کالا همین الان تغییر کرده است؛ دوباره باز کنید")
    action, note = data.get("action"), _text(data, "note", "توضیح", 1000, required=data.get("action") in ("return", "reject"))
    owners = [x["user_id"] for x in conn.execute("SELECT user_id FROM supplier_users WHERE supplier_id=? AND status='active'", (r["supplier_id"],))]
    master = None
    if action == "approve":
        master = _publish(conn, r, actor, data)
        status, title = "approved", f"«{r['title_fa']}» تأیید شد و روی سایت رفت"
    elif action == "return":
        status, title = "needs_changes", f"«{r['title_fa']}» نیاز به اصلاح دارد"
    elif action == "reject":
        status, title = "rejected", f"«{r['title_fa']}» رد شد"
    else:
        raise ValidationError("اقدام نامعتبر است")
    conn.execute("UPDATE seller_product_submissions SET status=?, review_note=?, reviewed_by=?, reviewed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), "
                 "updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'), master_product_id=?, row_version=row_version+1 WHERE id=?",
                 (status, note, actor, master, submission_id))
    audit_service.record(conn, action=f"seller_product.{action}", entity_type="seller_product", entity_id=submission_id, actor_user_id=actor, ip_address=ip,
                         metadata={"note": note, "master_product_id": master, "supplier_id": r["supplier_id"]})
    for uid in owners:
        notify(conn, uid, "seller_product", title, note, "/supplier/products")
    return view(conn, _get(conn, submission_id), staff=True)


def _publish(conn, r, actor: int, data: dict) -> int:
    from app.services import catalog_structure_service as cat, marketplace_offer_service as offers, master_catalog_service as svc
    existing = data.get("existing_product_id")
    if existing is not None:
        sku = conn.execute("SELECT id, master_product_id FROM products WHERE id=? AND is_active=1", (existing,)).fetchone() if type(existing) is int else None
        if sku is None:
            raise ValidationError("کالای انتخاب‌شده روی سایت نیست")
        mid = int(sku["master_product_id"])
    else:
        urls = []
        for aid in json.loads(r["media_json"]):
            if conn.execute("UPDATE media_assets SET status='public', row_version=row_version+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') "
                            "WHERE id=? AND status!='archived'", (aid,)).rowcount != 1:
                raise ConflictError("یکی از عکس‌ها بایگانی شده است؛ کالا را برای عکس تازه برگردانید")
            conn.execute("INSERT INTO media_events(asset_id,actor_user_id,master_product_id,action,reason,created_at) VALUES (?,?,NULL,'published',?,strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
                         (aid, actor, "تأیید کالای فروشگاه"))
            urls.append("/api/v1/media/" + aid)
        cat.initialize_family_keys(conn)
        mid = svc.create_master_product(conn, canonical_name_fa=r["title_fa"], brand=r["brand"], model=r["model"], unit=r["unit"], package_quantity=1,
                                        category=r["category_slug"], description_fa=r["description_fa"], specifications=json.loads(r["specs_json"]),
                                        image_urls=urls, created_by_user_id=r["submitted_by"])["id"]
        row = conn.execute("SELECT * FROM master_products WHERE id=?", (mid,)).fetchone()
        cat.apply(conn, create_skus=True, group_keys=frozenset({cat.family_group_key(row)}))
        cat.set_visibility(conn, master_product_id=mid, visible=True, reason="تأیید کالای فروشگاه")
        sku = conn.execute("SELECT id FROM products WHERE master_product_id=? AND is_active=1 ORDER BY id LIMIT 1", (mid,)).fetchone()
        if sku is None:
            raise ConflictError("برای این کالا کد فروش ساخته نشد؛ دسته یا نام را اصلاح کنید")
    offers.create(conn, supplier_id=r["supplier_id"], actor=actor, data={"product_id": int(sku["id"]), "selling_price_minor": r["price_minor"],
                  "stock_quantity": r["stock_quantity"], "pricing_mode": "fixed", "confirm": True, "source_reference": f"کالای فروشگاه {r['id']}"})
    from app.services.shop_booth_service import notify_followers
    slug = conn.execute("SELECT slug FROM products WHERE id=?", (int(sku["id"]),)).fetchone()["slug"]
    notify_followers(conn, supplier_id=r["supplier_id"], product_title=r["title_fa"], product_slug=slug)
    return mid

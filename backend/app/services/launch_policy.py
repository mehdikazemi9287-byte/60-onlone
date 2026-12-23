"""Reversible launch scope controlled from the admin panel; no catalog rows are removed."""
import json
import os
import re
from app.core.errors import ConflictError, ValidationError

DEFAULT = {"enabled": False, "category_slugs": [], "supplier_ids": []}


def read(conn):
    row = conn.execute("SELECT value_json FROM admin_store_settings WHERE id=1").fetchone()
    try:
        values = json.loads(row["value_json"]) if row else {}
    except (ValueError, TypeError):
        values = {"launch_policy": None}
    if not isinstance(values, dict):
        values = {"launch_policy": None}
    if "launch_policy" in values:
        policy = values["launch_policy"]
        return policy if isinstance(policy, dict) and type(policy.get("enabled")) is bool else {"enabled": True, "category_slugs": [], "supplier_ids": []}
    raw = os.environ.get("SALE_CATEGORY_ALLOWLIST", "").strip()
    return {"enabled": True, "category_slugs": raw.split(","), "supplier_ids": [r["id"] for r in conn.execute("SELECT id FROM suppliers WHERE status='active' AND provenance='real'")]} if raw else dict(DEFAULT)


def validate(conn, value):
    if not isinstance(value, dict) or set(value) != set(DEFAULT) or type(value.get("enabled")) is not bool:
        raise ValidationError("ساختار محدودهٔ فروش نامعتبر است")
    slugs, suppliers = value["category_slugs"], value["supplier_ids"]
    if not isinstance(slugs, list) or len(slugs) > 50 or any(not isinstance(s, str) or not re.fullmatch(r"[a-z0-9-]{1,150}", s) for s in slugs):
        raise ValidationError("فهرست دسته‌های فروش نامعتبر است")
    if not isinstance(suppliers, list) or len(suppliers) > 50 or any(type(s) is not int or s < 1 for s in suppliers):
        raise ValidationError("فهرست تأمین‌کنندگان نامعتبر است")
    if value["enabled"] and (not slugs or not suppliers):
        raise ValidationError("برای فعال‌سازی، دسته و تأمین‌کنندهٔ واقعی را انتخاب کنید")
    for slug in slugs:
        if not conn.execute("SELECT 1 FROM categories WHERE slug=?", (slug,)).fetchone():
            raise ValidationError("دستهٔ انتخاب‌شده وجود ندارد")
    for sid in suppliers:
        if not conn.execute("SELECT 1 FROM suppliers WHERE id=? AND status='active' AND provenance='real'", (sid,)).fetchone():
            raise ValidationError("تأمین‌کننده باید فعال و دارای منشأ واقعی باشد")
    return {"enabled": value["enabled"], "category_slugs": sorted(set(slugs)), "supplier_ids": sorted(set(suppliers))}


def category_ids(conn):
    value = read(conn)
    if isinstance(value, dict) and value.get("enabled") is False:
        return None
    if not isinstance(value, dict) or value.get("enabled") is not True:
        return set()
    slugs = value.get("category_slugs")
    if not isinstance(slugs, list) or not slugs or any(not isinstance(s, str) for s in slugs):
        return set()
    cats = conn.execute("SELECT id,slug,parent_id FROM categories").fetchall()
    ids = {r["id"] for r in cats if r["slug"] in slugs}
    if len(ids) != len(set(slugs)):
        return set()  # one misspelled slug closes the entire configured scope
    while True:
        expanded = ids | {r["id"] for r in cats if r["parent_id"] in ids}
        if expanded == ids:
            return ids
        ids = expanded


def supplier_allowed(conn, supplier_id):
    value = read(conn)
    if isinstance(value, dict) and value.get("enabled") is False:
        return True
    ids = value.get("supplier_ids") if isinstance(value, dict) else None
    return isinstance(ids, list) and supplier_id in ids and all(type(i) is int and i > 0 for i in ids)


def product_allowed(conn, pid):
    ids = category_ids(conn)
    if ids is None:
        return True
    row = conn.execute("SELECT category_id FROM products WHERE id=?", (pid,)).fetchone()
    return bool(row and row["category_id"] in ids)


def require_product(conn, pid):
    if not product_allowed(conn, pid):
        raise ConflictError("این کالا در محدودهٔ فروش فعلی نیست", code="category_not_on_sale")


def require_supplier(conn, sid):
    if not supplier_allowed(conn, sid):
        raise ConflictError("این تأمین‌کننده در محدودهٔ فروش فعلی نیست", code="supplier_not_on_sale")


def require_master(conn, mid):
    if category_ids(conn) is None:
        return
    if mid is None:
        raise ConflictError("برای محدودهٔ فروش فعلی باید کالای ثبت‌شده انتخاب شود", code="category_not_on_sale")
    rows = conn.execute("SELECT id FROM products WHERE master_product_id=?", (mid,)).fetchall()
    if not any(product_allowed(conn, r["id"]) for r in rows):
        raise ConflictError("این کالا در محدودهٔ فروش فعلی نیست", code="category_not_on_sale")


def visible_product_ids(conn):
    ids = category_ids(conn)
    if ids is None:
        return None
    supplier_ids = read(conn).get("supplier_ids", [])
    from app.services import test_catalog
    tests = test_catalog.goods(conn)
    if not isinstance(supplier_ids, list) or not supplier_ids or any(type(i) is not int or i < 1 for i in supplier_ids):
        return tests
    marks = ",".join("?" for _ in supplier_ids)
    return tests | {r["id"] for r in conn.execute(
        f"SELECT DISTINCT p.id,p.category_id FROM products p JOIN seller_offers so ON so.product_id=p.id WHERE so.supplier_id IN ({marks})", supplier_ids)
        if r["category_id"] in ids}

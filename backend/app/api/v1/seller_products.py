"""New goods from shops, and the uploader ↔ approver hand-back on catalogue products."""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.core.deps import client_ip, current_user, get_db, require_auth, still_authorized
from app.core.errors import ConflictError, NotFoundError, PermissionError_, ValidationError
from app.services import seller_product_service as svc
from app.services.access_admin_service import current_supplier_id
from app.services.commerce_ops_service import notify

bp = Blueprint("seller_products", __name__, url_prefix="/api/v1")


def _body() -> dict:
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    return d


def _shop(conn) -> int:
    sid = current_supplier_id(conn, current_user()["id"])
    if not sid:
        raise PermissionError_("برای این حساب غرفه‌ای پیدا نشد")
    return sid


@bp.get("/supplier/products")
@require_auth()
def mine():
    with get_db().read_transaction() as conn:
        return jsonify({"items": svc.listing(conn, supplier_id=_shop(conn))})


@bp.get("/supplier/products/categories")
@require_auth()
def categories():
    with get_db().read_transaction() as conn:
        _shop(conn)
        return jsonify({"items": [dict(r) for r in conn.execute(
            "SELECT c.slug, c.name_fa, d.name_fa AS department_fa FROM categories c LEFT JOIN categories d ON d.id=c.parent_id "
            "WHERE c.level='category' ORDER BY d.name_fa, c.name_fa")]})


def _photos(conn, shop: int, d: dict, keep: list[str]) -> list[str]:
    from app.api.v1.admin_media import store
    kept, new = d.get("keep_photos") or [], d.get("photos") or []
    if not isinstance(kept, list) or not isinstance(new, list) or any(k not in keep for k in kept):
        raise ValidationError("عکس نامعتبر است", details={"field": "photos"})
    if len(kept) + len(new) > svc.MAX_PHOTOS:
        raise ValidationError(f"حداکثر {svc.MAX_PHOTOS} عکس", details={"field": "photos"})
    title = str(d.get("title_fa") or "کالا")[:300]
    ids = list(kept)
    for encoded in new:
        row, _ = store(conn, encoded, "عکس فروشگاه", title, f"غرفهٔ {shop}")
        if row["status"] == "archived":
            raise ConflictError("این عکس قبلاً بایگانی شده است؛ عکس دیگری بگذارید")
        if row["id"] not in ids:
            ids.append(row["id"])
    return ids


@bp.post("/supplier/products")
@require_auth()
def create():
    d = _body()
    with get_db().write_transaction() as conn:
        shop = _shop(conn)
        svc.clean(conn, d)  # refuse a bad form before any file is written
        return jsonify({"item": svc.save(conn, supplier_id=shop, actor=current_user()["id"], data=d, media=_photos(conn, shop, d, []))}), 201


@bp.put("/supplier/products/<int:submission_id>")
@require_auth()
def fix(submission_id: int):
    import json
    d = _body()
    with get_db().write_transaction() as conn:
        shop = _shop(conn)
        old = svc._get(conn, submission_id, shop)
        svc.clean(conn, d)
        return jsonify({"item": svc.save(conn, supplier_id=shop, actor=current_user()["id"], data=d, submission_id=submission_id,
                                         media=_photos(conn, shop, d, json.loads(old["media_json"])))})


@bp.get("/admin/seller-products")
@require_auth("admin")
def queue():
    with get_db().read_transaction() as conn:
        return jsonify({"items": svc.listing(conn, status=request.args.get("status") or None)})


@bp.post("/admin/seller-products/<int:submission_id>/decide")
@require_auth("admin")
def decide(submission_id: int):
    d = _body()
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        return jsonify({"item": svc.decide(conn, submission_id=submission_id, actor=current_user()["id"], data=d, ip=client_ip())})


# ── Uploader ↔ approver ──

@bp.get("/admin/catalog/my-products")
@require_auth("admin")
def my_products():
    with get_db().read_transaction() as conn:
        rows = conn.execute(
            """SELECT m.id, m.canonical_name_fa AS title, m.brand, m.created_at, r.note, r.returned_at,
                      CASE WHEN EXISTS (SELECT 1 FROM products p WHERE p.master_product_id=m.id AND p.is_active=1)
                             OR EXISTS (SELECT 1 FROM catalog_publications c WHERE c.master_product_id=m.id AND c.is_visible=1) THEN 1 ELSE 0 END AS live
               FROM master_products m LEFT JOIN catalog_work_returns r ON r.master_product_id=m.id AND r.fixed_at IS NULL
               WHERE m.created_by_user_id=? AND m.status IN ('draft','active') ORDER BY m.id DESC LIMIT 300""", (current_user()["id"],)).fetchall()
    return jsonify({"items": [{**{k: r[k] for k in ("id", "title", "brand", "created_at", "note", "returned_at")},
                               "state": "live" if r["live"] else "returned" if r["note"] else "waiting"} for r in rows]})


@bp.post("/admin/catalog/products/<int:mid>/return")
@require_auth("admin")
def send_back(mid: int):
    note = _body().get("note")
    note = note.strip() if isinstance(note, str) else ""
    if not 3 <= len(note) <= 1000:
        raise ValidationError("بنویسید چه چیزی باید اصلاح شود", details={"field": "note"})
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        m = conn.execute("SELECT canonical_name_fa, created_by_user_id FROM master_products WHERE id=? AND status IN ('draft','active')", (mid,)).fetchone()
        if m is None:
            raise NotFoundError("کالا پیدا نشد")
        if conn.execute("SELECT 1 FROM catalog_work_returns WHERE master_product_id=? AND fixed_at IS NULL", (mid,)).fetchone():
            raise ConflictError("این کالا قبلاً برگشت خورده و هنوز اصلاح نشده است")
        conn.execute("INSERT INTO catalog_work_returns (master_product_id, note, returned_by) VALUES (?,?,?)", (mid, note, current_user()["id"]))
        if m["created_by_user_id"]:
            notify(conn, m["created_by_user_id"], "catalog_return", f"«{m['canonical_name_fa']}» برای اصلاح برگشت", note, "/admin/my-work")
    return jsonify({"returned": True}), 201


@bp.post("/admin/catalog/products/<int:mid>/returned-fixed")
@require_auth("admin")
def fixed(mid: int):
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        if conn.execute("UPDATE catalog_work_returns SET fixed_by=?, fixed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE master_product_id=? AND fixed_at IS NULL",
                        (current_user()["id"], mid)).rowcount < 1:
            raise ConflictError("برگشتی بازی برای این کالا نیست")
    return jsonify({"fixed": True})

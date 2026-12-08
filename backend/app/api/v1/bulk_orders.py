"""«سفارش عمده و مراسم» (migration 0094; docs/specs/BULK-ORDER-SCENARIO-2026-12-07-FA.md, stage 1).

Customer (signed in): GET /bulk-orders/meta, POST /bulk-orders/preview (read-only pricing), POST /bulk-orders
(Idempotency-Key header), GET /bulk-orders, GET /bulk-orders/<code>,
POST /bulk-orders/parse-sheet (multipart «file»: .xlsx/.csv → lines only; read-only, Stitch 182/183).
Staff (admin): GET /admin/bulk-orders/queue, GET /admin/bulk-orders/<code>, PATCH /admin/bulk-orders/<code>.
"""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.core.deps import current_user, get_db, require_auth
from app.services import bulk_order_service as svc

bp = Blueprint("bulk_orders", __name__, url_prefix="/api/v1")


@bp.get("/bulk-orders/meta")
def bulk_meta():
    return jsonify(svc.meta())


@bp.post("/bulk-orders/preview")
@require_auth()
def bulk_preview():
    with get_db().read_transaction() as conn:
        return jsonify(svc.preview(conn, user_id=current_user()["id"], data=request.get_json(silent=True)))


@bp.post("/bulk-orders/parse-sheet")
@require_auth()
def bulk_parse_sheet():
    """Stitch 182/183: read an uploaded .xlsx/.csv into lines (no DB access, no prices; see bulk_sheet_service)."""
    from app.core.errors import ValidationError
    from app.services import bulk_sheet_service

    upload = request.files.get("file")
    if upload is None:
        raise ValidationError("فایل را انتخاب کنید")
    data = upload.read(bulk_sheet_service.MAX_BYTES + 1)
    return jsonify(bulk_sheet_service.parse(upload.filename or "", data))


@bp.post("/bulk-orders")
@require_auth()
def bulk_create():
    with get_db().write_transaction() as conn:
        order, created = svc.create(conn, user_id=current_user()["id"], data=request.get_json(silent=True),
                                    idempotency_key=request.headers.get("Idempotency-Key"))
    return jsonify({"bulk_order": order, "created": created}), 201 if created else 200


@bp.get("/bulk-orders")
@require_auth()
def bulk_mine():
    with get_db().read_transaction() as conn:
        return jsonify({"items": svc.list_mine(conn, user_id=current_user()["id"])})


@bp.get("/bulk-orders/<code>")
@require_auth()
def bulk_detail(code: str):
    with get_db().read_transaction() as conn:
        return jsonify({"bulk_order": svc.detail(conn, tracking_code=code, user_id=current_user()["id"])})


@bp.get("/admin/bulk-orders/queue")
@require_auth("admin")
def bulk_queue():
    with get_db().read_transaction() as conn:
        return jsonify({"items": svc.queue(conn, status=request.args.get("status") or None)})


@bp.get("/admin/bulk-orders/<code>")
@require_auth("admin")
def bulk_admin_detail(code: str):
    with get_db().read_transaction() as conn:
        return jsonify({"bulk_order": svc.detail(conn, tracking_code=code, staff=True)})


@bp.patch("/admin/bulk-orders/<code>")
@require_auth("admin")
def bulk_admin_update(code: str):
    with get_db().write_transaction() as conn:
        return jsonify({"bulk_order": svc.staff_update(conn, tracking_code=code, actor=current_user()["id"],
                                                        data=request.get_json(silent=True))})

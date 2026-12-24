"""Stitch wave 3 logistics API (blueprint ``logistics_docs``).

  GET  /api/v1/admin/logistics/shipments                      admin / logistics staff (read)
  GET  /api/v1/admin/logistics/shipments/<id>/document        admin / logistics staff (read) — exit permit, driver slip
  POST /api/v1/admin/logistics/shipments/<id>/discrepancies   admin / logistics staff — Idempotency-Key required
  GET  /api/v1/admin/logistics/discrepancies                  admin / logistics staff (read)
  GET  /api/v1/admin/logistics/discrepancies/<id>             admin / logistics staff (read)
  POST /api/v1/admin/logistics/discrepancies/<id>/resolve     admin / logistics staff
  GET  /api/v1/admin/logistics/analytics                      admin / logistics staff (read)
  GET  /api/v1/supplier/shipments/<id>/document               supplier: only its own shipment (404 otherwise)

Staff access for the admin routes is declared in app/core/staff_access.py (role ``logistics``).
"""
from __future__ import annotations

from flask import Blueprint, g, jsonify, request

from app.core.deps import get_db, require_auth, still_authorized
from app.core.errors import NotFoundError, PermissionError_
from app.services import fulfillment_service
from app.services import logistics_docs_service as docs

bp = Blueprint("logistics_docs", __name__)


def _limit() -> int:
    v = (request.args.get("limit") or "100").strip()
    return int(v) if v.isdigit() else 100


@bp.route("/api/v1/admin/logistics/shipments", methods=["GET"])
@require_auth("admin")
def admin_shipments():
    with get_db().read_transaction() as conn:
        return jsonify({"shipments": docs.list_shipments(
            conn, status=request.args.get("status") or None, provider=request.args.get("provider") or None,
            q=request.args.get("q") or None, limit=_limit())})


@bp.route("/api/v1/admin/logistics/shipments/<int:shipment_id>/document", methods=["GET"])
@require_auth("admin")
def admin_shipment_document(shipment_id: int):
    with get_db().read_transaction() as conn:
        return jsonify(docs.shipment_document(conn, shipment_id))


@bp.route("/api/v1/supplier/shipments/<int:shipment_id>/document", methods=["GET"])
@require_auth()  # seller access = active supplier membership
def supplier_shipment_document(shipment_id: int):
    with get_db().read_transaction() as conn:
        sup = fulfillment_service.get_supplier_for_user(conn, g.current_user["id"])
        if sup is None:
            raise NotFoundError("حساب فروشنده یافت نشد", code="supplier_not_linked")
        return jsonify(docs.shipment_document(conn, shipment_id, supplier_id=int(sup["id"])))


@bp.route("/api/v1/admin/logistics/shipments/<int:shipment_id>/discrepancies", methods=["POST"])
@require_auth("admin")
def admin_create_discrepancy(shipment_id: int):
    data = request.get_json(silent=True)
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("دسترسی شما تغییر کرده است")
        report, created = docs.create_report(conn, shipment_id, data if isinstance(data, dict) else {},
                                             actor_user_id=g.current_user["id"],
                                             idempotency_key=request.headers.get("Idempotency-Key") or "")
    return jsonify({"report": report}), (201 if created else 200)


@bp.route("/api/v1/admin/logistics/discrepancies", methods=["GET"])
@require_auth("admin")
def admin_list_discrepancies():
    with get_db().read_transaction() as conn:
        return jsonify({"reports": docs.list_reports(conn, status=request.args.get("status") or None, limit=_limit())})


@bp.route("/api/v1/admin/logistics/discrepancies/<int:report_id>", methods=["GET"])
@require_auth("admin")
def admin_get_discrepancy(report_id: int):
    with get_db().read_transaction() as conn:
        return jsonify({"report": docs.get_report(conn, report_id)})


@bp.route("/api/v1/admin/logistics/discrepancies/<int:report_id>/resolve", methods=["POST"])
@require_auth("admin")
def admin_resolve_discrepancy(report_id: int):
    data = request.get_json(silent=True) or {}
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("دسترسی شما تغییر کرده است")
        return jsonify({"report": docs.resolve_report(conn, report_id, resolution=data.get("resolution") if isinstance(data, dict) else "",
                                                      actor_user_id=g.current_user["id"])})


@bp.route("/api/v1/admin/logistics/analytics", methods=["GET"])
@require_auth("admin")
def admin_logistics_analytics():
    with get_db().read_transaction() as conn:
        return jsonify(docs.analytics(conn, date_from=request.args.get("from") or None,
                                      date_to=request.args.get("to") or None,
                                      provider=request.args.get("provider") or None))

"""«فرصت نمایندگی» (migration 0121). Public: list and detail of published opportunities. Signed in: apply, own applications,
«به من خبر بده». Admin: write and publish; the support role reads and follows applications (core/staff_access.py)."""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.core.deps import client_ip, current_user, get_db, require_auth, still_authorized
from app.core.errors import PermissionError_, ValidationError
from app.services import agency_service as svc

bp = Blueprint("agency", __name__, url_prefix="/api/v1")


def _data():
    return request.get_json(silent=True)


def _staff(conn) -> int:
    if not still_authorized(conn):
        raise PermissionError_("مجوز دسترسی به این بخش دیگر فعال نیست")
    return int(current_user()["id"])


@bp.get("/agency/opportunities")
def opportunities():
    with get_db().read_transaction() as conn:
        return jsonify({"items": svc.public_list(conn, province=request.args.get("province")), **svc.meta(conn)})


@bp.get("/agency/opportunities/<int:opp_id>")
def opportunity(opp_id: int):
    with get_db().read_transaction() as conn:
        return jsonify({"opportunity": svc.public_one(conn, opp_id), "provinces": svc.meta(conn)["provinces"]})


@bp.get("/agency/applications")
@require_auth()
def my_applications():
    with get_db().read_transaction() as conn:
        return jsonify({"items": svc.mine(conn, current_user()["id"])})


@bp.post("/agency/applications")
@require_auth()
def apply():
    with get_db().write_transaction() as conn:
        return jsonify({"application": svc.apply(conn, user_id=current_user()["id"], data=_data(), ip=client_ip())}), 201


@bp.post("/agency/waiting")
@require_auth()
def waiting():
    with get_db().write_transaction() as conn:
        return jsonify(svc.wait(conn, user_id=current_user()["id"], data=_data(), ip=client_ip()))


@bp.get("/admin/agency/opportunities")
@require_auth("admin")
def admin_opportunities():
    with get_db().read_transaction() as conn:
        return jsonify({"items": svc.admin_list(conn), **svc.meta(conn)})


@bp.post("/admin/agency/opportunities")
@require_auth("admin")
def admin_create():
    with get_db().write_transaction() as conn:
        return jsonify({"opportunity": svc.save(conn, actor=_staff(conn), data=_data(), ip=client_ip())}), 201


@bp.put("/admin/agency/opportunities/<int:opp_id>")
@require_auth("admin")
def admin_edit(opp_id: int):
    with get_db().write_transaction() as conn:
        return jsonify({"opportunity": svc.save(conn, actor=_staff(conn), data=_data(), opp_id=opp_id, ip=client_ip())})


@bp.post("/admin/agency/opportunities/<int:opp_id>/status")
@require_auth("admin")
def admin_move(opp_id: int):
    with get_db().write_transaction() as conn:
        return jsonify({"opportunity": svc.move(conn, actor=_staff(conn), opp_id=opp_id, status=(_data() or {}).get("status"), ip=client_ip())})


@bp.get("/admin/agency/applications")
@require_auth("admin")
def admin_applications():
    raw = request.args.get("page", "1")
    if not raw.isascii() or not raw.isdigit() or not 1 <= int(raw) <= 1000:
        raise ValidationError("شماره صفحه نامعتبر است")
    with get_db().read_transaction() as conn:
        return jsonify(svc.admin_applications(conn, status=request.args.get("status"), page=int(raw)))


@bp.post("/admin/agency/applications/<int:app_id>/status")
@require_auth("admin")
def admin_decide(app_id: int):
    with get_db().write_transaction() as conn:
        return jsonify({"application": svc.decide(conn, actor=_staff(conn), app_id=app_id, data=_data(), ip=client_ip())})


@bp.post("/admin/agency/applications/<int:app_id>/network")
@require_auth("admin")
def admin_join(app_id: int):
    with get_db().write_transaction() as conn:
        return jsonify({"application": svc.join_network(conn, actor=_staff(conn), app_id=app_id, data=_data(), ip=client_ip())})

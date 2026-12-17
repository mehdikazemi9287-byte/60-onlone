"""«همکاری با ما / استخدام» (migration 0092): public application form and the staff queue.

Public: GET /api/v1/careers/meta, POST /api/v1/careers/applications (anonymous; honeypot + per-mobile/per-IP caps).
Staff:  GET /api/v1/admin/careers/applications, POST /api/v1/admin/careers/applications/<id>/status — admin-only and
opened to the scoped 'support' staff role in core/staff_access.py; the write re-checks access inside its transaction.
"""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.core.deps import client_ip, current_user, get_db, require_auth, still_authorized
from app.core.errors import PermissionError_
from app.services import careers_mail, careers_service as svc

bp = Blueprint("careers", __name__, url_prefix="/api/v1")


@bp.get("/careers/meta")
def careers_meta():
    return jsonify(svc.meta())


@bp.post("/careers/applications")
def careers_apply():
    data = request.get_json(silent=True)
    with get_db().write_transaction() as conn:
        application_id = svc.submit(conn, data=data, ip_address=client_ip())
    if application_id is not None:
        careers_mail.notify_team(application_id)
    return jsonify({"received": True}), 201


@bp.get("/admin/careers/applications")
@require_auth("admin")
def admin_careers_list():
    with get_db().read_transaction() as conn:
        return jsonify(svc.admin_list(conn, args=request.args))


@bp.post("/admin/careers/applications/<int:application_id>/status")
@require_auth("admin")
def admin_careers_status(application_id: int):
    data = request.get_json(silent=True)
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):  # role revoked between the guard and this transaction
            raise PermissionError_("مجوز دسترسی به این بخش دیگر فعال نیست")
        return jsonify({"application": svc.admin_update(conn, actor=int(current_user()["id"]), application_id=application_id,
                                                        data=data, ip_address=client_ip())})

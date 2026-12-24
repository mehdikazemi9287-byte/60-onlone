"""Support tickets (Stitch 87): customer endpoints under /api/v1/support, staff queue under /api/v1/admin/support.

Customer endpoints are owner-scoped (another user's ticket is a 404). Staff endpoints are admin-only and opened to
the scoped 'support' staff role in core/staff_access.py; every write re-checks that access inside its transaction.
"""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.core.deps import client_ip, current_user, get_db, require_auth, still_authorized
from app.core.errors import PermissionError_
from app.services import support_ticket_service as svc

bp = Blueprint("support_tickets", __name__, url_prefix="/api/v1")


def _body():
    return request.get_json(silent=True)


def _key():
    return request.headers.get("Idempotency-Key")


# ── customer ──

@bp.get("/support/meta")
@require_auth()
def support_meta():
    with get_db().read_transaction() as conn:
        return jsonify(svc.meta(conn, current_user()["id"]))


@bp.get("/support/tickets")
@require_auth()
def my_tickets():
    with get_db().read_transaction() as conn:
        return jsonify({"items": svc.list_mine(conn, current_user()["id"], request.args.get("status") or None)})


@bp.post("/support/tickets")
@require_auth()
def create_ticket():
    with get_db().write_transaction() as conn:
        view, created = svc.create(conn, user_id=current_user()["id"], data=_body(), idempotency_key=_key(), ip=client_ip())
    return jsonify({**view, "created": created}), 201 if created else 200


@bp.get("/support/tickets/<int:ticket_id>")
@require_auth()
def my_ticket(ticket_id: int):
    with get_db().read_transaction() as conn:
        return jsonify(svc.get_mine(conn, current_user()["id"], ticket_id))


@bp.post("/support/tickets/<int:ticket_id>/messages")
@require_auth()
def my_reply(ticket_id: int):
    with get_db().write_transaction() as conn:
        view, created = svc.reply_mine(conn, user_id=current_user()["id"], ticket_id=ticket_id, data=_body(),
                                       idempotency_key=_key())
    return jsonify({**view, "created": created}), 201 if created else 200


@bp.post("/support/tickets/<int:ticket_id>/close")
@require_auth()
def my_close(ticket_id: int):
    with get_db().write_transaction() as conn:
        return jsonify(svc.close_mine(conn, user_id=current_user()["id"], ticket_id=ticket_id, ip=client_ip()))


# ── staff (super-admin or 'support' staff role) ──

def _guard(conn) -> int:
    if not still_authorized(conn):  # role revoked between the guard and this transaction
        raise PermissionError_("مجوز پشتیبانی دیگر فعال نیست")
    return int(current_user()["id"])


@bp.get("/admin/support/tickets")
@require_auth("admin")
def staff_queue():
    with get_db().read_transaction() as conn:
        return jsonify(svc.queue(conn, actor_id=current_user()["id"], args=request.args))


@bp.get("/admin/support/agents")
@require_auth("admin")
def staff_agents():
    with get_db().read_transaction() as conn:
        return jsonify({"items": svc.agents(conn), "me": current_user()["id"]})


@bp.get("/admin/support/tickets/<int:ticket_id>")
@require_auth("admin")
def staff_ticket(ticket_id: int):
    with get_db().read_transaction() as conn:
        return jsonify(svc.staff_get(conn, ticket_id))


@bp.post("/admin/support/tickets/<int:ticket_id>/messages")
@require_auth("admin")
def staff_reply(ticket_id: int):
    with get_db().write_transaction() as conn:
        view, created = svc.staff_reply(conn, actor_id=_guard(conn), ticket_id=ticket_id, data=_body(),
                                        idempotency_key=_key(), ip=client_ip())
    return jsonify({**view, "created": created}), 201 if created else 200


@bp.post("/admin/support/tickets/<int:ticket_id>/assign")
@require_auth("admin")
def staff_assign(ticket_id: int):
    with get_db().write_transaction() as conn:
        return jsonify(svc.staff_assign(conn, actor_id=_guard(conn), ticket_id=ticket_id, data=_body(), ip=client_ip()))


@bp.post("/admin/support/tickets/<int:ticket_id>/priority")
@require_auth("admin")
def staff_priority(ticket_id: int):
    with get_db().write_transaction() as conn:
        return jsonify(svc.staff_priority(conn, actor_id=_guard(conn), ticket_id=ticket_id, data=_body(), ip=client_ip()))


@bp.post("/admin/support/tickets/<int:ticket_id>/close")
@require_auth("admin")
def staff_close(ticket_id: int):
    with get_db().write_transaction() as conn:
        return jsonify(svc.staff_close(conn, actor_id=_guard(conn), ticket_id=ticket_id, ip=client_ip()))


@bp.post("/admin/support/tickets/<int:ticket_id>/reopen")
@require_auth("admin")
def staff_reopen(ticket_id: int):
    with get_db().write_transaction() as conn:
        return jsonify(svc.staff_reopen(conn, actor_id=_guard(conn), ticket_id=ticket_id, ip=client_ip()))

"""Admin: discount codes «کد تخفیف» (migration 0097). Create, list, disable — never delete.

Uses the same «admin» role as the finance refund queue. Admin routes stay available while
DISCOUNT_CODES_ENABLED is off so codes can be prepared before the owner turns the feature on;
customers cannot use any code until the flag is on.
"""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.core.deps import client_ip, current_user, get_db, require_auth
from app.core.errors import ValidationError
from app.services import discount_code_service

bp = Blueprint("admin_discount_codes", __name__, url_prefix="/api/v1/admin/discount-codes")


def _int_arg(name: str, default: int) -> int:
    raw = request.args.get(name)
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise ValidationError(f"پارامتر {name} باید عدد باشد") from exc


@bp.get("")
@require_auth("admin")
def list_codes():
    return jsonify(discount_code_service.admin_list(get_db(), page=_int_arg("page", 1),
                                                    page_size=_int_arg("page_size", 50)))


@bp.post("")
@require_auth("admin")
def create_code():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    return jsonify({"discount_code": discount_code_service.admin_create(
        get_db(), actor_user_id=current_user()["id"], body=body, ip_address=client_ip())}), 201


@bp.post("/<int:code_id>/disable")
@require_auth("admin")
def disable_code(code_id: int):
    return jsonify({"discount_code": discount_code_service.admin_disable(
        get_db(), actor_user_id=current_user()["id"], code_id=code_id, ip_address=client_ip())})

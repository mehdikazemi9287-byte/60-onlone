"""Stitch wave 3 «orgcat»: staff group orders (Stitch 85, migration 0089) and seasonal pack catalogs
(Stitch 57/58/59, migration 0090)."""
from flask import Blueprint, jsonify, request

from app.api.v1.enterprise_procurement import _idempotent
from app.core.deps import client_ip, current_user, get_db, require_auth
from app.core.errors import ValidationError
from app.services import pack_catalog_archive_service as catalogs
from app.services import staff_group_order_service as groups

bp = Blueprint("orgcat", __name__, url_prefix="/api/v1")


def _body() -> dict:
    data = request.get_json(silent=True)
    if data is None:
        data = {}
    if not isinstance(data, dict):
        raise ValidationError("بدنهٔ درخواست باید JSON باشد")
    return data


def _uid() -> int:
    return current_user()["id"]


# ── Staff group orders (members of the same organization only) ──

@bp.get("/me/group-orders")
@require_auth()
def group_list():
    with get_db().read_transaction() as conn:
        return jsonify(groups.list_mine(conn, user_id=_uid()))


@bp.post("/me/group-orders")
@require_auth()
def group_create():
    data = _body()
    with get_db().write_transaction() as conn:
        return _idempotent(conn, lambda: (jsonify({"group": groups.create(conn, user_id=_uid(), data=data, ip_address=client_ip())})))


@bp.post("/me/group-orders/join")
@require_auth()
def group_join():
    data = _body()
    with get_db().write_transaction() as conn:
        return jsonify({"group": groups.join(conn, user_id=_uid(), code=data.get("code"), ip_address=client_ip())})


@bp.get("/me/group-orders/<int:group_id>")
@require_auth()
def group_detail(group_id: int):
    with get_db().read_transaction() as conn:
        return jsonify({"group": groups.detail(conn, user_id=_uid(), group_id=group_id)})


@bp.put("/me/group-orders/<int:group_id>/items")
@require_auth()
def group_set_item(group_id: int):
    data = _body()
    with get_db().write_transaction() as conn:
        return jsonify({"group": groups.set_item(conn, user_id=_uid(), group_id=group_id, pack_slug=data.get("pack_slug"),
                                                 quantity=data.get("quantity"))})


@bp.post("/me/group-orders/<int:group_id>/lock")
@require_auth()
def group_lock(group_id: int):
    with get_db().write_transaction() as conn:
        return jsonify({"group": groups.lock(conn, user_id=_uid(), group_id=group_id, ip_address=client_ip())})


@bp.post("/me/group-orders/<int:group_id>/cancel")
@require_auth()
def group_cancel(group_id: int):
    with get_db().write_transaction() as conn:
        return jsonify({"group": groups.cancel(conn, user_id=_uid(), group_id=group_id, ip_address=client_ip())})


@bp.post("/me/group-orders/<int:group_id>/move-to-cart")
@require_auth()
def group_move_to_cart(group_id: int):
    with get_db().write_transaction() as conn:
        return _idempotent(conn, lambda: jsonify(groups.move_share_to_cart(conn, user_id=_uid(), group_id=group_id,
                                                                           ip_address=client_ip())))


# ── Seasonal pack catalogs (public read, public rate-limited request form, admin curation) ──

@bp.get("/storefront/pack-catalogs")
def catalog_list():
    with get_db().read_transaction() as conn:
        return jsonify(catalogs.public_list(conn, season=request.args.get("season") or None))


@bp.get("/storefront/pack-catalogs/<slug>")
def catalog_detail(slug: str):
    with get_db().read_transaction() as conn:
        return jsonify({"catalog": catalogs.public_detail(conn, slug)})


@bp.post("/storefront/pack-catalogs/requests")
def catalog_request():
    data = _body()
    with get_db().write_transaction() as conn:
        return jsonify(catalogs.submit_request(conn, data=data, user_id=None, ip_address=client_ip())), 201


@bp.get("/admin/pack-catalogs")
@require_auth("admin")
def admin_catalogs():
    with get_db().read_transaction() as conn:
        return jsonify(catalogs.admin_list(conn))


@bp.post("/admin/pack-catalogs")
@require_auth("admin")
def admin_catalog_create():
    data = _body()
    with get_db().write_transaction() as conn:
        return _idempotent(conn, lambda: jsonify({"catalog": catalogs.admin_save(conn, actor=_uid(), data=data)}))


@bp.put("/admin/pack-catalogs/<int:catalog_id>")
@require_auth("admin")
def admin_catalog_update(catalog_id: int):
    data = _body()
    with get_db().write_transaction() as conn:
        return jsonify({"catalog": catalogs.admin_save(conn, actor=_uid(), data=data, catalog_id=catalog_id)})


@bp.post("/admin/pack-catalogs/<int:catalog_id>/<action>")
@require_auth("admin")
def admin_catalog_status(catalog_id: int, action: str):
    with get_db().write_transaction() as conn:
        return jsonify({"catalog": catalogs.admin_status(conn, actor=_uid(), catalog_id=catalog_id, action=action)})


@bp.get("/admin/pack-catalog-requests")
@require_auth("admin")
def admin_catalog_requests():
    with get_db().read_transaction() as conn:
        return jsonify(catalogs.admin_requests(conn, status=request.args.get("status") or None))


@bp.post("/admin/pack-catalog-requests/<int:request_id>/status")
@require_auth("admin")
def admin_catalog_request_status(request_id: int):
    data = _body()
    with get_db().write_transaction() as conn:
        return jsonify({"request": catalogs.admin_request_status(conn, actor=_uid(), request_id=request_id,
                                                                 status=data.get("status"), note=data.get("note"))})

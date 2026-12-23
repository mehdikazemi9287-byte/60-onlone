"""Campaigns, error log and alerts, own fleet, product questions / certificates / 360 (0112). Rules live in the services."""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.core.deps import current_user, get_db, get_settings, require_auth, still_authorized
from app.core.errors import PermissionError_, ValidationError
from app.services import fleet_service as fleet
from app.services import product_info_service as info
from app.services import site_ops_service as ops

bp = Blueprint("site_ops", __name__, url_prefix="/api/v1")


def _body() -> dict:
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        raise ValidationError("بدنه درخواست نامعتبر است")
    return d


def _uid() -> int:
    return int(current_user()["id"])


def _write(fn, *, staff: bool = True):
    with get_db().write_transaction() as conn:
        if staff and not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        return fn(conn)


def _read(fn):
    with get_db().read_transaction() as conn:
        return jsonify(fn(conn))


@bp.get("/site-campaigns")
def live_campaigns():
    r = _read(lambda c: {"items": ops.live_campaigns(c)})
    r.headers["Cache-Control"] = "public, max-age=60"
    return r


@bp.get("/admin/site-campaigns")
@require_auth("admin")
def campaigns():
    return _read(lambda c: {"items": ops.campaigns(c)})


@bp.post("/admin/site-campaigns")
@require_auth("admin")
def campaign_new():
    data = _body()
    _write(lambda c: ops.save_campaign(c, data, _uid()))
    return _read(lambda c: {"items": ops.campaigns(c)})


@bp.put("/admin/site-campaigns/<int:cid>")
@require_auth("admin")
def campaign_edit(cid: int):
    data = _body()
    _write(lambda c: ops.save_campaign(c, data, _uid(), cid))
    return _read(lambda c: {"items": ops.campaigns(c)})


@bp.put("/admin/site-campaigns/<int:cid>/live")
@require_auth("admin")
def campaign_switch(cid: int):
    data = _body()
    _write(lambda c: ops.switch_campaign(c, cid, data.get("live"), _uid()))
    return _read(lambda c: {"items": ops.campaigns(c)})


@bp.get("/admin/technical")
@require_auth("admin")
def technical():
    return _read(lambda c: {"errors": ops.errors(c, request.args.get("status", "open")), "rules": ops.rules(c), "services": ops.services(get_settings())})


@bp.post("/admin/technical/errors/<int:eid>/resolve")
@require_auth("admin")
def error_resolve(eid: int):
    data = _body()
    _write(lambda c: ops.resolve_error(c, eid, data.get("note"), _uid()))
    return _read(lambda c: {"errors": ops.errors(c, request.args.get("status", "open")), "rules": ops.rules(c), "services": ops.services(get_settings())})


@bp.put("/admin/technical/rules/<metric>")
@require_auth("admin")
def rule_save(metric: str):
    data = _body()
    _write(lambda c: ops.save_rule(c, metric, data, _uid()))
    return _read(lambda c: {"errors": ops.errors(c, request.args.get("status", "open")), "rules": ops.rules(c), "services": ops.services(get_settings())})


@bp.get("/admin/logistics/fleet")
@require_auth("admin")
def fleet_board():
    return _read(lambda c: {"vehicles": fleet.vehicles(c), "shipments": fleet.board(c)})


@bp.post("/admin/logistics/fleet/vehicles")
@require_auth("admin")
def vehicle_new():
    data = _body()
    _write(lambda c: fleet.save_vehicle(c, data, _uid()))
    return _read(lambda c: {"vehicles": fleet.vehicles(c), "shipments": fleet.board(c)})


@bp.put("/admin/logistics/fleet/vehicles/<int:vid>")
@require_auth("admin")
def vehicle_edit(vid: int):
    data = _body()
    _write(lambda c: fleet.save_vehicle(c, data, _uid(), vid))
    return _read(lambda c: {"vehicles": fleet.vehicles(c), "shipments": fleet.board(c)})


@bp.put("/admin/logistics/fleet/shipments/<int:sid>")
@require_auth("admin")
def fleet_assign(sid: int):
    data = _body()
    _write(lambda c: fleet.assign(c, sid, data.get("vehicle_id"), _uid()))
    return _read(lambda c: {"vehicles": fleet.vehicles(c), "shipments": fleet.board(c)})


@bp.get("/admin/logistics/shipments/<int:sid>/proof")
@require_auth("admin")
def delivery_proof(sid: int):
    return _read(lambda c: fleet.proof(c, sid))


@bp.get("/me/deliveries")
@require_auth()
def my_deliveries():
    return _read(lambda c: fleet.driver_list(c, _uid()))


@bp.post("/me/deliveries/<int:sid>/status")
@require_auth()
def my_delivery_status(sid: int):
    data = _body()
    _write(lambda c: fleet.progress(c, sid, data.get("status"), _uid()), staff=False)
    return _read(lambda c: fleet.driver_list(c, _uid()))


@bp.post("/me/deliveries/<int:sid>/deliver")
@require_auth()
def my_delivery_done(sid: int):
    data = _body()
    if not _write(lambda c: fleet.deliver(c, sid, data, _uid(), get_settings().secret_key), staff=False):
        raise ValidationError("کد تحویل درست نیست", code="wrong_code")
    return _read(lambda c: fleet.driver_list(c, _uid()))


@bp.get("/products/<slug>/info")
def product_info(slug: str):
    r = _read(lambda c: info.public(c, slug))
    r.headers["Cache-Control"] = "public, max-age=60"
    return r


@bp.post("/products/<slug>/questions")
@require_auth()
def question_new(slug: str):
    data = _body()
    _write(lambda c: info.ask(c, slug, data.get("body"), _uid()), staff=False)
    return jsonify({"ok": True}), 201


@bp.get("/admin/product-questions")
@require_auth("admin")
def questions():
    return _read(lambda c: {"items": info.queue(c, request.args.get("status", "waiting"))})


@bp.post("/admin/product-questions/<int:qid>")
@require_auth("admin")
def question_answer(qid: int):
    data = _body()
    _write(lambda c: info.answer(c, qid, data, _uid()))
    return _read(lambda c: {"items": info.queue(c, request.args.get("status", "waiting"))})


@bp.get("/admin/product-info/<int:pid>")
@require_auth("admin")
def info_staff(pid: int):
    return _read(lambda c: info.staff_view(c, pid))


@bp.post("/admin/product-info/<int:pid>/certificates")
@require_auth("admin")
def certificate_new(pid: int):
    data = _body()
    _write(lambda c: info.add_certificate(c, pid, data, _uid()))
    return _read(lambda c: info.staff_view(c, pid))


@bp.put("/admin/product-info/<int:pid>/certificates/<int:cid>")
@require_auth("admin")
def certificate_show(pid: int, cid: int):
    data = _body()
    _write(lambda c: info.show_certificate(c, pid, cid, data.get("is_shown"), _uid()))
    return _read(lambda c: info.staff_view(c, pid))


@bp.put("/admin/product-info/<int:pid>/frames/<int:position>")
@require_auth("admin")
def frame_set(pid: int, position: int):
    data = _body()
    _write(lambda c: info.set_frame(c, pid, position, data, _uid()))
    return _read(lambda c: info.staff_view(c, pid))

"""Campaigns, error log and alerts, own fleet, product questions / certificates / 360 (0114). Rules live in the services."""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.core.deps import current_user, get_db, get_settings, require_auth, still_authorized
from app.core.errors import PermissionError_, ValidationError
from app.services import club_reward_service as club
from app.services import fleet_service as fleet
from app.services import group_discount_service as gd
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


@bp.get("/admin/group-discounts")
@require_auth("admin")
def group_discounts():
    return _read(gd.admin_view)


@bp.post("/admin/group-discounts/tiers")
@require_auth("admin")
def gd_tier_new():
    data = _body()
    _write(lambda c: gd.save_tier(c, data, _uid()))
    return _read(gd.admin_view)


@bp.put("/admin/group-discounts/tiers/<int:tid>")
@require_auth("admin")
def gd_tier_edit(tid: int):
    data = _body()
    _write(lambda c: gd.save_tier(c, data, _uid(), tid))
    return _read(gd.admin_view)


@bp.post("/admin/group-discounts/payers")
@require_auth("admin")
def gd_payer_new():
    data = _body()
    _write(lambda c: gd.save_payer(c, data, _uid()))
    return _read(gd.admin_view)


@bp.put("/admin/group-discounts/payers/<int:pid>")
@require_auth("admin")
def gd_payer_edit(pid: int):
    data = _body()
    _write(lambda c: gd.save_payer(c, data, _uid(), pid))
    return _read(gd.admin_view)


@bp.get("/admin/club")
@require_auth("admin")
def club_admin():
    return _read(club.admin_view)


@bp.put("/admin/club/settings")
@require_auth("admin")
def club_settings():
    data = _body()
    _write(lambda c: club.save_settings(c, data, _uid()))
    return _read(club.admin_view)


@bp.post("/admin/club/rewards")
@require_auth("admin")
def club_reward_new():
    data = _body()
    _write(lambda c: club.save_reward(c, data, _uid()))
    return _read(club.admin_view)


@bp.put("/admin/club/rewards/<int:rid>")
@require_auth("admin")
def club_reward_edit(rid: int):
    data = _body()
    _write(lambda c: club.save_reward(c, data, _uid(), rid))
    return _read(club.admin_view)


@bp.post("/admin/club/missions")
@require_auth("admin")
def club_mission_new():
    data = _body()
    _write(lambda c: club.save_mission(c, data, _uid()))
    return _read(club.admin_view)


@bp.put("/admin/club/missions/<int:mid>")
@require_auth("admin")
def club_mission_edit(mid: int):
    data = _body()
    _write(lambda c: club.save_mission(c, data, _uid(), mid))
    return _read(club.admin_view)


@bp.post("/admin/club/wins/<int:wid>")
@require_auth("admin")
def club_win(wid: int):
    data = _body()
    _write(lambda c: club.handle_win(c, wid, data, _uid()))
    return _read(club.admin_view)


@bp.get("/me/club")
@require_auth()
def my_club():
    return _read(lambda c: club.my_view(c, _uid()))


@bp.post("/me/club/rewards/<int:rid>/redeem")
@require_auth()
def my_club_redeem(rid: int):
    data = _body()
    _write(lambda c: club.redeem(c, _uid(), rid, data), staff=False)
    return _read(lambda c: club.my_view(c, _uid()))


@bp.post("/me/club/missions/<int:mid>/claim")
@require_auth()
def my_club_claim(mid: int):
    data = _body()
    _write(lambda c: club.claim(c, _uid(), mid), staff=False)
    return _read(lambda c: club.my_view(c, _uid()))


@bp.post("/me/club/spin")
@require_auth()
def my_club_spin():
    won = _write(lambda c: club.spin(c, _uid()), staff=False)
    with get_db().read_transaction() as conn:
        return jsonify({"won": won, "club": club.my_view(conn, _uid())})

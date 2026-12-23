"""Organization money desk and bulk-case extras (0113). Rules live in org_money_service and bulk_case_service."""
from __future__ import annotations

from flask import Blueprint, Response, jsonify, request

from app.core.deps import client_ip, current_user, get_db, require_auth, still_authorized
from app.core.errors import PermissionError_, ValidationError
from app.services import bulk_case_service as cases
from app.services import org_money_service as money

bp = Blueprint("org_money", __name__, url_prefix="/api/v1")


def _body() -> dict:
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        raise ValidationError("بدنه درخواست نامعتبر است")
    return d


def _uid() -> int:
    return int(current_user()["id"])


def _staff(conn) -> None:
    if not still_authorized(conn):
        raise PermissionError_("مجوز مدیریت دیگر فعال نیست")


# ── organization side ──
@bp.get("/orgs/<int:org>/budgets")
@require_auth()
def budgets(org: int):
    with get_db().read_transaction() as conn:
        money.member(conn, org, _uid())
        return jsonify(money.budgets(conn, org))


@bp.put("/orgs/<int:org>/budgets")
@require_auth()
def budget_set(org: int):
    with get_db().write_transaction() as conn:
        money.member(conn, org, _uid())
        return jsonify(money.set_budget(conn, org=org, user_id=_uid(), data=_body()))


@bp.post("/orgs/<int:org>/budgets/move")
@require_auth()
def budget_move(org: int):
    with get_db().write_transaction() as conn:
        money.member(conn, org, _uid())
        return jsonify(money.move_budget(conn, org=org, user_id=_uid(), data=_body()))


@bp.get("/orgs/<int:org>/payment-notices")
@require_auth()
def notices(org: int):
    with get_db().read_transaction() as conn:
        money.member(conn, org, _uid())
        return jsonify({"items": money.notices(conn, org), "schedules": money.org_schedules(conn, org)})


@bp.post("/orgs/<int:org>/payment-notices")
@require_auth()
def notice_send(org: int):
    with get_db().write_transaction() as conn:
        money.member(conn, org, _uid())
        return jsonify({"items": money.send_notice(conn, org=org, user_id=_uid(), data=_body(), ip=client_ip())}), 201


@bp.get("/orgs/<int:org>/payment-notices/<int:notice_id>")
@require_auth()
def notice_one(org: int, notice_id: int):
    with get_db().read_transaction() as conn:
        money.member(conn, org, _uid())
        return jsonify({"notice": money.notice_image(conn, notice_id, org)})


@bp.get("/orgs/<int:org>/payroll")
@require_auth()
def payroll(org: int):
    with get_db().read_transaction() as conn:
        money.member(conn, org, _uid())
        return jsonify({"policy": money.payroll_policy(conn, org), "items": money.deductions(conn, org)})


@bp.put("/orgs/<int:org>/payroll")
@require_auth()
def payroll_set(org: int):
    with get_db().write_transaction() as conn:
        if money.member(conn, org, _uid())["role"] != "organization_admin":
            raise PermissionError_("روشن کردن کسر از حقوق با مدیر سازمان است")
        return jsonify({"policy": money.set_payroll_policy(conn, org=org, user_id=_uid(), data=_body(), ip=client_ip())})


@bp.post("/orgs/<int:org>/payroll/<int:deduction_id>/decide")
@require_auth()
def payroll_decide(org: int, deduction_id: int):
    return jsonify({"items": money.decide_deduction(get_db(), org=org, user_id=_uid(), deduction_id=deduction_id, data=_body(), ip=client_ip())})


@bp.get("/orgs/<int:org>/payroll.csv")
@require_auth()
def payroll_csv(org: int):
    with get_db().read_transaction() as conn:
        money.member(conn, org, _uid())
        return Response(money.deductions_csv(conn, org), mimetype="text/csv; charset=utf-8", headers={"Content-Disposition": "attachment; filename=payroll.csv"})


@bp.get("/me/payroll/<int:org>")
@require_auth()
def my_payroll(org: int):
    with get_db().read_transaction() as conn:
        money.member(conn, org, _uid(), finance=False)
        return jsonify({"policy": money.payroll_policy(conn, org), "items": money.deductions(conn, org, user_id=_uid())})


@bp.post("/me/payroll/<int:org>")
@require_auth()
def my_payroll_request(org: int):
    with get_db().write_transaction() as conn:
        return jsonify({"items": money.request_deduction(conn, org=org, user_id=_uid(), data=_body())}), 201


# ── platform finance ──
@bp.get("/admin/org-payments")
@require_auth("admin")
def admin_notices():
    with get_db().read_transaction() as conn:
        return jsonify({"items": money.notice_queue(conn)})


@bp.get("/admin/org-payments/<int:notice_id>")
@require_auth("admin")
def admin_notice(notice_id: int):
    with get_db().read_transaction() as conn:
        return jsonify({"notice": money.notice_image(conn, notice_id)})


@bp.post("/admin/org-payments/<int:notice_id>/decide")
@require_auth("admin")
def admin_notice_decide(notice_id: int):
    with get_db().write_transaction() as conn:
        _staff(conn)
        return jsonify({"items": money.decide_notice(conn, notice_id=notice_id, actor=_uid(), data=_body(), ip=client_ip())})


@bp.get("/admin/org-payments/schedule/<number>")
@require_auth("admin")
def admin_schedule(number: str):
    with get_db().read_transaction() as conn:
        return jsonify(money.admin_schedule(conn, number))


@bp.put("/admin/org-payments/schedule/<number>")
@require_auth("admin")
def admin_schedule_set(number: str):
    with get_db().write_transaction() as conn:
        _staff(conn)
        return jsonify(money.set_schedule(conn, number=number, actor=_uid(), data=_body(), ip=client_ip()))


@bp.post("/admin/org-payments/schedule/<number>/paid")
@require_auth("admin")
def admin_schedule_paid(number: str):
    with get_db().write_transaction() as conn:
        _staff(conn)
        return jsonify(money.pay_step(conn, number=number, actor=_uid(), data=_body(), ip=client_ip()))


# ── bulk case extras ──
@bp.get("/bulk-orders/<code>/extras")
@require_auth()
def case_extras(code: str):
    with get_db().read_transaction() as conn:
        return jsonify(cases.extras(conn, code, _uid()))


@bp.post("/bulk-orders/<code>/destinations")
@require_auth()
def case_destinations(code: str):
    from app.services.bulk_sheet_service import MAX_BYTES
    up = request.files.get("file")
    if up is None:
        raise ValidationError("فایل را انتخاب کنید")
    data = up.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise ValidationError("فایل بزرگ‌تر از حد مجاز است")
    with get_db().write_transaction() as conn:
        return jsonify(cases.save_destinations(conn, code=code, user_id=_uid(), filename=up.filename or "", data=data))


@bp.put("/bulk-orders/<code>/payment")
@require_auth()
def case_payment(code: str):
    with get_db().write_transaction() as conn:
        return jsonify(cases.set_payment(conn, code=code, user_id=_uid(), method=_body().get("method")))


@bp.post("/bulk-orders/<code>/proofs/<int:proof_id>/answer")
@require_auth()
def case_proof_answer(code: str, proof_id: int):
    with get_db().write_transaction() as conn:
        return jsonify(cases.answer_proof(conn, code=code, user_id=_uid(), proof_id=proof_id, data=_body(), ip=client_ip()))


@bp.get("/admin/bulk-orders/<code>/extras")
@require_auth("admin")
def admin_case_extras(code: str):
    with get_db().read_transaction() as conn:
        return jsonify(cases.extras(conn, code, None))


@bp.post("/admin/bulk-orders/<code>/proofs")
@require_auth("admin")
def admin_case_proof(code: str):
    with get_db().write_transaction() as conn:
        _staff(conn)
        return jsonify(cases.add_proof(conn, code=code, actor=_uid(), data=_body())), 201

"""Personal wallet «کیف پول ۶۰آنلاین», bank cards / Sheba and refund-to-bank requests (migration 0095).

Customer routes are owner-scoped (the user id always comes from the token, never from the body).
Admin routes use the same «admin» role as the existing finance refund queue (/admin/order-refunds).
"""
from __future__ import annotations

from urllib.parse import urlencode

from flask import Blueprint, jsonify, redirect, request

from app.core.deps import client_ip, current_user, get_db, get_settings, require_auth
from app.core.errors import ValidationError
from app.services import wallet_service

bp = Blueprint("wallet", __name__, url_prefix="/api/v1")


def _page_arg(name: str, default: int) -> int:
    raw = request.args.get(name)
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError as exc:
        raise ValidationError(f"پارامتر {name} باید عدد باشد") from exc


def _body() -> dict:
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    return body


def _wallet_callback_url(settings) -> str | None:
    if not settings.public_base_url:
        return None
    return f"{settings.public_base_url}/api/v1/payments/{settings.payment_provider}/wallet-callback"


# ─────────────────────────────────────────────────────────── wallet
@bp.get("/me/wallet")
@require_auth("customer")
def my_wallet():
    from app.services import checkout_service
    settings = get_settings()
    uid = current_user()["id"]
    with get_db().read_transaction() as conn:
        body = wallet_service.summary(conn, uid)
        body["transactions"] = wallet_service.transactions(conn, uid, page=1, page_size=10)
        body["topups"] = wallet_service.list_topups(conn, uid, limit=5)
    body["card_payment_mode"] = checkout_service.card_payment_mode(settings.payment_provider)
    return jsonify(body)


@bp.get("/me/wallet/transactions")
@require_auth("customer")
def my_wallet_transactions():
    with get_db().read_transaction() as conn:
        return jsonify(wallet_service.transactions(conn, current_user()["id"], page=_page_arg("page", 1),
                                                   page_size=_page_arg("page_size", 20)))


@bp.post("/me/wallet/topups")
@require_auth("customer")
def start_topup():
    body = _body()
    settings = get_settings()
    user = current_user()
    status, payload = wallet_service.start_topup(
        get_db(), user_id=user["id"], user_email=user["email"], amount_minor=body.get("amount_minor"),
        idempotency_key=request.headers.get("Idempotency-Key", ""), provider_name=settings.payment_provider,
        callback_url=_wallet_callback_url(settings), ip_address=client_ip())
    return jsonify(payload), status


@bp.route("/payments/<provider>/wallet-callback", methods=["GET", "POST"])
def wallet_topup_callback(provider: str):
    """The bank returns the browser here after a top-up (no auth header on this hop)."""
    settings = get_settings()
    if provider != settings.payment_provider or provider == "mock":
        return redirect("/me/addresses?" + urlencode({"topup": "failed", "reason": "unknown_gateway"}), 303)
    callback = {**request.args.to_dict(), **request.form.to_dict()}
    outcome = wallet_service.complete_topup_callback(get_db(), provider_name=provider, callback=callback,
                                                     ip_address=client_ip())
    params = {"topup": "success" if outcome.get("ok") else "failed"}
    if not outcome.get("ok"):
        params["reason"] = outcome.get("reason", "payment_failed")
    if outcome.get("reference"):
        params["ref"] = outcome["reference"]
    return redirect("/me/addresses?" + urlencode(params), 303)


@bp.get("/checkout/wallet")
@require_auth("customer")
def wallet_for_checkout():
    """Balance the checkout page may offer. Personal mode only (never mixed with organization funding)."""
    from app.services import shopping_mode
    mode = shopping_mode.from_request()
    with get_db().read_transaction() as conn:
        bal = wallet_service.balance(conn, current_user()["id"])
    usable = mode == shopping_mode.PERSONAL
    return jsonify({"available": usable and bal > 0, "balance_minor": bal, "currency": "IRR",
                    "reason": None if usable else "wallet_not_in_mode"})


# ─────────────────────────────────────────────────── bank cards / Sheba
@bp.get("/me/bank-accounts")
@require_auth("customer")
def my_bank_accounts():
    with get_db().read_transaction() as conn:
        return jsonify({"items": wallet_service.list_bank_accounts(conn, current_user()["id"]),
                        "max": wallet_service.MAX_BANK_ACCOUNTS})


@bp.post("/me/bank-accounts")
@require_auth("customer")
def create_bank_account():
    with get_db().write_transaction() as conn:
        return jsonify({"bank_account": wallet_service.create_bank_account(
            conn, user_id=current_user()["id"], data=request.get_json(silent=True))}), 201


@bp.post("/me/bank-accounts/<int:account_id>/default")
@require_auth("customer")
def default_bank_account(account_id: int):
    with get_db().write_transaction() as conn:
        return jsonify({"bank_account": wallet_service.set_default_bank_account(
            conn, user_id=current_user()["id"], account_id=account_id)})


@bp.post("/me/bank-accounts/<int:account_id>/archive")
@require_auth("customer")
def archive_bank_account(account_id: int):
    uid = current_user()["id"]
    with get_db().write_transaction() as conn:
        wallet_service.archive_bank_account(conn, user_id=uid, account_id=account_id)
        return jsonify({"items": wallet_service.list_bank_accounts(conn, uid)})


# ─────────────────────────────────────────── refund-to-bank (withdrawal) requests
@bp.get("/me/wallet/withdrawals")
@require_auth("customer")
def my_withdrawals():
    with get_db().read_transaction() as conn:
        return jsonify({"items": wallet_service.list_withdrawals(conn, current_user()["id"])})


@bp.post("/me/wallet/withdrawals")
@require_auth("customer")
def request_withdrawal():
    body = _body()
    with get_db().write_transaction() as conn:
        created, view = wallet_service.request_withdrawal(
            conn, user_id=current_user()["id"], data=body, idempotency_key=request.headers.get("Idempotency-Key", ""))
    return jsonify({"withdrawal": view}), (201 if created else 200)


# ─────────────────────────────────────────────────────────── finance (admin)
@bp.get("/admin/wallet/withdrawals")
@require_auth("admin")
def admin_withdrawals():
    with get_db().read_transaction() as conn:
        return jsonify({"items": wallet_service.admin_list_withdrawals(conn, request.args.get("status") or None)})


@bp.post("/admin/wallet/withdrawals/<int:withdrawal_id>/decide")
@require_auth("admin")
def admin_decide_withdrawal(withdrawal_id: int):
    body = _body()
    with get_db().write_transaction() as conn:
        return jsonify({"withdrawal": wallet_service.admin_decide_withdrawal(
            conn, withdrawal_id=withdrawal_id, action=body.get("action"), actor_user_id=current_user()["id"],
            bank_reference=body.get("bank_reference"), note=body.get("note"), ip_address=client_ip())})


@bp.post("/admin/order-refunds/<int:refund_id>/pay-to-wallet")
@require_auth("admin")
def admin_refund_to_wallet(refund_id: int):
    """Finance pays a cancelled order's card share into the customer's wallet instead of a bank transfer."""
    with get_db().write_transaction() as conn:
        return jsonify({"refund": wallet_service.refund_order_refund_to_wallet(
            conn, refund_id=refund_id, actor_user_id=current_user()["id"], ip_address=client_ip())})


@bp.get("/admin/wallet/reconcile")
@require_auth("admin")
def admin_wallet_reconcile():
    with get_db().read_transaction() as conn:
        return jsonify(wallet_service.reconcile(conn))

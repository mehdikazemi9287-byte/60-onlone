from __future__ import annotations

from urllib.parse import urlencode

from flask import Blueprint, jsonify, redirect, request

from app.core.deps import client_ip, current_user, get_db, get_settings, require_auth
from app.core.errors import ValidationError
from app.services import checkout_service, fulfillment_service, order_service, shopping_mode

bp = Blueprint("orders", __name__, url_prefix="/api/v1")


@bp.post("/checkout")
@require_auth("customer")
def checkout():
    body = request.get_json(silent=True)
    if not isinstance(body, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    settings = get_settings()
    user = current_user()
    raw_redeem = body.get("redeem_coins", 0)
    try:
        redeem_coins = int(raw_redeem) if raw_redeem not in (None, "") else 0
    except (TypeError, ValueError) as exc:
        raise ValidationError("redeem_coins باید عدد صحیح باشد") from exc
    # Buyer terms: record the accepted version as evidence; required when LEGAL_REQUIRE_BUYER_TERMS=1.
    accepted = body.get("accepted_terms_version")
    import os
    from app.services import consumer_rights_service
    if accepted is not None or os.environ.get("LEGAL_REQUIRE_BUYER_TERMS") == "1":
        if not isinstance(accepted, str):
            raise ValidationError("پذیرفتن شرایط خرید لازم است", code="terms_required")
        with get_db().write_transaction() as conn:
            consumer_rights_service.record_acceptance(
                conn, user_id=user["id"], doc_key="buyer_terms", version=accepted, context="checkout",
                context_ref=request.headers.get("Idempotency-Key", "")[:200], ip=client_ip(),
                user_agent=request.headers.get("User-Agent"))
    # Card gateway by default; an enabled external credit provider (Tara, Digipay, SnappPay) on request.
    from flask import current_app
    provider_name = settings.payment_provider
    chosen = body.get("payment_provider")
    if chosen is not None:
        allowed = set(_extra_providers(current_app)) | {settings.payment_provider}
        if chosen not in allowed:
            raise ValidationError("این روش پرداخت فعال نیست", code="payment_provider_unavailable")
        provider_name = chosen
    proforma = body.get("proforma_number")
    if proforma is not None:
        from app.services import proforma_service
        if not isinstance(proforma, str) or len(proforma) > 40:
            raise ValidationError("شمارهٔ پیش‌فاکتور نامعتبر است")
        with get_db().write_transaction() as conn:
            proforma_service.guard_checkout(conn, user_id=user["id"], number=proforma,
                                            mode=shopping_mode.from_request(body))
    status, payload = checkout_service.checkout(
        get_db(),
        user_id=user["id"],
        user_email=user["email"],
        address=_shipping_address(body, user["id"]),
        idempotency_key=request.headers.get("Idempotency-Key", ""),
        payment_provider_name=provider_name,
        payment_method=body.get("payment_method", "card"),
        exponent=settings.currency_exponent,
        ip_address=client_ip(),
        redeem_coins=redeem_coins,
        callback_url=_callback_url(settings, provider_name),
        use_welfare=body.get("use_welfare") is True,
        mode=shopping_mode.from_request(body),
        use_wallet=body.get("use_wallet") is True,
        wallet_max_minor=body.get("wallet_amount_minor") if body.get("use_wallet") is True else None,
    )
    if status == 202:  # pay on the bank page first; the order is created on return
        return jsonify(payload), status
    if proforma and isinstance(payload, dict) and payload.get("id"):
        with get_db().write_transaction() as conn:
            conn.execute("UPDATE proformas SET used_order_id=? WHERE number=? AND user_id=? AND used_order_id IS NULL",
                         (payload["id"], proforma, user["id"]))
    return jsonify({"order": payload}), status


@bp.post("/me/proformas")
@require_auth()
def create_proforma():
    from app.services import proforma_service
    with get_db().write_transaction() as conn:
        return jsonify(proforma_service.create(conn, user_id=current_user()["id"],
                                               mode=shopping_mode.from_request(request.get_json(silent=True)))), 201


@bp.get("/me/proformas")
@require_auth()
def list_proformas():
    """Owner-scoped list for the proforma history / batch export. ?from=&to= are YYYY-MM-DD (inclusive)."""
    import re
    from app.services import proforma_service
    args = {}
    for key, name in (("from", "date_from"), ("to", "date_to")):
        v = (request.args.get(key) or "").strip()
        if v:
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
                raise ValidationError("تاریخ باید به شکل YYYY-MM-DD باشد", code="invalid_date")
            args[name] = v
    with get_db().read_transaction() as conn:
        return jsonify({"items": proforma_service.list_for_user(conn, user_id=current_user()["id"], **args)})


@bp.get("/me/proformas/<number>")
@require_auth()
def get_proforma(number: str):
    from app.services import proforma_service
    with get_db().read_transaction() as conn:
        return jsonify(proforma_service.get(conn, user_id=current_user()["id"], number=number))


def _shipping_address(body: dict, user_id: int) -> dict:
    """A saved address (address_id, owner-scoped) or the typed shipping_address."""
    if body.get("address_id") is not None:
        from app.services import address_book_service
        with get_db().read_transaction() as conn:
            return address_book_service.as_shipping_address(conn, user_id=user_id, address_id=body.get("address_id"))
    return body.get("shipping_address") or {}


def _callback_url(settings, provider_name: str | None = None) -> str | None:
    if not settings.public_base_url:
        return None
    return f"{settings.public_base_url}/api/v1/payments/{provider_name or settings.payment_provider}/callback"


@bp.get("/checkout/payment-options")
def payment_options():
    """Methods the checkout page may offer. Labels are Persian; order = display order."""
    from flask import current_app
    from app.adapters.payment.external_credit import NOTES, PERSONAL_ONLY_PROVIDERS, PROVIDERS
    settings = get_settings()
    card_mode = checkout_service.card_payment_mode(settings.payment_provider)
    opts = [{"provider": settings.payment_provider, "kind": "card", "label": "کارت بانکی (درگاه شتاب)",
             "mode": card_mode}]
    for name in current_app.extensions.get("external_credit_providers", []):
        opt = {"provider": name, "kind": "external_credit", "label": PROVIDERS[name][0],
               "note": NOTES.get(name, "اعتبار را خود این شرکت می‌دهد؛ شرایط و اقساط با اوست.")}
        if name in PERSONAL_ONLY_PROVIDERS:
            opt["modes"] = ["personal"]
        opts.append(opt)
    if current_app.extensions.get("vandapay_provider"):
        from app.adapters.payment.registry import get_payment_provider
        from app.adapters.payment.vandapay import LABEL as VANDAPAY_LABEL
        vp = get_payment_provider(current_app.extensions["vandapay_provider"])
        if vp.available_to(_optional_user_id()):
            test = vp.mode == "test"
            note = "پرداخت در صفحهٔ ونداپی با اعتبار سازمانی، کارت هدیه، اعتبار باشگاه یا کارت بانکی."
            if vp.sandbox_only:
                note = "درگاه آزمایشی ونداپی: هیچ پول واقعی جابه‌جا نمی‌شود و سفارشی ساخته نمی‌شود."
            elif test:
                note += " (حالت آزمایشی: پول واقعی جابه‌جا نمی‌شود.)"
            opts.append({"provider": vp.name, "kind": "vandapay",
                         "label": VANDAPAY_LABEL + (" (آزمایشی)" if test else ""),
                         "mode": vp.mode, "note": note})
    return jsonify({"options": opts, "card_payment_mode": card_mode})


def _optional_user_id() -> int | None:
    """Signed-in user of a public request, or None (no/invalid token is never an error here)."""
    from flask import g
    from app.core.deps import authenticate_request
    from app.core.errors import ApiError
    if not request.headers.get("Authorization"):
        return None
    try:
        authenticate_request()
    except ApiError:
        return None
    return int(g.current_user["id"])


def _extra_providers(app) -> list[str]:
    """Redirect providers enabled from env besides the card gateway (external credit, VandaPay)."""
    extra = list(app.extensions.get("external_credit_providers", []))
    if app.extensions.get("vandapay_provider"):
        extra.append(app.extensions["vandapay_provider"])
    return extra


@bp.post("/payments/vandapay/webhook")
def vandapay_webhook():
    """VandaPay server-to-server events. Signature on the raw body; state is re-read from the API."""
    from flask import current_app
    from app.services import vandapay_webhook_service
    if not current_app.extensions.get("vandapay_provider"):
        return jsonify({"error": {"code": "not_found", "message": "یافت نشد"}}), 404
    status, body = vandapay_webhook_service.handle(
        get_db(), raw_body=request.get_data(cache=True),
        signature_header=request.headers.get("VandaPay-Signature"),
        exponent=get_settings().currency_exponent, ip_address=client_ip(),
    )
    return jsonify(body), status


@bp.post("/orgs/<int:org_id>/orders/<int:order_id>/pay/vandapay")
@require_auth()
def org_cash_vandapay(org_id: int, order_id: int):
    """Open a VandaPay checkout for an organisation order's due cash share (flag VANDAPAY_ORG_CASH_ENABLED)."""
    from app.services import org_cash_vandapay_service as org_cash
    if org_cash.provider_or_none() is None:
        return jsonify({"error": {"code": "not_found", "message": "یافت نشد"}}), 404
    body = org_cash.start(get_db(), organization_id=org_id, order_id=order_id, actor_user_id=current_user()["id"],
                          public_base_url=get_settings().public_base_url)
    return jsonify(body), 201


@bp.get("/payments/vandapay/org-cash/return")
def org_cash_vandapay_return():
    """Browser return from VandaPay for an org cash share. Nothing from the browser is trusted: the intent id
    is the one WE stored on the order, and its state is re-read server-to-server."""
    from app.adapters.payment.base import GatewayError
    from app.adapters.payment.vandapay import VandaPayPending
    from app.services import org_cash_vandapay_service as org_cash
    raw = request.args.get("order_id", "")
    if org_cash.provider_or_none() is None or not raw.isdigit() or len(raw) > 18:
        return redirect("/organization/orders?" + urlencode({"payment": "failed", "reason": "unknown_payment"}), 303)
    try:
        outcome = org_cash.settle(get_db(), order_id=int(raw))
    except VandaPayPending:
        outcome = "pending"
    except GatewayError:
        outcome = "verify_unavailable"
    ok = outcome in ("ok", "already_paid")
    params = {"payment": "success" if ok else ("pending" if outcome in ("pending", "verify_unavailable") else "failed")}
    if not ok:
        params["reason"] = outcome
    return redirect("/organization/orders?" + urlencode(params), 303)


@bp.route("/payments/<provider>/callback", methods=["GET", "POST"])
def payment_callback(provider: str):
    """The bank returns the customer's browser here (no auth header on this hop)."""
    settings = get_settings()
    from flask import current_app
    known = {settings.payment_provider, *_extra_providers(current_app)}
    if provider not in known or provider == "mock":
        return redirect("/checkout?" + urlencode({"payment": "failed", "reason": "unknown_gateway"}), 303)
    callback = {**request.args.to_dict(), **request.form.to_dict()}
    outcome = checkout_service.complete_redirect_payment(
        get_db(), provider_name=provider, callback=callback,
        exponent=settings.currency_exponent, ip_address=client_ip(),
    )
    if outcome.get("ok") and outcome.get("order_number"):
        return redirect(f"/orders/{outcome['order_number']}?" + urlencode({"payment": "success"}), 303)
    params = {"payment": "failed", "reason": outcome.get("reason", "payment_failed")}
    if outcome.get("reference"):
        params["ref"] = outcome["reference"]
    return redirect("/checkout?" + urlencode(params), 303)


@bp.get("/orders")
@require_auth("customer")
def list_orders():
    def _int(name: str, default: int) -> int:
        raw = request.args.get(name)
        if not raw:
            return default
        try:
            return int(raw)
        except ValueError as exc:
            raise ValidationError(f"پارامتر {name} باید عدد باشد") from exc

    return jsonify(
        order_service.list_orders(
            get_db(),
            user_id=current_user()["id"],
            page=_int("page", 1),
            page_size=_int("page_size", 10),
            exponent=get_settings().currency_exponent,
            shopping_mode=request.args.get("shopping_mode"),
        )
    )


@bp.get("/orders/<order_number>")
@require_auth("customer")
def get_order(order_number: str):
    db   = get_db()
    user = current_user()
    exponent = get_settings().currency_exponent
    with db.read_transaction() as conn:
        row = conn.execute(
            "SELECT id FROM orders WHERE order_number = ? AND user_id = ?",
            (order_number, user["id"]),
        ).fetchone()
        from app.core.errors import NotFoundError
        if row is None:
            raise NotFoundError("سفارش یافت نشد", code="order_not_found")
        order_id = int(row["id"])
        order = order_service.read_order(conn, order_id=order_id, user_id=user["id"], exponent=exponent)
        # Phase 3: include fulfillment info
        fulfillment_orders = fulfillment_service.list_fulfillment_orders_for_order(
            conn, order_id=order_id
        )
        from app.services import order_cancellation_service
        cancellation = order_cancellation_service.status_for(conn, order_id=order_id)
    return jsonify({"order": order, "fulfillment_orders": fulfillment_orders, "cancellation": cancellation})


@bp.post("/orders/<order_number>/cancel")
@require_auth("customer")
def cancel_order(order_number: str):
    """Customer cancels their own order before shipment. Atomic; repeating it returns the first result (200)."""
    from app.services import order_cancellation_service
    body = request.get_json(silent=True) or {}
    if not isinstance(body, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    user = current_user()
    with get_db().write_transaction() as conn:
        created, view = order_cancellation_service.cancel(
            conn, user_id=user["id"], order_number=order_number, reason=body.get("reason"), ip_address=client_ip())
        order = order_service.read_order(conn, order_id=view["order_id"], user_id=user["id"],
                                         exponent=get_settings().currency_exponent)
    return jsonify({"order": order, "cancellation": view, "already_cancelled": not created}), (201 if created else 200)


@bp.get("/admin/order-refunds")
@require_auth("admin")
def admin_order_refunds():
    """Refunds owed for customer-cancelled orders (finance queue). ?status=pending_finance|paid"""
    from app.services import order_cancellation_service
    with get_db().read_transaction() as conn:
        return jsonify({"items": order_cancellation_service.list_refunds(conn, status=request.args.get("status") or None)})


@bp.post("/admin/order-refunds/<int:refund_id>/mark-paid")
@require_auth("admin")
def admin_order_refund_paid(refund_id: int):
    """Finance records the bank/gateway reference after paying the refund outside the system."""
    from app.services import order_cancellation_service
    body = request.get_json(silent=True) or {}
    with get_db().write_transaction() as conn:
        return jsonify({"refund": order_cancellation_service.mark_refund_paid(
            conn, refund_id=refund_id, actor_user_id=current_user()["id"],
            bank_reference=body.get("bank_reference") if isinstance(body, dict) else None, ip_address=client_ip())})


@bp.get("/checkout/welfare")
@require_auth()
def welfare_for_cart():
    """How much of the current cart the buyer's welfare wallet can pay (0 when none)."""
    from app.services import cart_service, welfare_wallet_service
    user = current_user()
    mode = shopping_mode.from_request()
    with get_db().read_transaction() as conn:
        cart = cart_service.read_cart(conn, user["id"], get_settings().currency_exponent, mode)
        lines = [{"product_id": i["product_id"], "line_total_minor": i["line_total_minor"]} for i in cart["items"]]
        # Welfare is employer money: only the «پرسنل سازمان» cart may use it.
        usable = lines and cart["mode_access"]["allowed"] and shopping_mode.employer_funding_allowed(mode)
        membership, allowed = welfare_wallet_service.best_membership(conn, user["id"], lines) if usable else (None, 0)
        return jsonify({"available": allowed > 0, "allowed_minor": allowed,
                        "remaining_minor": welfare_wallet_service.member_summary(conn, user["id"])["remaining_minor"]})

"""Personal money wallet «کیف پول ۶۰آنلاین» (owner decision D-2026-12-08-2, migration 0095).

The wallet is the customer's OWN money. It is deliberately separate from organization credit
(credit_service) and the employer-funded welfare wallet (welfare_wallet_service): a checkout that uses the personal
wallet uses neither of those, and the wallet is only offered in the «شخصی» shopping mode.

Ledger design (reuses ledger_service — no parallel money system):

* ``wallet_entries`` is the per-customer sub-ledger (append-only, DB triggers forbid UPDATE/DELETE). The balance
  is derived: sum(credit) - sum(debit). It is never stored.
* Every movement that changes what 60Online owes the customer posts a balanced double-entry transaction on
  account 2070 «کیف پول مشتریان» in the general ledger:
    - top-up verified by the gateway:  debit 1010 PSP clearing      / credit 2070
    - order paid (partly) by wallet:   debit 2070 inside the sale transaction (checkout_service)
    - cancellation of such an order:   credit 2070 inside the cancellation reversal (order_cancellation_service)
    - finance refunds a card share to the wallet: debit 2060 refunds payable / credit 2070
    - a return refund paid to wallet:  debit 4010 sales revenue    / credit 2070
    - withdrawal request (hold):       debit 2070 / credit 2071 withdrawal payable
    - withdrawal paid by finance:      debit 2071 / credit 1010
    - withdrawal rejected:             debit 2071 / credit 2070
* A checkout hold (``order_payment``) is written to the sub-ledger in phase one so the same balance cannot be spent
  twice; the GL debit of 2070 is part of the sale posted in phase two. If the attempt fails, an
  ``order_payment_reversal`` gives it back (sub-ledger only — no GL was posted). ``reconcile`` checks this.

Every write runs inside the caller's write transaction (BEGIN IMMEDIATE on SQLite, advisory lock on PostgreSQL), so
the balance read and the debit are serialised: a balance can never go negative and two concurrent spends of the
same money produce exactly one success.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import secrets
import sqlite3
from datetime import datetime, timezone

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import audit_service, ledger_service

log = logging.getLogger("60online.wallet")

ACCOUNT_WALLET = "2070"
ACCOUNT_WITHDRAWAL_PAYABLE = "2071"
ACCOUNT_REFUNDS_PAYABLE = "2060"

CREDIT_TYPES = {"topup", "order_payment_reversal", "refund_cancellation", "refund_finance", "refund_return",
                "withdrawal_reversal"}
DEBIT_TYPES = {"order_payment", "withdrawal_hold"}

ENTRY_FA = {
    "topup": "افزایش موجودی از درگاه بانکی",
    "order_payment": "پرداخت سفارش از کیف پول",
    "order_payment_reversal": "بازگشت مبلغ پرداخت ناموفق",
    "refund_cancellation": "بازگشت وجه سفارش لغوشده",
    "refund_finance": "بازگشت وجه به کیف پول (واحد مالی)",
    "refund_return": "بازگشت وجه مرجوعی",
    "withdrawal_hold": "درخواست واریز به حساب بانکی",
    "withdrawal_reversal": "برگشت درخواست واریز ردشده",
}

# Gateways get a separate invoice-number range for top-ups so a top-up callback can never be read as the
# callback of a checkout payment intent (payment_intents.id is the checkout invoice id).
TOPUP_INVOICE_OFFSET = 7_000_000_000


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name, "").strip()
    try:
        return int(raw) if raw else default
    except ValueError:
        return default


def topup_limits() -> tuple[int, int]:
    """(min, max) top-up in IRR minor units. Defaults are placeholders until the owner sets them (env)."""
    return (_env_int("WALLET_TOPUP_MIN_MINOR", 100_000),        # 10,000 Toman
            _env_int("WALLET_TOPUP_MAX_MINOR", 500_000_000))    # 50,000,000 Toman


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ")


def _int_amount(value, field: str = "amount_minor") -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValidationError("مبلغ باید عدد صحیح ریالی باشد", details={field: "عدد صحیح"})
    if value <= 0:
        raise ValidationError("مبلغ باید بیشتر از صفر باشد", details={field: "مثبت"})
    return value


# ───────────────────────────────────────────────────────────── sub-ledger core
def balance(conn: sqlite3.Connection, user_id: int) -> int:
    row = conn.execute(
        "SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_minor ELSE -amount_minor END),0) AS b "
        "FROM wallet_entries WHERE user_id = ?", (user_id,)).fetchone()
    return int(row["b"])


def _existing(conn, key: str):
    return conn.execute("SELECT * FROM wallet_entries WHERE idempotency_key = ?", (key,)).fetchone()


def post_entry(conn: sqlite3.Connection, *, user_id: int, entry_type: str, amount_minor: int, idempotency_key: str,
               gl_entries: list[ledger_service.Entry] | None = None, gl_reference: str | None = None,
               gl_description: str = "", currency: str = "IRR", note: str | None = None,
               actor_user_id: int | None = None, **links) -> tuple[bool, dict]:
    """Append one wallet movement (+ its balanced GL transaction). Idempotent on ``idempotency_key``.

    Returns (created, entry). A replay with the same key returns the first entry; a replay that differs in user,
    type or amount is refused. A debit larger than the balance is refused (never negative).
    """
    amount_minor = _int_amount(amount_minor)
    if entry_type in CREDIT_TYPES:
        direction = "credit"
    elif entry_type in DEBIT_TYPES:
        direction = "debit"
    else:
        raise ValidationError(f"نوع تراکنش کیف پول نامعتبر است: {entry_type}")
    prior = _existing(conn, idempotency_key)
    if prior is not None:
        if (int(prior["user_id"]) != user_id or prior["entry_type"] != entry_type
                or int(prior["amount_minor"]) != amount_minor):
            raise ConflictError("این کلید یکتایی قبلاً برای تراکنش دیگری به کار رفته است",
                                code="idempotency_key_reuse")
        return False, entry_view(prior)
    if direction == "debit":
        available = balance(conn, user_id)
        if amount_minor > available:
            raise ConflictError("موجودی کیف پول کافی نیست", code="wallet_insufficient_balance",
                                details={"balance_minor": available, "requested_minor": amount_minor})
    if gl_entries:
        ledger_service.post_transaction(conn, reference=gl_reference, description=gl_description,
                                        entries=gl_entries, currency=currency)
    cur = conn.execute(
        """INSERT INTO wallet_entries (user_id, entry_type, direction, amount_minor, currency, idempotency_key,
               topup_id, payment_intent_id, order_id, withdrawal_id, ledger_reference, note, created_by_user_id)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)""",
        (user_id, entry_type, direction, amount_minor, currency, idempotency_key, links.get("topup_id"),
         links.get("payment_intent_id"), links.get("order_id"), links.get("withdrawal_id"),
         gl_reference if gl_entries else None, note, actor_user_id))
    row = conn.execute("SELECT * FROM wallet_entries WHERE id = ?", (cur.lastrowid,)).fetchone()
    audit_service.record(conn, action=f"wallet.{entry_type}", entity_type="wallet_entry", entity_id=int(row["id"]),
                         actor_user_id=actor_user_id if actor_user_id is not None else user_id,
                         metadata={"user_id": user_id, "amount_minor": amount_minor, "direction": direction,
                                   "ledger_reference": row["ledger_reference"], **{k: v for k, v in links.items() if v}})
    return True, entry_view(row)


def entry_view(row) -> dict:
    sign = 1 if row["direction"] == "credit" else -1
    order_number = None
    return {
        "id": int(row["id"]), "entry_type": row["entry_type"], "title_fa": ENTRY_FA.get(row["entry_type"], row["entry_type"]),
        "direction": row["direction"], "amount_minor": int(row["amount_minor"]),
        "signed_amount_minor": sign * int(row["amount_minor"]), "currency": row["currency"],
        "order_id": row["order_id"], "order_number": order_number, "topup_id": row["topup_id"],
        "withdrawal_id": row["withdrawal_id"], "note": row["note"], "created_at": row["created_at"],
    }


def summary(conn: sqlite3.Connection, user_id: int) -> dict:
    mn, mx = topup_limits()
    pending = conn.execute(
        "SELECT COALESCE(SUM(amount_minor),0) AS n FROM wallet_withdrawal_requests "
        "WHERE user_id = ? AND status = 'pending_finance'", (user_id,)).fetchone()
    return {"balance_minor": balance(conn, user_id), "currency": "IRR",
            "pending_withdrawal_minor": int(pending["n"]),
            "topup_min_minor": mn, "topup_max_minor": mx}


def transactions(conn: sqlite3.Connection, user_id: int, *, page: int = 1, page_size: int = 20) -> dict:
    page = max(1, int(page))
    page_size = min(50, max(1, int(page_size)))
    total = int(conn.execute("SELECT COUNT(*) AS n FROM wallet_entries WHERE user_id = ?", (user_id,)).fetchone()["n"])
    rows = conn.execute(
        """SELECT e.*, o.order_number AS order_number_join FROM wallet_entries e
           LEFT JOIN orders o ON o.id = COALESCE(e.order_id,
               (SELECT o2.id FROM orders o2 WHERE e.payment_intent_id IS NOT NULL
                AND o2.payment_intent_id = e.payment_intent_id))
           WHERE e.user_id = ? ORDER BY e.id DESC LIMIT ? OFFSET ?""",
        (user_id, page_size, (page - 1) * page_size)).fetchall()
    items = []
    for r in rows:
        v = entry_view(r)
        v["order_number"] = r["order_number_join"]
        items.append(v)
    return {"items": items, "page": page, "page_size": page_size, "total": total}


def reconcile(conn: sqlite3.Connection) -> dict:
    """GL 2070 must equal the sum of all wallet balances plus the checkout holds not yet settled into a sale."""
    gl = ledger_service.account_balance_minor(conn, ACCOUNT_WALLET) if conn.execute(
        "SELECT 1 FROM ledger_accounts WHERE code = ?", (ACCOUNT_WALLET,)).fetchone() else 0
    sub = int(conn.execute(
        "SELECT COALESCE(SUM(CASE WHEN direction='credit' THEN amount_minor ELSE -amount_minor END),0) AS b "
        "FROM wallet_entries").fetchone()["b"])
    # Holds of attempts still in flight (no sale posted yet, no reversal yet).
    open_holds = int(conn.execute(
        """SELECT COALESCE(SUM(e.amount_minor),0) AS n FROM wallet_entries e
           WHERE e.entry_type = 'order_payment' AND e.order_id IS NULL
             AND NOT EXISTS (SELECT 1 FROM wallet_entries r WHERE r.entry_type = 'order_payment_reversal'
                             AND r.payment_intent_id = e.payment_intent_id)
             AND NOT EXISTS (SELECT 1 FROM orders o WHERE o.payment_intent_id = e.payment_intent_id)"""
    ).fetchone()["n"])
    return {"gl_2070_minor": gl, "subledger_minor": sub, "open_checkout_holds_minor": open_holds,
            "balanced": gl == sub + open_holds}


# ─────────────────────────────────────────────────────────────── checkout hooks
def hold_for_intent(conn, *, user_id: int, intent_id: int, amount_minor: int) -> None:
    """Phase one of checkout: take the wallet share now (serialised), so it cannot be spent twice."""
    post_entry(conn, user_id=user_id, entry_type="order_payment", amount_minor=amount_minor,
               idempotency_key=f"intent:{intent_id}:wallet", payment_intent_id=intent_id)


def release_for_intent(conn, *, intent_id: int) -> int:
    """A failed / abandoned attempt gives its wallet hold back. Idempotent; returns the amount released."""
    hold = _existing(conn, f"intent:{intent_id}:wallet")
    if hold is None:
        return 0
    created, _ = post_entry(conn, user_id=int(hold["user_id"]), entry_type="order_payment_reversal",
                            amount_minor=int(hold["amount_minor"]),
                            idempotency_key=f"intent:{intent_id}:wallet:release", payment_intent_id=intent_id,
                            note="پرداخت ناموفق یا رهاشده")
    return int(hold["amount_minor"]) if created else 0


def held_for_intent(conn, intent_id: int) -> int:
    hold = _existing(conn, f"intent:{intent_id}:wallet")
    return int(hold["amount_minor"]) if hold is not None else 0


def restore_for_cancellation(conn, *, user_id: int, order_id: int, order_number: str, amount_minor: int,
                             ledger_reference: str | None) -> int:
    """The wallet share of a cancelled order goes back to the wallet. GL is part of the cancellation reversal."""
    post_entry(conn, user_id=user_id, entry_type="refund_cancellation", amount_minor=amount_minor,
               idempotency_key=f"order-cancel:{order_id}:wallet", order_id=order_id,
               note=f"لغو سفارش {order_number}" + (f" (سند {ledger_reference})" if ledger_reference else ""))
    return amount_minor


# ──────────────────────────────────────────────────────── refunds to the wallet
def refund_order_refund_to_wallet(conn, *, refund_id: int, actor_user_id: int, ip_address: str | None = None) -> dict:
    """Finance pays a cancelled order's card share (order_refunds, pending_finance) into the customer's wallet
    instead of a bank transfer. Same compare-and-set as mark_refund_paid; GL debit 2060 / credit 2070."""
    r = conn.execute("SELECT r.*, o.order_number, o.user_id FROM order_refunds r JOIN orders o ON o.id = r.order_id "
                     "WHERE r.id = ?", (refund_id,)).fetchone()
    if r is None:
        raise NotFoundError("بازپرداخت یافت نشد", code="refund_not_found")
    wallet_ref = f"wallet:refund:{refund_id}"
    if r["status"] == "paid":
        if r["bank_reference"] == wallet_ref:
            return dict(r)
        raise ConflictError("این بازپرداخت قبلاً از راه دیگری پرداخت شده است", code="refund_already_paid")
    if (r["payment_provider"] or "") in _external_funding_providers():
        raise ConflictError("این سفارش با ونداپی پرداخت شده؛ بازپرداخت باید از طریق خود ونداپی انجام شود.",
                            code="gateway_refund_required")
    changed = conn.execute(
        """UPDATE order_refunds SET status = 'paid', bank_reference = ?, paid_by_user_id = ?,
                  paid_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
                  version = version + 1
           WHERE id = ? AND status = 'pending_finance' AND version = ?""",
        (wallet_ref, actor_user_id, refund_id, r["version"]))
    if changed.rowcount != 1:
        raise ConflictError("بازپرداخت همزمان تغییر کرد؛ دوباره تلاش کنید", code="stale_version")
    amount = int(r["amount_minor"])
    post_entry(conn, user_id=int(r["user_id"]), entry_type="refund_finance", amount_minor=amount,
               idempotency_key=f"order-refund:{refund_id}:wallet", order_id=int(r["order_id"]),
               gl_entries=[ledger_service.Entry(ACCOUNT_REFUNDS_PAYABLE, "debit", amount),
                           ledger_service.Entry(ACCOUNT_WALLET, "credit", amount)],
               gl_reference=f"refund-wallet:{refund_id}",
               gl_description=f"بازپرداخت سفارش لغوشده {r['order_number']} به کیف پول مشتری",
               currency=r["currency"], note=f"سفارش {r['order_number']}", actor_user_id=actor_user_id)
    audit_service.record(conn, action="order_refund.paid_to_wallet", entity_type="order_refund", entity_id=refund_id,
                         actor_user_id=actor_user_id,
                         metadata={"order_number": r["order_number"], "amount_minor": amount}, ip_address=ip_address)
    return dict(conn.execute("SELECT r.*, o.order_number FROM order_refunds r JOIN orders o ON o.id = r.order_id "
                             "WHERE r.id = ?", (refund_id,)).fetchone())


def refund_return_to_wallet(conn, *, return_id: int, user_id: int, order_id: int, order_number: str,
                            amount_minor: int, actor_user_id: int, currency: str = "IRR") -> None:
    post_entry(conn, user_id=user_id, entry_type="refund_return", amount_minor=amount_minor,
               idempotency_key=f"return:{return_id}:wallet", order_id=order_id,
               gl_entries=[ledger_service.Entry(ledger_service.ACCOUNT_SALES_REVENUE, "debit", amount_minor),
                           ledger_service.Entry(ACCOUNT_WALLET, "credit", amount_minor)],
               gl_reference=f"return-wallet:{return_id}",
               gl_description=f"بازپرداخت مرجوعی سفارش {order_number} به کیف پول مشتری",
               currency=currency, note=f"مرجوعی سفارش {order_number}", actor_user_id=actor_user_id)


def _external_funding_providers() -> frozenset:
    from app.services.checkout_service import EXTERNAL_FUNDING_PROVIDERS
    return EXTERNAL_FUNDING_PROVIDERS


# ───────────────────────────────────────────────────────────────────── top-up
def _hash(payload: dict) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()


def topup_view(row) -> dict:
    return {"id": int(row["id"]), "reference": row["reference"], "amount_minor": int(row["amount_minor"]),
            "currency": row["currency"], "status": row["status"], "provider": row["provider"],
            "failure_reason": row["failure_reason"], "created_at": row["created_at"], "paid_at": row["paid_at"]}


def start_topup(db, *, user_id: int, user_email: str, amount_minor, idempotency_key: str, provider_name: str,
                callback_url: str | None, ip_address: str | None = None) -> tuple[int, dict]:
    """Open a top-up. Returns (http_status, body). The wallet is credited ONLY after the gateway verified it."""
    from app.adapters.payment.base import GatewayError, PaymentRequest, RedirectPaymentProvider
    from app.adapters.payment.registry import get_payment_provider
    from app.services import checkout_service

    key = (idempotency_key or "").strip()
    if not key:
        raise ValidationError("هدر Idempotency-Key الزامی است", code="idempotency_key_required")
    if len(key) > 200:
        raise ValidationError("Idempotency-Key بیش از حد طولانی است")
    amount = _int_amount(amount_minor)
    mn, mx = topup_limits()
    if not mn <= amount <= mx:
        raise ValidationError("مبلغ افزایش موجودی خارج از بازهٔ مجاز است", code="wallet_topup_out_of_range",
                              details={"min_minor": mn, "max_minor": mx})
    if provider_name in _external_funding_providers():
        raise ValidationError("افزایش موجودی فقط با کارت بانکی (درگاه شتاب) ممکن است", code="payment_provider_unavailable")
    req_hash = _hash({"amount_minor": amount})

    with db.write_transaction() as conn:
        prior = conn.execute("SELECT * FROM wallet_topups WHERE user_id = ? AND idempotency_key = ?",
                             (user_id, key)).fetchone()
        if prior is not None:
            if prior["request_hash"] != req_hash:
                raise ConflictError("این Idempotency-Key قبلاً با مبلغ دیگری استفاده شده است", code="idempotency_key_reuse")
            body = {"topup": topup_view(prior)}
            if prior["status"] == "redirected" and prior["redirect_json"]:
                body["payment_redirect"] = json.loads(prior["redirect_json"])
                return 202, body
            if prior["status"] == "pending":
                raise ConflictError("افزایش موجودی قبلی با همین کلید هنوز در جریان است", code="topup_in_progress")
            return (201 if prior["status"] == "paid" else 200), body

    if provider_name == "mock" and not checkout_service._mock_payments_allowed():
        raise ConflictError("درگاه پرداخت آنلاین هنوز متصل نیست؛ افزایش موجودی ممکن نیست و پولی کسر نشد.",
                            code="payment_gateway_unavailable")
    provider = get_payment_provider(provider_name)
    is_redirect = isinstance(provider, RedirectPaymentProvider)
    if is_redirect and not callback_url:
        raise ConflictError("نشانی بازگشت از درگاه تنظیم نشده است", code="payment_gateway_unavailable")

    with db.write_transaction() as conn:
        cur = conn.execute(
            "INSERT INTO wallet_topups (reference, user_id, amount_minor, currency, status, provider, idempotency_key, "
            "request_hash) VALUES (?,?,?, 'IRR', 'pending', ?,?,?)",
            (f"WT-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{secrets.token_hex(5).upper()}", user_id, amount,
             provider.name, key, req_hash))
        topup_id = int(cur.lastrowid)
        audit_service.record(conn, action="wallet.topup_started", entity_type="wallet_topup", entity_id=topup_id,
                             actor_user_id=user_id, metadata={"amount_minor": amount, "provider": provider.name},
                             ip_address=ip_address)
        ref = conn.execute("SELECT reference FROM wallet_topups WHERE id = ?", (topup_id,)).fetchone()["reference"]

    request = PaymentRequest(amount_minor=amount, currency="IRR", order_reference=f"wallet-topup:{ref}",
                             idempotency_key=f"{user_id}:wallet:{key}", customer_email=user_email,
                             metadata={"wallet_topup_id": topup_id})
    if is_redirect:
        try:
            instruction = provider.initiate(request, invoice_id=TOPUP_INVOICE_OFFSET + topup_id,
                                            callback_url=callback_url)
        except GatewayError as exc:
            log.warning("wallet top-up initiate failed for %s: %s", topup_id, exc)
            with db.write_transaction() as conn:
                conn.execute("UPDATE wallet_topups SET status='failed', failure_reason=?, updated_at=? WHERE id=?",
                             ("gateway_unavailable", _now(), topup_id))
            raise ConflictError("درگاه پرداخت در دسترس نیست؛ پولی کسر نشد. لطفاً دوباره تلاش کنید.",
                                code="payment_gateway_unavailable")
        redirect = instruction.to_dict()
        with db.write_transaction() as conn:
            conn.execute("UPDATE wallet_topups SET status='redirected', provider=?, provider_ref=?, redirect_json=?, "
                         "updated_at=? WHERE id=? AND status='pending'",
                         (instruction.provider, instruction.provider_ref, json.dumps(redirect, ensure_ascii=False),
                          _now(), topup_id))
            row = conn.execute("SELECT * FROM wallet_topups WHERE id = ?", (topup_id,)).fetchone()
        return 202, {"topup": topup_view(row), "payment_redirect": redirect}

    # Synchronous provider (the mock, only in the automated test harness): its result IS the verified answer.
    result = provider.charge(request)
    with db.write_transaction() as conn:
        if not result.succeeded or int(result.amount_minor) != amount:
            conn.execute("UPDATE wallet_topups SET status='failed', failure_reason=?, gateway_receipt=?, updated_at=? "
                         "WHERE id=?", ((result.failure_reason or "declined")[:300], None, _now(), topup_id))
            row = conn.execute("SELECT * FROM wallet_topups WHERE id = ?", (topup_id,)).fetchone()
            return 402, {"topup": topup_view(row), "error": {"code": "payment_failed", "message": "پرداخت ناموفق بود"}}
        _settle_topup(conn, topup_id=topup_id, receipt=result.provider_ref, provider=result.provider)
        row = conn.execute("SELECT * FROM wallet_topups WHERE id = ?", (topup_id,)).fetchone()
    return 201, {"topup": topup_view(row)}


def _settle_topup(conn, *, topup_id: int, receipt: str, provider: str) -> None:
    row = conn.execute("SELECT * FROM wallet_topups WHERE id = ?", (topup_id,)).fetchone()
    changed = conn.execute(
        "UPDATE wallet_topups SET status='paid', gateway_receipt=?, paid_at=?, updated_at=? "
        "WHERE id=? AND status IN ('pending','redirected')", (receipt, _now(), _now(), topup_id))
    if changed.rowcount != 1:
        raise ConflictError("وضعیت افزایش موجودی همزمان تغییر کرد", code="topup_state_changed")
    amount = int(row["amount_minor"])
    post_entry(conn, user_id=int(row["user_id"]), entry_type="topup", amount_minor=amount,
               idempotency_key=f"topup:{topup_id}", topup_id=topup_id,
               gl_entries=[ledger_service.Entry(ledger_service.ACCOUNT_PSP_CLEARING, "debit", amount),
                           ledger_service.Entry(ACCOUNT_WALLET, "credit", amount)],
               gl_reference=f"wallet-topup:{row['reference']}",
               gl_description=f"افزایش موجودی کیف پول {row['reference']} ({provider})",
               currency=row["currency"], note=f"کد پیگیری درگاه: {receipt}")


def _receipt_used(conn, provider: str, receipt: str | None) -> bool:
    if not receipt:
        return False
    return bool(conn.execute("SELECT 1 FROM wallet_topups WHERE provider=? AND gateway_receipt=? LIMIT 1",
                             (provider, receipt)).fetchone()
                or conn.execute("SELECT 1 FROM payments WHERE provider=? AND provider_ref=? LIMIT 1",
                                (provider, receipt)).fetchone())


def complete_topup_callback(db, *, provider_name: str, callback: dict, ip_address: str | None = None) -> dict:
    """The bank returns the browser after a top-up. Nothing in the callback is trusted: the gateway re-verifies
    the exact amount server-to-server; a forged / mismatched / failed callback never credits the wallet."""
    from app.adapters.payment.base import GatewayError, RedirectPaymentProvider
    from app.adapters.payment.registry import get_payment_provider

    try:
        provider = get_payment_provider(provider_name)
    except KeyError:
        return {"ok": False, "reason": "unknown_gateway"}
    if not isinstance(provider, RedirectPaymentProvider):
        return {"ok": False, "reason": "unsupported_provider"}
    callback = {k: v for k, v in callback.items() if not str(k).startswith("_")}
    receipt = provider.callback_reference(callback)

    def guarded_reverse() -> bool:
        with db.read_transaction() as c:
            if _receipt_used(c, provider.name, receipt):
                return False
        return provider.reverse(callback)

    invoice = provider.invoice_id_of(callback)
    row = None
    if invoice and invoice > TOPUP_INVOICE_OFFSET:
        with db.read_transaction() as conn:
            row = conn.execute("SELECT * FROM wallet_topups WHERE id = ?", (invoice - TOPUP_INVOICE_OFFSET,)).fetchone()
    if row is None or row["provider"] != provider.name:
        log.warning("wallet top-up callback for unknown invoice %r (provider %s)", invoice, provider.name)
        guarded_reverse()
        return {"ok": False, "reason": "unknown_payment"}
    topup_id, reference = int(row["id"]), row["reference"]
    if provider.reference_bound_to_session and receipt != (row["provider_ref"] or None):
        return {"ok": False, "reason": "payment_mismatch", "reference": reference}
    callback = {**callback, "_provider_ref": row["provider_ref"]}
    if row["status"] == "paid":
        return {"ok": True, "reference": reference, "already": True}
    with db.read_transaction() as conn:
        reused = _receipt_used(conn, provider.name, receipt)
    if reused:
        with db.write_transaction() as conn:
            audit_service.record(conn, action="wallet.topup_receipt_reuse_refused", entity_type="wallet_topup",
                                 entity_id=topup_id, metadata={"provider": provider.name}, ip_address=ip_address)
        return {"ok": False, "reason": "payment_reused", "reference": reference}
    if row["status"] != "redirected":
        guarded_reverse()
        return {"ok": False, "reason": "payment_expired", "reference": reference}
    try:
        result = provider.verify(callback, expected_amount_minor=int(row["amount_minor"]), currency=row["currency"])
    except GatewayError as exc:
        log.error("wallet top-up verify unreachable for %s: %s", topup_id, exc)
        return {"ok": False, "reason": "verify_unavailable", "reference": reference}
    if not result.succeeded or int(result.amount_minor) != int(row["amount_minor"]):
        guarded_reverse()
        with db.write_transaction() as conn:
            conn.execute("UPDATE wallet_topups SET status='failed', failure_reason=?, updated_at=? "
                         "WHERE id=? AND status='redirected'", ((result.failure_reason or "failed")[:300], _now(), topup_id))
            audit_service.record(conn, action="wallet.topup_failed", entity_type="wallet_topup", entity_id=topup_id,
                                 actor_user_id=int(row["user_id"]), metadata={"reason": (result.failure_reason or "")[:300]},
                                 ip_address=ip_address)
        return {"ok": False, "reason": "payment_failed", "reference": reference}
    try:
        with db.write_transaction() as conn:
            _settle_topup(conn, topup_id=topup_id, receipt=result.provider_ref or receipt or "", provider=provider.name)
    except Exception:
        with db.read_transaction() as conn:
            now_paid = conn.execute("SELECT status FROM wallet_topups WHERE id=?", (topup_id,)).fetchone()["status"] == "paid"
        if now_paid:  # a concurrent callback settled it
            return {"ok": True, "reference": reference, "already": True}
        log.exception("wallet top-up settle failed after verified payment, %s", topup_id)
        provider.reverse(callback)
        return {"ok": False, "reason": "topup_failed", "reference": reference}
    return {"ok": True, "reference": reference}


def list_topups(conn, user_id: int, limit: int = 20) -> list[dict]:
    return [topup_view(r) for r in conn.execute(
        "SELECT * FROM wallet_topups WHERE user_id = ? ORDER BY id DESC LIMIT ?", (user_id, limit))]


# ─────────────────────────────────────────────────────── bank cards and Sheba
SHEBA_RE = re.compile(r"^IR\d{24}$")
_FA_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
MAX_BANK_ACCOUNTS = 10


def normalize_sheba(raw) -> str:
    if not isinstance(raw, str):
        raise ValidationError("شماره شبا نامعتبر است", details={"sheba": "متن"})
    s = re.sub(r"[\s\-]", "", raw.translate(_FA_DIGITS)).upper()
    if s.isdigit() and len(s) == 24:
        s = "IR" + s
    return s


def sheba_is_valid(sheba: str) -> bool:
    """IR + 24 digits and ISO 13616 mod-97 == 1."""
    if not SHEBA_RE.match(sheba):
        return False
    rearranged = sheba[4:] + sheba[:4]
    numeric = "".join(str(int(ch, 36)) for ch in rearranged)  # I=18, R=27
    return int(numeric) % 97 == 1


def mask_sheba(sheba: str | None) -> str | None:
    if not sheba:
        return None
    return f"IR•• •••• •••• •••• •••• {sheba[-4:]}"


def bank_account_view(row, *, full: bool = False) -> dict:
    d = {"id": int(row["id"]), "bank_name": row["bank_name"], "holder_name": row["holder_name"],
         "card_last4": row["card_last4"], "card_masked": f"•••• {row['card_last4']}" if row["card_last4"] else None,
         "sheba_masked": mask_sheba(row["sheba"]), "sheba_last4": row["sheba"][-4:] if row["sheba"] else None,
         "has_sheba": bool(row["sheba"]), "is_default_refund": bool(row["is_default_refund"]),
         "status": row["status"], "bank_verified": False, "created_at": row["created_at"]}
    if full:
        d["sheba"] = row["sheba"]
    return d


def _clean_text(value, field: str, label: str, max_len: int = 80) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValidationError(f"{label} لازم است", details={field: "لازم"})
    v = " ".join(value.split())
    if len(v) > max_len:
        raise ValidationError(f"{label} حداکثر {max_len} نویسه است", details={field: "طولانی"})
    return v


def list_bank_accounts(conn, user_id: int) -> list[dict]:
    return [bank_account_view(r) for r in conn.execute(
        "SELECT * FROM user_bank_accounts WHERE user_id = ? AND status = 'active' ORDER BY is_default_refund DESC, id",
        (user_id,))]


def create_bank_account(conn, *, user_id: int, data) -> dict:
    if not isinstance(data, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    errors: dict = {}
    bank = holder = None
    try:
        bank = _clean_text(data.get("bank_name"), "bank_name", "نام بانک", 60)
    except ValidationError as e:
        errors.update(e.details or {})
    try:
        holder = _clean_text(data.get("holder_name"), "holder_name", "نام صاحب حساب", 80)
    except ValidationError as e:
        errors.update(e.details or {})
    last4 = data.get("card_last4")
    if last4 not in (None, ""):
        digits = re.sub(r"[\s\-]", "", str(last4).translate(_FA_DIGITS))
        if not digits.isdigit():
            errors["card_last4"] = "فقط رقم"
        elif len(digits) != 4:
            # A full card number is never accepted or stored, even to cut it down here.
            errors["card_last4"] = "فقط ۴ رقم آخر کارت را وارد کنید؛ شمارهٔ کامل کارت ذخیره نمی‌شود"
        last4 = digits if "card_last4" not in errors else None
    else:
        last4 = None
    sheba = data.get("sheba")
    if sheba not in (None, ""):
        sheba = normalize_sheba(sheba)
        if not sheba_is_valid(sheba):
            errors["sheba"] = "شماره شبا نامعتبر است (IR و ۲۴ رقم با رقم کنترل درست)"
            sheba = None
    else:
        sheba = None
    if not last4 and not sheba and "card_last4" not in errors and "sheba" not in errors:
        errors["sheba"] = "حداقل شماره شبا یا ۴ رقم آخر کارت لازم است"
    if errors:
        raise ValidationError("اطلاعات حساب بانکی کامل یا درست نیست", code="bank_account_invalid", details=errors)
    count = int(conn.execute("SELECT COUNT(*) AS n FROM user_bank_accounts WHERE user_id=? AND status='active'",
                             (user_id,)).fetchone()["n"])
    if count >= MAX_BANK_ACCOUNTS:
        raise ConflictError(f"حداکثر {MAX_BANK_ACCOUNTS} حساب بانکی می‌توانید ثبت کنید", code="bank_account_limit")
    if sheba and conn.execute("SELECT 1 FROM user_bank_accounts WHERE user_id=? AND sheba=? AND status='active'",
                              (user_id, sheba)).fetchone():
        raise ConflictError("این شماره شبا قبلاً ثبت شده است", code="bank_account_duplicate")
    make_default = 1 if (count == 0 or data.get("is_default_refund") is True) else 0
    if make_default:
        conn.execute("UPDATE user_bank_accounts SET is_default_refund=0, updated_at=? WHERE user_id=? AND status='active'",
                     (_now(), user_id))
    cur = conn.execute("INSERT INTO user_bank_accounts (user_id, bank_name, holder_name, card_last4, sheba, "
                       "is_default_refund) VALUES (?,?,?,?,?,?)", (user_id, bank, holder, last4, sheba, make_default))
    audit_service.record(conn, action="bank_account.created", entity_type="user_bank_account", entity_id=int(cur.lastrowid),
                         actor_user_id=user_id, metadata={"has_sheba": bool(sheba), "has_card_last4": bool(last4)})
    return bank_account_view(conn.execute("SELECT * FROM user_bank_accounts WHERE id=?", (cur.lastrowid,)).fetchone())


def _own_account(conn, user_id: int, account_id: int):
    row = conn.execute("SELECT * FROM user_bank_accounts WHERE id=? AND user_id=? AND status='active'",
                       (account_id, user_id)).fetchone()
    if row is None:
        raise NotFoundError("حساب بانکی یافت نشد", code="bank_account_not_found")
    return row


def set_default_bank_account(conn, *, user_id: int, account_id: int) -> dict:
    _own_account(conn, user_id, account_id)
    conn.execute("UPDATE user_bank_accounts SET is_default_refund = CASE WHEN id=? THEN 1 ELSE 0 END, updated_at=? "
                 "WHERE user_id=? AND status='active'", (account_id, _now(), user_id))
    return bank_account_view(_own_account(conn, user_id, account_id))


def archive_bank_account(conn, *, user_id: int, account_id: int) -> None:
    """«حذف» for the customer = archive (rows are never deleted; past withdrawal requests keep their account)."""
    row = _own_account(conn, user_id, account_id)
    if conn.execute("SELECT 1 FROM wallet_withdrawal_requests WHERE bank_account_id=? AND status='pending_finance'",
                    (account_id,)).fetchone():
        raise ConflictError("برای این حساب درخواست واریز در انتظار است؛ پس از پرداخت یا رد آن می‌توانید حذفش کنید.",
                            code="bank_account_in_use")
    conn.execute("UPDATE user_bank_accounts SET status='archived', is_default_refund=0, updated_at=? WHERE id=?",
                 (_now(), account_id))
    if row["is_default_refund"]:
        nxt = conn.execute("SELECT id FROM user_bank_accounts WHERE user_id=? AND status='active' ORDER BY id LIMIT 1",
                           (user_id,)).fetchone()
        if nxt:
            conn.execute("UPDATE user_bank_accounts SET is_default_refund=1 WHERE id=?", (nxt["id"],))
    audit_service.record(conn, action="bank_account.archived", entity_type="user_bank_account", entity_id=account_id,
                         actor_user_id=user_id)


# ─────────────────────────────────────────── withdrawal (refund-to-bank) requests
def withdrawal_view(row, *, full: bool = False, conn=None) -> dict:
    d = {"id": int(row["id"]), "reference": row["reference"], "amount_minor": int(row["amount_minor"]),
         "currency": row["currency"], "status": row["status"], "bank_reference": row["bank_reference"],
         "staff_note": row["staff_note"], "created_at": row["created_at"], "decided_at": row["decided_at"],
         "bank_account_id": int(row["bank_account_id"])}
    if conn is not None:
        acc = conn.execute("SELECT * FROM user_bank_accounts WHERE id=?", (row["bank_account_id"],)).fetchone()
        d["bank_account"] = bank_account_view(acc, full=full) if acc else None
        if full:
            d["user_id"] = int(row["user_id"])
    return d


def request_withdrawal(conn, *, user_id: int, data, idempotency_key: str) -> tuple[bool, dict]:
    key = (idempotency_key or "").strip()
    if not key or len(key) > 200:
        raise ValidationError("هدر Idempotency-Key الزامی است", code="idempotency_key_required")
    if not isinstance(data, dict):
        raise ValidationError("بدنه درخواست باید JSON باشد")
    amount = _int_amount(data.get("amount_minor"))
    account_id = data.get("bank_account_id")
    if isinstance(account_id, bool) or not isinstance(account_id, int):
        raise ValidationError("حساب بانکی را انتخاب کنید", details={"bank_account_id": "لازم"})
    prior = conn.execute("SELECT * FROM wallet_withdrawal_requests WHERE user_id=? AND idempotency_key=?",
                         (user_id, key)).fetchone()
    if prior is not None:
        if int(prior["amount_minor"]) != amount or int(prior["bank_account_id"]) != account_id:
            raise ConflictError("این Idempotency-Key قبلاً با درخواست دیگری استفاده شده است", code="idempotency_key_reuse")
        return False, withdrawal_view(prior, conn=conn)
    acc = _own_account(conn, user_id, account_id)
    if not acc["sheba"]:
        raise ValidationError("برای واریز به حساب، شماره شبا لازم است", code="sheba_required",
                              details={"bank_account_id": "بدون شبا"})
    ref = f"WW-{datetime.now(timezone.utc).strftime('%Y%m%d')}-{secrets.token_hex(4).upper()}"
    cur = conn.execute("INSERT INTO wallet_withdrawal_requests (reference, user_id, bank_account_id, amount_minor, "
                       "idempotency_key) VALUES (?,?,?,?,?)", (ref, user_id, account_id, amount, key))
    wid = int(cur.lastrowid)
    post_entry(conn, user_id=user_id, entry_type="withdrawal_hold", amount_minor=amount,
               idempotency_key=f"withdrawal:{wid}:hold", withdrawal_id=wid,
               gl_entries=[ledger_service.Entry(ACCOUNT_WALLET, "debit", amount),
                           ledger_service.Entry(ACCOUNT_WITHDRAWAL_PAYABLE, "credit", amount)],
               gl_reference=f"wallet-withdrawal:{ref}", gl_description=f"درخواست واریز کیف پول {ref} به حساب بانکی",
               note=f"درخواست {ref}")
    return True, withdrawal_view(conn.execute("SELECT * FROM wallet_withdrawal_requests WHERE id=?", (wid,)).fetchone(),
                                 conn=conn)


def list_withdrawals(conn, user_id: int) -> list[dict]:
    return [withdrawal_view(r, conn=conn) for r in conn.execute(
        "SELECT * FROM wallet_withdrawal_requests WHERE user_id=? ORDER BY id DESC LIMIT 50", (user_id,))]


def admin_list_withdrawals(conn, status: str | None = None) -> list[dict]:
    if status is not None and status not in ("pending_finance", "paid", "rejected"):
        raise ValidationError("وضعیت نامعتبر است")
    sql = "SELECT * FROM wallet_withdrawal_requests" + (" WHERE status=?" if status else "") + " ORDER BY id DESC LIMIT 200"
    return [withdrawal_view(r, full=True, conn=conn) for r in conn.execute(sql, (status,) if status else ())]


def admin_decide_withdrawal(conn, *, withdrawal_id: int, action: str, actor_user_id: int, bank_reference=None,
                            note=None, ip_address: str | None = None) -> dict:
    r = conn.execute("SELECT * FROM wallet_withdrawal_requests WHERE id=?", (withdrawal_id,)).fetchone()
    if r is None:
        raise NotFoundError("درخواست واریز یافت نشد", code="withdrawal_not_found")
    if action not in ("mark_paid", "reject"):
        raise ValidationError("اقدام نامعتبر است")
    target = "paid" if action == "mark_paid" else "rejected"
    ref = (bank_reference or "").strip() if isinstance(bank_reference, str) else ""
    note = (note or "").strip()[:500] if isinstance(note, str) else ""
    if r["status"] != "pending_finance":
        if r["status"] == target and (target == "rejected" or r["bank_reference"] == ref):
            return withdrawal_view(r, full=True, conn=conn)
        raise ConflictError("این درخواست قبلاً تعیین تکلیف شده است", code="withdrawal_already_decided")
    if target == "paid" and not 3 <= len(ref) <= 200:
        raise ValidationError("مرجع بانکی واریز الزامی است (۳ تا ۲۰۰ نویسه)")
    if target == "rejected" and not note:
        raise ValidationError("علت رد الزامی است")
    changed = conn.execute(
        "UPDATE wallet_withdrawal_requests SET status=?, bank_reference=?, staff_note=?, decided_by_user_id=?, "
        "decided_at=?, updated_at=?, version=version+1 WHERE id=? AND status='pending_finance' AND version=?",
        (target, ref or None, note or None, actor_user_id, _now(), _now(), withdrawal_id, r["version"]))
    if changed.rowcount != 1:
        raise ConflictError("درخواست همزمان تغییر کرد؛ دوباره تلاش کنید", code="stale_version")
    amount = int(r["amount_minor"])
    if target == "paid":
        ledger_service.post_transaction(
            conn, reference=f"wallet-withdrawal-paid:{r['reference']}",
            description=f"پرداخت درخواست واریز کیف پول {r['reference']} (مرجع {ref})",
            entries=[ledger_service.Entry(ACCOUNT_WITHDRAWAL_PAYABLE, "debit", amount),
                     ledger_service.Entry(ledger_service.ACCOUNT_PSP_CLEARING, "credit", amount)],
            currency=r["currency"])
    else:
        post_entry(conn, user_id=int(r["user_id"]), entry_type="withdrawal_reversal", amount_minor=amount,
                   idempotency_key=f"withdrawal:{withdrawal_id}:reversal", withdrawal_id=withdrawal_id,
                   gl_entries=[ledger_service.Entry(ACCOUNT_WITHDRAWAL_PAYABLE, "debit", amount),
                               ledger_service.Entry(ACCOUNT_WALLET, "credit", amount)],
                   gl_reference=f"wallet-withdrawal-rejected:{r['reference']}",
                   gl_description=f"رد درخواست واریز کیف پول {r['reference']}", note=note,
                   actor_user_id=actor_user_id)
    audit_service.record(conn, action=f"wallet.withdrawal_{target}", entity_type="wallet_withdrawal",
                         entity_id=withdrawal_id, actor_user_id=actor_user_id,
                         metadata={"amount_minor": amount, "bank_reference": ref or None}, ip_address=ip_address)
    from app.services.commerce_ops_service import notify
    notify(conn, int(r["user_id"]), "wallet",
           "درخواست واریز کیف پول پرداخت شد" if target == "paid" else "درخواست واریز کیف پول رد شد و مبلغ به کیف پول برگشت",
           note or None, "/me/addresses")
    return withdrawal_view(conn.execute("SELECT * FROM wallet_withdrawal_requests WHERE id=?", (withdrawal_id,)).fetchone(),
                           full=True, conn=conn)

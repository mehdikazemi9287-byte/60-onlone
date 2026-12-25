"""Server-authoritative checkout quote — the split-payment calculation.

Nothing monetary is ever accepted from the client. The frontend calls
`POST /api/v1/checkout/quote`, renders what it is told, and posts back only an
address and an idempotency key. `checkout_service` recomputes this same quote
inside the checkout transaction, so a quote that went stale between display and
submission cannot be exploited.

VAT on shipping (owner decision 2026-11-18, «تصمیم ۱۱»): shipping is ALWAYS VAT-chargeable, in this
retail path exactly as in organisation orders and RFQ/PO. See tests/test_vat_shipping.py and
docs/decisions/2026-11-18-federated-credit-vandapay.md §VAT.

Money equation (v6 + decision 11):
    taxable_base_minor = subtotal_minor + shipping_fee_minor   (shipping is VAT-chargeable)
    tax_minor          = taxable_base_minor * rate_bps // 10000  (integer floor)
    total_minor        = subtotal_minor + shipping_fee_minor + tax_minor
    credit_to_use      = min(eligible_credit, total_minor)
    cash_due           = total_minor - credit_to_use
"""
from __future__ import annotations

import sqlite3
from datetime import datetime, timezone

from app.core.db import Database
from app.core.errors import ConflictError, ValidationError
from app.core.money import format_minor
from app.services import cart_service, credit_rules, loyalty_service, shopping_mode
from app.services.credit_rules import CartLine, CreditContext
from app.services.tax_service import calculate_line_tax_with_conn


def _cart_lines(conn: sqlite3.Connection, cart_items: list[dict]) -> list[CartLine]:
    lines: list[CartLine] = []
    for item in cart_items:
        row = conn.execute(
            """
            SELECT c.slug AS category_slug FROM products p
            JOIN categories c ON c.id = p.category_id WHERE p.id = ?
            """,
            (item["product_id"],),
        ).fetchone()
        lines.append(CartLine(
            product_id=item["product_id"],
            title_fa=item["title_fa"],
            sku=item["sku"],
            category_slug=row["category_slug"] if row else "",
            unit_price_minor=int(item["unit_price_minor"]),
            quantity=int(item["quantity"]),
            line_total_minor=int(item["line_total_minor"]),
        ))
    return lines


def _period_consumed(conn: sqlite3.Connection, allocation_id: int) -> int:
    """Credit already captured against this allocation.

    Phase 2 treats "the period" as the whole life of the allocation, because an
    allocation already carries its own validity window. Calendar-month periods
    are NOT implemented.
    """
    row = conn.execute(
        """
        SELECT COALESCE(SUM(amount_minor), 0) AS n FROM credit_ledger_entries
        WHERE allocation_id = ? AND entry_type = 'capture'
        """,
        (allocation_id,),
    ).fetchone()
    return int(row["n"])


def build_quote(
    conn: sqlite3.Connection, *, user_id: int, exponent: int = 0, now: datetime | None = None,
    redeem_coins: int = 0, mode: str = shopping_mode.PERSONAL,
) -> dict:
    """Compute the funding breakdown for the caller's cart of one shopping mode.

    Shopping mode (migration 0084, ``shopping_mode`` module): the quote reads only that mode's cart, the
    caller must be allowed to use the mode, and organization credit is evaluated only for the ``staff``
    cart (employer money is a staff benefit). In ``personal`` mode no organization is used for the VAT
    exemption either: a personal purchase is not the organization's purchase.

    Runs inside whatever transaction the caller owns, so checkout and the
    preview endpoint see exactly the same numbers.

    Money equation (v6 + 60Coin redemption):
        redeem_discount_minor = min(redeem_coins * 10_000, subtotal_minor,
                                     subtotal_minor * 50%)   (see loyalty_service caps)
        code_discount_minor   = discount code on what is left (discount_code_service, flag-gated)
        discounted_subtotal   = subtotal_minor - redeem_discount_minor - recurring - code_discount_minor
        taxable_base_minor    = discounted_subtotal + shipping_fee_minor   (shipping is VAT-chargeable)
        tax_minor             = taxable_base_minor * rate_bps // 10000
        total_minor           = discounted_subtotal + shipping_fee_minor + tax_minor
        credit_to_use         = min(eligible_credit, total_minor)
        cash_due              = total_minor - credit_to_use

    The coin discount is applied to the merchandise subtotal BEFORE VAT is
    computed — the same treatment a cart-level discount/coupon would get —
    which is why total_minor = subtotal_minor + shipping_fee_minor + tax_minor
    (the existing, unmodified CHECK constraint on orders_v2/payment_intents_v2)
    still holds exactly: subtotal_minor here already IS the discounted value.
    Credit (org funding) is a separate, payment-method-level offset applied
    afterward, unchanged from before.
    """
    from app.services.credit_service import allocation_state

    now = now or datetime.now(timezone.utc)
    mode = shopping_mode.parse(mode)
    shopping_mode.require(conn, user_id, mode)
    cart = cart_service.read_cart(conn, user_id, exponent, mode)
    lines = _cart_lines(conn, cart["items"])

    gross_subtotal_minor = int(cart["subtotal_minor"])
    shipping_minor = int(cart["shipping_fee_minor"])

    # ── 60Coin redemption (validated here, inside the caller's transaction —
    # a client-claimed balance is never trusted) ───────────────────────────
    if redeem_coins:
        if not isinstance(redeem_coins, int) or isinstance(redeem_coins, bool) or redeem_coins < 0:
            raise ValidationError("redeem_coins باید عدد صحیح نامنفی باشد")
        available_balance = loyalty_service.balance(conn, user_id)
        if redeem_coins > available_balance:
            raise ConflictError(
                "موجودی ۶۰کوین کافی نیست",
                details={"balance_coins": available_balance, "requested_coins": redeem_coins},
            )
        max_allowed = loyalty_service.max_redeemable_coins(gross_subtotal_minor, available_balance)
        if redeem_coins > max_allowed:
            raise ValidationError(
                "تعداد کوین درخواستی بیش از سقف مجاز این سفارش است",
                details={"max_redeemable_coins": max_allowed},
            )
    redeem_discount_minor = redeem_coins * loyalty_service.REDEEM_MINOR_PER_COIN
    # Subscribe & Save: a confirmed recurring run, while the cart is exactly its list (platform-funded).
    recurring_run_id, recurring_discount_minor = None, 0
    cart_row_id = cart_service.active_cart_id(conn, user_id, mode)
    if cart_row_id is not None and cart["items"]:
        from app.services import recurring_service
        recurring_run_id, recurring_discount_minor = recurring_service.discount_for_cart(
            conn, user_id=user_id, cart_id=cart_row_id, lines=cart["items"])
        recurring_discount_minor = min(recurring_discount_minor, gross_subtotal_minor - redeem_discount_minor)
    subtotal_minor = gross_subtotal_minor - redeem_discount_minor - recurring_discount_minor

    # Discount code «کد تخفیف» (migration 0099, DISCOUNT_CODES_ENABLED): personal mode only, on what is left of the
    # merchandise subtotal after 60Coin / recurring discounts, BEFORE VAT. Shipping is never discounted.
    from app.services import discount_code_service
    applied_code = discount_code_service.for_cart(conn, user_id=user_id, mode=mode, base_minor=subtotal_minor, now=now)
    code_discount_minor = int(applied_code["discount_minor"]) if applied_code else 0
    # Group-purchase discount: staff mode only, so it never meets a discount code. Same place in the equation.
    group_discount = None
    if mode == shopping_mode.STAFF and cart["items"]:
        from app.services import group_discount_service
        group_discount = group_discount_service.for_cart(
            conn, user_id=user_id, organization_id=shopping_mode.require(conn, user_id, mode)["organization_id"], lines=cart["items"])
        if group_discount:
            code_discount_minor = min(int(group_discount["amount_minor"]), max(0, subtotal_minor))
    subtotal_minor -= code_discount_minor

    # ── VAT calculation ────────────────────────────────────────────────────────
    # Taxable base is the (discount-adjusted) merchandise subtotal PLUS shipping
    # (owner decision 11: VAT on shipping is always applied; one integer floor on
    # the whole base). We need the organization for exemption checking — use
    # the user's active membership (if any) so employees buying on behalf of
    # their org get the correct exemption applied at quote time.
    # Review 2026-11-22: the exemption follows the organization this mode is entitled to (active org, right role),
    # not just any active membership row (a suspended organization or a non-buyer role carried it before).
    org_id = shopping_mode.tax_organization_id(conn, user_id, mode)
    today_str = now.strftime("%Y-%m-%d")

    taxable_base_minor = subtotal_minor + shipping_minor
    tax_result = calculate_line_tax_with_conn(
        conn,
        subtotal_minor=taxable_base_minor,
        tax_category_code="STANDARD",
        effective_date=today_str,
        organization_id=org_id,
    )
    tax_minor          = tax_result["tax_minor"]
    tax_rate_bps       = tax_result["rate_bps"]

    total_minor = subtotal_minor + shipping_minor + tax_minor

    quote = {
        "cart": {
            "item_count": cart["item_count"],
            "subtotal": format_minor(subtotal_minor, exponent),
            "subtotal_minor": subtotal_minor,
            "gross_subtotal_minor": gross_subtotal_minor,
            "shipping_fee": cart["shipping_fee"],
            "shipping_fee_minor": shipping_minor,
            "total": format_minor(total_minor, exponent),
            "total_minor": total_minor,
        },
        "currency": cart["currency"],
        # VAT snapshot
        "taxable_base_minor": taxable_base_minor,
        "tax_rate_bps": tax_rate_bps,
        "tax_minor": tax_minor,
        "tax": format_minor(tax_minor, exponent),
        # 60Coin redemption snapshot
        "redeem_coins": redeem_coins,
        "redeem_discount_minor": redeem_discount_minor,
        "redeem_discount": format_minor(redeem_discount_minor, exponent),
        "recurring_run_id": recurring_run_id,
        "recurring_discount_minor": recurring_discount_minor,
        "recurring_discount": format_minor(recurring_discount_minor, exponent),
        # Discount code snapshot (None when the flag is off or no code is applied)
        "discount_codes_enabled": discount_code_service.enabled() and mode == shopping_mode.PERSONAL,
        "discount_code": applied_code,
        "code_discount_minor": code_discount_minor,
        "group_discount": {"percent_bps": group_discount["percent_bps"], "member_id": group_discount["member_id"]} if group_discount and code_discount_minor else None,
        "code_discount": format_minor(code_discount_minor, exponent),
        # credit / cash split
        "has_organization_credit": False,
        "organization": None,
        "allocation": None,
        "eligible_credit": format_minor(0, exponent),
        "eligible_credit_minor": 0,
        "credit_to_use": format_minor(0, exponent),
        "credit_to_use_minor": 0,
        "cash_due": format_minor(total_minor, exponent),
        "cash_due_minor": total_minor,
        "final_payable": format_minor(total_minor, exponent),
        "final_payable_minor": total_minor,
        "restrictions": [],
        "payment_method": "card",
        "shopping_mode": mode,
    }

    if total_minor <= 0 or not shopping_mode.employer_funding_allowed(mode):
        return quote

    # Candidate allocations: active membership, ordered so the one expiring
    # soonest is consumed first (use-it-or-lose-it is the fairer default).
    #
    # LIMITATION (Phase 2, documented in AUDIT_EVIDENCE.md): exactly ONE
    # allocation funds an order. If an employee holds several grants, the one
    # yielding the largest usable amount is chosen and the others are left
    # untouched -- they are not combined. Combining them needs multiple
    # reservations per payment intent, which the schema deliberately forbids
    # today (credit_reservations.payment_intent_id is UNIQUE). Lifting this is
    # a Phase 3 change to the reservation model, not a tweak here.
    candidates = conn.execute(
        """
        SELECT a.*, o.status AS organization_status, o.display_name AS organization_name,
               m.status AS membership_status, m.role AS membership_role
        FROM credit_allocations a
        JOIN organizations o ON o.id = a.organization_id
        JOIN organization_memberships m ON m.id = a.membership_id
        WHERE a.user_id = ?
        ORDER BY (a.expires_at IS NULL), a.expires_at ASC, a.id ASC
        """,
        (user_id,),
    ).fetchall()

    if not candidates:
        return quote

    quote["has_organization_credit"] = True
    best: tuple[int, sqlite3.Row, credit_rules.Evaluation] | None = None
    all_restrictions: list[dict] = []

    for allocation in candidates:
        state = allocation_state(conn, int(allocation["id"]))
        ctx = CreditContext(
            now=now,
            organization_status=allocation["organization_status"],
            membership_status=allocation["membership_status"],
            membership_role=allocation["membership_role"],
            allocation_status=allocation["status"],
            allocated_minor=state["allocated_minor"],
            available_minor=state["available_minor"],
            valid_from=allocation["valid_from"],
            expires_at=allocation["expires_at"],
            category_slugs=credit_rules.parse_category_slugs(allocation["category_slugs_json"]),
            per_transaction_limit_minor=allocation["per_transaction_limit_minor"],
            period_limit_minor=allocation["period_limit_minor"],
            period_consumed_minor=_period_consumed(conn, int(allocation["id"])),
            lines=lines,
            shipping_fee_minor=int(cart["shipping_fee_minor"]),
            subtotal_minor=subtotal_minor,  # discounted (post-60Coin-redemption) value
            tax_minor=tax_minor,
        )
        evaluation = credit_rules.evaluate(ctx)
        if evaluation.usable_minor > 0 and (best is None or evaluation.usable_minor > best[0]):
            best = (evaluation.usable_minor, allocation, evaluation)
        else:
            all_restrictions.extend(
                r.to_dict() for r in evaluation.blocking
            )

    if best is None:
        # Nothing usable: surface why, de-duplicated, so the UI can explain it.
        seen, unique = set(), []
        for restriction in all_restrictions:
            if restriction["code"] not in seen:
                seen.add(restriction["code"])
                unique.append(restriction)
        quote["restrictions"] = unique
        return quote

    usable, allocation, evaluation = best
    # Credit covers up to total_minor (which now includes VAT)
    credit_to_use = min(usable, total_minor)
    cash_due = total_minor - credit_to_use

    quote.update({
        "organization": {
            "id": allocation["organization_id"],
            "display_name": allocation["organization_name"],
            "status": allocation["organization_status"],
        },
        "allocation": {
            "id": allocation["id"],
            "reference": allocation["reference"],
            "expires_at": allocation["expires_at"],
            "category_slugs": credit_rules.parse_category_slugs(allocation["category_slugs_json"]),
        },
        "eligible_credit": format_minor(usable, exponent),
        "eligible_credit_minor": usable,
        "credit_to_use": format_minor(credit_to_use, exponent),
        "credit_to_use_minor": credit_to_use,
        "cash_due": format_minor(cash_due, exponent),
        "cash_due_minor": cash_due,
        "final_payable": format_minor(total_minor, exponent),
        "final_payable_minor": total_minor,
        # Informational caps are useful to the employee even when they did not bind.
        "restrictions": [
            r.to_dict() for r in evaluation.restrictions
            if r.kind == credit_rules.BLOCK
            or (r.cap_minor is not None and r.cap_minor < total_minor)
        ],
        "payment_method": "split" if credit_to_use and cash_due else ("credit" if credit_to_use else "card"),
    })
    return quote


def get_quote(db: Database, *, user_id: int, exponent: int = 0, redeem_coins: int = 0,
              mode: str = shopping_mode.PERSONAL) -> dict:
    with db.read_transaction() as conn:
        return build_quote(conn, user_id=user_id, exponent=exponent, redeem_coins=redeem_coins, mode=mode)

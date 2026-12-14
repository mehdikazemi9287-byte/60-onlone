"""Server-side cart.

The cart is authoritative on the server: quantities are validated against live
inventory and unit prices are re-read from the catalog on every mutation, so a
client cannot post its own price.
"""
from __future__ import annotations

import json
import sqlite3

from app.core.db import Database
from app.core.errors import ConflictError, NotFoundError, OutOfStockError, ValidationError
from app.core.money import format_minor
from app.services import sale_eligibility, shopping_mode

MAX_LINE_QUANTITY = 20
SHIPPING_FLAT_MINOR = 350_000  # 35,000 Toman expressed in IRR minor units
FREE_SHIPPING_THRESHOLD_MINOR = 20_000_000


def _first_image_url(raw: str | None) -> str | None:
    if not raw:
        return None
    try:
        urls = json.loads(raw)
    except (TypeError, ValueError):
        return None
    return urls[0] if isinstance(urls, list) and urls else None


def active_cart_id(conn: sqlite3.Connection, user_id: int, mode: str = shopping_mode.PERSONAL) -> int | None:
    """The user's active cart for one shopping mode (migration 0084: one per user AND mode), or None."""
    row = conn.execute(
        "SELECT id FROM carts WHERE user_id = ? AND status = 'active' AND shopping_mode = ?", (user_id, mode)
    ).fetchone()
    return int(row["id"]) if row is not None else None


def get_or_create_active_cart_id(conn: sqlite3.Connection, user_id: int,
                                 mode: str = shopping_mode.PERSONAL) -> int:
    mode = shopping_mode.parse(mode)
    cart_id = active_cart_id(conn, user_id, mode)
    if cart_id is not None:
        return cart_id
    cursor = conn.execute("INSERT INTO carts (user_id, status, shopping_mode) VALUES (?, 'active', ?)",
                          (user_id, mode))
    return int(cursor.lastrowid)


def _load_product(conn: sqlite3.Connection, product_id: int) -> sqlite3.Row:
    row = conn.execute(
        """
        SELECT p.id, p.title_fa, p.sku, p.base_price_minor, p.is_active,
               COALESCE(i.quantity_available, 0) AS quantity_available
        FROM products p LEFT JOIN inventory i ON i.product_id = p.id
        WHERE p.id = ?
        """,
        (product_id,),
    ).fetchone()
    if row is None or not row["is_active"]:
        raise NotFoundError("محصول یافت نشد", code="product_not_found")
    return row, sale_eligibility.require_sale_eligible(conn, product_id)


def _check_quantity(offer, quantity: int) -> None:
    """Stock, MOQ and max-per-order come from the verified offer, not the legacy inventory table."""
    if quantity > int(offer["available"]):
        raise OutOfStockError(f"موجودی کافی نیست (موجود: {offer['available']})", details={"available": offer["available"]})
    moq = int(offer["min_order_quantity"] or 1)
    if quantity < moq:
        raise ValidationError(f"حداقل سفارش این کالا {moq} عدد است", details={"min_order_quantity": moq})
    if offer["max_order_quantity"] and quantity > int(offer["max_order_quantity"]):
        raise ValidationError(f"حداکثر سفارش این کالا {offer['max_order_quantity']} عدد است")


def _cart_price(conn, offer, quantity, user_id, mode):
    if mode == shopping_mode.ORG:
        membership = shopping_mode.access(conn, user_id, mode)
        if membership["allowed"]:
            return sale_eligibility.unit_price(conn, offer, quantity, "organization", membership["organization_id"])
    return sale_eligibility.unit_price(conn, offer, quantity)


def add_item(db: Database, *, user_id: int, product_id: int, quantity: int,
             mode: str = shopping_mode.PERSONAL) -> dict:
    if not isinstance(quantity, int) or isinstance(quantity, bool) or quantity < 1:
        raise ValidationError("تعداد باید عدد صحیح و حداقل ۱ باشد")
    with db.write_transaction() as conn:
        shopping_mode.require(conn, user_id, mode)
        product, offer = _load_product(conn, product_id)
        cart_id = get_or_create_active_cart_id(conn, user_id, mode)
        existing = conn.execute(
            "SELECT quantity FROM cart_items WHERE cart_id = ? AND product_id = ?",
            (cart_id, product_id),
        ).fetchone()
        new_quantity = (int(existing["quantity"]) if existing else 0) + quantity
        if new_quantity > MAX_LINE_QUANTITY:
            raise ValidationError(f"حداکثر {MAX_LINE_QUANTITY} عدد از هر کالا در سبد مجاز است")
        _check_quantity(offer, new_quantity)
        conn.execute(
            """
            INSERT INTO cart_items (cart_id, product_id, quantity, unit_price_minor, offer_id)
            VALUES (?,?,?,?,?)
            ON CONFLICT (cart_id, product_id)
            DO UPDATE SET quantity = excluded.quantity, unit_price_minor = excluded.unit_price_minor,
                          offer_id = excluded.offer_id
            """,
            (cart_id, product_id, new_quantity, _cart_price(conn, offer, new_quantity, user_id, mode), offer["id"] or None),
        )
        conn.execute("UPDATE carts SET updated_at = datetime('now') WHERE id = ?", (cart_id,))
    return get_cart(db, user_id=user_id, mode=mode)


def set_item_quantity(db: Database, *, user_id: int, product_id: int, quantity: int,
                      mode: str = shopping_mode.PERSONAL) -> dict:
    if not isinstance(quantity, int) or isinstance(quantity, bool) or quantity < 0:
        raise ValidationError("تعداد باید عدد صحیح و غیرمنفی باشد")
    with db.write_transaction() as conn:
        if quantity > 0:
            # Removing a line is always allowed (a user who lost a membership can still empty that cart).
            shopping_mode.require(conn, user_id, mode)
        # Removing never creates a cart (a forbidden mode stays without one).
        cart_id = (get_or_create_active_cart_id(conn, user_id, mode) if quantity > 0
                   else active_cart_id(conn, user_id, shopping_mode.parse(mode)))
        if quantity == 0:
            if cart_id is None:
                return get_cart(db, user_id=user_id, mode=mode)
            conn.execute(
                "DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?", (cart_id, product_id)
            )
        else:
            product, offer = _load_product(conn, product_id)
            current = conn.execute("SELECT quantity FROM cart_items WHERE cart_id=? AND product_id=?", (cart_id, product_id)).fetchone()
            # A pack may have put more than the retail cap on a line; editing keeps that ceiling instead of trapping the user.
            if quantity > max(MAX_LINE_QUANTITY, int(current["quantity"]) if current else 0):
                raise ValidationError(f"حداکثر {MAX_LINE_QUANTITY} عدد از هر کالا در سبد مجاز است")
            _check_quantity(offer, quantity)
            updated = conn.execute(
                "UPDATE cart_items SET quantity = ?, unit_price_minor = ?, offer_id = ? WHERE cart_id = ? AND product_id = ?",
                (quantity, _cart_price(conn, offer, quantity, user_id, mode), offer["id"] or None, cart_id, product_id),
            )
            if updated.rowcount == 0:
                raise NotFoundError("این کالا در سبد شما نیست", code="cart_item_not_found")
        conn.execute("UPDATE carts SET updated_at = datetime('now') WHERE id = ?", (cart_id,))
    return get_cart(db, user_id=user_id, mode=mode)


def remove_item(db: Database, *, user_id: int, product_id: int, mode: str = shopping_mode.PERSONAL) -> dict:
    return set_item_quantity(db, user_id=user_id, product_id=product_id, quantity=0, mode=mode)


def clear_cart(db: Database, *, user_id: int, mode: str = shopping_mode.PERSONAL) -> dict:
    with db.write_transaction() as conn:
        cart_id = active_cart_id(conn, user_id, shopping_mode.parse(mode))
        if cart_id is not None:
            conn.execute("DELETE FROM cart_items WHERE cart_id = ?", (cart_id,))
    return get_cart(db, user_id=user_id, mode=mode)


def shipping_fee_minor(subtotal_minor: int) -> int:
    if subtotal_minor <= 0:
        return 0
    return 0 if subtotal_minor >= FREE_SHIPPING_THRESHOLD_MINOR else SHIPPING_FLAT_MINOR


def read_cart(conn: sqlite3.Connection, user_id: int, exponent: int = 0,
              mode: str = shopping_mode.PERSONAL) -> dict:
    """Cart projection of ONE shopping mode's cart. Totals are integer sums -- no float anywhere.

    A mode the user may not use is read without creating a cart (read-only view, ``mode_access.allowed``
    false); every write, quote and checkout of that mode is refused elsewhere."""
    mode = shopping_mode.parse(mode)
    state = shopping_mode.access(conn, user_id, mode)
    cart_id = (get_or_create_active_cart_id(conn, user_id, mode) if state["allowed"]
               else active_cart_id(conn, user_id, mode))
    rows = conn.execute(
        """
        SELECT ci.product_id, ci.quantity, ci.unit_price_minor,
               p.title_fa, p.slug, p.sku, p.image_emoji, mp.image_urls_json,
               COALESCE(i.quantity_available, 0) AS quantity_available
        FROM cart_items ci
        JOIN products p ON p.id = ci.product_id
        LEFT JOIN inventory i ON i.product_id = p.id
        LEFT JOIN master_products mp ON mp.id = p.master_product_id
        WHERE ci.cart_id = ?
        ORDER BY ci.id
        """,
        (cart_id,),
    ).fetchall() if cart_id is not None else []

    items = []
    subtotal = 0
    for r in rows:
        offer = sale_eligibility.require_sale_eligible(conn, int(r["product_id"]))
        price = _cart_price(conn, offer, int(r["quantity"]), user_id, mode)
        if price != int(r["unit_price_minor"]):
            # Re-price to the currently confirmed offer/tier; the cart never keeps a stale price.
            conn.execute("UPDATE cart_items SET unit_price_minor=?, offer_id=? WHERE cart_id=? AND product_id=?",
                         (price, offer["id"] or None, cart_id, r["product_id"]))
            r = dict(r) | {"unit_price_minor": price}
        line_total = int(r["unit_price_minor"]) * int(r["quantity"])
        subtotal += line_total
        items.append(
            {
                "product_id": r["product_id"],
                "slug": r["slug"],
                "title_fa": r["title_fa"],
                "sku": r["sku"],
                "image_emoji": r["image_emoji"],
                "image_url": _first_image_url(r["image_urls_json"]),
                "quantity": r["quantity"],
                # Capped at the line quantity: says "enough" or "only N left" without exposing the exact shared
                # stock, which moves with organization reservations (price_entitlement).
                "quantity_available": min(int(offer["available"]), int(r["quantity"])),
                "offer_id": offer["id"] or None,
                "lead_time_days": offer["lead_time_days"],
                "unit_price": format_minor(r["unit_price_minor"], exponent),
                "unit_price_minor": r["unit_price_minor"],
                "line_total": format_minor(line_total, exponent),
                "line_total_minor": line_total,
            }
        )
    shipping = shipping_fee_minor(subtotal)
    return {
        "cart_id": cart_id,
        "items": items,
        "item_count": sum(int(r["quantity"]) for r in rows),
        "subtotal": format_minor(subtotal, exponent),
        "subtotal_minor": subtotal,
        "shipping_fee": format_minor(shipping, exponent),
        "shipping_fee_minor": shipping,
        "total": format_minor(subtotal + shipping, exponent),
        "total_minor": subtotal + shipping,
        "currency": "IRR",
        "shopping_mode": mode,
        "mode_access": {"allowed": state["allowed"], "reason": state["reason"]},
    }


def get_cart(db: Database, *, user_id: int, exponent: int = 0, mode: str = shopping_mode.PERSONAL) -> dict:
    with db.write_transaction() as conn:
        return read_cart(conn, user_id, exponent, mode)


def summary(db: Database, *, user_id: int) -> dict:
    """Item count of every mode's cart (for a badge per mode). Read-only: never creates a cart."""
    with db.read_transaction() as conn:
        rows = conn.execute(
            """SELECT c.shopping_mode, COALESCE(SUM(ci.quantity), 0) AS n FROM carts c
               LEFT JOIN cart_items ci ON ci.cart_id = c.id
               WHERE c.user_id = ? AND c.status = 'active' GROUP BY c.shopping_mode""", (user_id,)).fetchall()
        counts = {m: 0 for m in shopping_mode.MODES}
        for r in rows:
            counts[r["shopping_mode"]] = int(r["n"])
        return {"modes": [{"shopping_mode": m, "label": shopping_mode.LABELS[m], "item_count": counts[m],
                           **{k: v for k, v in shopping_mode.access(conn, user_id, m).items()
                              if k in ("allowed", "reason")}} for m in shopping_mode.MODES]}


def add_pack(db: Database, *, user_id: int, slug: str, count: int, idempotency_key: str | None = None, endpoint: str = "",
             mode: str = shopping_mode.PERSONAL) -> dict:
    """Add every component of a sellable pack in ONE transaction: all lines or none.
    Components use the same verified offers, stock, MOQ and prices as single-item sales; stock is reserved
    at checkout per offer, so pack and single sales compete for the same units."""
    from app.services import pack_service
    if not isinstance(count, int) or isinstance(count, bool) or not 1 <= count <= 1000:
        raise ValidationError("تعداد سبد آماده نامعتبر است")
    # Personal keeps the pre-0084 hash so replays of keys stored before the upgrade still match.
    request_hash = f"{slug}:{count}" if mode == shopping_mode.PERSONAL else f"{slug}:{count}:{mode}"
    with db.write_transaction() as conn:  # BEGIN IMMEDIATE: key check, all lines and key store are one unit
        if idempotency_key:
            done = conn.execute("SELECT response_json, request_hash FROM idempotency_keys WHERE key=? AND user_id=? AND endpoint=?",
                                (idempotency_key, user_id, endpoint)).fetchone()
            if done:
                if done["request_hash"] != request_hash:
                    raise ConflictError("این شناسه قبلاً برای درخواست دیگری استفاده شده است", code="idempotency_conflict")
                return json.loads(done["response_json"])
        cart_id = add_pack_lines(conn, user_id=user_id, slug=slug, count=count, mode=mode)
        conn.execute("UPDATE carts SET updated_at = datetime('now') WHERE id = ?", (cart_id,))
        cart = read_cart(conn, user_id, mode=mode)
        if idempotency_key:
            conn.execute("""INSERT INTO idempotency_keys (key, user_id, endpoint, request_hash, response_json, status_code)
                            VALUES (?,?,?,?,?,200)""", (idempotency_key, user_id, endpoint, request_hash, json.dumps(cart, ensure_ascii=False)))
    return cart


def add_pack_lines(conn: sqlite3.Connection, *, user_id: int, slug: str, count: int,
                   mode: str = shopping_mode.PERSONAL) -> int:
    """Put every component of a sellable pack into the user's cart for ``mode`` inside the CALLER's write
    transaction (all lines or none, with the caller's other writes). Same offers, stock, MOQ and prices as
    ``add_pack``; used by add_pack and by the staff group order «move my share to my cart». Returns cart id."""
    from app.services import pack_service
    if not isinstance(count, int) or isinstance(count, bool) or not 1 <= count <= 1000:
        raise ValidationError("تعداد سبد آماده نامعتبر است")
    pack = pack_service.detail(conn, slug)
    if count < pack["min_order_qty"]:
        raise ValidationError(f"حداقل سفارش این سبد آماده {pack['min_order_qty']} عدد است")
    if pack["availability"] != "purchasable":
        raise ConflictError("این سبد آماده هنوز قیمت و موجودی تأییدشده برای همه اقلام ندارد؛ از مسیر استعلام استفاده کنید",
                            code="pack_not_sellable")
    shopping_mode.require(conn, user_id, mode)
    cart_id = get_or_create_active_cart_id(conn, user_id, mode)
    for it in pack["items"]:
        if not it["required"] and not it["available"]:
            continue
        product, offer = _load_product(conn, it["sku_id"])
        existing = conn.execute("SELECT quantity FROM cart_items WHERE cart_id=? AND product_id=?", (cart_id, it["sku_id"])).fetchone()
        qty = (int(existing["quantity"]) if existing else 0) + it["quantity"] * count
        # Pack lines follow the offer's own stock/MOQ/max limits instead of the retail per-line cap.
        _check_quantity(offer, qty)
        conn.execute("""INSERT INTO cart_items (cart_id, product_id, quantity, unit_price_minor, offer_id) VALUES (?,?,?,?,?)
                        ON CONFLICT (cart_id, product_id) DO UPDATE SET quantity=excluded.quantity,
                        unit_price_minor=excluded.unit_price_minor, offer_id=excluded.offer_id""",
                     (cart_id, it["sku_id"], qty, _cart_price(conn, offer, qty, user_id, mode), offer["id"] or None))
    return cart_id

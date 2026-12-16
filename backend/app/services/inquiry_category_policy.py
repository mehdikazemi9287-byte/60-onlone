"""Inquiry-only categories (owner order, 2026-12-13: «موبایل و کالای دیجیتال فعلاً باید استعلامی باشد»).

``INQUIRY_ONLY_CATEGORY_SLUGS`` (env or Flask config) is a comma-separated list of category slugs. A
product whose effective category (the family's category, else ``products.category_id`` — the storefront
rule) is one of them or a descendant is *inquiry-only*: the storefront shows no sale/list price,
``purchasable`` is false, the cart/checkout refuse it and the customer gets the «استعلام قیمت» action.
Nothing in the DB changes: products, offers and prices stay as they are; this is only the
display/purchase layer, so removing a slug restores sales immediately.

Semantics:
* unset                      -> DEFAULT_SLUGS (the digital department and its mobile/laptop/tablet nodes);
* ``off`` / ``none``         -> disabled (no inquiry-only category);
* list of slugs              -> those subtrees. Invalid tokens are ignored; if no valid token remains the
                                defaults apply (fail towards inquiry, never towards open sales).
Slugs that do not exist in the DB simply match nothing.
"""
from __future__ import annotations

import os
import re

try:
    from flask import current_app, has_app_context
except ImportError:  # pragma: no cover
    current_app = None
    has_app_context = lambda: False

from app.core.errors import ConflictError

ENV_NAME = "INQUIRY_ONLY_CATEGORY_SLUGS"
DEFAULT_SLUGS = ("dept-digital", "digital", "mobile", "laptop", "tablet")
MESSAGE_FA = "این کالا استعلامی است؛ برای خرید، استعلام قیمت بگیرید"
CODE = "inquiry_only"
_OFF = {"off", "none", "0", "false", "-"}
_SLUG = re.compile(r"^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*$")


def _raw() -> str | None:
    if has_app_context() and current_app.config.get(ENV_NAME) is not None:
        return str(current_app.config.get(ENV_NAME))
    return os.environ.get(ENV_NAME)


def slugs() -> tuple[str, ...]:
    raw = _raw()
    if raw is None:
        return DEFAULT_SLUGS
    raw = raw.strip()
    if raw.lower() in _OFF:
        return ()
    valid = tuple(dict.fromkeys(t.strip() for t in raw.split(",") if _SLUG.match(t.strip())))
    return valid or DEFAULT_SLUGS


def active() -> bool:
    return bool(slugs())


def _tree_sql(values: tuple[str, ...]) -> str:
    quoted = ",".join(f"'{s}'" for s in values)  # safe: every slug matched _SLUG
    return ("WITH RECURSIVE inq_tree(id) AS ("
            f"SELECT id FROM categories WHERE slug IN ({quoted}) "
            "UNION SELECT c.id FROM categories c JOIN inq_tree t ON c.parent_id = t.id"
            ") SELECT id FROM inq_tree")


def category_ids(conn) -> set[int]:
    values = slugs()
    if not values:
        return set()
    return {int(r[0]) for r in conn.execute(_tree_sql(values)).fetchall()}


def inquiry_product_ids(conn, product_ids) -> set[int]:
    """Subset of ``product_ids`` that are inquiry-only (one query per 900 ids)."""
    ids = [int(i) for i in product_ids if i is not None and int(i) > 0]
    cats = category_ids(conn) if ids else set()
    if not cats:
        return set()
    cat_list = ",".join(str(c) for c in sorted(cats))
    out: set[int] = set()
    for start in range(0, len(ids), 900):
        chunk = ids[start:start + 900]
        marks = ",".join("?" * len(chunk))
        out |= {int(r[0]) for r in conn.execute(
            f"""SELECT p.id FROM products p LEFT JOIN master_products m ON m.id = p.master_product_id
                LEFT JOIN product_families f ON f.id = m.family_id
                WHERE p.id IN ({marks}) AND COALESCE(f.category_id, p.category_id) IN ({cat_list})""", chunk)}
    return out


def product_inquiry_only(conn, product_id) -> bool:
    if product_id is None or not active():
        return False
    return int(product_id) in inquiry_product_ids(conn, [product_id])


def require_not_inquiry(conn, product_id) -> None:
    if product_inquiry_only(conn, product_id):
        raise ConflictError(MESSAGE_FA, code=CODE, details={"product_id": int(product_id)})

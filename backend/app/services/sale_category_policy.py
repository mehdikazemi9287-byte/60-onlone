"""Launch-time category lock: which catalogue categories may be SOLD (LAUNCH V1, 2026-11-29).

``SALE_CATEGORY_ALLOWLIST`` is a comma-separated list of category slugs, e.g.
``supermarket--dried-nuts``. A product is on sale only if its category is one of them or a
descendant of one of them. Nothing is deleted or deactivated: products outside the list stay in
the catalogue, they just cannot be added to a cart, quoted or paid for.

Semantics (fail-closed):
* unset or empty  -> no lock, previous behaviour (``active() is False``);
* valid slugs     -> only those subtrees are sellable;
* any bad token   -> lock is active with an EMPTY list, i.e. nothing is sellable. A typo must
  never open sales of everything.
Slugs that do not exist in the DB simply match nothing (also fail-closed).
"""
from __future__ import annotations

import os
import re

try:
    from flask import current_app, has_app_context
except ImportError:  # pragma: no cover
    current_app = None
    has_app_context = lambda: False

ENV_NAME = "SALE_CATEGORY_ALLOWLIST"
_SLUG = re.compile(r"^[a-z0-9]+(?:-{1,2}[a-z0-9]+)*$")


def _raw() -> str:
    if has_app_context() and current_app.config.get(ENV_NAME) is not None:
        return str(current_app.config.get(ENV_NAME) or "")
    return os.environ.get(ENV_NAME, "")


def allowlist() -> tuple[str, ...] | None:
    """None = no lock. () = lock with nothing allowed (misconfiguration). Otherwise the slugs."""
    raw = _raw().strip()
    if not raw:
        return None
    tokens = [t.strip() for t in raw.split(",")]
    if any(not t or not _SLUG.match(t) for t in tokens):
        return ()
    return tuple(dict.fromkeys(tokens))


def active() -> bool:
    return allowlist() is not None


def misconfigured() -> bool:
    return allowlist() == ()


def _category_subquery(slugs: tuple[str, ...]) -> str:
    quoted = ",".join(f"'{s}'" for s in slugs)  # safe: every slug matched _SLUG
    return ("WITH RECURSIVE sale_cat_tree(id) AS ("
            f"SELECT id FROM categories WHERE slug IN ({quoted}) "
            "UNION SELECT c.id FROM categories c JOIN sale_cat_tree t ON c.parent_id = t.id"
            ") SELECT id FROM sale_cat_tree")


def sql_condition(product_id_col: str) -> str:
    """An ``AND ...`` fragment restricting ``product_id_col`` to allowed products ('' when unlocked).
    Uses no bind parameters, so it can be appended to any query without shifting placeholders."""
    slugs = allowlist()
    if slugs is None:
        return ""
    if not slugs:
        return " AND 1=0"
    # Effective category = the storefront's rule (storefront_service._load): the product family's
    # category when the product belongs to a family, otherwise products.category_id.
    return (f" AND {product_id_col} IN (SELECT sale_p.id FROM products sale_p "
            "LEFT JOIN master_products sale_m ON sale_m.id = sale_p.master_product_id "
            "LEFT JOIN product_families sale_f ON sale_f.id = sale_m.family_id "
            f"WHERE COALESCE(sale_f.category_id, sale_p.category_id) IN ({_category_subquery(slugs)}))")


def allowed_category_ids(conn) -> set[int] | None:
    """Category ids that are on sale (None when unlocked). Works with sqlite3 connections."""
    slugs = allowlist()
    if slugs is None:
        return None
    if not slugs:
        return set()
    return {int(r[0]) for r in conn.execute(_category_subquery(slugs)).fetchall()}


def product_allowed(conn, product_id: int) -> bool:
    if not active():
        return True
    row = conn.execute("SELECT 1 FROM products p WHERE p.id = ?" + sql_condition("p.id"), (product_id,)).fetchone()
    return row is not None


def public_state(conn) -> dict:
    """What the storefront may show: is the lock on, which slugs/ids are on sale."""
    slugs = allowlist()
    if slugs is None:
        return {"active": False, "misconfigured": False, "slugs": [], "category_ids": []}
    ids = allowed_category_ids(conn) or set()
    cats = []
    if slugs:
        marks = ",".join("?" * len(slugs))
        cats = [{"slug": r["slug"], "name_fa": r["name_fa"]} for r in
                conn.execute(f"SELECT slug, name_fa FROM categories WHERE slug IN ({marks}) ORDER BY sort_order, id", slugs)]
    return {"active": True, "misconfigured": not slugs, "slugs": list(slugs), "categories": cats,
            "category_ids": sorted(ids)}

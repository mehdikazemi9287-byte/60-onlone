"""Scoped staff roles for internal teams (نقش‌های کارکنان داخلی).

Model
-----
* **Super-admin** is the existing platform role ``users.role = 'admin'``. Every
  admin account that existed before this change keeps full access with no data
  migration: "admin" *is* super-admin.
* **Staff roles** (finance, support, catalog, marketing, content, logistics) are
  rows in ``staff_role_assignments`` (migration 0083). A staff member keeps an
  ordinary ``users.role`` (usually ``employee``/``customer``) and gets access only
  to the admin endpoints of the areas their staff role covers.
* An admin-only endpoint (``require_auth("admin")``) is opened to a staff role
  only if a rule below lists that role for the endpoint's URL rule. Anything not
  listed stays super-admin only (fail closed): access/roles, users, platform
  settings, partner API keys, credit contracts, organizations, integrations.
* Endpoints shared by admin and supplier (``require_auth("admin", "supplier")``)
  are never opened to staff: their views branch on ``users.role``.

The rules match Flask URL-rule patterns (``request.url_rule.rule``), not raw
paths, so ``<int:id>`` segments are matched literally and cannot be spoofed.
"""
from __future__ import annotations

from typing import Iterable

STAFF_ROLES: dict[str, str] = {
    "finance": "مدیر مالی",
    "accountant": "حسابدار",
    "tax": "کارشناس مالیات",
    "sales": "فروش سازمانی و عمده",
    "support": "پشتیبانی مشتریان",
    "logistics": "لجستیک و ارسال",
    "catalog": "مدیر کاتالوگ و تأمین",
    "uploader": "بارگذار کالا",
    "approver": "تأییدکننده و ناشر کالا",
    "designer": "پوسته و ظاهر سایت",
    "content": "محتوا و سئو",
    "marketing": "بازاریابی",
    "technical": "کارشناس فنی",
    "observer": "مدیر ناظر (فقط مشاهده)",
}
# What the owner reads before giving a role: (may, may not).
ROLE_GUIDE: dict[str, tuple[str, str]] = {
    "finance": ("ثبت پرداخت تسویه، بازپرداخت، برداشت کیف پول، پورسانت، مودیان و گزارش مالی", "کالا، قیمت، محتوا، نقش‌ها"),
    "accountant": ("ساخت دستهٔ تسویه، دیدن صف‌های پرداخت، دفتر کل، تطبیق و خروجی حسابداری", "ثبت یا تأیید هیچ پرداختی"),
    "tax": ("صورتحساب مودیان، تنظیمات مالیات، دفتر کل و گزارش‌ها", "پرداخت، تسویه، شمارهٔ شبا"),
    "sales": ("سفارش و استعلام سازمانی و عمده، درخواست‌های مراسم، دیدن قیمت پلکانی", "تغییر قیمت پلکانی، اعتبار سازمان، مالی"),
    "support": ("تیکت، استعلام، مرجوعی، نظر مشتری، باز کردن قفل ورود", "پرداخت، کالا، شمارهٔ شبا"),
    "logistics": ("سپردن سفارش به تأمین‌کننده، ارسال و پیگیری", "پرداخت، کالا، شمارهٔ شبا"),
    "catalog": ("همهٔ کار کالا: ثبت، انتشار، دسته، تأمین‌کننده و قیمت", "پرداخت، نقش‌ها"),
    "uploader": ("ثبت کالا، بارگذاری عکس، تکمیل مشخصات کالای منتشرنشده", "انتشار، قیمت، تغییر کالای منتشرشده"),
    "approver": ("تأیید عکس، انتشار یا توقف کالا، اصلاح مشخصات", "ثبت کالای جدید، قیمت، دسته‌بندی"),
    "designer": ("پیش‌نویس صفحه‌ها و صفحهٔ اصلی، بنر، لوگوی برند، بارگذاری عکس", "انتشار صفحه، کالا، مشتری، مالی"),
    "content": ("نوشتن و انتشار صفحه و مقاله، کتابخانهٔ عکس، نظر مشتری", "کالا، مالی، مشتری"),
    "marketing": ("پک، کد تخفیف، اعلان، باشگاه و گزارش فروش", "دفتر کل، پرداخت، کالا"),
    "technical": ("اتصال‌ها، همگام‌سازی، خطاها، ورود فایل و تاریخچهٔ تغییرات", "مشتری، سفارش، پول، ساخت کلید دسترسی"),
    "observer": ("دیدن همهٔ بخش‌های کاری و گزارش‌ها", "هر نوع ثبت یا تغییر؛ شمارهٔ شبا هم پوشیده است"),
}
# Two roles that together let one person finish what should need two (segregation of duties). Warned, not blocked:
# a small team may have to combine them, but the owner should do it knowingly.
CONFLICTS: tuple[tuple[str, str, str], ...] = (
    ("uploader", "approver", "یک نفر هم کالا را ثبت می‌کند و هم منتشر"),
    ("catalog", "finance", "یک نفر هم تأمین‌کننده می‌سازد و هم به او پول می‌دهد"),
    ("accountant", "finance", "یک نفر هم پرداخت را آماده می‌کند و هم ثبت"),
    ("support", "finance", "یک نفر هم مرجوعی را تأیید می‌کند و هم پولش را برمی‌گرداند"),
    ("sales", "finance", "یک نفر هم سفارش سازمانی را تأیید می‌کند و هم پول را ثبت"),
    ("designer", "content", "یک نفر هم پیش‌نویس صفحه را می‌سازد و هم منتشر"),
)


def conflicts(roles: Iterable[str]) -> list[str]:
    held = set(roles)
    return [f"{STAFF_ROLES[a]} + {STAFF_ROLES[b]}: {why}" for a, b, why in CONFLICTS if a in held and b in held]


SUPER_ADMIN_LABEL = "مدیر ارشد (دسترسی کامل)"

ALL_STAFF = frozenset(STAFF_ROLES)
F, S, C, M, T, L = "finance", "support", "catalog", "marketing", "content", "logistics"
# Two people, two steps: the uploader prepares a product, the approver puts it on the site. "catalog" does both.
U, A = "uploader", "approver"
READ = frozenset({"GET"})

# (URL-rule prefix, methods or None for all, roles). First match wins, so the
# more specific prefixes come first. A prefix matches the rule itself or any
# rule below it ("/a/b" matches "/a/b" and "/a/b/<int:x>", not "/a/bc").
_RULES: tuple[tuple[str, frozenset[str] | None, frozenset[str]], ...] = (
    # Landing page and read-only reports
    ("/api/v1/admin/dashboard", READ, ALL_STAFF),
    ("/api/v1/admin/search", READ, ALL_STAFF),  # each group inside is scoped again by role
    ("/api/v1/admin/reports", READ, frozenset({F, M})),
    # Finance
    # Read-only general ledger / treasury (Stitch 68): finance only, never marketing.
    ("/api/v1/admin/ledger", READ, frozenset({F})),
    ("/api/v1/admin/suppliers/<int:supplier_id>/payables", None, frozenset({F})),
    ("/api/v1/admin/settlement-requests", None, frozenset({F})),
    ("/api/v1/admin/org-payments", None, frozenset({F})),  # payment notices and settlement schedule of organizations
    ("/api/v1/admin/settlement-batches", None, frozenset({F})),
    ("/api/v1/admin/affiliate-payouts", None, frozenset({F})),
    ("/api/v1/admin/affiliates/<int:affiliate_id>/verify-sheba", None, frozenset({F})),
    ("/api/v1/admin/finance-formats", None, frozenset({F})),
    ("/api/v1/admin/finance-exports", None, frozenset({F})),
    ("/api/v1/admin/finance-mappings", None, frozenset({F})),
    ("/api/v1/admin/moadian", None, frozenset({F})),
    ("/api/v1/reconciliation", None, frozenset({F})),
    ("/api/v1/invoices/<int:invoice_id>/match", None, frozenset({F})),
    ("/api/v1/admin/preorders", None, frozenset({F})),
    ("/api/v1/admin/commission-rules", None, frozenset({F})),
    ("/api/v1/admin/shops/<int:supplier_id>/commission", None, frozenset({F})),
    ("/api/v1/admin/shops/<int:supplier_id>/verify-payout", None, frozenset({F})),
    ("/api/v1/admin/cashier-rules", None, frozenset({F})),
    ("/api/v1/admin/cashier/recurring", None, frozenset({F})),
    ("/api/v1/tax", None, frozenset({F})),
    ("/api/v1/admin/returns/<int:return_id>/refund-split", READ, frozenset({F, S})),
    ("/api/v1/admin/order-refunds", READ, frozenset({F, S})),
    ("/api/v1/admin/order-refunds", None, frozenset({F})),
    # Marketing
    ("/api/v1/admin/partner-discounts", None, frozenset({M})),
    ("/api/v1/loyalty/earn", None, frozenset({M})),
    ("/api/v1/admin/loyalty", None, frozenset({M})),
    ("/api/v1/admin/affiliate-rates", None, frozenset({M})),
    ("/api/v1/admin/packs", None, frozenset({M, C})),
    ("/api/v1/admin/notifications", None, frozenset({M, S})),
    # Content / SEO
    ("/api/v1/admin/content", None, frozenset({T})),
    ("/api/v1/admin/media/image-review", None, frozenset({C, T, U, A})),
    ("/api/v1/admin/media/<aid>/<action>", None, frozenset({C, T, A})),  # publish/archive: never the uploader
    ("/api/v1/admin/media", None, frozenset({T, C, U, A})),
    ("/api/v1/admin/site-campaigns", None, frozenset({T, M})),
    ("/api/v1/admin/group-discounts", READ, frozenset({M, F})),
    ("/api/v1/admin/club/wins", None, frozenset({M, S})),
    ("/api/v1/admin/club", READ, frozenset({M, S})),
    ("/api/v1/admin/product-questions", None, frozenset({S, T, C})),
    ("/api/v1/admin/product-info", None, frozenset({C, A})),
    # Logistics
    ("/api/v1/admin/fulfillment-orders", READ, frozenset({L, S})),
    ("/api/v1/admin/fulfillment-orders", None, frozenset({L})),
    ("/api/v1/admin/routing", None, frozenset({L})),
    ("/api/v1/admin/routing-exceptions", None, frozenset({L})),
    ("/api/v1/admin/carriers", None, frozenset({L})),
    ("/api/v1/admin/logistics", None, frozenset({L})),
    ("/api/v1/admin/locations", None, frozenset({L})),
    ("/api/v1/admin/suppliers/<int:supplier_id>/locations", None, frozenset({L, C})),
    # Support
    ("/api/v1/admin/users/<int:uid>/unlock", None, frozenset({S})),
    ("/api/v1/admin/customers", READ, frozenset({S})),
    ("/api/v1/admin/orders", READ, frozenset({S, L, F})),
    ("/api/v1/admin/requests", None, frozenset({S})),
    ("/api/v1/admin/returns", READ, frozenset({S, F})),
    ("/api/v1/admin/returns", None, frozenset({S})),
    ("/api/v1/admin/procurement/cases", READ, frozenset({S})),
    ("/api/v1/exceptions", None, frozenset({S, L})),
    ("/api/v1/admin/b2b/applications", None, frozenset({S})),
    ("/api/v1/admin/support", None, frozenset({S})),  # support tickets queue (0088)
    ("/api/v1/admin/careers", None, frozenset({S})),  # careers / partnership applications (0092)
    # Agency (0121): support follows applications; publishing and joining the network stay with the super-admin.
    ("/api/v1/admin/agency/applications/<int:app_id>/network", None, frozenset()),
    ("/api/v1/admin/agency/applications", None, frozenset({S})),
    ("/api/v1/admin/agency/opportunities", READ, frozenset({S})),
    # Catalog and suppliers. Linking a login to a supplier is access control: super-admin only.
    ("/api/v1/admin/suppliers/<int:supplier_id>/user", None, frozenset()),
    ("/api/v1/admin/suppliers", READ, frozenset({C, S, F, L})),
    ("/api/v1/admin/suppliers", None, frozenset({C})),
    ("/api/v1/admin/catalog/sources", None, frozenset({C})),  # supplier price lists
    ("/api/v1/admin/catalog/source-products", None, frozenset({C})),
    ("/api/v1/admin/catalog", READ, frozenset({C, U, A})),
    ("/api/v1/admin/catalog/products/<int:master_product_id>/visibility", None, frozenset({C, A})),
    ("/api/v1/admin/seller-products", None, frozenset({C, A})),  # new goods sent by shops
    ("/api/v1/admin/catalog/my-products", READ, frozenset({C, U})),
    ("/api/v1/admin/catalog/products/<int:mid>/return", None, frozenset({C, A})),
    ("/api/v1/admin/catalog/products/<int:mid>/returned-fixed", None, frozenset({C, U})),
    ("/api/v1/admin/catalog/proposals", None, frozenset({C, A})),
    ("/api/v1/admin/catalog/products/<int:mid>/editor", None, frozenset({C, U, A})),
    ("/api/v1/admin/catalog/products/<int:mid>/attributes", None, frozenset({C, U, A})),
    ("/api/v1/admin/catalog/products/duplicate-check", None, frozenset({C, U})),
    ("/api/v1/admin/catalog/products/<int:product_id>", None, frozenset({C})),
    ("/api/v1/admin/catalog/products/<int:mid>", None, frozenset({C})),
    ("/api/v1/admin/catalog/products", frozenset({"POST"}), frozenset({C, U})),
    ("/api/v1/admin/infra/values", None, frozenset({C, U, A})),
    ("/api/v1/admin/catalog", None, frozenset({C})),  # CSV import publishes directly, so it stays here
    ("/api/v1/admin/offer-review", None, frozenset({C})),
    ("/api/v1/admin/offers", None, frozenset({C})),
    ("/api/v1/admin/brand-registrations", None, frozenset({C})),
    ("/api/v1/admin/shop-applications", None, frozenset({C})),
    ("/api/v1/admin/shops/<int:supplier_id>/health", None, frozenset({C})),
    ("/api/v1/identifiers", None, frozenset({C})),
    ("/api/v1/price-sources", None, frozenset({C})),
    ("/api/v1/inventory-sources", None, frozenset({C})),
    ("/api/v1/scanner", None, frozenset({C})),
    ("/api/v1/import-jobs", None, frozenset({C})),
    ("/api/v1/erp-mappings", None, frozenset({C})),
    ("/api/v1/sync-runs", None, frozenset({C})),
)


# Teams added on top of the table above (2026-12-23). Each line only ADDS one role to matching endpoints.
# "=" in front of a prefix means that rule exactly, not the rules below it.
ALL = None
_GRANTS: dict[str, tuple[tuple[str, frozenset[str] | None], ...]] = {
    "finance": (("/wallet/withdrawals", ALL), ("/wallet/reconcile", READ)),
    "accountant": (
        ("/dashboard", READ), ("/search", READ), ("/reports", READ), ("/ledger", READ), ("/orders", READ), ("/suppliers", READ),
        ("/settlement-batches", READ), ("/settlement-requests", READ), ("/org-payments", READ), ("=/settlement-batches", frozenset({"POST"})), ("/affiliate-payouts", READ), ("/order-refunds", READ),
        ("/wallet/withdrawals", READ), ("/returns", READ), ("/finance-formats", READ), ("/finance-exports", ALL),
        ("/api/v1/reconciliation", ALL), ("/api/v1/invoices/<int:invoice_id>/match", ALL)),
    "tax": (("/dashboard", READ), ("/search", READ), ("/reports", READ), ("/ledger", READ), ("/orders", READ), ("/moadian", ALL), ("/api/v1/tax", ALL)),
    "sales": (
        ("/dashboard", READ), ("/search", READ), ("/bulk-orders", ALL), ("/infra/leads", READ), ("/infra/lead-options", READ), ("/infra/follow", ALL),
        ("/infra/buying-orders", ALL), ("/infra/buying-prices", READ), ("/b2b/applications", ALL), ("/b2b/accounts", READ),
        ("/pack-catalog-requests", ALL), ("/requests", ALL), ("/procurement/cases", READ)),
    "support": (("/reviews", ALL),),
    "content": (("/reviews", ALL),),
    "marketing": (("/discount-codes", ALL),),
    "designer": (
        ("/dashboard", READ), ("/search", READ), ("/content", READ), ("=/content/pages", frozenset({"POST"})),
        ("=/content/pages/<int:pid>", frozenset({"PUT"})), ("/catalog/brand-logos", ALL), ("/catalog/brands", READ), ("/catalog/categories", READ),
        ("/media", READ), ("=/media", frozenset({"POST"})), ("=/media/<aid>", frozenset({"PATCH"}))),
    "technical": (
        ("/technical", ALL),
        ("/dashboard", READ), ("/search", READ), ("/audit", READ), ("/connectors", READ),
        ("=/partner-clients", READ), ("=/partner-clients/<int:client_id>", READ), ("/api/v1/sync-runs", ALL), ("/api/v1/erp-mappings", ALL), ("/api/v1/import-jobs", READ),
        ("/api/v1/exceptions", ALL), ("/api/v1/inventory-sources", READ), ("/api/v1/price-sources", READ),
        ("/api/v1/metrics", READ), ("/api/v1/outbox/metrics", READ)),
}
# The observer reads whatever any team reads, except raw exports and original files.
_OBSERVER_EXTRA = ("/audit",)
_OBSERVER_NEVER = ("/finance-exports", "/media/<aid>/original")


def _full(prefix: str) -> str:
    return prefix if prefix.startswith("/api/") else "/api/v1/admin" + prefix


def _granted(rule: str, method: str) -> set[str]:
    out = set()
    for role, lines in _GRANTS.items():
        for prefix, methods in lines:
            exact, prefix = prefix.startswith("="), _full(prefix.lstrip("="))
            if (methods is None or method in methods) and (rule == prefix if exact else _prefix_match(rule, prefix)):
                out.add(role)
                break
    return out


def _prefix_match(rule: str, prefix: str) -> bool:
    return rule == prefix or rule.startswith(prefix + "/")


def roles_for_endpoint(rule: str | None, method: str) -> frozenset[str]:
    """Staff roles allowed on an admin-only endpoint; empty = super-admin only."""
    if not rule:
        return frozenset()
    method = (method or "").upper()
    roles: set[str] = set()
    for prefix, methods, allowed in _RULES:
        if _prefix_match(rule, prefix) and (methods is None or method in methods):
            roles |= allowed
            break
    roles |= _granted(rule, method)
    if method == "GET" and not rule.endswith(".csv") and not any(_prefix_match(rule, _full(p)) for p in _OBSERVER_NEVER) \
            and (roles or any(_prefix_match(rule, _full(p)) for p in _OBSERVER_EXTRA)):
        roles.add("observer")
    return frozenset(roles)


# Role matrix the owner edits (Stitch 056, table staff_role_limits). It only narrows what a role has above: to give a person
# more, give them another role, so the two-person rules in CONFLICTS stay visible. area: (label, admin pages, URL prefixes).
AREAS: dict[str, tuple[str, tuple[str, ...], tuple[str, ...]]] = {
    "products": ("کالا، دسته و انتشار", ("/admin/catalog", "/admin/catalog-review", "/admin/my-work", "/admin/taxonomy", "/admin/brand-logos"), ("/catalog", "/infra/values", "/product-info")),
    "shops": ("فروشگاه‌ها و کالایشان", ("/admin/shops", "/admin/seller-products"), ("/shop-applications", "/shops", "/seller-products", "/brand-registrations")),
    "media": ("کتابخانهٔ عکس", ("/admin/media",), ("/media",)),
    "suppliers": ("تأمین‌کننده و قیمت", ("/admin/suppliers", "/admin/offers"), ("/suppliers", "/offers", "/offer-review")),
    "packs": ("پک‌ها", ("/admin/packs",), ("/packs", "/pack-catalogs", "/pack-catalog-requests")),
    "discounts": ("کد تخفیف", ("/admin/discount-codes", "/admin/group-discounts"), ("/discount-codes", "/group-discounts")),
    "orders": ("سفارش‌های شخصی", ("/admin/orders",), ("/orders",)),
    "shipping": ("ارسال", ("/admin/logistics",), ("/fulfillment-orders", "/routing", "/routing-exceptions", "/carriers", "/logistics", "/locations")),
    "returns": ("مرجوعی", ("/admin/returns",), ("/returns",)),
    "customers": ("مشتری و پشتیبانی", ("/admin/customers", "/admin/support", "/admin/careers", "/admin/agency"), ("/customers", "/support", "/careers", "/agency")),
    "reviews": ("نظر مشتریان", ("/admin/reviews",), ("/reviews", "/product-questions")),
    "org_sales": ("فروش سازمانی و عمده", ("/admin/bulk", "/admin/leads", "/admin/org-orders", "/admin/b2b", "/admin/cases", "/admin/inquiries"),
                  ("/bulk-orders", "/infra/leads", "/infra/follow", "/infra/buying-orders", "/infra/buying-prices", "/b2b", "/requests", "/procurement")),
    "payouts": ("تسویه، بازپرداخت و پورسانت", ("/admin/settlements", "/admin/refunds", "/admin/affiliates"),
                ("/settlement-batches", "/settlement-requests", "/org-payments", "/suppliers/<int:supplier_id>/payables", "/order-refunds", "/wallet", "/affiliates", "/affiliate-payouts")),
    "tax": ("مالیات و مودیان", ("/admin/moadian",), ("/moadian", "/api/v1/tax")),
    "reports": ("گزارش و دفتر کل", ("/admin/reports",), ("/reports", "/ledger", "/finance-exports", "/finance-formats")),
    "content": ("صفحه و محتوا", ("/admin/content", "/admin/campaigns"), ("/content", "/site-campaigns")),
    "notifications": ("اعلان", ("/admin/notifications",), ("/notifications",)),
    "technical": ("بخش فنی", ("/admin/technical", "/admin/audit"), ("/technical", "/connectors", "/partner-clients", "/audit", "/api/v1/sync-runs", "/api/v1/erp-mappings", "/api/v1/import-jobs", "/api/v1/exceptions")),
}
LEVELS = ("full", "view", "off")


def area_of(rule: str) -> str | None:
    best = max(((len(_full(p)), a) for a, (_, _, prefixes) in AREAS.items() for p in prefixes if _prefix_match(rule, _full(p))), default=None)
    return best[1] if best else None


def role_limits(conn) -> dict[tuple[str, str], str]:
    return {(r["role"], r["area"]): r["level"] for r in conn.execute("SELECT role, area, level FROM staff_role_limits")}


def within_limits(conn, roles: Iterable[str], rule: str, method: str) -> set[str]:
    """Drop the roles the owner narrowed for this endpoint's area."""
    area = area_of(rule)
    if area is None:
        return set(roles)
    limits = role_limits(conn)
    return {r for r in roles if (lv := limits.get((r, area), "full")) == "full" or (lv == "view" and method.upper() == "GET")}


def matrix(conn, rules: Iterable[tuple[str, str]]) -> dict:
    """role → area → {standard, level}; standard is what the role has before any limit (None = never had it)."""
    standard: dict[tuple[str, str], str] = {}
    for rule, method in rules:
        area = area_of(rule)
        if area:
            for r in roles_for_endpoint(rule, method):
                if method != "GET":
                    standard[(r, area)] = "full"
                else:
                    standard.setdefault((r, area), "view")
    limits = role_limits(conn)
    return {"areas": [{"code": a, "label": v[0]} for a, v in AREAS.items()], "roles": [
        {"code": r, "label": label, "editable": r != "observer", "cells": {a: {"standard": std, "level": limits.get((r, a), std)} for a in AREAS if (std := standard.get((r, a)))}}
        for r, label in STAFF_ROLES.items()]}


def closed_pages(conn, roles: Iterable[str]) -> list[str]:
    """Admin pages hidden from this person because every role that would open them was switched off."""
    held, limits = set(roles) - {"observer"}, role_limits(conn)
    if not limits or "observer" in set(roles):
        return []
    out = []
    for a, (_, pages, prefixes) in AREAS.items():
        having = {r for r in held if any(r in roles_for_endpoint(_full(p), m) for p in prefixes for m in ("GET", "POST"))}
        if having and all(limits.get((r, a)) == "off" for r in having):
            out += pages
    return out


def active_staff_roles(conn, user_id: int) -> list[str]:
    rows = conn.execute(
        "SELECT role FROM staff_role_assignments WHERE user_id = ? AND revoked_at IS NULL ORDER BY role",
        (user_id,),
    ).fetchall()
    return [r["role"] for r in rows if r["role"] in STAFF_ROLES]


def summary(role: str, staff_roles: Iterable[str]) -> dict:
    """What the frontend needs to show the admin shell (no secrets)."""
    staff_roles = sorted(set(staff_roles))
    return {
        "super_admin": role == "admin",
        "staff_roles": staff_roles,
        "is_staff": role == "admin" or bool(staff_roles),
    }


PUBLISHED_LOCK = "این کالا روی سایت منتشر شده است؛ تغییر آن با تأییدکننده یا مدیر کاتالوگ است"


def hold_published(conn, master_ids: Iterable[int]) -> None:
    """The uploader role prepares unpublished products only: what shoppers already see is the approver's to change."""
    from flask import g
    from app.core.errors import PermissionError_
    access = getattr(g, "admin_access", None) or {}
    if access.get("via") != "staff" or set(access.get("roles") or ()) != {U}:
        return
    for mid in set(master_ids):
        if conn.execute("SELECT 1 FROM products WHERE master_product_id=? AND is_active=1 UNION ALL "
                        "SELECT 1 FROM catalog_publications WHERE master_product_id=? AND is_visible=1", (mid, mid)).fetchone():
            raise PermissionError_(PUBLISHED_LOCK, code="product_published")


# Bank details of suppliers, affiliates and customers are for the people who pay them.
BANK_ROLES = frozenset({"finance", "accountant"})
_BANK_KEYS = frozenset({"sheba", "bank_account", "iban", "card_number"})


def hide_bank_details(value):
    if isinstance(value, dict):
        return {k: ("•••• " + v[-4:] if k in _BANK_KEYS and isinstance(v, str) and v else hide_bank_details(v)) for k, v in value.items()}
    if isinstance(value, list):
        return [hide_bank_details(v) for v in value]
    return value


def mask_response(response):
    """after_request: a staff member outside finance gets every admin answer with bank numbers masked."""
    from flask import g, json
    access = getattr(g, "admin_access", None) or {}
    if access.get("via") == "staff" and response.is_json and not response.direct_passthrough:
        from app.core.deps import get_db
        with get_db().read_transaction() as conn:
            held = active_staff_roles(conn, g.current_user["id"])
        if not BANK_ROLES & set(held):
            data = response.get_json(silent=True)
            if data is not None and (masked := hide_bank_details(data)) != data:
                response.set_data(json.dumps(masked))
    return response

"""Private quotes are never mixed into storefront offers."""

from app.core.errors import PermissionError_, ValidationError, ConflictError
from datetime import datetime, timezone


def quote(c, uid, oid, level, product):
    row = c.execute(
        """SELECT o.legal_name AS organization_name,l.name AS level_name,p.amount_minor,s.currency
    FROM users u JOIN organization_memberships m ON m.user_id=u.id
    JOIN organizations o ON o.id=m.organization_id
    JOIN buying_access a ON a.organization_id=o.id AND a.enabled=1
    JOIN buying_levels l ON l.id=a.level_id
    JOIN buying_prices p ON p.level_id=l.id
    JOIN products s ON s.id=p.product_id AND s.is_active=1
    LEFT JOIN buying_grants g ON g.membership_id=m.id AND g.level_id=l.id AND g.enabled=1
    WHERE u.id=? AND u.is_active=1 AND m.status='active' AND o.status='active'
    AND o.id=? AND l.id=? AND s.id=?
    AND (m.role IN ('organization_admin','procurement_agent') OR (m.role='employee' AND g.id IS NOT NULL))""",
        (uid, oid, level, product),
    ).fetchone()
    if not row:
        raise PermissionError_("دسترسی به سطح خرید مجاز نیست")
    return dict(row)


def order(c, uid, oid, level, product, qty, key):
    info = quote(c, uid, oid, level, product)
    if not 1 <= qty <= 1000000 or not 8 <= len(key) <= 128:
        raise ValidationError("تعداد یا کلید درخواست نامعتبر است")
    c.execute(
        """INSERT INTO buying_orders(organization_id,organization_name,user_id,level_id,level_name,product_id,amount_minor,quantity,created_at,request_key)
    VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,request_key) DO NOTHING""",
        (
            oid,
            info["organization_name"],
            uid,
            level,
            info["level_name"],
            product,
            info["amount_minor"],
            qty,
            datetime.now(timezone.utc).isoformat(),
            key,
        ),
    )
    row = c.execute(
        "SELECT id,organization_id,level_id,product_id,quantity FROM buying_orders WHERE user_id=? AND request_key=?",
        (uid, key),
    ).fetchone()
    if any(
        row[k] != v
        for k, v in zip(
            ("organization_id", "level_id", "product_id", "quantity"),
            (oid, level, product, qty),
        )
    ):
        raise ConflictError("کلید درخواست تکراری")
    return {"order_id": row["id"]}

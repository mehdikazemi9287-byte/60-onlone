"""Private quotes are never mixed into storefront offers."""

from app.core.errors import PermissionError_, ValidationError, ConflictError
from datetime import datetime, timezone


from app.services.catalog_service import _image_url

# One live authorization relation for quotes, discovery and placement.
ACCESS = """SELECT o.id AS oid, o.legal_name AS organization_name,
 m.role AS member_role,l.id AS lid,l.name AS level_name
 FROM users u JOIN organization_memberships m ON m.user_id=u.id
 JOIN organizations o ON o.id=m.organization_id
 JOIN buying_access a ON a.organization_id=o.id AND a.enabled=1
 JOIN buying_levels l ON l.id=a.level_id
 LEFT JOIN buying_grants g ON g.membership_id=m.id AND g.level_id=l.id AND g.enabled=1
 WHERE u.id=? AND u.is_active=1 AND m.status='active' AND o.status='active'
 AND (m.role IN ('organization_admin','procurement_agent')
 OR (m.role='employee' AND g.id IS NOT NULL))"""
DENIED = "دسترسی به خرید سازمانی مجاز نیست"
SIZE = 20


def permitted(c, uid, oid=None, level=None):
    sql = ACCESS
    args = [uid]
    if oid is not None:
        sql += " AND o.id=?"
        args.append(oid)
    if level is not None:
        sql += " AND l.id=?"
        args.append(level)
    rows = c.execute(sql + " ORDER BY o.id,l.id", tuple(args)).fetchall()
    if not rows:
        raise PermissionError_(DENIED)
    return rows


# History depends on active membership, independently of today's buying grants.
MEMBERS = """SELECT o.id AS oid, o.legal_name AS organization_name,
 m.role AS member_role, u.id AS viewer
 FROM users u JOIN organization_memberships m ON m.user_id=u.id
 JOIN organizations o ON o.id=m.organization_id
 WHERE u.id=? AND u.is_active=1 AND m.status='active' AND o.status='active'
 AND m.role IN ('organization_admin','procurement_agent','employee')"""
VISIBLE = """b.organization_id=x.oid AND
 (x.member_role!='employee' OR b.user_id=x.viewer)"""


def memberships(c, uid):
    orgs = {}
    rows = c.execute(
        f"""{ACCESS}
        UNION ALL
        SELECT x.oid,x.organization_name,x.member_role,NULL,NULL FROM ({MEMBERS}) x
        WHERE EXISTS (SELECT 1 FROM buying_orders b WHERE {VISIBLE})
        ORDER BY oid,lid""",
        (uid, uid),
    ).fetchall()
    if not rows:
        raise PermissionError_(DENIED)
    for r in rows:
        org = orgs.setdefault(
            r["oid"],
            {
                "id": r["oid"],
                "name": r["organization_name"],
                "role": r["member_role"],
                "levels": [],
            },
        )
        if r["lid"] is not None:
            org["levels"].append({"id": r["lid"], "name": r["level_name"]})
    return {"items": list(orgs.values())}


def quote(c, uid, oid, level, product):
    row = c.execute(
        f"""SELECT x.organization_name,x.level_name,p.amount_minor,s.currency
    FROM ({ACCESS}) x JOIN buying_prices p ON p.level_id=x.lid
    JOIN products s ON s.id=p.product_id AND s.is_active=1
    WHERE x.oid=? AND x.lid=? AND s.id=?""",
        (uid, oid, level, product),
    ).fetchone()
    if not row:
        raise PermissionError_(DENIED)
    return dict(row)


def listing(c, uid, oid, level, q, category, page):
    permitted(c, uid, oid, level)
    base = f""" FROM ({ACCESS}) x JOIN buying_prices bp ON bp.level_id=x.lid
    JOIN products p ON p.id=bp.product_id AND p.is_active=1
    JOIN categories cat ON cat.id=p.category_id
    LEFT JOIN master_products mp ON mp.id=p.master_product_id
    LEFT JOIN inventory inv ON inv.product_id=p.id
    WHERE x.oid=? AND x.lid=?"""
    args = (uid, oid, level)
    cats = c.execute(
        "SELECT DISTINCT cat.slug,cat.name_fa" + base + " ORDER BY cat.name_fa", args
    ).fetchall()
    if category:
        base += " AND cat.slug=?"
        args += (category,)
    if q:
        pattern = "%" + q.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%"
        base += " AND (LOWER(p.title_fa) LIKE LOWER(?) ESCAPE '!' OR LOWER(p.sku) LIKE LOWER(?) ESCAPE '!')"
        args += (pattern, pattern)
    total = c.execute("SELECT COUNT(*)" + base, args).fetchone()[0]
    rows = c.execute(
        """SELECT p.id,p.title_fa,p.sku,p.currency,bp.amount_minor,
    mp.image_urls_json,inv.quantity_available"""
        + base
        + " ORDER BY p.id LIMIT ? OFFSET ?",
        args + (SIZE, (page - 1) * SIZE),
    )
    items = []
    for r in rows:
        item = dict(r)
        item["image_url"] = _image_url(r)
        item.pop("image_urls_json")
        items.append(item)
    return {
        "items": items,
        "categories": [dict(r) for r in cats],
        "page": page,
        "total": total,
        "pages": (total + SIZE - 1) // SIZE,
    }


def history(c, uid, oid, page):
    if not c.execute(MEMBERS + " AND o.id=?", (uid, oid)).fetchone():
        raise PermissionError_(DENIED)
    base = f""" FROM buying_orders b JOIN ({MEMBERS}) x ON {VISIBLE}
    JOIN products p ON p.id=b.product_id
    WHERE b.organization_id=?"""
    args = (uid, oid)
    total = c.execute("SELECT COUNT(*)" + base, args).fetchone()[0]
    rows = c.execute(
        """SELECT b.id,b.created_at,b.level_name,b.quantity,b.amount_minor,p.title_fa,p.currency"""
        + base
        + " ORDER BY b.id DESC LIMIT ? OFFSET ?",
        args + (SIZE, (page - 1) * SIZE),
    )
    return {
        "items": [dict(r) for r in rows],
        "total": total,
        "page": page,
        "pages": (total + SIZE - 1) // SIZE,
    }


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

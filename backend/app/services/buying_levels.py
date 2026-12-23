"""Private quotes are never mixed into storefront offers."""

from app.core.errors import PermissionError_, ValidationError, ConflictError
from datetime import datetime, timezone


from app.services.catalog_service import _image_url
from app.services.commerce_ops_service import notify

# One live authorization relation for quotes, discovery and placement.
ACCESS = """SELECT o.id AS oid, o.legal_name AS organization_name,
 m.role AS member_role,l.id AS lid,l.name AS level_name,l.min_qty AS min_qty
 FROM users u JOIN organization_memberships m ON m.user_id=u.id
 JOIN organizations o ON o.id=m.organization_id
 JOIN buying_access a ON a.organization_id=o.id AND a.enabled=1
 JOIN buying_levels l ON l.id=a.level_id
 LEFT JOIN buying_grants g ON g.membership_id=m.id AND g.level_id=l.id AND g.enabled=1
 WHERE u.id=? AND u.is_active=1 AND m.status='active' AND o.status='active'
 AND (m.role='organization_admin' OR g.id IS NOT NULL
 -- An agent sees every level of the organization until someone sets that agent's own levels.
 OR (m.role='procurement_agent' AND NOT EXISTS (SELECT 1 FROM buying_grants x WHERE x.membership_id=m.id)))
 AND m.role IN ('organization_admin','procurement_agent','employee')"""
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
        SELECT x.oid,x.organization_name,x.member_role,NULL,NULL,NULL FROM ({MEMBERS}) x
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
            org["levels"].append(
                {"id": r["lid"], "name": r["level_name"], "min_qty": r["min_qty"]}
            )
    return {"items": list(orgs.values())}


def tiers(c, uid, oid, products):
    """{product_id: [tier, ...]} of the viewer's own levels, smallest quantity first; one (cheapest) per quantity."""
    if not products:
        return {}
    marks = ",".join("?" * len(products))
    out = {}
    for r in c.execute(
        f"""SELECT bp.product_id,x.lid,x.level_name,x.min_qty,bp.amount_minor
        FROM ({ACCESS}) x JOIN buying_prices bp ON bp.level_id=x.lid
        WHERE x.oid=? AND bp.product_id IN ({marks})
        ORDER BY bp.product_id,x.min_qty,bp.amount_minor,x.lid""",
        (uid, oid, *products),
    ):
        rows = out.setdefault(r["product_id"], [])
        if rows and rows[-1]["min_qty"] == r["min_qty"]:
            continue
        rows.append(
            {
                "level": r["lid"],
                "name": r["level_name"],
                "min_qty": r["min_qty"],
                "amount_minor": r["amount_minor"],
            }
        )
    return out


def level_for(c, uid, oid, product, qty):
    """The level whose quantity range holds qty. The quantity decides the price, never the buyer's choice."""
    rows = tiers(c, uid, oid, [product]).get(product)
    if not rows:
        raise PermissionError_(DENIED)
    fit = [t for t in rows if t["min_qty"] <= qty]
    if not fit:
        raise ValidationError(f"حداقل تعداد برای این کالا {rows[0]['min_qty']} عدد است")
    return fit[-1]["level"]


def quote(c, uid, oid, level, product):
    row = c.execute(
        f"""SELECT x.organization_name,x.level_name,x.min_qty,p.amount_minor,s.currency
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
    if level is None:
        return catalog(c, uid, oid, q, category, page)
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


def catalog(c, uid, oid, q, category, page):
    """Products the viewer has any price for, each once, with every quantity step."""
    base = f""" FROM products p JOIN categories cat ON cat.id=p.category_id
    LEFT JOIN master_products mp ON mp.id=p.master_product_id
    LEFT JOIN inventory inv ON inv.product_id=p.id
    WHERE p.is_active=1 AND p.id IN (SELECT bp.product_id FROM ({ACCESS}) x
    JOIN buying_prices bp ON bp.level_id=x.lid WHERE x.oid=?)"""
    args = (uid, oid)
    cats = c.execute(
        "SELECT DISTINCT cat.slug,cat.name_fa" + base + " ORDER BY cat.name_fa", args
    ).fetchall()
    if category:
        base += " AND cat.slug=?"
        args += (category,)
    for word in q.split():
        pattern = "%" + word.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%"
        base += " AND (LOWER(p.title_fa) LIKE LOWER(?) ESCAPE '!' OR LOWER(p.sku) LIKE LOWER(?) ESCAPE '!')"
        args += (pattern, pattern)
    total = c.execute("SELECT COUNT(*)" + base, args).fetchone()[0]
    rows = c.execute(
        "SELECT p.id,p.title_fa,p.sku,p.currency,mp.image_urls_json,inv.quantity_available"
        + base
        + " ORDER BY p.id LIMIT ? OFFSET ?",
        args + (SIZE, (page - 1) * SIZE),
    ).fetchall()
    steps = tiers(c, uid, oid, [r["id"] for r in rows])
    items = []
    for r in rows:
        item = dict(r)
        item["image_url"] = _image_url(r)
        item.pop("image_urls_json")
        item["tiers"] = steps.get(r["id"], [])
        items.append(item)
    return {
        "items": items,
        "categories": [dict(r) for r in cats],
        "page": page,
        "total": total,
        "pages": (total + SIZE - 1) // SIZE,
    }


def members(c, uid, oid):
    """The organization's own admin: who may buy at which level."""
    if not c.execute(
        MEMBERS + " AND o.id=? AND m.role='organization_admin'", (uid, oid)
    ).fetchone():
        raise PermissionError_(DENIED)
    levels = [
        dict(r)
        for r in c.execute(
            """SELECT l.id,l.name,l.min_qty FROM buying_access a JOIN buying_levels l ON l.id=a.level_id
        WHERE a.organization_id=? AND a.enabled=1 ORDER BY l.min_qty,l.id""",
            (oid,),
        )
    ]
    every = [l["id"] for l in levels]
    grants = {}
    for r in c.execute(
        """SELECT g.membership_id,g.level_id,g.enabled FROM buying_grants g
        JOIN organization_memberships m ON m.id=g.membership_id WHERE m.organization_id=?""",
        (oid,),
    ):
        grants.setdefault(r["membership_id"], {})[r["level_id"]] = r["enabled"]
    items = []
    for r in c.execute(
        """SELECT m.id,u.full_name,m.role FROM organization_memberships m JOIN users u ON u.id=m.user_id
        WHERE m.organization_id=? AND m.status='active' AND u.is_active=1
        AND m.role IN ('organization_admin','procurement_agent','employee') ORDER BY u.full_name,m.id""",
        (oid,),
    ):
        own = grants.get(r["id"])
        if r["role"] == "organization_admin" or (r["role"] == "procurement_agent" and own is None):
            allowed = every
        else:
            allowed = [l for l in every if (own or {}).get(l)]
        items.append({**dict(r), "levels": allowed})
    return {"levels": levels, "items": items}


def set_member_levels(c, uid, oid, membership, chosen):
    state = members(c, uid, oid)
    member = next((m for m in state["items"] if m["id"] == membership), None)
    every = [l["id"] for l in state["levels"]]
    if member is None or member["role"] == "organization_admin":
        raise ValidationError("سطح خرید این عضو قابل تغییر نیست")
    if not isinstance(chosen, list) or any(type(x) is not int or x not in every for x in chosen):
        raise ValidationError("سطح انتخاب‌شده برای سازمان شما فعال نیست")
    for level in every:
        c.execute(
            """INSERT INTO buying_grants(membership_id,level_id,enabled) VALUES(?,?,?)
            ON CONFLICT(membership_id,level_id) DO UPDATE SET enabled=excluded.enabled""",
            (membership, level, int(level in chosen)),
        )
    return members(c, uid, oid)


# Staff side: every organization order, and the only allowed moves between states.
STATUS = {
    "new": "ثبت‌شده",
    "confirmed": "تأییدشده",
    "shipped": "ارسال‌شده",
    "delivered": "تحویل‌شده",
    "cancelled": "لغوشده",
}
MOVES = {
    "new": ("confirmed", "cancelled"),
    "confirmed": ("shipped", "cancelled"),
    "shipped": ("delivered",),
    "delivered": (),
    "cancelled": (),
}


def staff_orders(c, status, page):
    where, args = "", ()
    if status:
        if status not in STATUS:
            raise ValidationError("وضعیت نامعتبر است")
        where, args = " WHERE b.status=?", (status,)
    total = c.execute("SELECT COUNT(*) FROM buying_orders b" + where, args).fetchone()[0]
    rows = c.execute(
        """SELECT b.id,b.created_at,b.updated_at,b.organization_name,b.level_name,b.quantity,b.amount_minor,
        b.status,b.staff_note,p.title_fa,p.sku,p.currency,u.full_name AS buyer,u.phone
        FROM buying_orders b JOIN products p ON p.id=b.product_id JOIN users u ON u.id=b.user_id"""
        + where
        + " ORDER BY b.id DESC LIMIT ? OFFSET ?",
        args + (SIZE, (page - 1) * SIZE),
    )
    counts = {
        r["status"]: r["n"]
        for r in c.execute("SELECT status,COUNT(*) AS n FROM buying_orders GROUP BY status")
    }
    return {
        "items": [{**dict(r), "next": list(MOVES[r["status"]])} for r in rows],
        "counts": counts,
        "total": total,
        "page": page,
        "pages": (total + SIZE - 1) // SIZE,
    }


def move_order(c, actor, oid, status, note):
    row = c.execute("SELECT * FROM buying_orders WHERE id=?", (oid,)).fetchone()
    if not row:
        raise ValidationError("سفارش یافت نشد")
    if status not in MOVES[row["status"]]:
        raise ConflictError("این تغییر وضعیت از وضعیت فعلی سفارش ممکن نیست")
    note = str(note or "").strip()[:500]
    if status == "cancelled" and len(note) < 3:
        raise ValidationError("برای لغو، دلیل را بنویسید")
    c.execute(
        "UPDATE buying_orders SET status=?,staff_note=?,handled_by=?,updated_at=? WHERE id=?",
        (status, note or row["staff_note"], actor, datetime.now(timezone.utc).isoformat(), oid),
    )
    notify(
        c,
        row["user_id"],
        "org_order",
        f"سفارش سازمانی {oid}: {STATUS[status]}",
        note or None,
        "/org",
    )
    return {"id": oid, "status": status}


def history(c, uid, oid, page):
    if not c.execute(MEMBERS + " AND o.id=?", (uid, oid)).fetchone():
        raise PermissionError_(DENIED)
    base = f""" FROM buying_orders b JOIN ({MEMBERS}) x ON {VISIBLE}
    JOIN products p ON p.id=b.product_id
    WHERE b.organization_id=?"""
    args = (uid, oid)
    total = c.execute("SELECT COUNT(*)" + base, args).fetchone()[0]
    rows = c.execute(
        """SELECT b.id,b.created_at,b.level_name,b.quantity,b.amount_minor,b.status,b.staff_note,p.title_fa,p.currency"""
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
    if not 1 <= qty <= 1000000 or not 8 <= len(key) <= 128:
        raise ValidationError("تعداد یا کلید درخواست نامعتبر است")
    earlier = c.execute(
        "SELECT level_id FROM buying_orders WHERE user_id=? AND request_key=?", (uid, key)
    ).fetchone()
    if level is None:
        # A retry keeps the level it was first recorded with, even if prices changed since.
        level = earlier["level_id"] if earlier else level_for(c, uid, oid, product, qty)
    info = quote(c, uid, oid, level, product)
    if qty < info["min_qty"]:
        raise ValidationError(f"این قیمت از {info['min_qty']} عدد به بالاست")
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
    if not earlier:
        for admin in c.execute(
            "SELECT id FROM users WHERE role='admin' AND is_active=1"
        ).fetchall():
            notify(
                c,
                admin["id"],
                "org_order",
                f"سفارش سازمانی تازه از {info['organization_name']}",
                f"شمارهٔ {row['id']}، تعداد {qty}",
                "/admin/org-orders",
            )
    return {"order_id": row["id"]}

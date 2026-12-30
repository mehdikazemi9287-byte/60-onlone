from flask import Blueprint, request
from app.api.v1.infra_admin import admin, number, required, private
from app.api.v1.admin_content import assert_admin, body
from app.core.deps import current_user, get_db, require_auth
from app.core.errors import ValidationError, PermissionError_, AuthenticationError
from app.services import buying_levels

buying = Blueprint("buying", __name__, url_prefix="/api/v1/buying")
buying.after_request(private)


@admin.post("/levels")
@require_auth("admin")
def level_create():
    with get_db().write_transaction() as c:
        assert_admin(c)
        d = body()
        name = required(d, "name")
        if d.get("min_qty") in (None, ""):
            c.execute(
                "INSERT INTO buying_levels(name) VALUES(?) ON CONFLICT(name) DO NOTHING",
                (name,),
            )
        else:
            c.execute(
                """INSERT INTO buying_levels(name,min_qty) VALUES(?,?)
                ON CONFLICT(name) DO UPDATE SET min_qty=excluded.min_qty""",
                (name, number(d["min_qty"])),
            )
        return {
            "id": c.execute(
                "SELECT id FROM buying_levels WHERE name=?", (name,)
            ).fetchone()["id"]
        }


@admin.post("/prices")
@require_auth("admin")
def price_set():
    d = body()
    with get_db().write_transaction() as c:
        assert_admin(c)
        c.execute(
            """INSERT INTO buying_prices(level_id,product_id,amount_minor) VALUES(?,?,?)
        ON CONFLICT(level_id,product_id) DO UPDATE SET amount_minor=excluded.amount_minor""",
            tuple(number(d.get(k)) for k in ("level", "product", "amount_minor")),
        )
    return {"saved": True}


@admin.post("/access")
@require_auth("admin")
def grant():
    d = body()
    oid, level = number(d.get("organization")), number(d.get("level"))
    enabled = int(d.get("enabled") == "on")
    with get_db().write_transaction() as c:
        assert_admin(c)
        if d.get("membership"):
            mid = number(d["membership"])
            if not c.execute(
                "SELECT id FROM organization_memberships WHERE id=? AND organization_id=? AND role IN ('employee','procurement_agent') AND status='active'",
                (mid, oid),
            ).fetchone():
                raise ValidationError("عضویت نامعتبر")
            c.execute(
                """INSERT INTO buying_grants(membership_id,level_id,enabled) VALUES(?,?,?)
            ON CONFLICT(membership_id,level_id) DO UPDATE SET enabled=excluded.enabled""",
                (mid, level, enabled),
            )
        else:
            c.execute(
                """INSERT INTO buying_access(organization_id,level_id,enabled) VALUES(?,?,?)
            ON CONFLICT(organization_id,level_id) DO UPDATE SET enabled=excluded.enabled""",
                (oid, level, enabled),
            )
    return {"saved": True}


@buying.get("/<int:oid>/<int:level>/<int:product>")
@require_auth()
def price(oid, level, product):
    with get_db().read_transaction() as c:
        return buying_levels.quote(c, current_user()["id"], oid, level, product)


@buying.post("/orders")
@require_auth()
def place():
    d = body()
    with get_db().write_transaction() as c:
        return buying_levels.order(
            c,
            current_user()["id"],
            number(d.get("organization")),
            number(d["level"]) if d.get("level") else None,
            number(d.get("product")),
            number(d.get("quantity")),
            request.headers.get("Idempotency-Key", "")
        )


@buying.errorhandler(AuthenticationError)
@buying.errorhandler(PermissionError_)
def denied(_error):
    return PermissionError_(buying_levels.DENIED).to_dict(), 403


@buying.before_request
def check_identifiers():
    if any(
        isinstance(v, int) and not 0 < v < 2**63
        for v in (request.view_args or {}).values()
    ):
        raise PermissionError_(buying_levels.DENIED)


@buying.get("/me")
@require_auth()
def me():
    with get_db().read_transaction() as c:
        return buying_levels.memberships(c, current_user()["id"])


@buying.get("/<int:oid>/products", defaults={"level": None})
@buying.get("/<int:oid>/<int:level>/products")
@require_auth()
def products(oid, level):
    with get_db().read_transaction() as c:
        return buying_levels.listing(
            c,
            current_user()["id"],
            oid,
            level,
            request.args.get("q", "").strip()[:150],
            request.args.get("category", ""),
            number(request.args.get("page", 1)),
            request.args.get("show") or "priced",
            request.args.get("brand", "")[:120],
            request.args.get("origin", "")[:60],
        )


@buying.post("/<int:oid>/inquiries")
@require_auth()
def inquire(oid):
    with get_db().write_transaction() as c:
        result = buying_levels.inquire(
            c, current_user()["id"], oid, body(), request.headers.get("Idempotency-Key", "")
        )
    return result, 201 if result["created"] else 200


@buying.get("/<int:oid>/inquiry-good/<path:slug>")
@require_auth()
def inquiry_good(oid, slug):
    with get_db().read_transaction() as c:
        return buying_levels.inquiry_good(c, current_user()["id"], oid, slug)


@buying.get("/<int:oid>/requests")
@require_auth()
def my_requests(oid):
    with get_db().read_transaction() as c:
        return buying_levels.requests(c, current_user()["id"], oid)


@buying.get("/<int:oid>/orders")
@require_auth()
def orders(oid):
    with get_db().read_transaction() as c:
        return buying_levels.history(
            c, current_user()["id"], oid, number(request.args.get("page", 1))
        )


@buying.get("/<int:oid>/members")
@require_auth()
def members(oid):
    with get_db().read_transaction() as c:
        return buying_levels.members(c, current_user()["id"], oid)


@buying.post("/<int:oid>/members/<int:membership>")
@require_auth()
def member_levels(oid, membership):
    with get_db().write_transaction() as c:
        return buying_levels.set_member_levels(
            c, current_user()["id"], oid, membership, body().get("levels")
        )


@admin.get("/buying-orders")
@require_auth("admin")
def staff_orders():
    with get_db().read_transaction() as c:
        assert_admin(c)
        return buying_levels.staff_orders(
            c, request.args.get("status", ""), number(request.args.get("page", 1))
        )


@admin.post("/buying-orders/<int:order_id>")
@require_auth("admin")
def staff_move(order_id):
    d = body()
    with get_db().write_transaction() as c:
        assert_admin(c)
        return buying_levels.move_order(
            c, current_user()["id"], order_id, d.get("status"), d.get("note")
        )


@admin.get("/buying-prices")
@require_auth("admin")
def price_table():
    """Products with their price at every level, and which organization holds which level."""
    page = number(request.args.get("page", 1))
    with get_db().read_transaction() as c:
        assert_admin(c)
        where, args = "p.is_active=1", []
        for word in request.args.get("q", "").strip()[:120].split():
            needle = "%" + word.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%"
            where += " AND (LOWER(p.title_fa) LIKE LOWER(?) ESCAPE '!' OR LOWER(p.sku) LIKE LOWER(?) ESCAPE '!')"
            args += [needle, needle]
        if request.args.get("priced") == "1":
            where += " AND EXISTS (SELECT 1 FROM buying_prices b WHERE b.product_id=p.id)"
        total = c.execute(f"SELECT COUNT(*) FROM products p WHERE {where}", args).fetchone()[0]
        items = [
            {**dict(r), "prices": {}}
            for r in c.execute(
                f"SELECT p.id,p.title_fa,p.sku FROM products p WHERE {where} ORDER BY p.id DESC LIMIT 25 OFFSET ?",
                [*args, (page - 1) * 25],
            )
        ]
        by_id = {i["id"]: i for i in items}
        if by_id:
            marks = ",".join("?" * len(by_id))
            for r in c.execute(
                f"SELECT product_id,level_id,amount_minor FROM buying_prices WHERE product_id IN ({marks})",
                list(by_id),
            ):
                by_id[r["product_id"]]["prices"][str(r["level_id"])] = r["amount_minor"]
        return {
            "items": items,
            "total": total,
            "page": page,
            "pages": (total + 24) // 25,
            "levels": [
                dict(r)
                for r in c.execute("SELECT id,name,min_qty FROM buying_levels ORDER BY min_qty,id")
            ],
            "organizations": [
                {
                    **dict(o),
                    "levels": [
                        r["level_id"]
                        for r in c.execute(
                            "SELECT level_id FROM buying_access WHERE organization_id=? AND enabled=1",
                            (o["id"],),
                        )
                    ],
                }
                for o in c.execute(
                    "SELECT id,legal_name AS name FROM organizations WHERE status='active' ORDER BY legal_name"
                ).fetchall()
            ],
        }


@admin.get("/lead-options")
@require_auth("admin")
def lead_options():
    with get_db().read_transaction() as c:
        assert_admin(c)

        def rows(sql, args=()):
            return [dict(r) for r in c.execute(sql, args)]

        term = request.args.get("q", "").strip()[:120]
        needle = (
            "%" + term.replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%"
        )
        return {
            "owners": rows(
                "SELECT id,full_name AS name FROM users u WHERE is_active=1 AND (role='admin' OR EXISTS (SELECT 1 FROM staff_role_assignments s WHERE s.user_id=u.id AND s.role='sales' AND s.revoked_at IS NULL)) ORDER BY full_name"
            ),
            "levels": rows("SELECT id,name,min_qty FROM buying_levels ORDER BY min_qty,name"),
            "organizations": rows(
                "SELECT id,legal_name AS name FROM organizations WHERE status='active' ORDER BY legal_name"
            ),
            "members": rows(
                """SELECT m.id,m.organization_id,u.full_name AS name FROM organization_memberships m
            JOIN users u ON u.id=m.user_id JOIN organizations o ON o.id=m.organization_id
            WHERE m.role IN ('employee','procurement_agent') AND m.status='active' AND u.is_active=1 AND o.status='active' ORDER BY u.full_name"""
            ),
            "products": rows(
                """SELECT id,title_fa AS name,sku FROM products WHERE is_active=1 AND
            (LOWER(title_fa) LIKE LOWER(?) ESCAPE '!' OR LOWER(sku) LIKE LOWER(?) ESCAPE '!') ORDER BY id LIMIT 50""",
                (needle, needle),
            ),
        }

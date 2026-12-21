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
        name = required(body(), "name")
        c.execute(
            "INSERT INTO buying_levels(name) VALUES(?) ON CONFLICT(name) DO NOTHING",
            (name,),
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
                "SELECT id FROM organization_memberships WHERE id=? AND organization_id=? AND role='employee' AND status='active'",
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
            *(
                number(d.get(k))
                for k in ("organization", "level", "product", "quantity")
            ),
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
        )


@buying.get("/<int:oid>/orders")
@require_auth()
def orders(oid):
    with get_db().read_transaction() as c:
        return buying_levels.history(
            c, current_user()["id"], oid, number(request.args.get("page", 1))
        )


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
                "SELECT id,full_name AS name FROM users WHERE role='admin' AND is_active=1 ORDER BY full_name"
            ),
            "levels": rows("SELECT id,name FROM buying_levels ORDER BY name"),
            "organizations": rows(
                "SELECT id,legal_name AS name FROM organizations WHERE status='active' ORDER BY legal_name"
            ),
            "members": rows(
                """SELECT m.id,m.organization_id,u.full_name AS name FROM organization_memberships m
            JOIN users u ON u.id=m.user_id JOIN organizations o ON o.id=m.organization_id
            WHERE m.role='employee' AND m.status='active' AND u.is_active=1 AND o.status='active' ORDER BY u.full_name"""
            ),
            "products": rows(
                """SELECT id,title_fa AS name,sku FROM products WHERE is_active=1 AND
            (LOWER(title_fa) LIKE LOWER(?) ESCAPE '!' OR LOWER(sku) LIKE LOWER(?) ESCAPE '!') ORDER BY id LIMIT 50""",
                (needle, needle),
            ),
        }

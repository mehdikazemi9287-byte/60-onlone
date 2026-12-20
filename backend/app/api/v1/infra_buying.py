from flask import Blueprint, request
from app.api.v1.infra_admin import admin, number, required, private
from app.api.v1.admin_content import assert_admin, body
from app.core.deps import current_user, get_db, require_auth
from app.core.errors import ValidationError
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

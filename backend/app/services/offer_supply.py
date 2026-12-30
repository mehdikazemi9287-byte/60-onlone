"""How an offer is sold and shipped (migration 0118): sale unit, units per pack, shipping scope.

The price basis is always the good's base unit; units_per_pack only describes the pack and checks multiples.
Anything the supplier did not enter stays None («اعلام نشده»): nothing is guessed.
"""
from __future__ import annotations

from app.core.errors import ValidationError
from app.services import sale_eligibility

UNITS = {"piece": "عدد", "pack": "بسته", "carton": "کارتن", "kg": "کیلوگرم"}
SCOPES = ("country", "provinces")
FIELDS = ("sale_unit", "units_per_pack", "ship_scope", "ship_provinces")


def clean(data: dict) -> dict:
    unit, per, scope = (data.get(k) or None for k in FIELDS[:3])
    slugs = data.get("ship_provinces") or []
    if unit is not None and unit not in UNITS:
        raise ValidationError("واحد فروش نامعتبر است")
    if data.get("units_per_pack") == 0 or per is not None and (isinstance(per, bool) or not isinstance(per, int) or not 1 <= per <= 100_000):
        raise ValidationError("تعداد در بسته باید عدد صحیح ۱ یا بیشتر باشد")
    if per is not None and unit not in ("pack", "carton"):
        raise ValidationError("تعداد در بسته فقط برای واحد «بسته» یا «کارتن» است")
    if scope is not None and scope not in SCOPES:
        raise ValidationError("محدودهٔ ارسال نامعتبر است")
    if not isinstance(slugs, list) or not all(isinstance(x, str) for x in slugs):
        raise ValidationError("استان‌های ارسال نامعتبر است")
    if scope == "provinces" and not slugs:
        raise ValidationError("دست‌کم یک استان را برای ارسال انتخاب کنید")
    return {"sale_unit": unit, "units_per_pack": per, "ship_scope": scope,
            "ship_provinces": sorted(set(slugs)) if scope == "provinces" else []}


def provinces(conn) -> list[dict]:
    return [dict(r) for r in conn.execute("SELECT slug, name_fa FROM network_provinces ORDER BY sort_order, id")]


def of_offer(conn, offer_id: int) -> list[str]:
    return [r["slug"] for r in conn.execute(
        "SELECT p.slug FROM seller_offer_provinces x JOIN network_provinces p ON p.id=x.province_id WHERE x.offer_id=? ORDER BY p.slug", (offer_id,))]


def save(conn, offer_id: int, value: dict) -> None:
    ids = []
    for slug in value["ship_provinces"]:
        row = conn.execute("SELECT id FROM network_provinces WHERE slug=?", (slug,)).fetchone()
        if row is None:
            raise ValidationError("استان ارسال شناخته نشد")
        ids.append(row["id"])
    conn.execute("UPDATE seller_offers SET sale_unit=?, units_per_pack=?, ship_scope=? WHERE id=?",
                 (value["sale_unit"], value["units_per_pack"], value["ship_scope"], offer_id))
    # The list mirrors the form, like the price tiers; the previous list stays in offer_events.
    conn.execute("DELETE FROM seller_offer_provinces WHERE offer_id=?", (offer_id,))
    for pid in ids:
        conn.execute("INSERT INTO seller_offer_provinces (offer_id, province_id) VALUES (?,?)", (offer_id, pid))


def organization_offers_sql() -> str:
    """Live offers an organization can be supplied from (alias so, supplier s, location sl)."""
    prov = ",".join(f"'{p}'" for p in sale_eligibility.allowed_provenance())
    return f"""seller_offers so JOIN suppliers s ON s.id=so.supplier_id AND s.status='active'
        JOIN supplier_locations sl ON sl.id=so.supplier_location_id
        WHERE so.status='active' AND so.channel IN ('organization','both')
        AND so.provenance IN ({prov}) AND s.provenance IN ({prov})"""


def for_products(conn, product_ids: list[int]) -> dict[int, dict]:
    """{product_id: supply facts}, only where exactly one live offer exists: with several suppliers the organization
    price does not say who will deliver, so no name, pack or origin is claimed. Never a phone number."""
    if not product_ids:
        return {}
    marks = ",".join("?" * len(product_ids))
    found: dict[int, list] = {}
    for r in conn.execute(
            f"""SELECT so.id, so.product_id, so.sale_unit, so.units_per_pack, so.ship_scope, so.lead_time_days,
                COALESCE(s.shop_title, s.display_name) AS supplier_name, sl.province, sl.city,
                EXISTS (SELECT 1 FROM shop_licences l WHERE l.supplier_id=s.id AND l.status='approved') AS checked
                FROM {organization_offers_sql()} AND so.product_id IN ({marks})""", tuple(product_ids)):
        found.setdefault(r["product_id"], []).append(r)
    out = {}
    for pid, rows in found.items():
        if len(rows) != 1:
            continue
        r = rows[0]
        names = [x["name_fa"] for x in conn.execute(
            "SELECT p.name_fa FROM seller_offer_provinces x JOIN network_provinces p ON p.id=x.province_id "
            "WHERE x.offer_id=? ORDER BY p.sort_order, p.id", (r["id"],))] if r["ship_scope"] == "provinces" else []
        out[pid] = {"supplier_name": r["supplier_name"], "documents_checked": bool(r["checked"]),
                    "sale_unit": r["sale_unit"], "sale_unit_fa": UNITS.get(r["sale_unit"]),
                    "units_per_pack": r["units_per_pack"], "ship_scope": r["ship_scope"], "ship_provinces": names,
                    "origin_province": r["province"], "origin_city": r["city"], "lead_time_days": r["lead_time_days"]}
    return out


def check_multiple(conn, product_id: int, quantity: int) -> None:
    fact = for_products(conn, [product_id]).get(product_id)
    per = fact and fact["units_per_pack"]
    if per and quantity % per:
        raise ValidationError(f"این کالا در {fact['sale_unit_fa']} {per} عددی فروخته می‌شود؛ تعداد باید مضرب {per} باشد")

"""Customer-facing marketplace catalog: taxonomy, typed search, product (family/variant) detail, offers.

Only REAL products, offers and sellers are shown (TEST as well in isolated COMMERCE_TEST_MODE);
DEMO rows never reach a customer. Prices exist only where a verified offer exists — otherwise the
product is shown with a quote/purchase-request call to action, never a guessed price.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from app.services import test_catalog
from app.services import launch_policy
import threading
from dataclasses import dataclass, field

from app.core.errors import NotFoundError, ValidationError
from app.services import sale_eligibility as se
from app.services import sale_category_policy as scp
from app.services import product_channel_policy as policy
from app.services import text_norm as tn

MAX_PAGE_SIZE = 48
_CACHE: dict = {}
_LOCK = threading.Lock()
_BUILD = threading.Lock()
STALE_WHILE_BUILDING_FROM = 3000  # SKUs; smaller catalogues rebuild in milliseconds, so everyone just waits


def _prov_sql() -> str:
    return ",".join(f"'{p}'" for p in se.allowed_provenance())


def _json(raw, default):
    try:
        return json.loads(raw) if raw else default
    except (TypeError, ValueError):
        return default


@dataclass
class Sku:
    id: int
    slug: str
    sku: str | None
    title: str
    brand: str | None
    variant_id: int
    family_id: int | None
    family_slug: str | None
    family_title: str
    category_id: int | None
    label: str | None
    attributes: dict
    images: list
    description: str
    specs: dict
    provenance: str
    created: str
    supply_channel: str = "both"
    search: dict = field(default_factory=dict)


def _signature(conn) -> tuple:
    return tuple(conn.execute(
        """SELECT (SELECT COUNT(*)||':'||COALESCE(MAX(id),0) FROM products),
                  (SELECT COALESCE(MAX(updated_at),'') FROM master_products),
                  (SELECT COUNT(*)||':'||COALESCE(MAX(updated_at),'') FROM product_families),
                  (SELECT COUNT(*)||':'||COALESCE(MAX(updated_at),'') FROM seller_offers),
                  (SELECT COUNT(*)||':'||COALESCE(SUM(admin_row_version),0) FROM categories), (SELECT COUNT(*)||':'||COALESCE(MAX(updated_at),'') FROM catalog_publications WHERE is_visible=1), (SELECT COUNT(*) FROM supplier_users)""").fetchone()) + se.allowed_provenance()


def _load(conn) -> dict:
    sig = _signature(conn)
    with _LOCK:
        if _CACHE.get("sig") == sig:
            return _CACHE["data"]
        previous = _CACHE.get("data")
        # Never reuse an index built under another provenance rule (e.g. TEST rows).
        reusable = previous is not None and _CACHE["sig"][-len(se.allowed_provenance()):] == se.allowed_provenance() \
            and len(previous["skus"]) >= STALE_WHILE_BUILDING_FROM
    if not _BUILD.acquire(blocking=not reusable):
        return previous  # another request is already rebuilding this large index
    try:
        with _LOCK:
            if _CACHE.get("sig") == sig:
                return _CACHE["data"]
        return _build(conn, sig)
    finally:
        _BUILD.release()


def openable_ids(conn) -> set[int]:
    """Ids whose product page answers: the same provenance rule as _build, publications negative.

    Any list that links to /products/<slug> must stay inside this set, otherwise its cards end in 404."""
    prov = _prov_sql()
    return {r["id"] for r in conn.execute(f"""
        SELECT p.id FROM products p JOIN master_products m ON m.id=p.master_product_id
        LEFT JOIN product_families f ON f.id=m.family_id
        WHERE p.is_active=1 AND m.status='active' AND ((p.provenance IN ({prov}) AND m.provenance IN ({prov}))
              OR m.id IN (SELECT master_product_id FROM test_catalog WHERE kind='good'))
          AND (f.id IS NULL OR f.provenance IN ({prov}))
        UNION ALL SELECT -m.id FROM catalog_publications cp JOIN master_products m ON m.id=cp.master_product_id
        WHERE cp.is_visible=1 AND m.status='active' AND m.provenance IN ({prov})""")}


def _build(conn, sig) -> dict:
    cats = {r["id"]: dict(r) for r in conn.execute("SELECT id, slug, name_fa, parent_id, level, sort_order, image_url FROM categories")}
    prov = _prov_sql()
    skus: list[Sku] = []
    for r in conn.execute(f"""
            SELECT p.id, p.slug, p.sku, p.provenance, p.created_at, p.category_id AS legacy_cat,
                   m.id AS vid, m.canonical_name_fa, m.brand, m.variant_label, m.attributes_json, m.image_urls_json,
                   m.description_fa, m.specifications_json, m.product_type,
                   f.id AS fid, f.slug AS fslug, f.title_fa AS ftitle, f.category_id AS fcat,dp.supply_channel AS policy_channel
            FROM products p JOIN master_products m ON m.id = p.master_product_id
            LEFT JOIN product_families f ON f.id = m.family_id
            LEFT JOIN direct_product_profiles dp ON dp.master_product_id=m.id
            WHERE p.is_active = 1 AND m.status='active' AND ((p.provenance IN ({prov}) AND m.provenance IN ({prov}))
                   OR m.id IN (SELECT master_product_id FROM test_catalog WHERE kind='good'))
              AND (f.id IS NULL OR f.provenance IN ({prov}))"""):
        skus.append(Sku(
            id=r["id"], slug=r["slug"], sku=r["sku"], title=r["canonical_name_fa"], brand=tn.canonical_brand(r["brand"]),
            variant_id=r["vid"], family_id=r["fid"], family_slug=r["fslug"], family_title=r["ftitle"] or r["canonical_name_fa"],
            category_id=r["fcat"] or r["legacy_cat"], label=r["variant_label"], attributes=_json(r["attributes_json"], {}),
            images=[u for u in _json(r["image_urls_json"], []) if isinstance(u, str)], description=r["description_fa"] or "",
            specs=_json(r["specifications_json"], {}), provenance=r["provenance"], created=r["created_at"] or "",supply_channel=r["policy_channel"] or "both"))
    # Published inquiry-only masters have no invented commerce product/offer.
    for r in conn.execute(f"""SELECT m.*,cp.slug,c.id AS catalog_category_id,dp.supply_channel AS policy_channel,
                    COALESCE(dp.sku,(SELECT i.identifier_value FROM product_identifiers_legacy i WHERE i.master_product_id=m.id AND i.identifier_type='SUPPLIER_SKU' AND i.is_active=1 ORDER BY i.id LIMIT 1)) AS source_sku
             FROM catalog_publications cp JOIN master_products m ON m.id=cp.master_product_id LEFT JOIN direct_product_profiles dp ON dp.master_product_id=m.id
             LEFT JOIN categories c ON c.slug=cp.category_slug
             WHERE cp.is_visible=1 AND m.status='active' AND m.provenance IN ({prov})
               AND NOT EXISTS (SELECT 1 FROM products p WHERE p.master_product_id=m.id AND p.is_active=1)"""):
        # Keep raw provenance out of UI specifications; no guessed attributes.
        unit_specs = {k:v for k,v in {'unit':r['unit'],'package_quantity':r['package_quantity'],'net_quantity':r['net_quantity']}.items() if v is not None}
        sources = _json(r['specifications_json'],{}).get('pdf_catalog',{}).get('sources',[])
        if sources and sources[0].get('supplier'):
            unit_specs['تأمین‌کننده منبع'] = sources[0]['supplier']
        skus.append(Sku(id=-int(r['id']),slug=r['slug'],sku=r['source_sku'],title=r['canonical_name_fa'],brand=tn.canonical_brand(r['brand']) if r['brand'] else None,variant_id=r['id'],family_id=None,family_slug=None,family_title=r['canonical_name_fa'],category_id=r['catalog_category_id'],label=r['variant'],attributes={k:v for k,v in {'variant':r['variant'],'size':r['size_label'],'net_quantity':r['net_quantity']}.items() if v is not None},images=[u for u in _json(r['image_urls_json'],[]) if isinstance(u,str)],description=r['description_fa'] or '',specs=unit_specs,provenance=r['provenance'],created=r['created_at'] or '',supply_channel=r['policy_channel'] or 'both'))
    sellers: dict[int, set] = {}
    for r in conn.execute(f"""SELECT so.product_id, s.display_name FROM seller_offers so JOIN suppliers s ON s.id=so.supplier_id
                              WHERE so.status='active' AND s.status='active' AND so.provenance IN ({prov}) AND s.provenance IN ({prov}) AND {policy.offer_sql('so.product_id','so.channel')}"""):
        sellers.setdefault(r["product_id"], set()).add(r["display_name"])
    for s in skus:
        path = category_path(cats, s.category_id)
        s.search = {
            "title": tn.normalize(s.title), "title_c": tn.compact(s.title), "fam": tn.normalize(s.family_title),
            "brand": tn.normalize(s.brand) + " " + " ".join(k for k, v in tn.BRAND_ALIASES.items() if v == s.brand), "cat": " ".join(tn.normalize(c["name_fa"]) for c in path),
            "sku": tn.normalize(s.sku), "variant": tn.normalize(s.label or ""), "source_supplier": tn.normalize(s.specs.get("تأمین‌کننده منبع")),
            "attrs": " ".join(tn.normalize(str(v)) for v in s.attributes.values()),
            "seller": " ".join(tn.normalize(x) for x in sellers.get(s.id, ())),
            "path_ids": {c["id"] for c in path}, "path_slugs": {c["slug"] for c in path},
        }
        s.search["words"] = set(" ".join(v for k, v in s.search.items() if isinstance(v, str)).split())
    index: dict[str, set] = {}
    for s in skus:
        for w in s.search["words"]:
            index.setdefault(w, set()).add(s.id)
    data = {"cats": cats, "skus": skus, "by_slug": {s.slug: s for s in skus}, "by_id": {s.id: s for s in skus},
            "index": index, "vocab": sorted(index)}
    with _LOCK:
        _CACHE.update(sig=sig, data=data)
    return data


def category_path(cats: dict, cat_id) -> list[dict]:
    out, seen = [], set()
    while cat_id and cat_id in cats and cat_id not in seen:
        seen.add(cat_id)
        out.append(cats[cat_id])
        cat_id = cats[cat_id]["parent_id"]
    return list(reversed(out))


# ── Offers ──

def _gross(net, vat_bps):
    from app.services.consumer_rights_service import gross
    return gross(net, vat_bps)


def offers_for(conn, sku_id: int, *, viewer_org_ids: tuple = (), viewer=None) -> list[dict]:
    """Offers of one SKU as THIS viewer may see them (price_entitlement is the rule).

    ``viewer`` is a price_entitlement.PriceViewer; ``viewer_org_ids`` (legacy/internal) are PURCHASING organization
    ids. Wholesale offers/tiers → purchasing members, platform staff, owning supplier. Contract tiers → that
    organization's purchasing members. An offer the viewer may not price keeps only seller/channel/stock_state:
    no price, list price, dates, order limits or exact stock — and it is ordered after the visible offers, so the
    order itself never says whether a hidden price is lower. Inquiry-only categories show no price at all."""
    from app.services import consumer_rights_service as _crs
    from app.services import price_entitlement as pe
    viewer = viewer if viewer is not None else pe.from_org_ids(viewer_org_ids)
    vat_bps = _crs.standard_vat_bps(conn)
    prov = _prov_sql()
    rows = conn.execute(f"""
        SELECT so.*, s.display_name AS seller, s.provenance AS seller_provenance, sl.city AS seller_city,
               (so.stock_quantity - so.stock_reserved) AS available,
               datetime(so.last_price_confirmed_at) >= datetime('now','-24 hours') AS price_fresh,
               datetime(so.last_inventory_confirmed_at) >= datetime('now','-24 hours') AS stock_fresh
        FROM seller_offers so JOIN suppliers s ON s.id = so.supplier_id
        LEFT JOIN supplier_locations sl ON sl.id = so.supplier_location_id
        WHERE so.product_id = ? AND so.status = 'active' AND s.status = 'active'
          AND so.provenance IN ({prov}) AND s.provenance IN ({prov}) AND {policy.offer_sql('so.product_id','so.channel')}
          AND (so.valid_until IS NULL OR so.valid_until >= date('now'))
        ORDER BY so.selling_price_minor, so.id""", (sku_id,)).fetchall()
    if not launch_policy.product_allowed(conn, sku_id):
        return []
    rows = [r for r in rows if launch_policy.supplier_allowed(conn, r["supplier_id"])]
    eligible = se.eligible_offer_conn(conn, sku_id)
    from app.services import inquiry_category_policy as inquiry
    inquiry_only = inquiry.product_inquiry_only(conn, sku_id)
    # One bounded query per 400 offers instead of one per offer (perf, PR #21); the privacy filters below are unchanged.
    tier_rows: dict = {}
    offer_ids = [row["id"] for row in rows]
    for start in range(0, len(offer_ids), 400):
        chunk = offer_ids[start:start + 400]
        marks = ",".join("?" for _ in chunk)
        for tier in conn.execute(f"""SELECT offer_id, channel, organization_id, min_qty, max_qty, unit_price_minor FROM offer_price_tiers
                                     WHERE offer_id IN ({marks}) AND datetime(confirmed_at) >= datetime('now','-24 hours')
                                     ORDER BY channel, min_qty""", chunk):
            tier_rows.setdefault(tier["offer_id"], []).append(tier)
    out = []
    for o in rows:
        scope=policy.effective(conn,sku_id,o["channel"])
        if scope is None:continue
        b2b_ok = viewer.sees_wholesale_of(o["supplier_id"])
        priced = o["pricing_mode"] in ("fixed", "bulk") and bool(o["price_fresh"]) and o["selling_price_minor"] > 0
        # Organization-only offer: its price is the wholesale (B2B) tier — only entitled viewers see it.
        b2b_hidden = "retail" not in policy.channels(scope) and not b2b_ok
        if b2b_hidden:
            priced = False
        if inquiry_only:
            # Inquiry-only category: no price of any kind (retail, wholesale, contract) for any viewer.
            priced = False
        stock_state = "unknown" if not o["stock_fresh"] else ("in_stock" if o["available"] > 0 else "out_of_stock")
        if o["pricing_mode"] == "out_of_stock":
            stock_state = "out_of_stock"
        tiers = {"retail": [], "organization": []}
        if not b2b_hidden and not inquiry_only:
            for t in tier_rows.get(o["id"], []):
                if t["channel"] not in policy.channels(scope):continue
                # A contract tier (organization_id set) is shown only to that organization's purchasing members, on ANY channel.
                if t["organization_id"] is not None and not viewer.sees_contract(t["organization_id"]):
                    continue
                if t["channel"] == "organization" and t["organization_id"] is None and not b2b_ok:
                    continue
                tiers[t["channel"]].append({"min_qty": t["min_qty"], "max_qty": t["max_qty"], "unit_price_minor": t["unit_price_minor"],
                                            "contract": bool(t["organization_id"])})
        exact_stock = bool(o["stock_fresh"]) and b2b_ok  # exact counts move with organization reservations
        out.append({
            "offer_id": o["id"], "seller": o["seller"], "seller_city": o["seller_city"], "pricing_mode": o["pricing_mode"],
            "channel": scope, "declared_channel":o["channel"], "allowed_channels":list(policy.channels(scope)), "price_minor": o["selling_price_minor"] if priced else None, "price_confirmed": priced,
            "stock_state": stock_state, "available": o["available"] if exact_stock else None,
            "min_order_quantity": None if b2b_hidden else (o["min_order_quantity"] or 1),
            "max_order_quantity": None if b2b_hidden else o["max_order_quantity"],
            "lead_time_days": o["lead_time_days"], "valid_until": None if b2b_hidden else o["valid_until"], "tiers": tiers,
            "provenance": o["provenance"], "eligible": bool(eligible and eligible["id"] == o["id"]),
            "price_hidden": b2b_hidden or inquiry_only, "inquiry_only": inquiry_only,
            "list_price_minor": o["selling_price_minor"] if (not b2b_hidden and not inquiry_only and o["pricing_mode"] in ("fixed", "bulk") and o["selling_price_minor"] > 0
                                                             and o["last_price_confirmed_at"]) else None,
            "list_price_at": None if (b2b_hidden or inquiry_only) else o["last_price_confirmed_at"],
            # Consumer law: the shown price must include VAT; price_minor stays the net used by checkout.
            "price_incl_vat_minor": _crs.gross(o["selling_price_minor"] if priced else None, vat_bps),
            "vat_bps": vat_bps,
        })
    # Visible offers keep price order; hidden ones go last, by id (no price side-channel).
    out.sort(key=lambda x: (x["price_hidden"], x["offer_id"] if x["price_hidden"] else 0))  # stable: visible keep SQL order
    return out


def availability_map(conn, sku_ids) -> dict[int, tuple[str, int | None]]:
    """Availability of many SKUs in two queries (same eligibility rule as sale_eligibility).
    Inquiry-only categories (inquiry_category_policy) are never "purchasable" and carry no price: "quote"."""
    from app.services import inquiry_category_policy as inquiry
    out = _availability_map(conn, sku_ids)
    for pid in test_catalog.goods(conn) & set(out):
        out[pid] = ("coming_soon", None)  # listed for the test only, never sold
    for pid in inquiry.inquiry_product_ids(conn, list(out)):
        if out[pid][0] != "coming_soon":
            out[pid] = ("quote", None)
    return out


def _availability_map(conn, sku_ids) -> dict[int, tuple[str, int | None]]:
    ids = list(sku_ids)
    if not ids:
        return {}
    # Admin launch scope (live since 2026-11-28): outside the scope = coming soon, inside only in-scope suppliers count.
    # Resolved in the same chunked queries as the unscoped path: one query per product did not scale.
    scoped = launch_policy.category_ids(conn) is not None
    visible = (launch_policy.visible_product_ids(conn) or set()) if scoped else None
    in_scope = _scope_supplier_sql(conn) if scoped else ""
    out = {i: ("no_offer", None) for i in ids}
    prov = _prov_sql()
    for chunk in (ids[i:i + 900] for i in range(0, len(ids), 900)):
        marks = ",".join("?" * len(chunk))
        for r in conn.execute(f"""SELECT DISTINCT so.product_id FROM seller_offers so JOIN suppliers s ON s.id=so.supplier_id
                                  WHERE so.product_id IN ({marks}) AND so.status='active' AND s.status='active'
                                    AND so.provenance IN ({prov}) AND s.provenance IN ({prov}) AND {policy.offer_sql('so.product_id','so.channel')}""", chunk):
            if not scoped:
                out[r[0]] = ("quote", None)
        if se.sales_enabled() or se._test_override_enabled():
            sql = se._sql().replace("WHERE so.product_id = ?", f"WHERE so.product_id IN ({marks}){in_scope}") \
                .replace("ORDER BY so.selling_price_minor ASC, so.id ASC\nLIMIT 1", "")
            for r in conn.execute(f"SELECT product_id, MIN(selling_price_minor) FROM ({sql.replace('SELECT so.id,', 'SELECT so.product_id, so.id,', 1)}) GROUP BY product_id", chunk):
                out[r[0]] = ("purchasable", int(r[1]))
        if scp.active():
            allowed = {r[0] for r in conn.execute(f"SELECT id FROM products WHERE id IN ({marks})" + scp.sql_condition("id"), chunk)}
            for i in chunk:
                if i not in allowed:
                    out[i] = ("coming_soon", None)
    if scoped:
        for i in ids:
            if i not in visible:
                out[i] = ("coming_soon", None)
    return out


def _scope_supplier_sql(conn) -> str:
    """AND-condition for the launch scope's suppliers; fails closed on a malformed list."""
    ids = launch_policy.read(conn).get("supplier_ids")
    safe = ids if isinstance(ids, list) and all(type(i) is int and i > 0 for i in ids) else []
    return " AND so.supplier_id IN (" + (",".join(str(i) for i in safe) or "NULL") + ")"


def list_price_map(conn, sku_ids, *, include_wholesale: bool = False) -> dict[int, dict]:
    """Latest known supplier/list price per SKU (with its confirmation date), independent of the 24-hour
    retail freshness rule. It is never a sale price: carts and orders use only eligible (live) offers.
    Only RETAIL-channel offers count unless ``include_wholesale`` (a viewer entitled to wholesale prices,
    price_entitlement): an organization-only offer's price is the wholesale price and never public.
    org_only = every listed offer is on the organization channel (bulk/B2B).
    Inquiry-only categories (inquiry_category_policy) never get a list price."""
    from app.services import inquiry_category_policy as inquiry
    out = _list_price_map(conn, sku_ids, include_wholesale=include_wholesale)
    for pid in inquiry.inquiry_product_ids(conn, list(out)):
        out.pop(pid, None)
    return {**source_price_map(conn, sku_ids), **out}  # a real offer price always wins


SOURCE_PRICE_DAYS = 3


def source_price_map(conn, ids) -> dict[int, dict]:
    """Prices read from the brand's own site (scripts/sync_pooya_protein.py) for goods with a sale SKU (positive ids)
    and for inquiry-only publications (negative ids).
    Informational only, and hidden once the reading is older than SOURCE_PRICE_DAYS."""
    wanted = set(ids)
    if not wanted:
        return {}
    from app.services import inquiry_category_policy as inquiry
    since = (datetime.now(timezone.utc) - timedelta(days=SOURCE_PRICE_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    scope, closed = launch_policy.category_ids(conn), inquiry.category_ids(conn)
    out: dict[int, dict] = {}
    for r in conn.execute("""SELECT cp.master_product_id AS mid, cp.verified_price_minor AS price, cp.updated_at AS at, c.id AS cat, dp.supply_channel AS channel, p.id AS sku_id
                             FROM catalog_publications cp LEFT JOIN categories c ON c.slug=cp.category_slug
                             LEFT JOIN direct_product_profiles dp ON dp.master_product_id=cp.master_product_id
                             LEFT JOIN products p ON p.master_product_id=cp.master_product_id AND p.is_active=1
                             WHERE cp.price_status='verified' AND cp.verified_price_minor IS NOT NULL AND cp.updated_at >= ?""", (since,)):
        key = r["sku_id"] or -r["mid"]
        if key not in wanted or r["channel"] == "organization" or (scope is not None and r["cat"] not in scope) or r["cat"] in closed:
            continue
        out[key] = {"price": int(r["price"]), "at": r["at"], "org_only": False, "source": True}
    return out


def _list_price_map(conn, sku_ids, *, include_wholesale: bool = False) -> dict[int, dict]:
    ids = list(sku_ids)
    scope_sql = policy.offer_sql('so.product_id', 'so.channel') if include_wholesale else policy.offer_sql('so.product_id', 'so.channel', 'retail')
    scope_cats = launch_policy.category_ids(conn)
    if scope_cats is not None:
        # Admin launch scope (/admin/launch) active: the cheapest list price among in-scope suppliers' offers, with
        # that offer's own date. scope_sql already hides wholesale-only offers from viewers not entitled to them.
        result: dict[int, dict] = {}
        prov, in_scope = _prov_sql(), _scope_supplier_sql(conn)
        for chunk in (ids[i:i + 900] for i in range(0, len(ids), 900)):
            marks = ",".join("?" * len(chunk))
            for r in conn.execute(f"""SELECT so.product_id, p.category_id, so.selling_price_minor, so.last_price_confirmed_at
                                      FROM seller_offers so JOIN suppliers s ON s.id=so.supplier_id JOIN products p ON p.id=so.product_id
                                      WHERE so.product_id IN ({marks}) AND so.status='active' AND s.status='active'
                                        AND so.provenance IN ({prov}) AND s.provenance IN ({prov}) AND {scope_sql}{in_scope}
                                        AND so.pricing_mode IN ('fixed','bulk') AND so.selling_price_minor > 0
                                        AND so.last_price_confirmed_at IS NOT NULL
                                        AND (so.valid_until IS NULL OR so.valid_until >= date('now'))
                                      ORDER BY so.selling_price_minor, so.id""", chunk):
                if r[1] in scope_cats and r[0] not in result:
                    result[r[0]] = {"price": int(r[2]), "at": r[3], "org_only": False}
        return result
    out: dict[int, dict] = {}
    prov = _prov_sql()
    for chunk in (ids[i:i + 900] for i in range(0, len(ids), 900)):
        marks = ",".join("?" * len(chunk))
        for r in conn.execute(f"""SELECT so.product_id, MIN(so.selling_price_minor) AS price, MAX(so.last_price_confirmed_at) AS at,
                                         MIN(CASE WHEN (so.channel = 'organization') OR EXISTS(SELECT 1 FROM products lp JOIN direct_product_profiles ld ON ld.master_product_id=lp.master_product_id WHERE lp.id=so.product_id AND ld.supply_channel='organization') THEN 1 ELSE 0 END) AS org_only
                                  FROM seller_offers so JOIN suppliers s ON s.id=so.supplier_id
                                  WHERE so.product_id IN ({marks}) AND so.status='active' AND s.status='active'
                                    AND so.provenance IN ({prov}) AND s.provenance IN ({prov}) AND {scope_sql}
                                    AND so.pricing_mode IN ('fixed','bulk') AND so.selling_price_minor > 0
                                    AND so.last_price_confirmed_at IS NOT NULL
                                    AND (so.valid_until IS NULL OR so.valid_until >= date('now'))
                                  GROUP BY so.product_id""", chunk):
            out[r[0]] = {"price": int(r[1]), "at": r[2], "org_only": bool(r[3])}
    return out


def _availability(conn, sku_id: int) -> tuple[str, int | None]:
    if sku_id in test_catalog.goods(conn):
        return "coming_soon", None  # listed for the test only, never sold
    if not scp.product_allowed(conn, sku_id):
        return "coming_soon", None  # LAUNCH V1 category lock: outside SALE_CATEGORY_ALLOWLIST
    from app.services import inquiry_category_policy as inquiry
    if inquiry.product_inquiry_only(conn, sku_id):
        return "quote", None  # inquiry-only category: price on request, never purchasable
    offer = se.eligible_offer_conn(conn, sku_id)
    if offer is not None and offer["id"]:
        return "purchasable", int(offer["selling_price_minor"])
    prov = _prov_sql()
    has = conn.execute(f"""SELECT so.pricing_mode FROM seller_offers so JOIN suppliers s ON s.id=so.supplier_id
                           WHERE so.product_id=? AND so.status='active' AND s.status='active'
                             AND so.provenance IN ({prov}) AND s.provenance IN ({prov}) AND {policy.offer_sql('so.product_id','so.channel')} LIMIT 1""", (sku_id,)).fetchone()
    return ("quote" if has else "no_offer"), None


def _card(conn, group: list[Sku], cats: dict, avail: dict | None = None, lists: dict | None = None) -> dict:
    rep = min(group, key=lambda s: s.id)
    avail = avail if avail is not None else availability_map(conn, [s.id for s in group])
    lists = lists if lists is not None else list_price_map(conn, [s.id for s in group])
    known = [lists[s.id] for s in group if s.id in lists]
    states = [(s, *avail[s.id]) for s in group]
    prices = [p for _, st, p in states if p is not None]
    purchasable = any(st == "purchasable" for _, st, _ in states)
    path = category_path(cats, rep.category_id)
    image = next((s.images[0] for s in sorted(group, key=lambda s: s.id) if s.images), None)
    return {
        "kind": "product", "id": rep.id, "slug": rep.slug, "sku": rep.sku, "master_product_id": rep.variant_id,
        "title_fa": rep.family_title if len(group) > 1 else rep.title, "brand_fa": rep.brand,
        # category_slug keeps its original meaning (the category-level node); leaf_slug is the deepest type.
        "category_slug": next((c["slug"] for c in path if c["level"] == "category"), path[-1]["slug"] if path else None),
        "category_name_fa": path[-1]["name_fa"] if path else None, "leaf_slug": path[-1]["slug"] if path else None,
        "category_path": [{"slug": c["slug"], "name_fa": c["name_fa"]} for c in path],
        "family_slug": rep.family_slug, "variant_count": len(group),
        "variant_labels": [s.label for s in sorted(group, key=lambda s: (s.attributes.get("weight_g") or s.attributes.get("volume_ml") or 0, s.id)) if s.label],
        "price_minor": min(prices) if prices else None, "price_from": len(prices) > 1, "currency": "IRR",
        "image_url": image, "image_emoji": None, "rating": None,
        "in_stock": purchasable, "purchasable": purchasable, "quantity_available": None,
        "availability": "purchasable" if purchasable else ("quote" if any(st == "quote" for _, st, _ in states)
                         else "coming_soon" if states and all(st == "coming_soon" for _, st, _ in states) else "no_offer"),
        "inquiry_only": not purchasable, "price_status": "verified" if prices else "pending",
        "provenance": rep.provenance,
        # Latest known supplier/list price — informational, not a sale price (see list_price_map).
        "list_price_minor": min(k["price"] for k in known) if known else None,
        "list_price_at": max(k["at"] for k in known) if known else None,
        # The brand's own published price (sync_pooya_protein), so pages may show it where other list prices stay hidden.
        "source_price_minor": min((k["price"] for k in known if k.get("source")), default=None),
        "org_only": all(s.supply_channel=="organization" for s in group),
        "allowed_channels":sorted({ch for item in group for ch in policy.channels(item.supply_channel)}),
        "supply_channel":rep.supply_channel,
    }


def _score(s: Sku, q_tokens: list[str], q_compact: str) -> int:
    d = s.search
    score = 0
    if q_compact and q_compact in d["title_c"]:
        score += 12
        if d["title_c"].startswith(q_compact):
            score += 4  # the query is the product's head noun («برنج …»), not a modifier («غذای کودک … برنج»)
    for t in q_tokens:
        best = 0
        if t in d["title"].split() or t in d["fam"].split():
            best = 5
        elif any(w.startswith(t) for w in d["title"].split()) and len(t) >= 2:
            best = 3
        if t in d["brand"].split() or (d["brand"] and t == d["brand"].replace(" ", "")):
            best = max(best, 5)
        if t == d["sku"] or t in d["sku"].split() or (len(t) >= 4 and t in d["sku"]):
            best = max(best, 8)
        if t in d["cat"].split():
            best = max(best, 3)
        if t in d["variant"].split() or t in d["attrs"].split():
            best = max(best, 2)
        if t in d["seller"].split():
            best = max(best, 1)
        if not best and len(t) >= 4 and any(len(w) >= 4 and tn.edit_distance_le1(t, w) for w in d["words"]):
            best = 1  # tolerate one typo
        if not best:
            return 0
        score += best
    return score


def _hide_locked() -> bool:
    """SALE_CATEGORY_HIDE_OTHERS=1 also hides locked categories from search/listing. Off by default:
    it changes what the protected homepage shows, so it needs the owner's explicit approval first."""
    import os
    try:
        from flask import current_app, has_app_context
        if has_app_context() and current_app.config.get("SALE_CATEGORY_HIDE_OTHERS") is not None:
            return bool(current_app.config.get("SALE_CATEGORY_HIDE_OTHERS"))
    except ImportError:  # pragma: no cover
        pass
    return os.environ.get("SALE_CATEGORY_HIDE_OTHERS") == "1"


def search(conn, *, q=None, category=None, brand=None, availability=None, sort="relevance", page=1, page_size=24,
           group: str = "family", size=None, min_price=None, max_price=None, filters: dict | None = None,
           wholesale_viewer: bool = False) -> dict:
    if page < 1 or not 1 <= page_size <= MAX_PAGE_SIZE:
        raise ValidationError("صفحه‌بندی نامعتبر است")
    if sort not in ("relevance", "newest", "price_asc", "price_desc", "name", "bestselling"):
        raise ValidationError("مرتب‌سازی نامعتبر است")
    data = _load(conn)
    q_tokens, q_compact = tn.tokens(q), tn.compact(q)
    hits: list[tuple[int, Sku]] = []
    pool = data["skus"]
    if q_tokens:
        pool = [data["by_id"][i] for i in sorted(_candidates(data, q_tokens))]
    visible = launch_policy.visible_product_ids(conn)  # admin launch scope (live since 2026-11-28)
    if visible is not None:
        pool = [s for s in pool if s.id in visible]
    if scp.active() and _hide_locked():
        allowed_cats = scp.allowed_category_ids(conn) or set()
        pool = [s for s in pool if s.category_id in allowed_cats]
    size_pool = []
    for s in pool:
        if category and category not in s.search["path_slugs"]:
            continue
        size_pool.append(s)
        if size and tn.normalize(s.label or "") != tn.normalize(size):
            continue
        if brand and tn.normalize(tn.canonical_brand(brand)) != tn.normalize(s.brand):
            continue
        score = _score(s, q_tokens, q_compact) if q_tokens else 1
        if score:
            hits.append((score, s))
    # Phase 6: typed attribute / seller / stock filters + facet counts (attr.<code>=… query args).
    from app.services import faceted_search_service as fsearch
    cat_id = next((cid for cid, c in data["cats"].items() if c["slug"] == category), None) if category else None
    hits, attribute_facets = fsearch.apply(conn, hits, fsearch.request_filters() if filters is None else filters, cat_id, availability_map)
    groups: dict = {}
    for score, s in hits:
        g = groups.setdefault(s.family_id if group == "family" and s.family_id else f"s{s.id}", {"score": 0, "skus": []})
        g["score"] = max(g["score"], score)
        g["skus"].append(s)
    cards = []
    sold = sold_quantities(conn) if sort == "bestselling" else None
    all_ids = [s.id for g in groups.values() for s in g["skus"]]
    avail, lists = availability_map(conn, all_ids), list_price_map(conn, all_ids, include_wholesale=wholesale_viewer)
    for g in groups.values():
        c = _card(conn, g["skus"], data["cats"], avail, lists)
        c["_score"], c["_created"] = g["score"], max(s.created for s in g["skus"])
        c["_sold"] = sum(sold.get(s.id, 0) for s in g["skus"]) if sold is not None else 0
        cards.append(c)
    if availability == "purchasable":
        cards = [c for c in cards if c["purchasable"]]
    priced = [c["price_minor"] for c in cards if c["price_minor"]]
    if min_price is not None or max_price is not None:
        # Only real, currently valid prices can match a price range; unpriced items never appear "cheap".
        cards = [c for c in cards if c["price_minor"] and (min_price is None or c["price_minor"] >= min_price)
                 and (max_price is None or c["price_minor"] <= max_price)]
    facets = {
        "sizes": _count([s.label for s in size_pool if s.label and (not q_tokens or _score(s, q_tokens, q_compact))]),
        "price_range": {"min": min(priced), "max": max(priced)} if priced else None,
        "brands": _count([c["brand_fa"] for c in cards if c["brand_fa"]]),
        "categories": _count([(p["slug"], p["name_fa"]) for c in cards for p in c["category_path"]]),
        "availability": _count([c["availability"] for c in cards]),
    }
    # Merchandising order for browsing and for equal relevance: buyable, then photographed, then priced, then retail.
    merch = lambda c: (c["purchasable"], bool(c["image_url"]), c["price_minor"] is not None or c["list_price_minor"] is not None,
                       not c["org_only"])
    key = {
        "relevance": (lambda c: (-c["_score"], *(not m for m in merch(c)), -c["id"])) if q_tokens
        else (lambda c: (merch(c), c["_created"], c["id"])),
        "newest": lambda c: (c["_created"], c["id"]),
        "price_asc": lambda c: (c["price_minor"] is None, c["price_minor"] or 0, c["id"]),
        "price_desc": lambda c: (c["price_minor"] is None, -(c["price_minor"] or 0), c["id"]),
        "name": lambda c: (tn.normalize(c["title_fa"]), c["id"]),
        # Real units sold (paid/fulfilling/delivered orders only); unsold items follow in merchandising order.
        "bestselling": lambda c: (-c["_sold"], *(not m for m in merch(c)), -c["id"]),
    }[sort]
    cards.sort(key=key, reverse=(sort == "newest" or (sort == "relevance" and not q_tokens)))
    total = len(cards)
    # Count of result cards with at least one real sale (no per-item figures are exposed).
    with_sales = sum(1 for c in cards if c["_sold"] > 0) if sort == "bestselling" else None
    items = cards[(page - 1) * page_size: page * page_size]
    for c in items:
        c.pop("_score"), c.pop("_created"), c.pop("_sold")
    packs = []
    if q_tokens:
        from app.services import pack_service
        packs = pack_service.search(conn, q_tokens)[:4]
    return {"items": items, "packs": packs, "facets": facets, "attribute_facets": attribute_facets, "page": page, "page_size": page_size, "total": total,
            "total_pages": (total + page_size - 1) // page_size, "query": q or "", "normalized_query": " ".join(q_tokens),
            **({"items_with_sales": with_sales} if with_sales is not None else {})}


# Orders that represent a real sale. pending (unpaid), cancelled and refunded are excluded.
SOLD_ORDER_STATUSES = ("paid", "fulfilling", "delivered")


def sold_quantities(conn) -> dict[int, int]:
    """Units sold per catalogue product id from order line items of paid/fulfilling/delivered orders."""
    marks = ",".join("?" for _ in SOLD_ORDER_STATUSES)
    rows = conn.execute(
        f"""SELECT oi.product_id, SUM(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id
            WHERE o.status IN ({marks}) GROUP BY oi.product_id""", SOLD_ORDER_STATUSES).fetchall()
    return {int(r[0]): int(r[1] or 0) for r in rows}


def _candidates(data: dict, q_tokens: list[str]) -> set:
    """SKUs that can match every query token: exact word, prefix, or one-edit typo via the vocabulary."""
    import bisect
    vocab, index = data["vocab"], data["index"]
    result = None
    for t in q_tokens:
        ids = set(index.get(t, ()))
        i = bisect.bisect_left(vocab, t)
        while i < len(vocab) and vocab[i].startswith(t):
            ids |= index[vocab[i]]
            i += 1
        if len(t) >= 4:
            for w in vocab:
                if abs(len(w) - len(t)) <= 1 and len(w) >= 4 and tn.edit_distance_le1(t, w):
                    ids |= index[w]
        # compact title matches such as «نیمه جامد» vs «نیمهجامد» are checked by _score over the union below
        result = ids if result is None else (result & ids if (result & ids) else result | ids)
    return result or set()


def _count(values) -> list[dict]:
    counts: dict = {}
    for v in values:
        counts[v] = counts.get(v, 0) + 1
    out = []
    for k, n in sorted(counts.items(), key=lambda kv: (-kv[1], str(kv[0]))):
        out.append({"slug": k[0], "name_fa": k[1], "count": n} if isinstance(k, tuple) else {"value": k, "count": n})
    return out


def taxonomy(conn) -> list[dict]:
    data = _load(conn)
    counts: dict[int, set] = {}
    real: set[int] = set()
    tests = test_catalog.goods(conn)
    images: dict[int, str] = {}  # first real catalogue image under each category (2026-12-02: no category tile without a picture)
    visible = launch_policy.visible_product_ids(conn)
    for s in data["skus"]:
        if visible is not None and s.id not in visible:continue
        for cid in s.search["path_ids"]:
            counts.setdefault(cid, set()).add(s.family_id or f"s{s.id}")
            if s.id not in tests:
                real.add(cid)
            if s.images and cid not in images:
                images[cid] = s.images[0]
    nodes = {cid: {"id": c["id"], "slug": c["slug"], "name_fa": c["name_fa"], "level": c["level"],
                   "product_count": len(counts.get(cid, ())), "image_url": images.get(cid), "test_only": cid not in real,
                   # Dedicated admin-chosen category image (approved media); None keeps the derived image above.
                   "cover_image_url": c.get("image_url"), "children": []}
             for cid, c in data["cats"].items() if counts.get(cid)}
    roots = []
    for cid, node in sorted(nodes.items(), key=lambda kv: (data["cats"][kv[0]]["sort_order"], kv[0])):
        parent = data["cats"][cid]["parent_id"]
        (nodes[parent]["children"] if parent in nodes else roots).append(node)
    return roots


def brands(conn) -> list[dict]:
    data = _load(conn)
    out: dict = {}
    visible = launch_policy.visible_product_ids(conn)
    for s in data["skus"]:
        if visible is not None and s.id not in visible:continue
        if s.brand:
            b = out.setdefault(s.brand, {"name": s.brand, "families": set(), "image_url": None})
            b["families"].add(s.family_id or s.id)
            b["image_url"] = b["image_url"] or (s.images[0] if s.images else None)
    # Official logo chosen by an admin from approved media (brand_logos); None keeps the current fallback.
    logos = {r["brand_name"]: r["logo_url"] for r in conn.execute("SELECT brand_name, logo_url FROM brand_logos WHERE logo_url IS NOT NULL")}
    return sorted(({"name": b["name"], "product_count": len(b["families"]), "image_url": b["image_url"], "logo_url": logos.get(b["name"])}
                   for b in out.values()),
                  key=lambda b: (-b["product_count"], b["name"]))


def product(conn, slug: str, *, viewer_org_ids: tuple = (), viewer=None) -> dict:
    from app.services import price_entitlement as pe
    viewer = viewer if viewer is not None else pe.from_org_ids(viewer_org_ids)
    data = _load(conn)
    s = data["by_slug"].get(slug) or next((x for x in data["skus"] if x.family_slug == slug), None)
    if s is None:
        raise NotFoundError("محصول یافت نشد", code="product_not_found")
    family = sorted([x for x in data["skus"] if s.family_id and x.family_id == s.family_id] or [s],
                    key=lambda x: (x.attributes.get("weight_g") or x.attributes.get("volume_ml") or x.attributes.get("screen_inch") or 0, x.id))
    path = category_path(data["cats"], s.category_id)
    variants = []
    for v in family:
        state, price = _availability(conn, v.id)
        variants.append({"sku_id": v.id, "slug": v.slug, "sku": v.sku, "label": v.label, "title_fa": v.title,
                         "attributes": v.attributes, "image_url": v.images[0] if v.images else None,
                         "availability": state, "price_minor": price, "selected": v.id == s.id,"supply_channel":v.supply_channel,"allowed_channels":list(policy.channels(v.supply_channel))})
    offers = offers_for(conn, s.id, viewer=viewer)
    state, price = _availability(conn, s.id)
    lp = list_price_map(conn, [s.id], include_wholesale=viewer.wholesale).get(s.id)
    in_scope = launch_policy.visible_product_ids(conn)
    blocked = in_scope is not None and s.id not in in_scope
    if blocked:
        # Outside the admin launch scope: same treatment as the env category lock ("coming soon", noindex),
        # no offers/prices; ordering is refused server-side anyway (launch_policy.require_*).
        lp = None; offers = []; state = "coming_soon"; price = None
    if state == "purchasable":
        cta, blocker = "add_to_cart", None
    elif state == "coming_soon":
        cta, blocker = "coming_soon", "category_not_on_sale"
    else:
        from app.services import inquiry_category_policy as inquiry
        cta = "request_quote"
        blocker = ("inquiry_only" if inquiry.product_inquiry_only(conn, s.id)
                   else "no_verified_offer" if state == "no_offer" else "offer_needs_quote")
    # (live 2026-11-28 sent cta="unavailable" here; unified with the env lock as "coming_soon" — the frontend
    # treats both the same.)
    # Alternatives = same leaf type AND compatible unit (weight↔weight, volume↔volume); everything else nearby is "related".
    leaf = path[-1]["id"] if path else None
    kind = lambda x: "w" if x.attributes.get("weight_g") else "v" if x.attributes.get("volume_ml") else "o"
    same_leaf = [x for x in data["skus"] if leaf and x.category_id == leaf and x.family_id != s.family_id and x.id != s.id]
    alternatives = [x for x in same_leaf if kind(x) == kind(s)] if len(path) >= 3 else []
    parent = path[-2]["id"] if len(path) >= 2 else None
    related = [x for x in data["skus"] if parent and parent in x.search["path_ids"] and x.family_id != s.family_id
               and x.id != s.id and x not in alternatives]
    def cards(rows):
        groups: dict = {}
        for x in rows:
            groups.setdefault(x.family_id or f"s{x.id}", []).append(x)
        return [_card(conn, g, data["cats"]) for g in list(groups.values())[:8]]
    from app.services import product_specs
    test = test_catalog.one(conn, s.variant_id)
    specs = [{"label": k, "value": v} for k, v in product_specs.merged(s.specs or (test or {}).get("specs"), s.title).items()
             if v is not None and not product_specs.for_staff_only(k)]
    known = {x["label"] for x in specs}
    if s.brand and "برند" not in known:
        specs.append({"label": "برند", "value": s.brand})
    if path and "دستهٔ کالا" not in known:
        specs.append({"label": "دستهٔ کالا", "value": path[-1]["name_fa"]})
    from app.services import catalog_quality_service as cq
    extras = cq.product_detail_extras(conn, master_product_id=s.variant_id, category_id=path[-1]["id"] if path else None, path=path,
                                      name=s.title, brand=s.brand, slug=s.slug, price_minor=price)
    return {**extras,
        "product": {"sku_id": s.id, "slug": s.slug, "sku": s.sku, "title_fa": s.title, "family_title_fa": s.family_title,
                    "family_slug": s.family_slug, "brand_fa": s.brand, "description_fa": s.description, "images": s.images,
                    "variant_label": s.label, "attributes": s.attributes, "specs": specs, "provenance": s.provenance,
                    "master_product_id": s.variant_id, "supply_channel":s.supply_channel,"allowed_channels":list(policy.channels(s.supply_channel)), "unit": s.specs.get("unit"), "package_quantity": s.specs.get("package_quantity")},
        "breadcrumbs": [{"slug": c["slug"], "name_fa": c["name_fa"], "level": c["level"]} for c in path],
        "variants": variants, "offers": offers, "availability": state, "price_minor": price,
        # Shown price includes VAT (consumer law); price_minor stays net for cart/checkout math.
        "price_incl_vat_minor": _gross(price, offers[0]["vat_bps"] if offers else 0),
        "vat_bps": offers[0]["vat_bps"] if offers else 0,
        "test_price_minor": test["price_minor"] if test and price is None else None, "test_good": bool(test and test["kind"] == "good"),
        "cta": cta, "sale_blocker": "test_product" if test and test["kind"] == "good" else blocker, "sales_enabled": se.sales_enabled(),
        # Outside the launch category allowlist: page stays reachable (links/SEO) but should be noindex.
        "noindex": state == "coming_soon",
        "list_price_minor": lp["price"] if lp else None, "list_price_at": lp["at"] if lp else None,
        "source_price_minor": lp["price"] if lp and lp.get("source") else None,
        "org_only": s.supply_channel=="organization", "supply_channel":s.supply_channel,"allowed_channels":list(policy.channels(s.supply_channel)),
        "related": cards([x for x in related if in_scope is None or x.id in in_scope]), "alternatives": cards([x for x in alternatives if in_scope is None or x.id in in_scope]),
    }

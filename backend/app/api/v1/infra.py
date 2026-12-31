import json, re
from collections import Counter
from pathlib import Path
from flask import Blueprint, request, render_template_string
from app.core.deps import get_db, get_settings
from app.core.errors import NotFoundError, ValidationError
from app.services import catalog_service, otp_service, product_specs, test_catalog, text_norm

bp = Blueprint("infra", __name__, url_prefix="/api/v1/catalog/infra")


def seed_categories(c):
    """Explicit offline seed only. Caller owns transaction."""

    def visit(nodes, parent=None, depth=0, prefix="infra"):
        for order, (name, children) in enumerate(nodes.items(), 1):
            slug = prefix + "-" + re.sub(r"[^\w]+", "-", name).strip("-")
            row = c.execute(
                "SELECT id FROM categories WHERE COALESCE(parent_id,0)=? AND (name_fa=? OR slug=?) ORDER BY id LIMIT 1",
                (parent or 0, name, slug),
            ).fetchone()
            cid = (
                row["id"]
                if row
                else c.execute(
                    "INSERT INTO categories(name_fa,slug,parent_id,sort_order,level,seed_source,admin_managed) VALUES(?,?,?,?,?,'infra20261220',1)",
                    (
                        name,
                        slug,
                        parent,
                        order,
                        ("department", "category", "subcategory")[depth],
                    ),
                ).lastrowid
            )
            visit(children, cid, depth + 1, slug)

    visit(
        json.loads((Path(__file__).parents[2] / "services/infra_tree.json").read_text())
    )


def on_shelf(items):
    """Put each product on its family's shelf (e.g. «ماژیک»), the same node the taxonomy menu counts it under.

    products.category_id stays at the parent category, so without this every subcategory page is empty."""
    shelf = {
        r["id"]: r["slug"]
        for r in get_db().query(
            """SELECT p.id,c.slug FROM products p JOIN master_products m ON m.id=p.master_product_id
          JOIN product_families f ON f.id=m.family_id JOIN categories c ON c.id=f.category_id
          UNION ALL SELECT -m.id,c.slug FROM master_products m
          JOIN product_families f ON f.id=m.family_id JOIN categories c ON c.id=f.category_id"""
        )
    }
    return [dict(r, category_slug=shelf.get(r["id"], r["category_slug"])) for r in items]


def visible():
    from app.services import storefront_service

    items = catalog_service.search_products(
        get_db(), exponent=get_settings().currency_exponent, _all_visible=True
    )["items"]
    with get_db().read_transaction() as c:
        openable = storefront_service.openable_ids(c)
    return on_shelf([p for p in items if p["id"] in openable])


def publications():
    """Menu counts never need offer, inventory or price resolution."""
    from app.services import launch_policy, storefront_service

    with get_db().read_transaction() as c:
        scope = launch_policy.visible_product_ids(c)
        openable = storefront_service.openable_ids(c)
        rows = c.execute(
            """SELECT p.id,c.slug AS category_slug FROM products p
          JOIN categories c ON c.id=p.category_id
          LEFT JOIN master_products m ON m.id=p.master_product_id
          WHERE p.is_active=1 AND (m.id IS NULL OR m.status='active')
          UNION ALL SELECT -cp.master_product_id,cp.category_slug
          FROM catalog_publications cp JOIN master_products m ON m.id=cp.master_product_id
          WHERE cp.is_visible=1 AND m.status='active' AND NOT EXISTS
          (SELECT 1 FROM products p WHERE p.master_product_id=m.id AND p.is_active=1)"""
        )
        rows = [r for r in rows if r["id"] in openable and (scope is None or r["id"] in scope)]
    return on_shelf(rows)


@bp.after_request
def no_cache(response):
    response.headers["Cache-Control"] = "private, no-store"
    return response


def tree(items):
    counts = Counter(p["category_slug"] for p in items)
    nodes = {
        r["id"]: dict(r, children=[])
        for r in get_db().query(
            "SELECT id,parent_id,name_fa,slug,sort_order FROM categories ORDER BY sort_order,id"
        )
    }
    roots = []
    for n in nodes.values():
        (
            nodes[n["parent_id"]]["children"] if n["parent_id"] in nodes else roots
        ).append(n)

    def count(n):
        total = counts[n["slug"]] + sum(count(child) for child in n["children"])
        n.update(product_count=total, status="active" if total else "coming_soon")
        return total

    for root in roots:
        count(root)
    return roots, nodes


def find(nodes, slug):
    for node in nodes.values():
        if node["slug"] == slug and "status" in node:
            return node
    raise NotFoundError("دسته یافت نشد")


@bp.get("/menu")
def menu():
    return {"items": tree(publications())[0]}


def _specs(recorded, p, test):
    raw = recorded.get(p["master_product_id"]) if p["id"] > 0 else None
    return raw if raw and raw != "{}" else (test or {}).get("specs")


@bp.get("/test-shelf")
def test_shelf():
    """One test good per department for the home page; empty when the switch is off."""
    with get_db().read_transaction() as c:
        tests = test_catalog.rows(c)
    if not tests:
        return {"items": []}
    items = {p["category_slug"]: p for p in visible() if tests.get(p["master_product_id"], {}).get("kind") == "good"}
    from app.services import menu_tree

    out = []
    for d in menu_tree.spec():
        hit = next((s for s in sorted(menu_tree._slugs(d) - {None}) if s in items), None)
        if hit:
            p = items.pop(hit)
            out.append({"slug": p["slug"], "title_fa": p["title_fa"], "category_slug": hit, "department": d["name"],
                        "color": d["color"], "test_price_minor": tests[p["master_product_id"]]["price_minor"]})
    return {"items": out}


@bp.get("/departments")
def departments():
    from app.services import menu_tree, storefront_service

    images = {}

    def collect(rows):
        for n in rows:
            images[n["slug"]] = n["cover_image_url"] or n["image_url"]
            collect(n["children"])

    with get_db().read_transaction() as c:
        collect(storefront_service.taxonomy(c))
    roots, nodes = tree(publications())
    return {"items": menu_tree.build(roots, {k: n for k, n in nodes.items() if "status" in n}, images)}


@bp.route("/category/<slug>", methods=["GET", "POST"])
def category(slug):
    n = find(tree(publications())[1], slug)
    if n["product_count"]:
        return n
    headers = {"X-Robots-Tag": "noindex", "Cache-Control": "no-store"}
    if request.method == "POST":
        phone = otp_service.normalize_phone(request.form.get("phone"))
        with get_db().write_transaction() as c:
            c.execute(
                "INSERT INTO category_alerts(category_id,phone) VALUES(?,?) ON CONFLICT(category_id,phone) DO NOTHING",
                (n["id"], phone),
            )
        return "درخواست ثبت شد", 200, headers
    return (
        render_template_string(
            """<!doctype html><html lang="fa" dir="rtl"><meta charset="utf-8"><meta name="robots" content="noindex"><title>{{name}}</title><h1>{{name}} — به‌زودی</h1><form method="post"><label>موبایل <input type="tel" name="phone" required></label><button>خبرم کن</button></form></html>""",
            name=n["name_fa"],
        ),
        200,
        headers,
    )


@bp.get("/category/<slug>/children")
def children(slug):
    return {"items": find(tree(publications())[1], slug)["children"]}


def descendants(node):
    yield node["slug"]
    for child in node["children"]:
        yield from descendants(child)


@bp.get("/products")
def products():
    from flask import g
    from app.api.v1.infra_admin import number
    from app.services import catalog_schema_service as cs
    from app.services import storefront_service

    args = request.args
    page = number(args.get("page", 1))
    size = number(args.get("page_size", 24))
    sort = args.get("sort", "relevance")
    if (
        size > 48
        or sort
        not in (
            "relevance",
            "newest",
            "best_selling",
            "price_asc",
            "price_desc",
            "discount",
        )
        or (sort == "discount" and getattr(g, "price_hidden", False))
    ):
        raise ValidationError("ترتیب یا اندازه صفحه نامعتبر")
    low = number(args.get("min_price", 0), 0)
    high = number(args.get("max_price", 999999999999999), 0)
    items = visible()
    nodes = tree(items)[1]
    ids = {n["slug"]: n["id"] for n in nodes.values()}
    allowed = (
        set(descendants(find(nodes, args["category"])))
        if args.get("category")
        else set(ids)
    )
    q = text_norm.normalize(args.get("q", ""))
    words = q.split()
    keys = {"brand", "color", "fast", "in_stock", "seller_type"}
    wanted = {
        k: set(args.getlist(k)) for k in args if k in keys or k.startswith(("attr.", "spec."))
    }
    with_specs = bool(args.get("category")) or any(k.startswith("spec.") for k in wanted)
    facets = {}
    matches = []
    schemas = {}
    with get_db().read_transaction() as c:
        tests = test_catalog.rows(c)
        # Pouya Protein (owner decisions 2026-12-26): the brand's own list price, otherwise by inquiry — never «ناموجود».
        source = storefront_service.source_price_map(c, [p["id"] for p in items])
        by_inquiry = test_catalog.brand_priced_ids(c)
        extra = {
            r["product_id"]: dict(r)
            for r in c.execute("SELECT * FROM public_listing_details")
        }
        sold = {
            r["product_id"]: r["qty"]
            for r in c.execute(
                "SELECT i.product_id,SUM(i.quantity) AS qty FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.status IN ('paid','fulfilling','delivered') GROUP BY i.product_id"
            )
        }
        specs = {
            r["id"]: r["specifications_json"]
            for r in (c.execute("SELECT id,specifications_json FROM master_products WHERE status='active'") if with_specs else ())
        }
        dates = {
            r["id"]: str(r["created_at"])
            for r in c.execute(
                "SELECT id,created_at FROM products UNION ALL SELECT -master_product_id,created_at FROM catalog_publications"
            )
        }
        for p in items:
            pid = p["id"]
            test = tests.get(p["master_product_id"])
            price = p["price_minor"]
            if price is None and pid in source:
                price = source[pid]["price"]
                p = dict(p, source_price_minor=price)
            elif price is None and p["master_product_id"] in by_inquiry:
                p = dict(p, inquiry_only=True)
            if test and price is None:  # a real price always wins
                # Labelled test price: shown, sorted and filtered like a price, but the product stays unpurchasable.
                p = dict(p, test_price_minor=test["price_minor"], test_good=test["kind"] == "good")
                price = test["price_minor"]
            title = text_norm.normalize(p["title_fa"])
            if not p["brand_fa"] and p["master_product_id"] in by_inquiry:
                p = dict(p, brand_fa=test_catalog.SITE_PRICED_BRAND)  # older sale SKUs were stored without the brand name
            brand = p["brand_fa"] or ""
            if p["category_slug"] not in allowed:
                continue
            # Every word must appear, in any order; the compact form joins «لپ تاپ» and «لپ‌تاپ».
            text = " ".join((title, text_norm.normalize(brand), text_norm.normalize(p.get("sku"))))
            joined = text.replace(" ", "")
            if any(w not in text and w not in joined for w in words) and q.replace(" ", "") not in joined:
                continue
            if ("min_price" in args or "max_price" in args) and (
                price is None or not low <= price <= high
            ):
                continue
            detail = extra.get(pid, {})
            fields = {
                "brand": brand,
                "color": detail.get("color"),
                "seller_type": detail.get("seller_type"),
                "in_stock": int(p["in_stock"]),
                "fast": detail.get("fast"),
            }
            cid = ids[p["category_slug"]]
            if cid not in schemas:
                schemas[cid] = {
                    a["code"] for a in cs.effective_schema(c, cid) if a["is_filterable"]
                }
            if schemas[cid] and p["master_product_id"]:
                for k, v in cs.get_values(c, p["master_product_id"]).items():
                    if k in schemas[cid]:
                        fields["attr." + k] = v
            if with_specs:
                for k, v in product_specs.filter_values(_specs(specs, p, test), p["title_fa"]).items():
                    if not (k == "spec.وزن" and "attr.weight_g" in fields) and not (k == "spec.حجم" and "attr.volume_ml" in fields):
                        fields[k] = v
            values = {
                k: {
                    str(x).lower() if isinstance(x, bool) else str(x)
                    for x in (v if isinstance(v, list) else [v])
                }
                for k, v in fields.items()
                if v is not None and v != ""
            }
            missed = [k for k, v in wanted.items() if not values.get(k, set()).intersection(v)]
            if missed:
                # A filter must not hide its own other choices: a product that fails only «brand»
                # still counts under brand, so a second brand can be ticked next to the first.
                if len(missed) == 1 and missed[0] in values:
                    facets.setdefault(missed[0], Counter()).update(values[missed[0]])
                continue
            for k, v in values.items():
                facets.setdefault(k, Counter()).update(v)
            base = detail.get("list_minor", 0)
            discount = max(0, 1 - price / base) if base and price is not None else 0
            rank = {
                "relevance": (
                    title == q,
                    q in title,
                    title.startswith(words[0]) if words else False,
                    title.startswith(q),
                    title.count(q) if q else 0,
                ),
                "newest": dates.get(pid, ""),
                "best_selling": sold.get(pid, 0),
                "price_asc": (price is not None, -(price or 0)),
                "price_desc": (price is not None, price or 0),
                "discount": discount,
            }[sort]
            # Equal rank (e.g. nothing sold yet): priced, pictured, non-test goods come before empty rows.
            tie = (price is not None, bool(p.get("image_url")), not (test and test["kind"] == "good")) \
                if sort in ("relevance", "best_selling", "discount") else ()
            matches.append((rank, tie, pid, p))
    matches.sort(reverse=True)
    return {
        "items": [x[3] for x in matches[(page - 1) * size : page * size]],
        "facets": product_specs.trim(facets, wanted),
        "total": len(matches),
        "page": page,
        "page_size": size,
        "total_pages": (len(matches) + size - 1) // size,
    }


@bp.get("/status/<slug>")
def status(slug):
    rows = publications()
    with get_db().read_transaction() as c:
        tests = test_catalog.goods(c)
    node = find(tree(rows)[1], slug)
    real = find(tree([r for r in rows if r["id"] not in tests])[1], slug)["product_count"] if tests else node["product_count"]
    return {
        **{k: node[k] for k in ("slug", "name_fa", "product_count", "status")},
        "test_only": bool(node["product_count"]) and not real,
    }, {"Cache-Control": "no-store"}

"""The shop menu: the owner's departments (menu_tree.json) joined with live counts and real product images.

Only names, order and grouping come from the file. Counts and «به‌زودی» come from the catalog, and a category that
does not exist in the database is left out, so the menu never links to a missing page.
"""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path


@lru_cache(maxsize=1)
def spec() -> list[dict]:
    return json.loads((Path(__file__).parent / "menu_tree.json").read_text(encoding="utf-8"))


def _slugs(node: dict) -> set:
    return {node.get("slug")} | {s for c in node.get("children", []) for s in _slugs(c)}


def build(roots: list[dict], nodes: dict, images: dict) -> list[dict]:
    """roots/nodes: the live tree of api.v1.infra.tree(); images: {slug: url} of categories that have a real picture."""
    live = {n["slug"]: n for n in nodes.values()}

    def view(slug, name, children=(), **extra):
        n = live[slug]
        return {"id": n["id"], "slug": slug, "name_fa": name, "level": n.get("level") or "category", "product_count": n["product_count"],
                "status": n["status"], "image_url": images.get(slug), "children": list(children), **extra}

    out = []
    for d in spec():
        if d["slug"] not in live:
            continue
        children = []
        for c in d["children"]:
            leaves = [view(x["slug"], x["name"]) for x in c.get("children", []) if x["slug"] in live]
            if "children" not in c:
                if c["slug"] in live:
                    children.append(view(c["slug"], c["name"]))
            elif leaves:
                # Categories with goods first; the owner's order is kept inside each half.
                leaves.sort(key=lambda x: x["product_count"] == 0)
                own = c["slug"] if c["slug"] in live else None
                group = view(own or d["slug"], c["name"], leaves, group=own is None)
                if own is None:
                    group["product_count"] = sum(x["product_count"] for x in leaves)
                    group["status"] = "active" if group["product_count"] else "coming_soon"
                group["image_url"] = images.get(own) or next((x["image_url"] for x in leaves if x["image_url"]), None)
                children.append(group)
        if not any(c["children"] for c in children):
            children.sort(key=lambda x: x["product_count"] == 0)
        out.append(view(d["slug"], d["name"], children, color=d["color"]))
    # A department added later in the admin panel still shows once it has goods.
    known = {s for d in spec() for s in _slugs(d)}
    for r in roots:
        if r["product_count"] and not (_slugs(r) & known):
            out.append(view(r["slug"], r["name_fa"], [view(c["slug"], c["name_fa"]) for c in r["children"] if c["product_count"]], color="#304A59"))
    return out

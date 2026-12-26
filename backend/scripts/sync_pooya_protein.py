#!/usr/bin/env python3
"""Keep Pouya Protein goods equal to the brand's own site, https://pooyapro.com/fa (owner request 2026-12-26).

Started by entrypoint.sh 45 seconds after the site and then every 6 hours; /api/v1/health shows the last run; by hand: python -m scripts.sync_pooya_protein [--dry-run]

* Goods are matched by Pouya's own code (SUPPLIER_SKU, issuer «پویا پروتئین»); an unknown code becomes a new inquiry good.
* The site's rial price goes to catalog_publications.verified_price_minor. It is shown as the supplier's list price and is
  never a sale price: is_purchasable stays 0. Goods sold by phone, out of stock or gone from the site have no price.
* Only empty fields, and fields this script filled itself, are written; names, shelves and admin edits are not touched.
* Nothing is deleted. A failed or suspiciously small read changes nothing, and a price older than STALE_DAYS is hidden
  by storefront_service, so a broken connection can never leave an old price on the site.
"""
from __future__ import annotations

import json
import re
import sys
import time
import urllib.request
import uuid
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import load_settings  # noqa: E402
from app.core.db import make_backend  # noqa: E402

BASE = "https://pooyapro.com"
BRAND = "پویا پروتئین"
ACTION = "catalog.pooya_sync"
SECTIONS = ("Lamb", "Lamb-Bulk", "Veal", "Veal-Bulk", "Chicken", "Chicken-Bulk", "Offal", "Minced-Meat", "Minced-Meat-Bulk", "Wholesale")
NOTE = "pooyapro_sync"  # key in specifications_json; product_specs hides such field names from shoppers
MIN_GOODS = 100      # the site had 145 goods on 2026-12-26; fewer than this means a broken read
MAX_PAGES = 20
MAX_JUMP = 3         # a price more than 3 times higher or lower than the last one is held back and reported
_LINK = re.compile(r"/products/([A-Za-z-]+)/(\d{6,10})/")
_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩٬", "01234567890123456789,")


class _Cards(HTMLParser):
    """One <article> per good: link, picture and the visible texts in order."""

    def __init__(self):
        super().__init__()
        self.cards: list[dict] = []
        self.card: dict | None = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "article":
            self.card = {"href": None, "img": None, "texts": []}
        elif self.card is not None:
            if tag == "a" and not self.card["href"] and _LINK.search(a.get("href") or ""):
                self.card["href"] = a["href"]
            elif tag == "img" and not self.card["img"] and "/image/products/" in (a.get("src") or ""):
                self.card["img"] = a["src"]

    def handle_endtag(self, tag):
        if tag == "article" and self.card is not None:
            if self.card["href"]:
                self.cards.append(self.card)
            self.card = None

    def handle_data(self, data):
        if self.card is not None and data.strip():
            self.card["texts"].append(" ".join(data.split()))


def parse(html: str) -> list[dict]:
    p = _Cards()
    p.feed(html)
    out = []
    for c in p.cards:
        section, code = _LINK.search(c["href"]).groups()
        texts = [t.translate(_DIGITS) for t in c["texts"]]
        if code not in texts:
            continue
        at = texts.index(code)
        name = c["texts"][at - 1] if at else None  # a badge may come first; the name is right before the code
        stock = next((m for t in texts if (m := re.search(r"موجودی\D*(\d+)", t))), None)  # not the «اتمام موجودی» badge
        price = next((int(t.replace(",", "")) for t in texts[at + 1:] if re.fullmatch(r"\d{1,3}(,\d{3})+", t)), None)
        pack = c["texts"][at + 1] if at + 1 < len(texts) and "موجودی" not in texts[at + 1] else None
        if not name or stock is None:
            continue
        img = c["img"]
        out.append({"code": code, "section": section, "name": name, "pack": pack, "stock": int(stock.group(1)),
                    "price": price, "vat": any("مالیات" in t for t in texts),
                    "image": (BASE + img if img.startswith("/") else img) if img and img.startswith(("/", BASE + "/")) else None})
    return out


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": "60online-catalog-sync (+https://60online.ir)", "Accept-Language": "fa"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode("utf-8", "replace")
        except OSError:
            if attempt == 2:
                raise
            time.sleep(10)
    raise AssertionError


def read_site(get=fetch, pause: float = 1.0) -> dict[str, dict]:
    goods: dict[str, dict] = {}
    for section in SECTIONS:
        for page in range(1, MAX_PAGES + 1):
            fresh = [g for g in parse(get(f"{BASE}/fa/products/{section}?page={page}")) if g["code"] not in goods]
            if not fresh:
                break
            goods.update({g["code"]: g for g in fresh})
            time.sleep(pause)
    return goods


def shelf(g: dict) -> list[str]:
    """Best shelf first; the first one the shop has is used."""
    lamb, veal = "protein-fresh--red-meat--lamb", "protein-fresh--red-meat--veal"
    red, s, n, code = ["protein-fresh--red-meat", "protein-fresh"], g["section"], g["name"], g["code"]
    if s.startswith("Chicken") or code.startswith("80203") or "مرغ" in n:
        return ["protein-fresh--poultry", "protein-fresh"]
    if s.startswith("Lamb") or code.startswith("80202") or "گوسفند" in n:
        return [lamb, *red]
    if s.startswith("Veal") or code.startswith("80201") or "گوسال" in n:
        return [veal, *red]
    return red


def describe(g: dict) -> str:
    parts = [f"{g['name']}، محصول {BRAND}."]
    if g["pack"]:
        parts.append(f"بسته‌بندی: {g['pack']}.")
    if g["vat"]:
        parts.append("۱۰٪ مالیات بر ارزش افزوده به قیمت فهرست اضافه می‌شود.")
    if not g["stock"]:
        parts.append(f"فعلاً در {BRAND} موجود نیست.")
    elif g["price"] is None:
        parts.append("قیمت این کالا با استعلام اعلام می‌شود.")
    return " ".join(parts) + f" کد کالا: {g['code']}"


def apply(db, goods: dict[str, dict]) -> dict:
    if len(goods) < MIN_GOODS:
        raise RuntimeError(f"only {len(goods)} goods read; nothing changed")
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    out = {"site": len(goods), "added": 0, "priced": 0, "price_changed": 0, "unlisted": 0, "held": [], "skipped": []}
    with db.write_transaction() as conn:
        cats = {r["slug"] for r in conn.execute("SELECT slug FROM categories")}
        if "protein-fresh" not in cats:
            raise RuntimeError("category protein-fresh is missing; nothing changed")
        known = {}
        for r in conn.execute("""SELECT i.identifier_value AS code, m.id, m.brand, m.description_fa, m.net_quantity, m.image_urls_json,
                                        m.specifications_json, cp.verified_price_minor AS price, cp.master_product_id AS pub
                                 FROM product_identifiers_legacy i JOIN master_products m ON m.id=i.master_product_id
                                 LEFT JOIN catalog_publications cp ON cp.master_product_id=m.id
                                 WHERE i.identifier_type='SUPPLIER_SKU' AND i.issuer=? AND i.is_active=1 AND m.status='active' ORDER BY i.id""", (BRAND,)):
            known.setdefault(r["code"], dict(r))
        for code, g in goods.items():
            m = known.get(code)
            if m is None:
                public_id = str(uuid.uuid5(uuid.NAMESPACE_URL, f"60online/pooya-protein/{code}"))
                slug = next(s for s in shelf(g) if s in cats)
                conn.execute("INSERT INTO master_products (public_product_id, canonical_name_fa, brand, category, status, provenance) VALUES (?,?,?,?,'active','real')",
                             (public_id, g["name"], BRAND, slug))
                mid = conn.execute("SELECT id FROM master_products WHERE public_product_id=?", (public_id,)).fetchone()["id"]
                conn.execute("INSERT INTO product_identifiers_legacy (master_product_id, identifier_type, identifier_value, issuer) VALUES (?,'SUPPLIER_SKU',?,?)", (mid, code, BRAND))
                conn.execute("INSERT INTO catalog_publications (master_product_id, slug, category_slug, currency, is_visible, is_purchasable, price_status, publication_reason, created_at, updated_at) "
                             "VALUES (?,?,?,'IRR',1,0,'pending','pooyapro.com sync (owner request 2026-12-26)',?,?)", (mid, "catalog-" + public_id, slug, now, now))
                m = {"id": mid, "description_fa": None, "net_quantity": None, "image_urls_json": "[]", "specifications_json": "{}", "price": None, "pub": mid}
                out["added"] += 1
            if m["pub"] is None:  # an admin has not published it; leave that decision alone
                out["skipped"].append(code)
                continue
            specs = json.loads(m["specifications_json"] or "{}")
            last = specs.pop("pooyapro", None) or specs.get(NOTE) or {}
            price = g["price"] if g["stock"] else None
            before = m["price"] or last.get("price")
            if price and before and not before / MAX_JUMP <= price <= before * MAX_JUMP and last.get("held") != price:
                # Held once; when the next run reads the same price again it is accepted.
                out["held"].append({"code": code, "from": before, "to": price})
                held, price = price, None
            else:
                held = None
            mine = {"description": describe(g), "pack": g["pack"], "image": g["image"]}
            images = json.loads(m["image_urls_json"] or "[]")
            if mine["image"] and (not images or images == [last.get("image")]):
                images = [mine["image"]]
            text = mine["description"] if not m["description_fa"] or m["description_fa"] == last.get("description") else m["description_fa"]
            pack = mine["pack"] if not m["net_quantity"] or m["net_quantity"] == last.get("pack") else m["net_quantity"]
            specs[NOTE] = {**mine, "url": f"{BASE}/fa/products/{g['section']}/{code}/x", "price": price or before, "held": held, "vat": g["vat"], "stock": g["stock"], "seen_at": now}
            conn.execute("UPDATE master_products SET description_fa=?, net_quantity=?, image_urls_json=?, specifications_json=?, updated_at=? WHERE id=?",
                         (text, pack, json.dumps(images, ensure_ascii=False), json.dumps(specs, ensure_ascii=False), now, m["id"]))
            conn.execute("UPDATE catalog_publications SET verified_price_minor=?, price_status=?, updated_at=? WHERE master_product_id=?",
                         (price, "verified" if price else "pending", now, m["id"]))
            out["priced"] += bool(price)
            out["price_changed"] += price != m["price"]
        for code, m in known.items():
            if code not in goods and m["pub"] is not None and m["price"] and {NOTE, "pooyapro"} & set(json.loads(m["specifications_json"] or "{}")):
                conn.execute("UPDATE catalog_publications SET verified_price_minor=NULL, price_status='pending', updated_at=? WHERE master_product_id=?", (now, m["id"]))
                out["unlisted"] += 1
        conn.execute("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata_json, created_at) VALUES (NULL,?,'master_product','run',?,?)",
                     (ACTION, json.dumps(out, ensure_ascii=False), now))
    return out


def record_failure(db, exc: Exception) -> None:
    with db.write_transaction() as conn:
        conn.execute("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata_json, created_at) VALUES (NULL,?,'master_product','failed',?,?)",
                     (ACTION, json.dumps({"error": type(exc).__name__, "detail": str(exc)[:300]}, ensure_ascii=False), datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")))


def main() -> int:
    dry = "--dry-run" in sys.argv
    db = None if dry else make_backend(load_settings().database_url)
    try:
        goods = read_site()
        result = None if dry else apply(db, goods)
    except Exception as exc:
        if db is not None:
            record_failure(db, exc)
        raise
    if dry:
        print(json.dumps({"site": len(goods), "priced": sum(bool(g["price"] and g["stock"]) for g in goods.values())}))
        return 0
    print("pooya sync:", json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Read-only probe of one running API: every public answer (for comparison) and its speed under concurrent readers.

    python3 scripts/pg_rehearsal_probe.py probe http://127.0.0.1:8000 out.json
    python3 scripts/pg_rehearsal_probe.py compare sqlite.json pg.json      # exit 1 when any answer differs

Only GET requests to public pages: no login, nothing written, no personal data in the output.
"""
from __future__ import annotations

import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

FIXED = ["/api/v1/categories", "/api/v1/products", "/api/v1/storefront/taxonomy", "/api/v1/storefront/sale-categories",
         "/api/v1/storefront/brands", "/api/v1/storefront/products", "/api/v1/storefront/packs",
         "/api/v1/storefront/pack-catalogs"]
SEARCHES = ["گوشی", "لپ تاپ", "پسته", "برنج", "samsung", "كيبورد", "۶۰", "چیزی که نیست"]
VOLATILE = {"generated_at", "server_time", "request_id", "now", "as_of"}
LEVELS = (1, 8, 20)


def get(base: str, path: str):
    started = time.perf_counter()
    try:
        with urllib.request.urlopen(base + path, timeout=60) as r:
            status, body = r.status, r.read()
    except urllib.error.HTTPError as e:
        status, body = e.code, e.read()
    return status, body, time.perf_counter() - started


def clean(v):
    if isinstance(v, dict):
        return {k: clean(x) for k, x in sorted(v.items()) if k not in VOLATILE}
    return [clean(x) for x in v] if isinstance(v, list) else v


def slugs(answer) -> list[str]:
    found: list[str] = []

    def walk(v):
        if isinstance(v, dict):
            if isinstance(v.get("slug"), str):
                found.append(v["slug"])
            for x in v.values():
                walk(x)
        elif isinstance(v, list):
            for x in v:
                walk(x)

    walk(answer)
    return list(dict.fromkeys(found))


def probe(base: str) -> dict:
    q = urllib.parse.quote
    paths = FIXED + [f"/api/v1/storefront/products?q={q(s)}" for s in SEARCHES]
    answers = {}

    def ask(path):
        status, body, _ = get(base, path)
        try:
            data = clean(json.loads(body))
        except ValueError:
            data = f"not json, {len(body)} bytes"
        answers[path] = {"status": status, "data": data}
        return data

    listing = {p: ask(p) for p in paths}
    for s in slugs(listing["/api/v1/storefront/products"])[:40]:
        ask(f"/api/v1/storefront/products/{q(s)}")
        ask(f"/api/v1/products/{q(s)}/reviews")
    for s in slugs(listing["/api/v1/storefront/packs"])[:10]:
        ask(f"/api/v1/storefront/packs/{q(s)}")
    for s in slugs(listing["/api/v1/categories"])[:15]:
        ask(f"/api/v1/storefront/products?category={q(s)}")

    speed = {}
    mix = [p for p in answers if answers[p]["status"] == 200][:40]
    for level in LEVELS:
        todo = (mix * 10)[:120 if level > 1 else 40]
        started = time.perf_counter()
        with ThreadPoolExecutor(level) as pool:
            rows = list(pool.map(lambda p: get(base, p), todo))
        wall = time.perf_counter() - started
        took = sorted(r[2] for r in rows)
        speed[str(level)] = {"requests": len(rows), "errors": sum(r[0] != 200 for r in rows),
                             "per_second": round(len(rows) / wall, 1), "median_ms": round(took[len(took) // 2] * 1000),
                             "p95_ms": round(took[int(len(took) * .95)] * 1000)}
    return {"answers": answers, "speed": speed}


def first_difference(a, b, where="") -> str:
    if type(a) is not type(b):
        return f"{where or '/'}: {type(a).__name__} / {type(b).__name__}"
    if isinstance(a, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                return f"{where}/{k}: only in {'pg' if k not in a else 'sqlite'}"
            if a[k] != b[k]:
                return first_difference(a[k], b[k], f"{where}/{k}")
    if isinstance(a, list):
        if len(a) != len(b):
            return f"{where}: {len(a)} / {len(b)} items"
        for i, (x, y) in enumerate(zip(a, b)):
            if x != y:
                return first_difference(x, y, f"{where}[{i}]")
    return f"{where}: {str(a)[:60]!r} / {str(b)[:60]!r}"


def compare(left: dict, right: dict) -> int:
    a, b = left["answers"], right["answers"]
    bad = 0
    for path in sorted(set(a) | set(b)):
        if a.get(path) != b.get(path):
            bad += 1
            if bad <= 15:
                print(f"  DIFF {urllib.parse.unquote(path)} {first_difference(a.get(path), b.get(path))}")
    errors = [p for p in b if b[p]["status"] >= 500]
    print(f"  answers: {len(a)} compared, {bad} differ, {len(errors)} server errors on PostgreSQL")
    for level in left["speed"]:
        for name, s in (("sqlite", left["speed"][level]), ("postgres", right["speed"].get(level, {}))):
            print(f"  speed {level:>2} readers {name:8s} {s}")
    return 1 if bad or errors else 0


if __name__ == "__main__":
    if sys.argv[1] == "probe":
        with open(sys.argv[3], "w", encoding="utf-8") as f:
            json.dump(probe(sys.argv[2].rstrip("/")), f, ensure_ascii=False)
    else:
        sys.exit(compare(json.load(open(sys.argv[2], encoding="utf-8")), json.load(open(sys.argv[3], encoding="utf-8"))))

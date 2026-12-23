"""One reading of a product's technical specs, shared by the product page and the category filters.

Specs are typed by staff as label/value text (master_products.specifications_json). Before this module only the product page
read them, so categories had no technical filters. Nothing here is guessed: besides the recorded specs, only a single,
unambiguous weight or volume that is written in the product's own name is used.
"""
from __future__ import annotations

import json
import re

from app.services import text_norm as tn

INTERNAL = {"unit", "package_quantity", "net_quantity", "تأمین‌کننده منبع"}
# Identify one single product, so they are useful on its page but not as a filter.
_NOT_FILTER = re.compile(r"^برند$|^رنگ$|^دسته|مدل|ابعاد|شماره|شابک|بارکد|کد |توضیح|اقلام همراه|طول سیم|عنوان|نام ")
# Import field names such as «package_quantity_basis» or «source_unit» are for staff, not shoppers. «HDMI» or «USB-C» stay.
_FIELD_NAME = re.compile(r"[a-z0-9]+(?:_[a-z0-9]+)+")
# Labels shoppers look for first, before labels that merely cover many products.
_FIRST = re.compile(r"^رم$|^حافظهٔ? داخلی|پردازنده|اندازه|صفحه|ظرفیت|گنجایش|توان|جنس|طعم|سایز|نوع|وزن|حجم")
MAX_LABELS, MAX_VALUES, MAX_LEN = 12, 40, 40
_FA = str.maketrans("0123456789.", "۰۱۲۳۴۵۶۷۸۹٫")


def _amount(n) -> str:
    return f"{n:g}".translate(_FA)


def from_title(title: str) -> dict:
    text = tn.normalize(title)
    found = [m.group(0) for m in tn._MEASURE.finditer(text)]
    if len(found) != 1 or re.search(r"عدد|\d\s*[*x×]\s*\d", text):
        return {}
    size = tn.measures(found[0])
    if size.get("weight_g"):
        g = size["weight_g"]
        return {"وزن": f"{_amount(g / 1000)} کیلوگرم" if g >= 1000 else f"{_amount(g)} گرم"}
    if size.get("volume_ml"):
        ml = size["volume_ml"]
        return {"حجم": f"{_amount(ml / 1000)} لیتر" if ml >= 1000 else f"{_amount(ml)} میلی‌لیتر"}
    return {}


def for_staff_only(label: str) -> bool:
    return bool(_FIELD_NAME.fullmatch(label.strip()))


def merged(specs, title: str) -> dict:
    """Recorded specs first, in staff order; the size from the name only when no weight/volume is recorded."""
    if isinstance(specs, str):
        try:
            specs = json.loads(specs or "{}")
        except ValueError:
            specs = {}
    out = dict(specs) if isinstance(specs, dict) else {}
    if not any(re.search("وزن|حجم|گنجایش", k) for k in out):
        out.update(from_title(title))
    return out


def filter_values(specs, title: str) -> dict:
    """{"spec.<label>": value} usable as filters."""
    out = {}
    for k, v in merged(specs, title).items():
        if k in INTERNAL or not isinstance(v, (str, int, float)) or isinstance(v, bool) or _NOT_FILTER.search(k) or for_staff_only(k):
            continue
        # «۸ گیگابایت DDR4 (ارتقایافته از …)» filters as «۸ گیگابایت DDR4».
        v = re.sub(r"\s+", " ", re.sub(r"\([^)]*\)", "", str(v))).strip()
        if v and len(v) <= MAX_LEN:
            out["spec." + k] = v
    return out


def trim(facets: dict, selected) -> dict:
    """Keep the labels that cover the most products and are short enough to read; selected ones always stay."""
    specs = [k for k in facets if k.startswith("spec.")]
    ranked = sorted((k for k in specs if len(facets[k]) <= MAX_VALUES), key=lambda k: (k not in ("spec.رم", "spec.حافظهٔ داخلی"),
                                                                                 not _FIRST.search(k[5:]), -sum(facets[k].values())))
    keep = set(ranked[:MAX_LABELS]) | set(selected)
    return {k: v for k, v in facets.items() if not k.startswith("spec.") or k in keep}

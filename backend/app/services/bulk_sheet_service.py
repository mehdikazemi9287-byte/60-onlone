"""Read an organization's bulk-order spreadsheet (.xlsx or .csv) into «سفارش عمده» lines — read-only.

Stitch 182/183 «پنل ثبت سفارش عمده با فایل اکسل». The file is only PARSED here: nothing is stored, no product is
resolved and no price is produced. The client sends the returned lines to the existing
POST /bulk-orders/preview (server-side price classification, organization prices only for purchasing roles)
and POST /bulk-orders (case file). Any price column in the sheet is ignored on purpose.

Columns are matched by header (first non-empty row), Persian or English:
    کد کالا / نشانی کالا / slug   → slug (a product URL such as https://…/products/<slug> is accepted)
    نام کالا / شرح کالا / title   → title (free text when there is no slug; becomes an inquiry line)
    تعداد / quantity               → quantity (integer 1..1,000,000; Persian digits accepted)
    واحد / unit                    → unit (optional)
    برند دلخواه / brand            → brand_preference (optional)
"""
from __future__ import annotations

import csv
import io
import re
from urllib.parse import unquote, urlparse

from app.core.errors import ValidationError
from app.services.bulk_order_service import MAX_LINES, MAX_QTY

MAX_BYTES = 1_000_000
_FA_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩٬،", "01234567890123456789,,")
HEADERS = {
    "slug": ("کد کالا", "کد", "نشانی کالا", "پیوند کالا", "شناسه کالا", "slug", "code", "product", "link", "url"),
    "title": ("نام کالا", "شرح کالا", "عنوان کالا", "کالا", "title", "name", "item"),
    "quantity": ("تعداد", "مقدار", "quantity", "qty", "count"),
    "unit": ("واحد", "unit"),
    "brand_preference": ("برند دلخواه", "برند", "brand"),
}


def _norm(value) -> str:
    if value is None:
        return ""
    s = str(value).replace("‌", " ").replace("ي", "ی").replace("ك", "ک")
    return " ".join(s.split()).strip()


def _header_key(cell: str) -> str | None:
    c = _norm(cell).lower().replace("ٔ", "")
    for key, names in HEADERS.items():
        if c in names:
            return key
    return None


def _slug(raw: str) -> str:
    s = raw.strip()
    if "/" in s:
        path = urlparse(s).path if "://" in s else s
        parts = [p for p in path.split("/") if p]
        if "products" in parts and parts.index("products") + 1 < len(parts):
            s = parts[parts.index("products") + 1]
        elif parts:
            s = parts[-1]
    return unquote(s)[:200]


def _quantity(value) -> int | None:
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        q = value
    elif isinstance(value, float):
        if not value.is_integer():
            return None
        q = int(value)
    else:
        s = _norm(value).translate(_FA_DIGITS).replace(",", "")
        if not re.fullmatch(r"\d{1,7}", s):
            return None
        q = int(s)
    return q if 1 <= q <= MAX_QTY else None


def _rows(filename: str, data: bytes, limit: int = MAX_LINES + 50) -> list[list]:
    name = (filename or "").lower()
    if name.endswith(".xlsx"):
        try:
            import openpyxl
        except ImportError:  # pragma: no cover - openpyxl is pinned in requirements.txt
            raise ValidationError("خواندن فایل اکسل روی سرور فعال نیست") from None
        try:
            wb = openpyxl.load_workbook(io.BytesIO(data), data_only=True, read_only=True)
        except Exception:
            raise ValidationError("فایل اکسل خوانده نشد؛ آن را با قالب .xlsx ذخیره کنید") from None
        try:
            out = []
            for row in wb.active.iter_rows(values_only=True):
                out.append(list(row))
                if len(out) > limit:
                    break
            return out
        finally:
            wb.close()
    if name.endswith(".csv") or name.endswith(".txt"):
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise ValidationError("فایل CSV باید با کدگذاری UTF-8 ذخیره شده باشد") from None
        dialect = "excel-tab" if "\t" in text.split("\n", 1)[0] else "excel"
        return [r for r in csv.reader(io.StringIO(text), dialect=dialect)][:limit]
    raise ValidationError("فقط فایل اکسل (.xlsx) یا CSV پذیرفته می‌شود")


def parse(filename: str, data: bytes) -> dict:
    if not data:
        raise ValidationError("فایل خالی است")
    if len(data) > MAX_BYTES:
        raise ValidationError("حجم فایل باید کمتر از ۱ مگابایت باشد")
    rows = _rows(filename, data)
    header_at, columns = None, {}
    for i, row in enumerate(rows[:10]):
        found = {}
        for j, cell in enumerate(row or []):
            key = _header_key(cell)
            if key and key not in found:
                found[key] = j
        if "quantity" in found and ("slug" in found or "title" in found):
            header_at, columns = i, found
            break
    if header_at is None:
        raise ValidationError("ستون‌های «کد کالا» یا «نام کالا» و «تعداد» در ردیف عنوان پیدا نشد؛ از فایل نمونه استفاده کنید")

    lines, errors, seen = [], [], set()
    for offset, row in enumerate(rows[header_at + 1:], start=header_at + 2):
        row = list(row or [])
        get = lambda key: row[columns[key]] if key in columns and columns[key] < len(row) else None  # noqa: E731
        slug = _slug(_norm(get("slug"))) if _norm(get("slug")) else ""
        title = _norm(get("title"))[:160]
        raw_qty = get("quantity")
        if not slug and not title and _norm(raw_qty) == "":
            continue  # blank row
        if len(lines) >= MAX_LINES:
            errors.append({"row": offset, "message": f"بیش از {MAX_LINES} ردیف؛ ردیف‌های بعدی خوانده نشد"})
            break
        qty = _quantity(raw_qty)
        if qty is None:
            errors.append({"row": offset, "message": "تعداد باید عدد صحیح بین ۱ تا ۱٬۰۰۰٬۰۰۰ باشد"})
            continue
        if not slug and len(title) < 2:
            errors.append({"row": offset, "message": "کد کالا یا نام کالا لازم است"})
            continue
        if slug and slug in seen:
            errors.append({"row": offset, "message": "کالای تکراری؛ تعداد را در یک ردیف بنویسید"})
            continue
        if slug:
            seen.add(slug)
        unit = _norm(get("unit"))[:30] or None
        brand = _norm(get("brand_preference"))[:80] or None
        lines.append({"row": offset, "slug": slug or None, "title": title or None, "quantity": qty,
                      "unit": unit if unit and len(unit) >= 1 else None,
                      "brand_preference": brand if brand and len(brand) >= 2 else None})
    if not lines and not errors:
        raise ValidationError("هیچ ردیف کالایی در فایل پیدا نشد")
    return {"lines": lines, "errors": errors, "max_lines": MAX_LINES,
            "ignored": "ستون قیمت در فایل نادیده گرفته می‌شود؛ قیمت فقط در سرور محاسبه می‌شود."}

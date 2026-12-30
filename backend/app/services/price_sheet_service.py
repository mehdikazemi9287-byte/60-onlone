"""Owner's price sheet (xlsx): preview, then record real prices as offers of one chosen supplier.

* The product is found by «کد کالا در سایت» and its name must still match, so a shifted row can never price another product.
* A row without a price is skipped. No price, stock or product is ever guessed, created or removed.
* Prices are whole tomans («قیمت فروش (تومان)») or rials («قیمت فروش (ریال)»); the unit comes only from the header.
* Offers are written by marketplace_offer_service (events, channel rules). An empty stock cell means 0 for a new offer and
  "unchanged" for an existing one, so a price alone never puts a product on sale. A price is confirmed for 24 hours only
  when the row also states the stock.
* All or nothing: a file with any bad row changes nothing. Inquiry-only publications (negative code) are listed as waiting.
"""
from __future__ import annotations

import hashlib
import io
import json
import zipfile

from app.core.errors import ConflictError, ValidationError
from app.services import audit_service, marketplace_offer_service as offers, text_norm

ID, NAME, STOCK = "کد کالا در سایت", "نام کالا", "موجودی"
PRICE = {"قیمت فروش (تومان)": 10, "قیمت فروش (ریال)": 1}
MAX_BYTES, MAX_UNZIPPED, MAX_ROWS = 700_000, 30_000_000, 10_000
MAX_RIAL = 10**12
_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def _whole(value, field: str) -> int | None:
    """A whole number, or None for an empty cell. Accepts Persian digits and thousands separators; never rounds."""
    if value is None or (isinstance(value, str) and not value.strip()):
        return None
    if isinstance(value, float) and value.is_integer():  # Excel stores 5e5 as a float
        value = int(value)
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    text = str(value).translate(_DIGITS).strip() if isinstance(value, str) else ""
    for sep in (",", "٬", "،"):
        if sep in text:
            head, *groups = text.split(sep)
            if not 1 <= len(head.lstrip("-")) <= 3 or any(len(g) != 3 for g in groups):
                raise ValueError(f"{field} باید عدد کامل باشد")
            text = head + "".join(groups)
    if not text.lstrip("-").isascii() or not text.lstrip("-").isdigit():
        raise ValueError(f"{field} باید عدد کامل باشد")
    return int(text)


def parse(data: bytes) -> list[dict]:
    """Rows that have a price, from every sheet with the three required headers."""
    import openpyxl

    if len(data) > MAX_BYTES:
        raise ValidationError("فایل بزرگ‌تر از ۷۰۰ کیلوبایت است")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if sum(i.file_size for i in z.infolist()) > MAX_UNZIPPED:
                raise ValidationError("فایل اکسل بیش از اندازه بزرگ است")
        book = openpyxl.load_workbook(io.BytesIO(data), data_only=True, read_only=True)
    except ValidationError:
        raise
    except Exception:
        raise ValidationError("فایل اکسل (xlsx) معتبر نیست")
    out, seen, found, total = [], {}, False, 0
    try:
        for ws in book.worksheets:
            cols, unit = None, 0
            for number, row in enumerate(ws.iter_rows(values_only=True), start=1):
                if cols is None:
                    head = [str(v).strip() if v is not None else "" for v in row]
                    units = [h for h in head if h in PRICE]
                    if ID in head and NAME in head and units:
                        if len(units) > 1:
                            raise ValidationError(f"برگهٔ «{ws.title}» دو ستون قیمت دارد؛ فقط یکی بماند")
                        unit = PRICE[units[0]]
                        cols = {"id": head.index(ID), "name": head.index(NAME), "price": head.index(units[0]),
                                "stock": head.index(STOCK) if STOCK in head else None}
                        found = True
                    elif number >= 15:
                        break
                    continue
                total += 1
                if total > MAX_ROWS:
                    raise ValidationError("تعداد ردیف‌های فایل بیش از حد مجاز است")

                def cell(key):
                    i = cols[key]
                    return row[i] if i is not None and i < len(row) else None

                if cell("price") is None or not str(cell("price")).strip():
                    continue
                item = {"sheet": ws.title, "row": number, "product_id": None, "name": str(cell("name") or "").strip(),
                        "price_minor": None, "stock": None, "error": None}
                try:
                    item["product_id"] = _whole(cell("id"), ID)
                    price, item["stock"] = _whole(cell("price"), "قیمت"), _whole(cell("stock"), STOCK)
                    if item["product_id"] is None:
                        raise ValueError(f"«{ID}» خالی است")
                    if not 0 < price * unit <= MAX_RIAL:
                        raise ValueError("قیمت باید بیشتر از صفر و در محدودهٔ مجاز باشد")
                    if item["stock"] is not None and not 0 <= item["stock"] <= 10**7:
                        raise ValueError("موجودی نامعتبر است")
                    item["price_minor"] = price * unit
                    if item["product_id"] in seen:
                        raise ValueError(f"این کالا در ردیف {seen[item['product_id']]} هم قیمت دارد")
                    seen[item["product_id"]] = number
                except ValueError as exc:
                    item["error"] = str(exc)
                out.append(item)
    finally:
        book.close()
    if not found:
        raise ValidationError(f"سرستون‌های «{ID}»، «{NAME}» و «قیمت فروش (تومان)» پیدا نشد")
    return out


def plan(conn, rows: list[dict], supplier_id: int) -> dict:
    supplier = conn.execute("SELECT id, display_name, status, provenance FROM suppliers WHERE id=?", (supplier_id,)).fetchone()
    if not supplier or supplier["status"] != "active":
        raise ValidationError("تأمین‌کنندهٔ فعال را انتخاب کنید")
    out = []
    for item in rows:
        item = {**item, "action": None, "offer_id": None, "old_price_minor": None, "new_stock": None, "note": None}
        out.append(item)
        if item["error"]:
            continue
        pid = item["product_id"]
        if pid < 0:
            item["action"], item["note"] = "wait", "این کالا فقط استعلامی است و ردیف فروش ندارد؛ قیمتش ثبت نمی‌شود تا در مدیریت کالا برای فروش ثبت شود"
            continue
        product = conn.execute("SELECT id, title_fa, provenance, is_active FROM products WHERE id=?", (pid,)).fetchone()
        if not product or not product["is_active"]:
            item["error"] = "کالا در سایت پیدا نشد یا غیرفعال است"
        elif product["provenance"] in ("test", "demo"):
            item["error"] = "کالای تست قیمت واقعی نمی‌گیرد"
        elif text_norm.compact(product["title_fa"]) != text_norm.compact(item["name"]):
            item["error"] = f"نام با سایت یکی نیست؛ در سایت: {product['title_fa']}"
        if item["error"]:
            continue
        mine = conn.execute("SELECT id, selling_price_minor, stock_quantity, channel FROM seller_offers WHERE product_id=? AND supplier_id=? ORDER BY id",
                            (pid, supplier_id)).fetchall()
        if len(mine) > 1:
            item["error"] = "این کالا در چند انبار پیشنهاد دارد؛ قیمت آن را از پنل فروشنده عوض کنید"
        elif mine and mine[0]["channel"] == "organization":
            item["error"] = "پیشنهاد فعلی این کالا فقط سازمانی است؛ با این فایل عوض نمی‌شود"
        elif mine:
            item.update(action="update", offer_id=mine[0]["id"], old_price_minor=mine[0]["selling_price_minor"],
                        new_stock=mine[0]["stock_quantity"] if item["stock"] is None else item["stock"])
        else:
            item.update(action="create", new_stock=item["stock"] or 0)
    digest = hashlib.sha256(json.dumps([supplier_id, out], ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    bad, waiting = sum(1 for i in out if i["error"]), sum(1 for i in out if i["action"] == "wait")
    valid = len(out) - bad - waiting
    return {"rows": out, "total": len(out), "invalid": bad, "valid": valid, "waiting": waiting,
            "supplier": {"id": supplier["id"], "display_name": supplier["display_name"], "is_real": supplier["provenance"] == "real"},
            "preview_token": digest if valid and not bad else None, "confirmed": False}


def apply(conn, data: bytes, *, supplier_id: int, actor: int, preview_token: str) -> dict:
    """Write exactly what was previewed. Call inside one write transaction."""
    result = plan(conn, parse(data), supplier_id)
    if result["invalid"] or not result["valid"]:
        raise ValidationError("فایل ردیف نادرست دارد یا قیمتی در آن نیست؛ چیزی ثبت نشد")
    if preview_token != result["preview_token"]:
        raise ConflictError("فایل یا داده‌ها پس از پیش‌نمایش تغییر کرده‌اند؛ دوباره پیش‌نمایش بگیرید")
    for item in result["rows"]:
        if item["action"] == "wait":
            continue
        values = {"selling_price_minor": item["price_minor"], "stock_quantity": item["new_stock"],
                  "source_reference": "فایل قیمت مالک", "confirm": item["stock"] is not None}
        try:
            if item["action"] == "create":
                item["offer_id"] = offers.create(conn, supplier_id=supplier_id, actor=actor, data={
                    **values, "product_id": item["product_id"], "channel": "retail", "pricing_mode": "fixed"})["id"]
            else:
                before = offers._snapshot(conn, item["offer_id"])
                keep = {k: before[k] for k in ("supplier_sku", "min_order_quantity", "max_order_quantity", "lead_time_days",
                                               "pricing_mode", "channel", "valid_until", "tiers")}
                if keep["valid_until"] is not None:
                    keep["valid_until"] = str(keep["valid_until"])[:10]
                offers.update(conn, supplier_id=supplier_id, offer_id=item["offer_id"], actor=actor, data={**keep, **values})
        except (ValidationError, ConflictError) as exc:
            raise ValidationError(f"ردیف {item['row']} ({item['name']}): {exc}؛ چیزی ثبت نشد")
    audit_service.record(conn, actor_user_id=actor, action="price_sheet_import", entity_type="supplier", entity_id=supplier_id,
                         metadata={"sha256": hashlib.sha256(data).hexdigest(), "rows": result["valid"]})
    return {**result, "confirmed": True, "preview_token": None}

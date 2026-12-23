"""Extras on a bulk case (Stitch 104, 011, 182): delivery addresses from a sheet, proofs the customer approves, payment wish.

A proof answer is an electronic confirmation: signer name and title, time, account and IP are kept; it is not a certified signature.
"""
from __future__ import annotations

import re

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import bulk_order_service as bulk
from app.services import bulk_sheet_service as sheets
from app.services.org_money_service import _DIGITS, _NOW, text

MAX_DEST, MAX_PROOFS = 1000, 20
WISHES = {"contract_credit": "اعتبار قراردادی", "transfer": "واریز بانکی", "cheque": "چک صیادی", "staged": "سه‌مرحله‌ای (پیش‌پرداخت، ارسال، تحویل)"}
HEADERS = {"recipient": ("گیرنده", "نام گیرنده", "نام"), "phone": ("موبایل", "تلفن", "شماره تماس"), "province": ("استان",), "city": ("شهر",),
           "address": ("نشانی", "آدرس"), "postal_code": ("کد پستی", "کدپستی"), "quantity": ("تعداد",)}
FA = {"recipient": "گیرنده", "phone": "موبایل", "province": "استان", "city": "شهر", "address": "نشانی", "quantity": "تعداد", "postal_code": "کد پستی"}


def _row(conn, code: str, user_id: int | None):
    r = conn.execute("SELECT * FROM bulk_orders WHERE tracking_code=?", (str(code)[:20].upper(),)).fetchone()
    if r is None or (user_id is not None and r["user_id"] != user_id):
        raise NotFoundError("پرونده یافت نشد")
    return r


def _open(r):
    if r["status"] in ("closed", "cancelled"):
        raise ConflictError("این پرونده بسته شده است", code="bulk_order_closed")
    return r


def extras(conn, code: str, user_id: int | None) -> dict:
    r = _row(conn, code, user_id)
    dest = [dict(x) for x in conn.execute("SELECT row_no, recipient, phone, province, city, address, postal_code, quantity FROM bulk_order_destinations WHERE bulk_order_id=? ORDER BY row_no", (r["id"],))]
    wish = conn.execute("SELECT method FROM bulk_order_payment_wishes WHERE bulk_order_id=?", (r["id"],)).fetchone()
    from app.services import credit_contract_service as ccs
    proofs = [dict(x) for x in conn.execute("SELECT id, title, note, image, status, signer_name, signer_title, answer, answered_at, created_at FROM bulk_order_proofs WHERE bulk_order_id=? ORDER BY id DESC", (r["id"],))]
    return {"destinations": dest, "destinations_quantity": sum(d["quantity"] for d in dest), "proofs": proofs,
            "ordered_quantity": int(conn.execute("SELECT COALESCE(SUM(quantity),0) FROM bulk_order_lines WHERE bulk_order_id=?", (r["id"],)).fetchone()[0]),
            "payment": wish["method"] if wish else None, "payment_options": [{"code": k, "label": v} for k, v in WISHES.items()
                                                                              if k != "contract_credit" or (r["organization_id"] and ccs.live_contract(conn, r["organization_id"]))]}


def parse_destinations(filename: str, data: bytes) -> dict:
    rows = sheets._rows(filename, data, MAX_DEST + 50)
    if not rows:
        raise ValidationError("فایل خالی است")
    norm = lambda v: str(v if v is not None else "").replace("ي", "ی").replace("ك", "ک").replace("\u200c", " ").strip()
    head = [norm(c) for c in rows[0]]
    cols = {k: next((i for i, h in enumerate(head) if h in names), None) for k, names in HEADERS.items()}
    missing = [FA[k] for k in FA if k != "postal_code" and cols[k] is None]
    if missing:
        raise ValidationError("ستون‌های لازم پیدا نشد: " + "، ".join(missing), details={"missing": missing})
    good, bad = [], []
    for n, raw in enumerate(rows[1:], 2):
        cell = {k: norm(raw[i]) if i is not None and i < len(raw) else "" for k, i in cols.items()}
        if not any(cell.values()):
            continue
        if len(good) + len(bad) >= MAX_DEST:
            raise ValidationError(f"حداکثر {MAX_DEST} نشانی در هر پرونده")
        phone = re.sub(r"\D", "", cell["phone"].translate(_DIGITS).removesuffix(".0"))
        phone = "0" + phone if len(phone) == 10 and phone.startswith("9") else phone
        post, qty = re.sub(r"\D", "", cell["postal_code"].translate(_DIGITS).removesuffix(".0")), cell["quantity"].translate(_DIGITS).removesuffix(".0")
        errors = [m for ok, m in ((2 <= len(cell["recipient"]) <= 120, "نام گیرنده"), (re.fullmatch(r"0\d{10}", phone), "شمارهٔ تماس"), (2 <= len(cell["province"]) <= 60, "استان"),
                                  (2 <= len(cell["city"]) <= 60, "شهر"), (8 <= len(cell["address"]) <= 400, "نشانی کوتاه یا بلند است"), (not post or len(post) == 10, "کد پستی ۱۰ رقم است"),
                                  (qty.isdigit() and 0 < int(qty) <= 1_000_000, "تعداد")) if not ok]
        item = {**cell, "phone": phone, "postal_code": post or None, "quantity": int(qty) if qty.isdigit() else 0, "sheet_row": n}
        (bad if errors else good).append(item | ({"errors": errors} if errors else {}))
    return {"rows": good, "invalid": bad, "quantity": sum(g["quantity"] for g in good)}


def save_destinations(conn, *, code: str, user_id: int, filename: str, data: bytes) -> dict:
    r = _open(_row(conn, code, user_id))
    parsed = parse_destinations(filename, data)
    if parsed["invalid"] or not parsed["rows"]:
        raise ValidationError("چند ردیف خطا دارد؛ فایل را اصلاح کنید" if parsed["invalid"] else "ردیفی پیدا نشد", details={"invalid": [{"row": b["sheet_row"], "errors": b["errors"]} for b in parsed["invalid"][:50]]})
    conn.execute("DELETE FROM bulk_order_destinations WHERE bulk_order_id=?", (r["id"],))
    for n, d in enumerate(parsed["rows"], 1):
        conn.execute("INSERT INTO bulk_order_destinations (bulk_order_id, row_no, recipient, phone, province, city, address, postal_code, quantity) VALUES (?,?,?,?,?,?,?,?,?)",
                     (r["id"], n, d["recipient"], d["phone"], d["province"], d["city"], d["address"], d["postal_code"], d["quantity"]))
    bulk._event(conn, r["id"], user_id, "destinations", None, None, f"{len(parsed['rows'])} نشانی تحویل ثبت شد", bulk._now())
    return extras(conn, code, user_id)


def set_payment(conn, *, code: str, user_id: int, method) -> dict:
    r = _open(_row(conn, code, user_id))
    if method not in {o["code"] for o in extras(conn, code, user_id)["payment_options"]}:
        raise ValidationError("این روش پرداخت برای پروندهٔ شما باز نیست")
    conn.execute(f"INSERT INTO bulk_order_payment_wishes (bulk_order_id, method) VALUES (?,?) ON CONFLICT(bulk_order_id) DO UPDATE SET method=excluded.method, updated_at={_NOW}", (r["id"], method))
    bulk._event(conn, r["id"], user_id, "payment_wish", None, None, f"روش پرداخت پیشنهادی: {WISHES[method]}", bulk._now())
    return extras(conn, code, user_id)


def add_proof(conn, *, code: str, actor: int, data: dict) -> dict:
    import base64
    from app.api.v1.admin_media import decode_image
    from app.services.commerce_ops_service import notify
    r = _open(_row(conn, code, None))
    if conn.execute("SELECT COUNT(*) FROM bulk_order_proofs WHERE bulk_order_id=?", (r["id"],)).fetchone()[0] >= MAX_PROOFS:
        raise ConflictError(f"حداکثر {MAX_PROOFS} نسخه")
    title, image = text(data.get("title"), "عنوان", 3, 120), base64.b64encode(decode_image(data.get("image_base64"))[1]).decode()
    conn.execute("INSERT INTO bulk_order_proofs (bulk_order_id, title, note, image, created_by) VALUES (?,?,?,?,?)", (r["id"], title, text(data.get("note"), "توضیح", 0, 1000), "data:image/webp;base64," + image, actor))
    bulk._event(conn, r["id"], actor, "proof_sent", None, None, f"نسخهٔ «{title}» برای تأیید فرستاده شد", bulk._now())
    notify(conn, r["user_id"], "request_quote_proof", "یک طرح برای تأیید شما آماده است", title, f"/bulk/{r['tracking_code']}")
    return extras(conn, code, None)


def answer_proof(conn, *, code: str, user_id: int, proof_id: int, data: dict, ip: str | None) -> dict:
    r, ok = _open(_row(conn, code, user_id)), data.get("approve")
    if not isinstance(ok, bool):
        raise ValidationError("پاسخ نامعتبر است")
    name, title = text(data.get("signer_name"), "نام تأییدکننده", 3 if ok else 0, 120), text(data.get("signer_title"), "سمت", 0, 120)
    answer = text(data.get("answer"), "توضیح تغییر", 0 if ok else 3, 1000)
    if not conn.execute(f"UPDATE bulk_order_proofs SET status=?, signer_name=?, signer_title=?, answer=?, answered_by=?, answered_ip=?, answered_at={_NOW} WHERE id=? AND bulk_order_id=? AND status='waiting'",
                        ("approved" if ok else "changes", name, title, answer, user_id, ip, proof_id, r["id"])).rowcount:
        raise ConflictError("به این نسخه قبلاً پاسخ داده شده است")
    bulk._event(conn, r["id"], user_id, "proof_answered", None, None, f"طرح تأیید شد: {name}" if ok else "برای طرح تغییر خواسته شد", bulk._now())
    return extras(conn, code, user_id)

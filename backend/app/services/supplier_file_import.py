"""Bounded CSV/XLSX input; identifiers and money are never coerced through floats."""
import base64
import binascii
import csv
import io
import zipfile
from app.core.errors import ValidationError

MAX_BYTES = 2 * 1024 * 1024
MAX_ROWS = 500
FIELDS = {"barcode", "supplier_sku", "selling_price_minor", "stock_quantity", "title_fa"}


def parse(filename, encoded):
    if not isinstance(filename, str) or not isinstance(encoded, str) or len(encoded) > (MAX_BYTES * 4 // 3 + 8):
        raise ValidationError("فایل نامعتبر یا بزرگ‌تر از ۲ مگابایت است")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        raise ValidationError("محتوای فایل نامعتبر است")
    if len(raw) > MAX_BYTES:
        raise ValidationError("حداکثر اندازه فایل ۲ مگابایت است")
    try:
        if filename.lower().endswith(".csv"):
            reader = csv.reader(io.StringIO(raw.decode("utf-8-sig")))
            values = []
            for row in reader:
                if len(values) > MAX_ROWS:
                    raise ValidationError("حداکثر ۵۰۰ ردیف در هر فایل مجاز است")
                values.append(row)
        elif filename.lower().endswith(".xlsx"):
            with zipfile.ZipFile(io.BytesIO(raw)) as archive:
                if len(archive.infolist()) > 200 or sum(x.file_size for x in archive.infolist()) > 10 * MAX_BYTES:
                    raise ValidationError("حجم بازشدهٔ فایل اکسل بیش از حد مجاز است")
            from openpyxl import load_workbook
            book = load_workbook(io.BytesIO(raw), read_only=True, data_only=False, keep_links=False)
            try:
                sheet = book.active
                if sheet.max_column > len(FIELDS) or sheet.max_row > MAX_ROWS + 1:
                    raise ValidationError("حداکثر ۵۰۰ ردیف و ستون‌های قالب مجاز است")
                values = []
                for row in sheet.iter_rows():
                    if any(c.data_type == "f" for c in row):
                        raise ValidationError("فرمول اکسل مجاز نیست؛ مقدار نهایی را وارد کنید")
                    values.append([c.value if c.value is not None else "" for c in row])
            finally:
                book.close()
        else:
            raise ValidationError("فقط فایل CSV با UTF-8 یا XLSX پذیرفته می‌شود")
    except (UnicodeError, csv.Error, zipfile.BadZipFile, KeyError, ValueError, OSError) as exc:
        raise ValidationError("فایل قابل خواندن نیست؛ از قالب ارائه‌شده استفاده کنید") from exc
    if not values:
        raise ValidationError("فایل خالی است")
    headers = [str(v).strip() for v in values[0]]
    if len(headers) != len(set(headers)) or not set(headers) <= FIELDS or not {"selling_price_minor", "stock_quantity"} <= set(headers) or not {"barcode", "supplier_sku"} & set(headers):
        raise ValidationError("ستون‌های فایل با قالب مطابقت ندارند")
    rows = []
    for line, values_row in enumerate(values[1:], 2):
        if not any(v != "" for v in values_row):
            continue
        if len(values_row) != len(headers):
            raise ValidationError(f"تعداد ستون‌های ردیف {line} نادرست است")
        row = dict(zip(headers, values_row))
        for name in ("barcode", "supplier_sku"):
            if name in row and not isinstance(row[name], str):
                raise ValidationError(f"ستون {name} در ردیف {line} باید در اکسل به‌صورت متن ذخیره شود")
        row["_source_line"] = line
        rows.append(row)
    if not rows or len(rows) > MAX_ROWS:
        raise ValidationError("فایل باید بین ۱ تا ۵۰۰ ردیف داده داشته باشد")
    return rows

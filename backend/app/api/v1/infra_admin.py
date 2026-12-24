import base64, csv, io, re, zipfile
from flask import Blueprint, request
from app.api.v1.admin_content import assert_admin, body, text
from app.core.deps import get_db, require_auth
from app.core.staff_access import hold_published
from app.core.errors import ValidationError, ConflictError
from app.services import catalog_schema_service as cs

admin = Blueprint("infra_admin", __name__, url_prefix="/api/v1/admin/infra")


def number(value, low=1):
    if not re.fullmatch(r"[0-9]{1,15}", str(value)) or int(value) < low:
        raise ValidationError("عدد نامعتبر")
    return int(value)


def required(d, k):
    val = text(d.get(k), 200)
    if not val:
        raise ValidationError(k)
    return val


@admin.post("/define")
@require_auth("admin")
def define():
    d = body()
    code = required(d, "code")
    kind = required(d, "kind")
    opts = [
        s.strip() for s in re.split("[,،]", text(d.get("options", ""))) if s.strip()
    ]
    if (
        not re.fullmatch("[a-z][a-z0-9_]{0,49}", code)
        or kind not in ("text", "boolean", "number", "enum")
        or (kind == "enum") != bool(opts)
        or len(set(opts)) != len(opts)
    ):
        raise ValidationError("کد، نوع یا گزینه نامعتبر")
    with get_db().write_transaction() as c:
        assert_admin(c)
        cid = number(d.get("category"))
        if not c.execute("SELECT id FROM categories WHERE id=?", (cid,)).fetchone():
            raise ValidationError("دسته نامعتبر")
        if c.execute(
            "SELECT id FROM attribute_definitions WHERE code=?", (code,)
        ).fetchone():
            raise ConflictError("کد تکراری")
        aid = c.execute(
            "INSERT INTO attribute_definitions(code,name_fa,data_type) VALUES(?,?,?)",
            (code, required(d, "name"), kind),
        ).lastrowid
        for i, label in enumerate(opts):
            c.execute(
                "INSERT INTO attribute_options(attribute_id,code,label_fa,sort) VALUES(?,?,?,?)",
                (aid, f"opt{i+1}", label, i),
            )
        c.execute(
            "INSERT INTO category_attributes(category_id,attribute_id,is_filterable) VALUES(?,?,?)",
            (cid, aid, int(d.get("filter") == "on")),
        )
        c.execute(
            "INSERT INTO attribute_tiles(attribute_id,unit_label,show_tile) VALUES(?,?,?)",
            (aid, text(d.get("unit", ""), 40), int(d.get("tile") == "on")),
        )
    return {"id": aid}


def rows(d):
    if not d.get("file"):
        return [(d.get("master"), d.get("code"), d.get("value"))]
    try:
        if len(d["file"]) > 1400000:
            raise ValueError
        data = base64.b64decode(d["file"], validate=True)
        if data.startswith(b"PK"):
            import openpyxl

            with zipfile.ZipFile(io.BytesIO(data)) as z:
                if sum(i.file_size for i in z.infolist()) > 8000000:
                    raise ValueError
            wb = openpyxl.load_workbook(
                io.BytesIO(data), read_only=True, keep_links=False
            )
            try:
                records = list(
                    wb.active.iter_rows(
                        values_only=True,
                        max_row=min(wb.active.max_row or 502, 502),
                        max_col=3,
                    )
                )
            finally:
                wb.close()
        else:
            records = list(csv.reader(io.StringIO(data.decode("utf-8-sig"))))
        if (
            not 2 <= len(records) <= 501
            or list(records[0]) != ["master", "code", "value"]
            or any(len(r) != 3 for r in records)
        ):
            raise ValueError
        return records[1:]
    except Exception as exc:
        raise ValidationError("فایل نامعتبر، حداکثر ۵۰۰ ردیف") from exc


@admin.post("/values")
@require_auth("admin")
def values():
    batch = rows(body())
    with get_db().write_transaction() as c:
        assert_admin(c)
        hold_published(c, [number(x[0]) for x in batch])
        for mid, code, v in batch:
            mid = number(mid)
            cid = cs.category_of_master(c, mid)
            attr = (
                next(
                    (a for a in cs.effective_schema(c, cid) if a["code"] == code), None
                )
                if cid
                else None
            )
            if (
                not attr
                or attr["data_type"] not in ("boolean", "text", "number", "enum")
                or v is None
                or not str(v).strip()
            ):
                raise ValidationError("مشخصه یا مقدار نامعتبر")
            r = cs.coerce(c, attr, v)[0]
            c.execute(
                """INSERT INTO product_attribute_values(master_product_id,attribute_id,value_text,value_number,value_bool,option_id,raw_value,source)
            VALUES(?,?,?,?,?,?,?,'admin') ON CONFLICT(master_product_id,attribute_id,value_key) DO UPDATE SET
            value_text=excluded.value_text,value_number=excluded.value_number,value_bool=excluded.value_bool,option_id=excluded.option_id,raw_value=excluded.raw_value,source='admin'""",
                (
                    mid,
                    attr["attribute_id"],
                    r["value_text"],
                    r["value_number"],
                    r["value_bool"],
                    r["option_id"],
                    r["raw_value"],
                ),
            )
    return {"saved": len(batch)}


@admin.post("/listing")
@require_auth("admin")
def listing_details():
    d = body()
    with get_db().write_transaction() as c:
        assert_admin(c)
        c.execute(
            """INSERT INTO public_listing_details(product_id,color,seller_type,fast,list_minor) VALUES(?,?,?,?,?)
        ON CONFLICT(product_id) DO UPDATE SET color=excluded.color,seller_type=excluded.seller_type,fast=excluded.fast,list_minor=excluded.list_minor""",
            (
                number(d.get("product")),
                required(d, "color"),
                required(d, "seller_type"),
                int(d.get("fast") == "on"),
                number(d.get("list_minor"), 0),
            ),
        )
    return {"saved": True}


@admin.route("/test-catalog", methods=["GET", "POST"])
@require_auth("admin")
def test_catalog_switch():
    """The one switch for test goods and test prices: {"enabled": false} hides them all, nothing is deleted."""
    from app.services import test_catalog

    if request.method == "GET":
        with get_db().read_transaction() as c:
            return test_catalog.status(c)
    on = body().get("enabled")
    if type(on) is not bool:
        raise ValidationError("enabled باید true یا false باشد")
    with get_db().write_transaction() as c:
        assert_admin(c)
        return test_catalog.switch(c, on)


@admin.after_request
def private(response):
    response.headers["Cache-Control"] = "private, no-store"
    return response


@admin.get("/values/<int:mid>")
@require_auth("admin")
def product_fields(mid):
    with get_db().read_transaction() as c:
        assert_admin(c)
        cid = cs.category_of_master(c, mid)
        fields = cs.effective_schema(c, cid) if cid else []
        tiles = {
            r["attribute_id"]: dict(r)
            for r in c.execute("SELECT * FROM attribute_tiles")
        }
        return {
            "fields": [
                {**a, **tiles.get(a["attribute_id"], {})}
                for a in fields
                if a["data_type"] in ("text", "boolean", "enum", "number")
            ],
            "values": cs.get_values(c, mid),
        }

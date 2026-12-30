"""Booth catalogue (PDF) and gallery (photos): uploaded by the shop, public only after an admin approved the file (0120).

The type is decided from the bytes, never from the name. Photos are decoded and written again as WebP, which drops EXIF
(place, phone model) and anything hidden in the file.
"""
from __future__ import annotations

import base64
import hashlib

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import audit_service
from app.services.procurement_document_service import storage_dir

KINDS = {"catalog": "کاتالوگ", "gallery": "عکس"}
MAX_PDF, MAX_LIVE = 5 * 1024 * 1024, {"catalog": 3, "gallery": 12}
_EXT = {"application/pdf": "pdf", "image/webp": "webp"}
_NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')"


def _path(row):
    return storage_dir() / "shops" / f"{row['sha256']}.{_EXT[row['content_type']]}"


def _view(r, *, private: bool) -> dict:
    out = {k: r[k] for k in ("id", "kind", "title", "content_type", "size_bytes")}
    return {**out, "status": r["status"], "note": r["note"]} if private else out


def mine(conn, supplier_id: int) -> list[dict]:
    return [_view(r, private=True) for r in conn.execute(
        "SELECT * FROM shop_files WHERE supplier_id=? AND status<>'withdrawn' ORDER BY id", (supplier_id,))]


def public(conn, supplier_id: int) -> list[dict]:
    return [_view(r, private=False) for r in conn.execute(
        "SELECT * FROM shop_files WHERE supplier_id=? AND status='approved' ORDER BY id", (supplier_id,))]


def add(conn, *, supplier_id: int, actor: int, kind, title, data: bytes) -> list[dict]:
    if kind not in KINDS:
        raise ValidationError("نوع فایل نامعتبر است")
    title = " ".join(title.split()) if isinstance(title, str) else ""
    if not 3 <= len(title) <= 120:
        raise ValidationError("عنوان فایل باید بین ۳ تا ۱۲۰ نویسه باشد")
    if not data:
        raise ValidationError("فایل خالی است")
    if conn.execute("SELECT COUNT(*) FROM shop_files WHERE supplier_id=? AND kind=? AND status IN ('pending','approved')",
                    (supplier_id, kind)).fetchone()[0] >= MAX_LIVE[kind]:
        raise ConflictError(f"حداکثر {MAX_LIVE[kind]} {KINDS[kind]} ثبت می‌شود")
    if kind == "catalog":
        if len(data) > MAX_PDF:
            raise ValidationError("حجم کاتالوگ باید حداکثر ۵ مگابایت باشد")
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
            raise ValidationError("کاتالوگ باید فایل PDF سالم باشد")
        ctype = "application/pdf"
    else:
        from app.api.v1.admin_media import decode_image  # the one shared image check: size, format, pixels, no EXIF
        data, ctype = decode_image(base64.b64encode(data).decode())[1], "image/webp"
    row = {"sha256": hashlib.sha256(data).hexdigest(), "content_type": ctype}
    path = _path(row)
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        tmp = path.with_suffix(".part")
        tmp.write_bytes(data)
        tmp.replace(path)
    conn.execute("INSERT INTO shop_files (supplier_id, kind, title, content_type, sha256, size_bytes, uploaded_by) VALUES (?,?,?,?,?,?,?)",
                 (supplier_id, kind, title, ctype, row["sha256"], len(data), actor))
    return mine(conn, supplier_id)


def withdraw(conn, *, supplier_id: int, file_id: int) -> list[dict]:
    if not conn.execute("UPDATE shop_files SET status='withdrawn' WHERE id=? AND supplier_id=? AND status<>'withdrawn'", (file_id, supplier_id)).rowcount:
        raise NotFoundError("فایل یافت نشد")
    return mine(conn, supplier_id)


def pending(conn) -> list[dict]:
    return [{**_view(r, private=True), "shop": r["shop"], "supplier_id": r["supplier_id"]} for r in conn.execute(
        "SELECT f.*, COALESCE(s.shop_title, s.display_name) AS shop FROM shop_files f JOIN suppliers s ON s.id=f.supplier_id "
        "WHERE f.status='pending' ORDER BY f.id LIMIT 200")]


def decide(conn, *, file_id: int, actor: int, data: dict, ip: str | None) -> None:
    decision = data.get("decision")
    if decision not in ("approve", "reject"):
        raise ValidationError("تصمیم نامعتبر است")
    note = str(data.get("note") or "").strip()
    if decision == "reject" and not 3 <= len(note) <= 300:
        raise ValidationError("دلیل رد باید بین ۳ تا ۳۰۰ نویسه باشد")
    if not conn.execute(f"UPDATE shop_files SET status=?, note=?, decided_by=?, decided_at={_NOW} WHERE id=? AND status='pending'",
                        ("approved" if decision == "approve" else "rejected", note or None, actor, file_id)).rowcount:
        raise ConflictError("این فایل قبلاً بررسی شده است")
    audit_service.record(conn, action=f"shop.file_{decision}", entity_type="shop_file", entity_id=file_id, actor_user_id=actor, ip_address=ip, metadata={"note": note or None})


def open_file(conn, file_id: int, *, supplier_id: int | None = None, shop_slug: str | None = None):
    """(row, path). Public (shop_slug): approved file of an open booth. Seller (supplier_id): its own. Neither: admin."""
    sql, args = "SELECT f.* FROM shop_files f JOIN suppliers s ON s.id=f.supplier_id WHERE f.id=?", [file_id]
    if shop_slug is not None:
        sql += " AND f.status='approved' AND s.shop_slug=? AND s.status='active' AND s.onboarding_stage='approved'"
        args.append(shop_slug)
    elif supplier_id is not None:
        sql += " AND f.supplier_id=?"
        args.append(supplier_id)
    row = conn.execute(sql, tuple(args)).fetchone()
    if row is None or not _path(row).exists():
        raise NotFoundError("فایل یافت نشد")
    return dict(row), _path(row)

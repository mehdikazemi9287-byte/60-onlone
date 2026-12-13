"""Validate references to admin-approved media assets (the existing /admin/media upload flow).

Pack and category display images may only point at an uploaded, public media asset — never an
external or invented URL. An empty value clears the image so the old fallback is used again.
"""
import re

from app.core.errors import ValidationError, ConflictError

_MEDIA_URL = re.compile(r"/api/v1/media/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})")


def public_media_url(conn, value) -> str | None:
    """Return a normalized media URL, or None to clear. Raises on anything else."""
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValidationError("نشانی تصویر نامعتبر است")
    value = value.strip()
    if not value:
        return None
    m = _MEDIA_URL.fullmatch(value)
    if not m:
        raise ValidationError("تصویر باید از رسانه‌های بارگذاری‌شده در پنل انتخاب شود")
    row = conn.execute("SELECT status FROM media_assets WHERE id=?", (m.group(1),)).fetchone()
    if not row:
        raise ValidationError("رسانه انتخاب‌شده یافت نشد")
    if row["status"] != "public":
        raise ConflictError("تصویر ابتدا باید برای نمایش عمومی تأیید شود")
    return value

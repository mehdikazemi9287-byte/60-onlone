"""Product page extras: customer questions, certificates and the 360 view (Stitch 012, 078, 116)."""
from __future__ import annotations

from datetime import date

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import audit_service, commerce_ops_service
from app.services.org_money_service import text
from app.services.product_review_service import TooManyReviews, _clean_text

MAX_OPEN_QUESTIONS = 10
MIN_FRAMES = 8
SOURCE = "product-info"


def _product(conn, slug: str) -> int:
    r = conn.execute("SELECT id FROM products WHERE slug=? AND is_active=1", (slug,)).fetchone()
    if r is None:
        raise NotFoundError("کالا یافت نشد")
    return int(r["id"])


def _exists(conn, pid: int) -> None:
    if not conn.execute("SELECT 1 FROM products WHERE id=?", (pid,)).fetchone():
        raise NotFoundError("کالا یافت نشد")


def _certs(conn, pid: int, *, staff: bool) -> list[dict]:
    rows = conn.execute("SELECT id, title, issuer, number, valid_until, asset_id, is_shown FROM product_certificates WHERE product_id=? ORDER BY id", (pid,))
    out = [{k: r[k] for k in ("id", "title", "issuer", "number", "valid_until")} | {"image": f"/api/v1/media/{r['asset_id']}" if r["asset_id"] else None, "is_shown": bool(r["is_shown"])} for r in rows]
    today = date.today().isoformat()
    return out if staff else [c for c in out if c["is_shown"] and not (c["valid_until"] and c["valid_until"] < today)]


def _spin(conn, pid: int) -> list[str]:
    return [f"/api/v1/media/{r['asset_id']}" for r in conn.execute("SELECT asset_id FROM product_spin_frames WHERE product_id=? ORDER BY position", (pid,))]


def public(conn, slug: str) -> dict:
    pid, frames = _product(conn, slug), None
    frames = _spin(conn, pid)
    return {"questions": [dict(r) for r in conn.execute("SELECT id, body, answer, answered_at FROM product_questions WHERE product_id=? AND status='answered' ORDER BY answered_at DESC NULLS LAST, id DESC LIMIT 30", (pid,))],
            "certificates": [{k: v for k, v in c.items() if k != "is_shown"} for c in _certs(conn, pid, staff=False)], "spin": frames if len(frames) >= MIN_FRAMES else []}


def ask(conn, slug: str, body, user_id: int) -> None:
    pid, body = _product(conn, slug), _clean_text(body, field_fa="پرسش", lo=10, hi=500)
    if conn.execute("SELECT 1 FROM product_questions WHERE product_id=? AND user_id=? AND body=? AND status='waiting'", (pid, user_id, body)).fetchone():
        return
    if conn.execute("SELECT COUNT(*) n FROM product_questions WHERE user_id=? AND status='waiting'", (user_id,)).fetchone()["n"] >= MAX_OPEN_QUESTIONS:
        raise TooManyReviews("چند پرسش بی‌پاسخ دارید؛ تا پاسخ آن‌ها صبر کنید")
    conn.execute("INSERT INTO product_questions (product_id, user_id, body) VALUES (?,?,?)", (pid, user_id, body))


def queue(conn, status: str) -> list[dict]:
    return [dict(r) for r in conn.execute("SELECT q.id, q.body, q.status, q.answer, q.created_at, p.title_fa AS product, p.slug FROM product_questions q JOIN products p ON p.id=q.product_id "
                                          "WHERE q.status=? ORDER BY q.id LIMIT 100", (status if status in ("answered", "rejected") else "waiting",))]


def answer(conn, qid: int, data: dict, actor: int) -> None:
    r = conn.execute("SELECT q.*, p.slug, p.title_fa FROM product_questions q JOIN products p ON p.id=q.product_id WHERE q.id=?", (qid,)).fetchone()
    if r is None:
        raise NotFoundError("پرسش یافت نشد")
    action = data.get("action")
    if action not in ("answer", "reject"):
        raise ValidationError("اقدام نامعتبر است")
    if r["status"] == "rejected":
        raise ConflictError("این پرسش قبلاً رد شده است")
    reply = text(data.get("answer"), "پاسخ", 3, 1000)
    conn.execute("UPDATE product_questions SET status=?, answer=?, answered_by=?, answered_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?", ("answered" if action == "answer" else "rejected", reply, actor, qid))
    audit_service.record(conn, actor_user_id=actor, action="product_question." + action, entity_type="product_question", entity_id=str(qid))
    commerce_ops_service.notify(conn, r["user_id"], "product_question", "پاسخ پرسش شما" if action == "answer" else "پرسش شما منتشر نشد", f"{r['title_fa']}: {reply}", f"/products/{r['slug']}")


def staff_view(conn, pid: int) -> dict:
    _exists(conn, pid)
    return {"certificates": _certs(conn, pid, staff=True), "spin": _spin(conn, pid), "min_frames": MIN_FRAMES}


def _image(conn, encoded, alt: str) -> str:
    from app.api.v1.admin_media import store
    a, _ = store(conn, encoded, alt[:120], alt[:300], SOURCE)
    if a["status"] != "public":
        src = conn.execute("SELECT source_reference FROM media_assets WHERE id=?", (a["id"],)).fetchone()["source_reference"]
        if src != SOURCE:
            raise ConflictError("این عکس در کتابخانه هست ولی هنوز تأیید نشده است")
        conn.execute("UPDATE media_assets SET status='public', row_version=row_version+1 WHERE id=?", (a["id"],))
    return a["id"]


def add_certificate(conn, pid: int, data: dict, actor: int) -> None:
    _exists(conn, pid)
    v = [text(data.get("title"), "عنوان", 3, 120), text(data.get("issuer"), "صادرکننده", 2, 120), text(data.get("number"), "شماره", 2, 60)]
    until = data.get("valid_until") or None
    if until:
        try:
            until = date.fromisoformat(str(until)).isoformat()
        except ValueError:
            raise ValidationError("تاریخ اعتبار نامعتبر است") from None
        if until < date.today().isoformat():
            raise ValidationError("اعتبار این مدرک تمام شده است")
    if conn.execute("SELECT 1 FROM product_certificates WHERE product_id=? AND issuer=? AND number=?", (pid, v[1], v[2])).fetchone():
        raise ConflictError("این مدرک قبلاً ثبت شده است")
    asset = _image(conn, data["image_base64"], v[0]) if data.get("image_base64") else None
    cid = conn.execute("INSERT INTO product_certificates (product_id, title, issuer, number, valid_until, asset_id, created_by) VALUES (?,?,?,?,?,?,?)", (pid, *v, until, asset, actor)).lastrowid
    audit_service.record(conn, actor_user_id=actor, action="product_certificate.added", entity_type="product", entity_id=str(pid), metadata={"certificate_id": cid})


def show_certificate(conn, pid: int, cid: int, shown, actor: int) -> None:
    if not isinstance(shown, bool):
        raise ValidationError("وضعیت نامعتبر است")
    if not conn.execute("UPDATE product_certificates SET is_shown=? WHERE id=? AND product_id=?", (int(shown), cid, pid)).rowcount:
        raise NotFoundError("مدرک یافت نشد")
    audit_service.record(conn, actor_user_id=actor, action="product_certificate." + ("shown" if shown else "hidden"), entity_type="product", entity_id=str(pid), metadata={"certificate_id": cid})


def set_frame(conn, pid: int, position: int, data: dict, actor: int) -> None:
    _exists(conn, pid)
    if not 1 <= position <= 36:
        raise ValidationError("نمای چرخان حداکثر ۳۶ عکس دارد")
    if position > conn.execute("SELECT COUNT(*) n FROM product_spin_frames WHERE product_id=?", (pid,)).fetchone()["n"] + 1:
        raise ValidationError("عکس‌ها را به ترتیب بفرستید")
    asset = _image(conn, data.get("image_base64"), f"نمای چرخان {position}")
    conn.execute("INSERT INTO product_spin_frames (product_id, position, asset_id) VALUES (?,?,?) ON CONFLICT (product_id, position) DO UPDATE SET asset_id=excluded.asset_id", (pid, position, asset))
    audit_service.record(conn, actor_user_id=actor, action="product_spin.frame", entity_type="product", entity_id=str(pid), metadata={"position": position})

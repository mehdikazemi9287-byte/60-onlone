"""Phase 1 — seller shops: public shop pages, self-registration, seller panel, admin review."""
from flask import Blueprint, jsonify, request, send_file

from app.core.deps import client_ip, current_user, get_db, require_auth, still_authorized
from app.core.errors import PermissionError_, ValidationError
from app.services import seller_shop_service as shops
from app.services import shop_booth_service as booth
from app.services import shop_file_service as files
from app.services.access_admin_service import current_supplier_id

bp = Blueprint("seller_shops", __name__)


def _body() -> dict:
    d = request.get_json(silent=True)
    if not isinstance(d, dict):
        raise ValidationError("بدنه درخواست باید شیء باشد")
    return d


def _my_supplier(conn) -> int:
    sid = current_supplier_id(conn, current_user()["id"])
    if not sid:
        raise PermissionError_("حساب غرفه برای این کاربر یافت نشد")
    return sid


def _page() -> int:
    raw = request.args.get("page", "1")
    if not raw.isascii() or not raw.isdigit() or not 1 <= int(raw) <= 1000:
        raise ValidationError("شماره صفحه نامعتبر است")
    return int(raw)


# ── public ────────────────────────────────────────────────────────────────────
@bp.get("/api/v1/shops")
def list_shops():
    with get_db().read_transaction() as conn:
        return jsonify({"items": shops.list_shops(conn, kind=request.args.get("kind"), q=request.args.get("q"))})


@bp.get("/api/v1/shops/<slug>")
def shop_page(slug: str):
    with get_db().read_transaction() as conn:
        return jsonify(shops.public_shop(conn, slug, page=_page()))


@bp.get("/api/v1/shops/terms")
def terms():
    return jsonify({"version": shops.TERMS_VERSION, "hold_days": shops.hold_days(),
                    "health_targets_bps": shops.HEALTH_TARGETS})


# ── seller ────────────────────────────────────────────────────────────────────
@bp.post("/api/v1/sellers/apply")
@require_auth()
def apply():
    with get_db().write_transaction() as conn:
        data = {k: v for k, v in _body().items() if not k.startswith("_")}
        data.update({"_ip": client_ip(), "_ua": request.headers.get("User-Agent")})
        return jsonify({"shop": shops.apply(conn, user_id=current_user()["id"], data=data)}), 201


@bp.get("/api/v1/supplier/shop")
@require_auth()
def my_shop():
    with get_db().read_transaction() as conn:
        sid = _my_supplier(conn)
        return jsonify({"shop": shops.shop_view(conn, sid, private=True), "balance": shops.balance(conn, supplier_id=sid)})


@bp.put("/api/v1/supplier/shop")
@require_auth()
def update_my_shop():
    with get_db().write_transaction() as conn:
        return jsonify({"shop": shops.update_profile(conn, supplier_id=_my_supplier(conn), data=_body(),
                                                     user_id=current_user()["id"])})


@bp.get("/api/v1/supplier/shop/health")
@require_auth()
def my_health():
    with get_db().write_transaction() as conn:
        return jsonify({"health": shops.compute_health(conn, supplier_id=_my_supplier(conn), enforce=False, record=False)})


# ── admin ─────────────────────────────────────────────────────────────────────
@bp.get("/api/v1/admin/shop-applications")
@require_auth("admin")
def admin_applications():
    stage = request.args.get("stage", "submitted")
    if stage not in ("submitted", "under_review", "approved", "rejected"):
        raise ValidationError("مرحله نامعتبر است")
    with get_db().read_transaction() as conn:
        return jsonify({"items": shops.applications(conn, stage=stage)})


@bp.post("/api/v1/admin/shop-applications/<int:supplier_id>/review")
@require_auth("admin")
def admin_review(supplier_id: int):
    d = _body()
    with get_db().write_transaction() as conn:
        return jsonify({"shop": shops.review(conn, admin_id=current_user()["id"], supplier_id=supplier_id,
                                             decision=d.get("decision"), note=d.get("note"))})


@bp.post("/api/v1/admin/shops/<int:supplier_id>/health")
@require_auth("admin")
def admin_health(supplier_id: int):
    with get_db().write_transaction() as conn:
        return jsonify({"health": shops.compute_health(conn, supplier_id=supplier_id, enforce=True)})


@bp.get("/api/v1/admin/commission-rules")
@require_auth("admin")
def admin_rules():
    with get_db().read_transaction() as conn:
        rows = conn.execute("SELECT * FROM commission_rules ORDER BY seller_kind NULLS FIRST, category_id NULLS FIRST, channel").fetchall()
        return jsonify({"items": [dict(r) for r in rows]})


@bp.post("/api/v1/admin/commission-rules")
@require_auth("admin")
def admin_rule_create():
    d = _body()
    kind, cat, channel, rate = d.get("seller_kind"), d.get("category_id"), d.get("channel", "any"), d.get("rate_bps")
    if kind is not None and kind not in ("supplier", "shop", "brand", "partner"):
        raise ValidationError("نوع فروشنده نامعتبر است")
    if cat is not None and type(cat) is not int:
        raise ValidationError("شناسه دسته نامعتبر است")
    if channel not in ("any", "retail", "organization"):
        raise ValidationError("کانال نامعتبر است")
    if type(rate) is not int or not 0 <= rate <= 5000:
        raise ValidationError("کارمزد باید بین ۰ تا ۵۰۰۰ واحد پایه (۰ تا ۵۰٪) باشد")
    with get_db().write_transaction() as conn:
        cur = conn.execute("INSERT INTO commission_rules (seller_kind, category_id, channel, rate_bps, note) VALUES (?,?,?,?,?)",
                           (kind, cat, channel, rate, (d.get("note") or "")[:500] or None))
        conn.execute("INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, metadata_json) VALUES (?,?,?,?,?)",
                     (current_user()["id"], "commission_rule_created", "commission_rule", str(cur.lastrowid),
                      f'{{"rate_bps": {rate}}}'))
        return jsonify({"rule": dict(conn.execute("SELECT * FROM commission_rules WHERE id=?", (cur.lastrowid,)).fetchone())}), 201


@bp.put("/api/v1/admin/shops/<int:supplier_id>/commission")
@require_auth("admin")
def admin_shop_commission(supplier_id: int):
    rate = _body().get("rate_bps")
    if rate is not None and (type(rate) is not int or not 0 <= rate <= 5000):
        raise ValidationError("کارمزد باید بین ۰ تا ۵۰۰۰ باشد یا null")
    with get_db().write_transaction() as conn:
        conn.execute("UPDATE suppliers SET commission_rate_bps=? WHERE id=?", (rate, supplier_id))
        conn.execute("INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, metadata_json) VALUES (?,?,?,?,?)",
                     (current_user()["id"], "shop_commission_override", "supplier", str(supplier_id), f'{{"rate_bps": {rate if rate is not None else "null"}}}'))
        return jsonify({"shop": shops.shop_view(conn, supplier_id, private=True)})


@bp.post("/api/v1/admin/shops/<int:supplier_id>/verify-payout")
@require_auth("admin")
def admin_verify_payout(supplier_id: int):
    with get_db().write_transaction() as conn:
        conn.execute("UPDATE suppliers SET payout_hold=0 WHERE id=?", (supplier_id,))
        conn.execute("INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, metadata_json) "
                     "VALUES (?, 'shop_sheba_verified', 'supplier', ?, '{}')", (current_user()["id"], str(supplier_id)))
        return jsonify({"shop": shops.shop_view(conn, supplier_id, private=True)})


# ── booth page, followers, licences, settlement requests (0112) ───────────────
@bp.get("/api/v1/shops/<slug>/booth")
def shop_booth(slug: str):
    with get_db().read_transaction() as conn:
        return jsonify(booth.booth(conn, slug))


@bp.get("/api/v1/me/shop-follows/<slug>")
@require_auth()
def follow_state(slug: str):
    with get_db().read_transaction() as conn:
        return jsonify(booth.follow(conn, slug=slug, user_id=current_user()["id"]))


@bp.put("/api/v1/me/shop-follows/<slug>")
@require_auth()
def follow_set(slug: str):
    on = _body().get("following")
    if not isinstance(on, bool):
        raise ValidationError("درخواست نامعتبر است")
    with get_db().write_transaction() as conn:
        return jsonify(booth.follow(conn, slug=slug, user_id=current_user()["id"], on=on))


@bp.get("/api/v1/supplier/shop/booth")
@require_auth()
def my_booth():
    with get_db().read_transaction() as conn:
        return jsonify(booth.details(conn, _my_supplier(conn), private=True))


@bp.put("/api/v1/supplier/shop/booth")
@require_auth()
def my_booth_update():
    with get_db().write_transaction() as conn:
        return jsonify(booth.save_terms(conn, supplier_id=_my_supplier(conn), data=_body()))


@bp.post("/api/v1/supplier/shop/licences")
@require_auth()
def my_licence_add():
    with get_db().write_transaction() as conn:
        return jsonify(booth.add_licence(conn, supplier_id=_my_supplier(conn), data=_body())), 201


@bp.post("/api/v1/supplier/shop/licences/<int:licence_id>/withdraw")
@require_auth()
def my_licence_withdraw(licence_id: int):
    with get_db().write_transaction() as conn:
        return jsonify(booth.withdraw_licence(conn, supplier_id=_my_supplier(conn), licence_id=licence_id))


# ── booth catalogue and gallery (0120): private until an admin approves ───────
def _send(found, *, private: bool):
    row, path = found
    pdf = row["content_type"] == "application/pdf"
    r = send_file(path, mimetype=row["content_type"], as_attachment=pdf, download_name=f"{row['title']}.pdf" if pdf else None)
    # Short public cache: a withdrawn or replaced file must stop opening soon.
    r.headers["Cache-Control"] = "private, no-store" if private else "public, max-age=300"
    return r


@bp.get("/api/v1/shops/<slug>/files/<int:file_id>")
def shop_file(slug: str, file_id: int):
    with get_db().read_transaction() as conn:
        return _send(files.open_file(conn, file_id, shop_slug=slug), private=False)


@bp.get("/api/v1/supplier/shop/documents")
@require_auth()
def my_files():
    with get_db().read_transaction() as conn:
        return jsonify({"items": files.mine(conn, _my_supplier(conn))})


@bp.post("/api/v1/supplier/shop/documents")
@require_auth()
def my_file_add():
    upload = request.files.get("file")
    if upload is None:
        raise ValidationError("فایل را انتخاب کنید")
    data = upload.read(files.MAX_PDF + 1)
    with get_db().write_transaction() as conn:
        return jsonify({"items": files.add(conn, supplier_id=_my_supplier(conn), actor=current_user()["id"], kind=request.form.get("kind"),
                                           title=request.form.get("title"), data=data)}), 201


@bp.post("/api/v1/supplier/shop/documents/<int:file_id>/withdraw")
@require_auth()
def my_file_withdraw(file_id: int):
    with get_db().write_transaction() as conn:
        return jsonify({"items": files.withdraw(conn, supplier_id=_my_supplier(conn), file_id=file_id)})


@bp.get("/api/v1/supplier/shop/documents/<int:file_id>")
@require_auth()
def my_file(file_id: int):
    with get_db().read_transaction() as conn:
        return _send(files.open_file(conn, file_id, supplier_id=_my_supplier(conn)), private=True)


@bp.get("/api/v1/admin/shop-applications/files")
@require_auth("admin")
def admin_files():
    with get_db().read_transaction() as conn:
        return jsonify({"items": files.pending(conn)})


@bp.get("/api/v1/admin/shop-applications/files/<int:file_id>")
@require_auth("admin")
def admin_file(file_id: int):
    with get_db().read_transaction() as conn:
        return _send(files.open_file(conn, file_id), private=True)


@bp.post("/api/v1/admin/shop-applications/files/<int:file_id>/decide")
@require_auth("admin")
def admin_file_decide(file_id: int):
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        files.decide(conn, file_id=file_id, actor=current_user()["id"], data=_body(), ip=client_ip())
        return jsonify({"items": files.pending(conn)})


@bp.get("/api/v1/supplier/settlement-requests")
@require_auth()
def my_settlement_requests():
    with get_db().read_transaction() as conn:
        return jsonify({"items": booth.my_requests(conn, _my_supplier(conn))})


@bp.post("/api/v1/supplier/settlement-requests")
@require_auth()
def my_settlement_request():
    with get_db().write_transaction() as conn:
        return jsonify({"items": booth.request_settlement(conn, supplier_id=_my_supplier(conn), user_id=current_user()["id"], data=_body(), ip=client_ip())}), 201


@bp.get("/api/v1/admin/shop-applications/licences")
@require_auth("admin")
def admin_licences():
    with get_db().read_transaction() as conn:
        return jsonify({"items": booth.pending_licences(conn)})


@bp.post("/api/v1/admin/shop-applications/licences/<int:licence_id>/decide")
@require_auth("admin")
def admin_licence_decide(licence_id: int):
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        booth.decide_licence(conn, licence_id=licence_id, actor=current_user()["id"], data=_body(), ip=client_ip())
        return jsonify({"items": booth.pending_licences(conn)})


@bp.get("/api/v1/admin/settlement-requests")
@require_auth("admin")
def admin_settlement_requests():
    with get_db().read_transaction() as conn:
        return jsonify({"items": booth.open_requests(conn)})


@bp.post("/api/v1/admin/settlement-requests/<int:request_id>/answer")
@require_auth("admin")
def admin_settlement_request_answer(request_id: int):
    with get_db().write_transaction() as conn:
        if not still_authorized(conn):
            raise PermissionError_("مجوز مدیریت دیگر فعال نیست")
        booth.answer_request(conn, request_id=request_id, actor=current_user()["id"], data=_body(), ip=client_ip())
        return jsonify({"items": booth.open_requests(conn)})

"""Customer product reviews (Stitch 78).

Public   GET  /api/v1/products/<slug>/reviews            approved reviews + aggregate, no PII
Customer GET  /api/v1/me/reviews                          my reviews (any status)
         GET  /api/v1/me/reviews/reviewable[?order_number] my delivered order lines, one per product
         GET  /api/v1/me/reviews/<product_id>             eligibility + my review of one product
         PUT  /api/v1/me/reviews/<product_id>             create/edit my review (→ pending); idempotent
Admin    GET  /api/v1/admin/reviews?status=&page=          moderation queue (admin only)
         POST /api/v1/admin/reviews/<id>/moderate          approve / reject (audit-logged)
"""
from __future__ import annotations

from flask import Blueprint, jsonify, request

from app.api.v1.admin_content import assert_admin
from app.core.deps import client_ip, current_user, get_db, require_auth
from app.services import product_review_service as reviews

bp = Blueprint("reviews", __name__, url_prefix="/api/v1")


@bp.get("/products/<slug>/reviews")
def public_reviews(slug: str):
    with get_db().read_transaction() as conn:
        resp = jsonify(reviews.public_list(conn, slug=slug, page=request.args.get("page"),
                                           page_size=request.args.get("page_size"),
                                           sort=request.args.get("sort", "newest")))
    resp.headers["Cache-Control"] = "public, max-age=60"
    return resp


@bp.get("/me/reviews")
@require_auth()
def my_reviews():
    with get_db().read_transaction() as conn:
        return jsonify({"items": reviews.list_mine(conn, user_id=current_user()["id"])})


@bp.get("/me/reviews/reviewable")
@require_auth()
def my_reviewable():
    with get_db().read_transaction() as conn:
        return jsonify({"items": reviews.reviewable_items(conn, user_id=current_user()["id"],
                                                          order_number=request.args.get("order_number"))})


@bp.get("/me/reviews/<int:product_id>")
@require_auth()
def my_review_state(product_id: int):
    with get_db().read_transaction() as conn:
        return jsonify(reviews.my_review_state(conn, user_id=current_user()["id"], product_id=product_id))


@bp.put("/me/reviews/<int:product_id>")
@require_auth()
def submit_review(product_id: int):
    with get_db().write_transaction() as conn:
        result = reviews.submit(conn, user_id=current_user()["id"], product_id=product_id,
                                data=request.get_json(silent=True), ip_address=client_ip())
    return jsonify(result), (200 if not result["changed"] or result["review"]["edit_count"] else 201)


@bp.get("/admin/reviews")
@require_auth("admin")
def admin_reviews():
    with get_db().read_transaction() as conn:
        assert_admin(conn)
        status = request.args.get("status", "pending")
        return jsonify(reviews.admin_list(conn, status=None if status in ("", "all") else status,
                                          page=request.args.get("page"), page_size=request.args.get("page_size")))


@bp.post("/admin/reviews/<int:review_id>/moderate")
@require_auth("admin")
def admin_moderate(review_id: int):
    with get_db().write_transaction() as conn:
        assert_admin(conn)
        return jsonify({"review": reviews.moderate(conn, review_id=review_id, actor_user_id=current_user()["id"],
                                                   data=request.get_json(silent=True), ip_address=client_ip())})

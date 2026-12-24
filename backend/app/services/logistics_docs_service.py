"""Stitch wave 3 logistics: printable shipment documents, waybill discrepancy reports and fleet analytics.

Everything here is computed from real rows only:
  * shipment documents (حوالهٔ خروج / برگهٔ تحویل راننده) — logistics_shipments + its stored label,
    the fulfillment-order items, product logistics specs and the applied tracking events;
  * discrepancy reports (صورت‌جلسهٔ مغایرت) — migration 0091; ordered quantity and unit price are copied
    from the fulfillment-order item by the server;
  * analytics — counts and rates over logistics_shipments / logistics_tracking_events / 0091 tables.
Nothing returned here contains supplier cost price, commission or the carrier's internal cost.
"""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timezone

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import audit_service

REASONS = ("none", "shortage", "damaged", "wrong_item", "overage")
STATUSES = ("created", "picked_up", "in_transit", "out_for_delivery", "delivered", "failed", "returned")
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_FA_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _int(v, field: str, *, minimum: int = 0) -> int:
    if isinstance(v, bool):
        raise ValidationError(f"{field} نامعتبر است", code="invalid_quantity")
    if isinstance(v, str):
        v = v.strip().translate(_FA_DIGITS)
        if not v.isdigit():
            raise ValidationError(f"{field} نامعتبر است", code="invalid_quantity")
        v = int(v)
    if not isinstance(v, int) or v < minimum:
        raise ValidationError(f"{field} نامعتبر است", code="invalid_quantity")
    return v


# ───────────────────────────────────────────────────────────── shipment document
def _shipment_row(conn, shipment_id: int, supplier_id: int | None):
    row = conn.execute(
        "SELECT ls.*, o.order_number, o.placed_at, o.recipient_name, o.recipient_phone, o.shipping_province, "
        "o.shipping_city, o.shipping_line1, o.shipping_postal_code, fo.status AS fo_status, "
        "s.display_name AS supplier_name, sl.province AS origin_province, sl.city AS origin_city, "
        "sl.address AS origin_address, lc.name_fa AS carrier_name_fa "
        "FROM logistics_shipments ls JOIN orders o ON o.id = ls.order_id "
        "JOIN fulfillment_orders fo ON fo.id = ls.fulfillment_order_id "
        "JOIN suppliers s ON s.id = ls.supplier_id "
        "LEFT JOIN supplier_locations sl ON sl.id = fo.supplier_location_id "
        "LEFT JOIN logistics_carriers lc ON lc.provider_code = ls.provider_code WHERE ls.id = ?",
        (shipment_id,)).fetchone()
    # Another supplier's shipment answers 404 (not 403) so its existence is not confirmed.
    if row is None or (supplier_id is not None and int(row["supplier_id"]) != int(supplier_id)):
        raise NotFoundError("مرسوله یافت نشد", code="shipment_not_found")
    return row


def _items(conn, fo_id: int) -> list[dict]:
    rows = conn.execute(
        "SELECT foi.id AS fo_item_id, foi.product_id, foi.seller_offer_id, foi.title_fa, foi.quantity, "
        "oi.sku, pls.gross_weight_g, pls.length_mm, pls.width_mm, pls.height_mm, pls.is_fragile, pls.gtin "
        "FROM fulfillment_order_items foi LEFT JOIN order_items oi ON oi.id = foi.order_item_id "
        "LEFT JOIN product_logistics_specs pls ON pls.scope_key = "
        "  COALESCE((SELECT 'o:' || p2.seller_offer_id FROM product_logistics_specs p2 "
        "            WHERE p2.seller_offer_id = foi.seller_offer_id LIMIT 1), 'p:' || foi.product_id) "
        "WHERE foi.fulfillment_order_id = ? ORDER BY foi.id", (fo_id,)).fetchall()
    out = []
    for r in rows:
        d = {k: r[k] for k in ("fo_item_id", "product_id", "title_fa", "quantity", "sku", "gtin")}
        d["unit_weight_g"] = int(r["gross_weight_g"]) if r["gross_weight_g"] is not None else None
        d["is_fragile"] = bool(r["is_fragile"]) if r["is_fragile"] is not None else None
        out.append(d)
    return out


def shipment_document(conn, shipment_id: int, *, supplier_id: int | None = None) -> dict:
    """Everything a printed exit permit / driver slip needs, for admin/logistics staff or the owning supplier."""
    r = _shipment_row(conn, shipment_id, supplier_id)
    label = json.loads(r["label_json"] or "{}")
    items = _items(conn, int(r["fulfillment_order_id"]))
    weights = [i["unit_weight_g"] for i in items]
    gross = sum(w * i["quantity"] for w, i in zip(weights, items)) if items and all(w is not None for w in weights) else None
    events = [dict(e) for e in conn.execute(
        "SELECT status, occurred_at, location FROM logistics_tracking_events WHERE shipment_id=? AND applied=1 "
        "ORDER BY occurred_at, id", (shipment_id,))]
    reports = [dict(x) for x in conn.execute(
        "SELECT id, report_number, status, created_at FROM logistics_discrepancy_reports WHERE shipment_id=? "
        "ORDER BY id", (shipment_id,))]
    receiver = label.get("receiver") or {}
    return {
        "shipment": {
            "id": int(r["id"]), "tracking_number": r["tracking_number"], "direction": r["direction"],
            "status": r["status"], "provider_code": r["provider_code"],
            "carrier_name_fa": r["carrier_name_fa"] or (label.get("carrier") or {}).get("name_fa"),
            "service_level": r["service_level"], "created_at": r["created_at"], "ship_by_at": r["ship_by_at"],
            "deliver_by_at": r["deliver_by_at"], "delivered_at": r["delivered_at"],
            "pickup_requested_at": r["pickup_requested_at"], "pickup_window_start": r["pickup_window_start"],
            "pickup_window_end": r["pickup_window_end"], "cod_amount_minor": int(r["cod_amount_minor"] or 0),
            "billable_weight_g": label.get("billable_weight_g"), "parcel_count": label.get("parcel_count"),
            "barcode": label.get("barcode"),
        },
        "order": {"id": int(r["order_id"]), "order_number": r["order_number"], "placed_at": r["placed_at"]},
        "fulfillment_order": {"id": int(r["fulfillment_order_id"]), "status": r["fo_status"]},
        "sender": {"name": r["supplier_name"], "province": r["origin_province"], "city": r["origin_city"],
                   "address": r["origin_address"] or ""},
        "receiver": {"name": receiver.get("name") or r["recipient_name"],
                     "phone": receiver.get("phone") or r["recipient_phone"],
                     "province": receiver.get("province") or r["shipping_province"],
                     "city": receiver.get("city") or r["shipping_city"],
                     "address": receiver.get("address") or r["shipping_line1"],
                     "postal_code": receiver.get("postal_code") or r["shipping_postal_code"] or ""},
        "items": items,
        "totals": {"lines": len(items), "units": sum(i["quantity"] for i in items), "gross_weight_g": gross},
        "events": events,
        "discrepancy_reports": reports,
    }


def list_shipments(conn, *, status: str | None = None, provider: str | None = None, q: str | None = None,
                   limit: int = 100) -> list[dict]:
    if status and status not in STATUSES:
        raise ValidationError("وضعیت مرسوله نامعتبر است", code="invalid_status")
    sql = ("SELECT ls.id, ls.tracking_number, ls.direction, ls.status, ls.provider_code, lc.name_fa AS carrier_name_fa, "
           "ls.created_at, ls.ship_by_at, ls.deliver_by_at, ls.delivered_at, o.order_number, o.shipping_province, "
           "o.shipping_city, s.display_name AS supplier_name, "
           "(SELECT COUNT(*) FROM logistics_discrepancy_reports d WHERE d.shipment_id = ls.id) AS discrepancy_count "
           "FROM logistics_shipments ls JOIN orders o ON o.id = ls.order_id JOIN suppliers s ON s.id = ls.supplier_id "
           "LEFT JOIN logistics_carriers lc ON lc.provider_code = ls.provider_code WHERE 1=1")
    args: list = []
    if status:
        sql += " AND ls.status = ?"; args.append(status)
    if provider:
        sql += " AND ls.provider_code = ?"; args.append(provider)
    if q:
        term = str(q).strip().translate(_FA_DIGITS)[:60]
        sql += " AND (ls.tracking_number LIKE ? OR o.order_number LIKE ?)"; args += [f"%{term}%", f"%{term}%"]
    sql += " ORDER BY ls.id DESC LIMIT ?"; args.append(max(1, min(int(limit), 200)))
    return [dict(r) for r in conn.execute(sql, args).fetchall()]


# ───────────────────────────────────────────────────────────── discrepancy reports
def _hash(payload: dict) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def _report_out(conn, row) -> dict:
    d = dict(row)
    d.pop("request_hash", None); d.pop("idempotency_key", None)
    lines = [dict(x) for x in conn.execute(
        "SELECT * FROM logistics_discrepancy_lines WHERE report_id=? ORDER BY id", (row["id"],))]
    for ln in lines:
        short = max(0, ln["ordered_qty"] - ln["delivered_qty"])
        ln["shortage_qty"] = short
        ln["overage_qty"] = max(0, ln["delivered_qty"] - ln["ordered_qty"])
        ln["loss_value_minor"] = (short + ln["damaged_qty"]) * ln["unit_price_minor"]
    d["lines"] = lines
    s = conn.execute("SELECT ls.tracking_number, ls.provider_code, lc.name_fa AS carrier_name_fa, o.order_number, "
                     "sp.display_name AS supplier_name FROM logistics_shipments ls JOIN orders o ON o.id=ls.order_id "
                     "JOIN suppliers sp ON sp.id = ls.supplier_id "
                     "LEFT JOIN logistics_carriers lc ON lc.provider_code=ls.provider_code WHERE ls.id=?",
                     (row["shipment_id"],)).fetchone()
    d.update({k: s[k] for k in ("tracking_number", "provider_code", "carrier_name_fa", "order_number", "supplier_name")})
    d["summary"] = {
        "matched_lines": sum(1 for x in lines if x["reason"] == "none"),
        "shortage_units": sum(x["shortage_qty"] for x in lines),
        "damaged_units": sum(x["damaged_qty"] for x in lines),
        "overage_units": sum(x["overage_qty"] for x in lines),
        "loss_value_minor": sum(x["loss_value_minor"] for x in lines),
    }
    return d


def create_report(conn, shipment_id: int, data: dict, *, actor_user_id: int, idempotency_key: str) -> tuple[dict, bool]:
    key = str(idempotency_key or "").strip()
    if not key or len(key) > 120:
        raise ValidationError("سرآیند Idempotency-Key الزامی است", code="idempotency_key_required")
    if not isinstance(data, dict) or not isinstance(data.get("lines"), list) or not data["lines"]:
        raise ValidationError("دست‌کم یک ردیف مغایرت لازم است", code="lines_required")
    note = str(data.get("note") or "").strip()[:1000]
    req_hash = _hash({"shipment_id": shipment_id, "lines": data["lines"], "note": note})
    prev = conn.execute("SELECT * FROM logistics_discrepancy_reports WHERE idempotency_key=?", (key,)).fetchone()
    if prev is not None:
        if prev["request_hash"] != req_hash:
            raise ConflictError("این کلید تکرار با درخواست دیگری استفاده شده است", code="idempotency_key_reused")
        return _report_out(conn, prev), False
    sh = conn.execute("SELECT * FROM logistics_shipments WHERE id=?", (shipment_id,)).fetchone()
    if sh is None:
        raise NotFoundError("مرسوله یافت نشد", code="shipment_not_found")
    fo_items = {int(r["id"]): r for r in conn.execute(
        "SELECT id, product_id, title_fa, quantity, selling_price_minor FROM fulfillment_order_items "
        "WHERE fulfillment_order_id=?", (sh["fulfillment_order_id"],))}
    lines, seen = [], set()
    for raw in data["lines"]:
        if not isinstance(raw, dict):
            raise ValidationError("ردیف مغایرت نامعتبر است", code="invalid_line")
        fid = _int(raw.get("fo_item_id"), "ردیف کالا", minimum=1)
        item = fo_items.get(fid)
        if item is None or fid in seen:  # items of another shipment are refused, never trusted
            raise ValidationError("کالای این ردیف در این مرسوله نیست", code="item_not_in_shipment")
        seen.add(fid)
        delivered = _int(raw.get("delivered_qty"), "تعداد تحویل‌شده")
        damaged = _int(raw.get("damaged_qty", 0), "تعداد آسیب‌دیده")
        if damaged > delivered:
            raise ValidationError("تعداد آسیب‌دیده از تعداد تحویل‌شده بیشتر است", code="invalid_quantity")
        reason = str(raw.get("reason") or "").strip()
        if reason not in REASONS:
            raise ValidationError("علت مغایرت نامعتبر است", code="invalid_reason")
        ordered = int(item["quantity"])
        if reason == "none" and (delivered != ordered or damaged):
            raise ValidationError("ردیفی که تعدادش با سفارش فرق دارد علت مغایرت می‌خواهد", code="reason_required")
        lines.append((fid, int(item["product_id"]), item["title_fa"], ordered, delivered, damaged,
                      int(item["selling_price_minor"]), reason, str(raw.get("note") or "").strip()[:500]))
    now = _now()
    cur = conn.execute(
        "INSERT INTO logistics_discrepancy_reports (report_number, shipment_id, order_id, supplier_id, note, "
        "idempotency_key, request_hash, created_by_user_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
        (f"TMP-{req_hash[:16]}-{key[:40]}", shipment_id, sh["order_id"], sh["supplier_id"], note, key, req_hash,
         actor_user_id, now, now))
    rid = int(cur.lastrowid)
    conn.execute("UPDATE logistics_discrepancy_reports SET report_number=? WHERE id=?", (f"DIS-{rid:06d}", rid))
    for ln in lines:
        conn.execute(
            "INSERT INTO logistics_discrepancy_lines (report_id, fo_item_id, product_id, title_fa, ordered_qty, "
            "delivered_qty, damaged_qty, unit_price_minor, reason, note) VALUES (?,?,?,?,?,?,?,?,?,?)", (rid, *ln))
    audit_service.record(conn, action="logistics.discrepancy.create", entity_type="logistics_discrepancy_report",
                         entity_id=rid, actor_user_id=actor_user_id,
                         metadata={"shipment_id": shipment_id, "lines": len(lines)})
    return get_report(conn, rid), True


def get_report(conn, report_id: int) -> dict:
    row = conn.execute("SELECT * FROM logistics_discrepancy_reports WHERE id=?", (report_id,)).fetchone()
    if row is None:
        raise NotFoundError("صورت‌جلسهٔ مغایرت یافت نشد", code="discrepancy_not_found")
    return _report_out(conn, row)


def list_reports(conn, *, status: str | None = None, limit: int = 100) -> list[dict]:
    if status and status not in ("open", "resolved"):
        raise ValidationError("وضعیت نامعتبر است", code="invalid_status")
    sql = "SELECT * FROM logistics_discrepancy_reports"
    args: list = []
    if status:
        sql += " WHERE status=?"; args.append(status)
    sql += " ORDER BY id DESC LIMIT ?"; args.append(max(1, min(int(limit), 200)))
    out = []
    for r in conn.execute(sql, args).fetchall():
        d = _report_out(conn, r)
        d.pop("lines")
        out.append(d)
    return out


def resolve_report(conn, report_id: int, *, resolution: str, actor_user_id: int) -> dict:
    text = str(resolution or "").strip()[:1000]
    if not text:
        raise ValidationError("شرح تصمیم الزامی است", code="resolution_required")
    row = conn.execute("SELECT status FROM logistics_discrepancy_reports WHERE id=?", (report_id,)).fetchone()
    if row is None:
        raise NotFoundError("صورت‌جلسهٔ مغایرت یافت نشد", code="discrepancy_not_found")
    if row["status"] == "resolved":
        raise ConflictError("این صورت‌جلسه قبلاً بسته شده است", code="already_resolved")
    now = _now()
    conn.execute("UPDATE logistics_discrepancy_reports SET status='resolved', resolution=?, resolved_by_user_id=?, "
                 "resolved_at=?, updated_at=? WHERE id=? AND status='open'", (text, actor_user_id, now, now, report_id))
    audit_service.record(conn, action="logistics.discrepancy.resolve", entity_type="logistics_discrepancy_report",
                         entity_id=report_id, actor_user_id=actor_user_id, metadata={})
    return get_report(conn, report_id)


# ───────────────────────────────────────────────────────────── analytics
def _range(date_from: str | None, date_to: str | None) -> tuple[str | None, str | None]:
    for v in (date_from, date_to):
        if v and not _DATE.match(v):
            raise ValidationError("تاریخ باید به شکل YYYY-MM-DD باشد", code="invalid_date")
    return (f"{date_from}T00:00:00" if date_from else None, f"{date_to}T23:59:59.999Z" if date_to else None)


def _days(a: str | None, b: str | None) -> float | None:
    def p(s):
        try:
            return datetime.fromisoformat(str(s).replace("Z", "+00:00")).replace(tzinfo=None)
        except ValueError:
            return None
    x, y = p(a), p(b)
    return None if x is None or y is None else (y - x).total_seconds() / 86400


def analytics(conn, *, date_from: str | None = None, date_to: str | None = None, provider: str | None = None,
              now: str | None = None) -> dict:
    lo, hi = _range(date_from, date_to)
    now = now or _now()
    sql = ("SELECT ls.*, lc.name_fa AS carrier_name_fa FROM logistics_shipments ls "
           "LEFT JOIN logistics_carriers lc ON lc.provider_code = ls.provider_code WHERE ls.direction='forward'")
    args: list = []
    if lo:
        sql += " AND ls.created_at >= ?"; args.append(lo)
    if hi:
        sql += " AND ls.created_at <= ?"; args.append(hi)
    if provider:
        sql += " AND ls.provider_code = ?"; args.append(provider)
    rows = [dict(r) for r in conn.execute(sql, args).fetchall()]
    ids = [r["id"] for r in rows]
    pickups: dict[int, str] = {}
    disc_by_ship: dict[int, list] = {}
    if ids:
        marks = ",".join("?" * len(ids))
        for e in conn.execute(f"SELECT shipment_id, MIN(occurred_at) AS t FROM logistics_tracking_events "
                              f"WHERE applied=1 AND status='picked_up' AND shipment_id IN ({marks}) GROUP BY shipment_id", ids):
            pickups[int(e["shipment_id"])] = e["t"]
        for ln in conn.execute(
                f"SELECT d.shipment_id, l.reason, l.ordered_qty, l.delivered_qty, l.damaged_qty, l.unit_price_minor "
                f"FROM logistics_discrepancy_lines l JOIN logistics_discrepancy_reports d ON d.id = l.report_id "
                f"WHERE d.shipment_id IN ({marks})", ids):
            disc_by_ship.setdefault(int(ln["shipment_id"]), []).append(dict(ln))

    def stats(group: list[dict]) -> dict:
        delivered = [r for r in group if r["status"] == "delivered" and r["delivered_at"]]
        on_time = [r for r in delivered if r["deliver_by_at"] and str(r["delivered_at"]) <= str(r["deliver_by_at"])]
        with_bad = {r["id"] for r in group if any(x["reason"] != "none" for x in disc_by_ship.get(r["id"], []))}
        otif = [r for r in on_time if r["id"] not in with_bad]
        late_open = [r for r in group if r["status"] not in ("delivered", "failed", "returned")
                     and r["deliver_by_at"] and str(r["deliver_by_at"]) < now]
        picked = [r for r in group if r["id"] in pickups]
        shipped_on_time = [r for r in picked if r["ship_by_at"] and pickups[r["id"]] <= str(r["ship_by_at"])]
        transit = [max(0.0, d) for d in (_days(r["created_at"], r["delivered_at"]) for r in delivered) if d is not None]
        failed = sum(1 for r in group if r["status"] == "failed")
        returned = sum(1 for r in group if r["status"] == "returned")
        pct = lambda a, b: None if not b else round(100 * a / b, 1)  # noqa: E731
        return {
            "shipments": len(group), "delivered": len(delivered), "delivered_on_time": len(on_time),
            "on_time_rate_pct": pct(len(on_time), len(delivered)),
            "otif_rate_pct": pct(len(otif), len(delivered)),
            "shipped_on_time_rate_pct": pct(len(shipped_on_time), len(picked)),
            "late_open": len(late_open), "failed": failed, "returned": returned,
            "failure_rate_pct": pct(failed + returned, len(group)),
            "shipments_with_discrepancy": len(with_bad),
            "discrepancy_rate_pct": pct(len(with_bad), len(group)),
            "avg_transit_days": round(sum(transit) / len(transit), 1) + 0.0 if transit else None,
        }

    by_status = {s: 0 for s in STATUSES}
    for r in rows:
        by_status[r["status"]] = by_status.get(r["status"], 0) + 1
    carriers: dict[str, list] = {}
    for r in rows:
        carriers.setdefault(r["provider_code"], []).append(r)
    by_carrier = [{"provider_code": code, "name_fa": grp[0]["carrier_name_fa"] or code, **stats(grp)}
                  for code, grp in sorted(carriers.items())]
    weeks: dict[str, list] = {}
    for r in rows:
        try:
            d = datetime.fromisoformat(str(r["created_at"]).replace("Z", "+00:00"))
        except ValueError:
            continue
        y, w, _ = d.isocalendar()
        weeks.setdefault(f"{y}-W{w:02d}", []).append(r)
    weekly = [{"week": k, **{f: v for f, v in stats(g).items()
                              if f in ("shipments", "delivered", "delivered_on_time", "on_time_rate_pct",
                                       "discrepancy_rate_pct", "late_open")}}
              for k, g in sorted(weeks.items())]
    reasons = {x: {"lines": 0, "units": 0} for x in REASONS if x != "none"}
    loss = 0
    for lns in disc_by_ship.values():
        for ln in lns:
            short = max(0, ln["ordered_qty"] - ln["delivered_qty"])
            loss += (short + ln["damaged_qty"]) * ln["unit_price_minor"]
            if ln["reason"] in reasons:
                reasons[ln["reason"]]["lines"] += 1
                reasons[ln["reason"]]["units"] += short + ln["damaged_qty"] + max(0, ln["delivered_qty"] - ln["ordered_qty"])
    rep_sql = "SELECT d.status AS status, COUNT(*) c FROM logistics_discrepancy_reports d JOIN logistics_shipments ls ON ls.id=d.shipment_id WHERE ls.direction='forward'"
    rep_args: list = []
    if lo:
        rep_sql += " AND ls.created_at >= ?"; rep_args.append(lo)
    if hi:
        rep_sql += " AND ls.created_at <= ?"; rep_args.append(hi)
    if provider:
        rep_sql += " AND ls.provider_code = ?"; rep_args.append(provider)
    rep = {r["status"]: int(r["c"]) for r in conn.execute(rep_sql + " GROUP BY d.status", rep_args)}
    return {
        "range": {"from": date_from, "to": date_to, "provider": provider},
        "totals": stats(rows), "by_status": by_status, "by_carrier": by_carrier, "weekly": weekly,
        "discrepancies": {"open_reports": rep.get("open", 0), "resolved_reports": rep.get("resolved", 0),
                          "by_reason": reasons, "loss_value_minor": loss},
        "carriers": [dict(c) for c in conn.execute(
            "SELECT provider_code, name_fa FROM logistics_carriers ORDER BY provider_code")],
    }

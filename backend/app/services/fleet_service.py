"""Own fleet and proof of delivery (Stitch 119, 132, 133).

* A vehicle has one driver, who is an ordinary account; the driver sees only shipments assigned to that vehicle and still open.
* The delivery code is derived from the server key, shown to the buyer in the order page and never to the driver or staff.
* Five wrong codes lock the code for that shipment; then a photo or a signature is the proof.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import uuid

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import audit_service, shipment_orchestrator as ship
from app.services.org_money_service import _DIGITS, _NOW, text

OPEN = ("created", "picked_up", "in_transit", "out_for_delivery", "failed")
MAX_ATTEMPTS = 5


def delivery_code(secret: str, shipment_id: int) -> str:
    return f"{int.from_bytes(hmac.new(secret.encode(), f'delivery-code:{shipment_id}'.encode(), hashlib.sha256).digest()[:8], 'big') % 100000:05d}"


def vehicles(conn) -> list[dict]:
    return [dict(r) | {"is_active": bool(r["is_active"])} for r in conn.execute(
        "SELECT v.id, v.title, v.plate, v.capacity_kg, v.is_active, u.full_name AS driver_name, u.email AS driver_login, "
        "(SELECT COUNT(*) FROM fleet_assignments a JOIN logistics_shipments s ON s.id=a.shipment_id WHERE a.vehicle_id=v.id AND s.status NOT IN ('delivered','returned')) AS open_shipments "
        "FROM fleet_vehicles v LEFT JOIN users u ON u.id=v.driver_user_id ORDER BY v.is_active DESC, v.id")]


def save_vehicle(conn, data: dict, actor: int, vehicle_id: int | None = None) -> None:
    cap = data.get("capacity_kg")
    if cap is not None and (type(cap) is not int or not 1 <= cap <= 50000):
        raise ValidationError("ظرفیت باید بین ۱ تا ۵۰٬۰۰۰ کیلوگرم باشد")
    driver = None
    if login := str(data.get("driver_login") or "").strip().lower():
        u = conn.execute("SELECT id FROM users WHERE is_active=1 AND (lower(email)=? OR phone=?)", (login, login.translate(_DIGITS))).fetchone()
        if u is None:
            raise ValidationError("راننده باید اول با همین موبایل یا ایمیل در سایت حساب داشته باشد")
        driver = u["id"]
    v = (text(data.get("title"), "نام خودرو", 2, 80), text(data.get("plate"), "پلاک", 3, 30), cap, driver, int(data.get("is_active") is not False))
    if conn.execute("SELECT 1 FROM fleet_vehicles WHERE plate=? AND id<>?", (v[1], vehicle_id or 0)).fetchone():
        raise ConflictError("این پلاک قبلاً ثبت شده است")
    if vehicle_id is None:
        vehicle_id = conn.execute("INSERT INTO fleet_vehicles (title, plate, capacity_kg, driver_user_id, is_active) VALUES (?,?,?,?,?)", v).lastrowid
    elif not conn.execute("UPDATE fleet_vehicles SET title=?, plate=?, capacity_kg=?, driver_user_id=?, is_active=? WHERE id=?", (*v, vehicle_id)).rowcount:
        raise NotFoundError("خودرو یافت نشد")
    audit_service.record(conn, actor_user_id=actor, action="fleet.vehicle_saved", entity_type="fleet_vehicle", entity_id=str(vehicle_id))


_ROW = ("SELECT s.id, s.tracking_number, s.status, s.cod_amount_minor, s.deliver_by_at, o.order_number, o.recipient_name, o.recipient_phone, o.shipping_province, "
        "o.shipping_city, o.shipping_line1, a.vehicle_id, a.position, a.code_attempts FROM logistics_shipments s JOIN orders o ON o.id=s.order_id ")


def board(conn) -> list[dict]:
    """Forward shipments that are not finished; the desk assigns a vehicle to each."""
    return [{k: r[k] for k in ("id", "tracking_number", "status", "deliver_by_at", "order_number", "shipping_city", "vehicle_id", "position")} for r in conn.execute(
        _ROW + "LEFT JOIN fleet_assignments a ON a.shipment_id=s.id WHERE s.direction='forward' AND s.status IN (?,?,?,?,?) ORDER BY s.deliver_by_at, s.id LIMIT 200", OPEN)]


def assign(conn, shipment_id: int, vehicle_id, actor: int) -> None:
    s = conn.execute("SELECT status, direction FROM logistics_shipments WHERE id=?", (shipment_id,)).fetchone()
    if s is None or s["direction"] != "forward":
        raise NotFoundError("مرسوله یافت نشد")
    if s["status"] not in OPEN:
        raise ConflictError("این مرسوله بسته شده است")
    if vehicle_id is None:
        conn.execute("DELETE FROM fleet_assignments WHERE shipment_id=?", (shipment_id,))
    else:
        if type(vehicle_id) is not int or not conn.execute("SELECT 1 FROM fleet_vehicles WHERE id=? AND is_active=1", (vehicle_id,)).fetchone():
            raise ValidationError("خودروی فعال انتخاب کنید")
        pos = conn.execute("SELECT COALESCE(MAX(position),0)+1 p FROM fleet_assignments WHERE vehicle_id=?", (vehicle_id,)).fetchone()["p"]
        conn.execute("INSERT INTO fleet_assignments (shipment_id, vehicle_id, position, assigned_by) VALUES (?,?,?,?) "
                     "ON CONFLICT (shipment_id) DO UPDATE SET vehicle_id=excluded.vehicle_id, position=excluded.position, assigned_by=excluded.assigned_by", (shipment_id, vehicle_id, pos, actor))
    audit_service.record(conn, actor_user_id=actor, action="fleet.assigned" if vehicle_id else "fleet.unassigned", entity_type="shipment", entity_id=str(shipment_id), metadata={"vehicle_id": vehicle_id})


def is_driver(conn, user_id: int) -> bool:
    return conn.execute("SELECT 1 FROM fleet_vehicles WHERE driver_user_id=? AND is_active=1", (user_id,)).fetchone() is not None


def driver_list(conn, user_id: int) -> dict:
    rows = conn.execute(_ROW + "JOIN fleet_assignments a ON a.shipment_id=s.id JOIN fleet_vehicles v ON v.id=a.vehicle_id "
                        "WHERE v.driver_user_id=? AND v.is_active=1 AND s.status IN (?,?,?,?,?) ORDER BY a.position, s.id LIMIT 100", (user_id, *OPEN)).fetchall()
    return {"is_driver": is_driver(conn, user_id), "items": [{k: r[k] for k in r.keys() if k not in ("vehicle_id", "code_attempts")} | {"code_locked": r["code_attempts"] >= MAX_ATTEMPTS} for r in rows]}


def _mine(conn, shipment_id: int, user_id: int):
    r = conn.execute("SELECT s.*, a.code_attempts, f.status AS fo_status FROM logistics_shipments s JOIN fulfillment_orders f ON f.id=s.fulfillment_order_id JOIN fleet_assignments a ON a.shipment_id=s.id JOIN fleet_vehicles v ON v.id=a.vehicle_id "
                     "WHERE s.id=? AND v.driver_user_id=? AND v.is_active=1", (shipment_id, user_id)).fetchone()
    if r is None:
        raise NotFoundError("مرسوله یافت نشد")
    if r["status"] not in OPEN:
        raise ConflictError("این مرسوله بسته شده است")
    if r["fo_status"] not in ("ready", "dispatched"):
        raise ConflictError("فروشنده هنوز این سفارش را آمادهٔ ارسال نکرده است")
    return r


def _event(conn, r, status: str) -> None:
    if not ship._allowed(r["status"], status):
        raise ConflictError("این تغییر وضعیت ممکن نیست")
    at = ship._iso(ship._now(None))
    conn.execute("INSERT INTO logistics_tracking_events (shipment_id, provider_code, provider_event_id, raw_status, status, occurred_at, location, applied) VALUES (?,?,?,?,?,?,'',1)",
                 (r["id"], r["provider_code"], "fleet-" + uuid.uuid4().hex, status, status, at))
    conn.execute(f"UPDATE logistics_shipments SET status=?, delivered_at=CASE WHEN ?='delivered' THEN ? ELSE delivered_at END, updated_at={_NOW} WHERE id=?", (status, status, at, r["id"]))
    ship._advance_fo(conn, dict(r), status)


def progress(conn, shipment_id: int, status, user_id: int) -> None:
    if status not in ("out_for_delivery", "failed"):
        raise ValidationError("وضعیت نامعتبر است")
    _event(conn, _mine(conn, shipment_id, user_id), status)
    audit_service.record(conn, actor_user_id=user_id, action="fleet." + status, entity_type="shipment", entity_id=str(shipment_id))


def deliver(conn, shipment_id: int, data: dict, user_id: int, secret: str) -> bool:
    """False = wrong code (the attempt is counted, so the caller must commit before it answers)."""
    r, method = _mine(conn, shipment_id, user_id), data.get("method")
    name, image = text(data.get("receiver_name"), "نام تحویل‌گیرنده", 3, 120), None
    if method == "code":
        if r["code_attempts"] >= MAX_ATTEMPTS:
            raise ConflictError("کد این مرسوله قفل شد؛ عکس یا امضا بگیرید", code="code_locked")
        if not hmac.compare_digest(str(data.get("code") or "").strip().translate(_DIGITS).encode(), delivery_code(secret, shipment_id).encode()):
            conn.execute("UPDATE fleet_assignments SET code_attempts=code_attempts+1 WHERE shipment_id=?", (shipment_id,))
            return False
    elif method in ("photo", "signature"):
        from app.api.v1.admin_media import decode_image
        image = "data:image/webp;base64," + base64.b64encode(decode_image(data.get("image_base64"))[1]).decode()
    else:
        raise ValidationError("شیوهٔ تحویل نامعتبر است")
    _event(conn, r, "delivered")
    conn.execute("INSERT INTO delivery_proofs (shipment_id, method, receiver_name, image, recorded_by) VALUES (?,?,?,?,?)", (shipment_id, method, name, image, user_id))
    audit_service.record(conn, actor_user_id=user_id, action="fleet.delivered", entity_type="shipment", entity_id=str(shipment_id), metadata={"method": method})
    return True


def proof(conn, shipment_id: int) -> dict:
    r = conn.execute("SELECT p.method, p.receiver_name, p.image, p.recorded_at, u.full_name AS recorded_by FROM delivery_proofs p JOIN users u ON u.id=p.recorded_by WHERE p.shipment_id=?", (shipment_id,)).fetchone()
    if r is None:
        raise NotFoundError("سند تحویلی ثبت نشده است")
    return dict(r)


def customer_codes(conn, order_id: int, secret: str) -> dict[str, str]:
    """Codes for the buyer's own order page: only parcels on our own vehicle and not delivered yet."""
    return {r["tracking_number"]: delivery_code(secret, r["id"]) for r in conn.execute(
        "SELECT s.id, s.tracking_number FROM logistics_shipments s JOIN fleet_assignments a ON a.shipment_id=s.id WHERE s.order_id=? AND s.status IN (?,?,?,?,?)", (order_id, *OPEN))}

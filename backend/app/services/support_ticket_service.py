"""Support tickets and their conversation (Stitch 87 — تیکت پشتیبانی و گفتگو). Migration 0088.

Rules
-----
* A ticket belongs to one user. Every customer read/write is ``WHERE user_id = ?``: another user's ticket is an
  ordinary 404 (never 403, so ids cannot be probed).
* A linked order is optional and must be the caller's OWN order (``orders.user_id``). Only its number and status
  are ever returned — never amounts — so an organization order's prices cannot leak through a ticket, to the
  customer or to support staff.
* Statuses: open (new, no staff answer yet) → waiting_customer (staff answered) ⇄ waiting_support (customer
  answered) → closed. A closed ticket takes no new customer message (open a new ticket); staff may reopen it.
* Messages are text only and append-only (DB triggers). There is no attachment field: the repo has no safe
  general-purpose upload mechanism for customer files yet.
* Per-user rate limits (not global): tickets per hour, open tickets at a time, messages per 10 minutes — counted
  in the same write transaction, so they hold across worker processes.
* Persian/Arabic-Indic digits in identifiers (order number, ticket number, search) are normalised to ASCII; free
  text is stored as typed (normalised, never stripped).
* Idempotency: ticket creation and every message carry an Idempotency-Key compared with a hash of the payload;
  the same key with a different payload is a 409.
* Notifications are in-app only (``user_notifications``), written in the same transaction. Nothing here sends
  SMS or claims to.
* Staff actions (reply, assign, priority, close, reopen) and customer create/close are written to ``audit_logs``.
"""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime, timedelta, timezone

from app.core.errors import ApiError, ConflictError, NotFoundError, ValidationError
from app.services import audit_service
from app.services.commerce_ops_service import notify

CATEGORIES: dict[str, str] = {
    "order": "پیگیری سفارش",
    "delivery": "ارسال و تحویل",
    "payment": "پرداخت و بازگشت وجه",
    "return": "مرجوعی و لغو",
    "invoice": "فاکتور و پیش‌فاکتور",
    "account": "حساب کاربری و ورود",
    "product": "پرسش دربارهٔ کالا",
    "organization": "خرید سازمانی",
    "other": "سایر موارد",
}
PRIORITIES: dict[str, str] = {"normal": "عادی", "high": "مهم", "urgent": "فوری"}
STATUSES: dict[str, str] = {
    "open": "ثبت‌شده، در انتظار پاسخ",
    "waiting_support": "در انتظار پاسخ پشتیبانی",
    "waiting_customer": "پاسخ داده شد",
    "closed": "بسته‌شده",
}

SUBJECT_MIN, SUBJECT_MAX = 3, 150
BODY_MIN, BODY_MAX = 2, 4000
TICKETS_PER_HOUR = 5
MAX_OPEN_TICKETS = 10
MESSAGES_PER_10_MIN = 20
KEY_MAX = 128

DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
_TICKET_NO = re.compile(r"^(?:TK-?)?(\d{1,12})$", re.IGNORECASE)


class RateLimitedError(ApiError):
    status_code = 429
    code = "rate_limited"


# ── helpers ──

def normalize_digits(value) -> str:
    return str(value or "").translate(DIGITS)


def _ts(dt: datetime | None = None) -> str:
    """Same text shape SQLite's strftime('%Y-%m-%dT%H:%M:%fZ','now') writes, so string comparison orders by time."""
    dt = dt or datetime.now(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"


def ticket_number(ticket_id: int) -> str:
    return f"TK-{int(ticket_id) + 10000}"


def parse_ticket_number(raw) -> int | None:
    m = _TICKET_NO.match(normalize_digits(raw).strip())
    if not m:
        return None
    n = int(m.group(1))
    return n - 10000 if n > 10000 else None


def _text(value, field: str, lo: int, hi: int, *, single_line: bool = False) -> str:
    if not isinstance(value, str):
        raise ValidationError(f"{field} لازم است", details={field: "لازم"})
    text = value.replace("\r\n", "\n").strip()
    if single_line:
        text = " ".join(text.split())
    if not lo <= len(text) <= hi:
        raise ValidationError(f"{field} باید بین {lo} تا {hi} نویسه باشد", code="invalid_length",
                              details={field: f"{lo}–{hi}"})
    return text


def _key(raw) -> str:
    key = (raw or "").strip() if isinstance(raw, str) else ""
    if not key or len(key) > KEY_MAX:
        raise ValidationError("شناسهٔ یکتای درخواست (Idempotency-Key) لازم است", code="idempotency_key_required")
    return key


def _hash(payload: dict) -> str:
    return hashlib.sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def _choice(value, allowed: dict, field: str, default: str | None = None) -> str:
    if value in (None, "") and default is not None:
        return default
    if value not in allowed:
        raise ValidationError(f"مقدار {field} نامعتبر است", details={field: ",".join(allowed)})
    return value


def _since(**delta) -> str:
    return _ts(datetime.now(timezone.utc) - timedelta(**delta))


def _message_rate(conn, user_id: int) -> None:
    n = conn.execute("SELECT COUNT(*) FROM support_ticket_messages WHERE author_user_id=? AND created_at>=?",
                     (user_id, _since(minutes=10))).fetchone()[0]
    if n >= MESSAGES_PER_10_MIN:
        raise RateLimitedError("تعداد پیام‌های شما در چند دقیقهٔ اخیر زیاد است؛ کمی بعد دوباره بفرستید.")


# ── views ──

def _order_ref(conn, order_id):
    if not order_id:
        return None
    row = conn.execute("SELECT order_number, status, organization_id FROM orders WHERE id=?", (order_id,)).fetchone()
    if not row:
        return None
    # Number and status only. No amount of any kind leaves through a ticket.
    return {"order_number": row["order_number"], "status": row["status"],
            "channel": "organization" if row["organization_id"] else "personal"}


def _ticket_view(conn, row, *, staff: bool) -> dict:
    out = {
        "id": row["id"],
        "number": ticket_number(row["id"]),
        "category": row["category"],
        "category_label": CATEGORIES.get(row["category"], row["category"]),
        "subject": row["subject"],
        "status": row["status"],
        "status_label": STATUSES.get(row["status"], row["status"]),
        "priority": row["priority"],
        "priority_label": PRIORITIES.get(row["priority"], row["priority"]),
        "order": _order_ref(conn, row["order_id"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "last_message_at": row["last_message_at"],
        "closed_at": row["closed_at"],
        "assigned": row["assigned_user_id"] is not None,
    }
    if staff:
        cust = conn.execute("SELECT id, full_name, phone FROM users WHERE id=?", (row["user_id"],)).fetchone()
        out["customer"] = {"id": cust["id"], "full_name": cust["full_name"], "phone": cust["phone"]} if cust else None
        agent = None
        if row["assigned_user_id"]:
            a = conn.execute("SELECT id, full_name FROM users WHERE id=?", (row["assigned_user_id"],)).fetchone()
            agent = {"id": a["id"], "full_name": a["full_name"]} if a else None
        out["assigned_to"] = agent
    return out


def _messages(conn, ticket_id: int, *, staff: bool) -> list[dict]:
    rows = conn.execute("""SELECT m.id, m.author_role, m.author_user_id, m.body, m.created_at, u.full_name
                           FROM support_ticket_messages m JOIN users u ON u.id = m.author_user_id
                           WHERE m.ticket_id=? ORDER BY m.id""", (ticket_id,)).fetchall()
    out = []
    for r in rows:
        item = {"id": r["id"], "author_role": r["author_role"], "body": r["body"], "created_at": r["created_at"]}
        if staff:
            item["author_name"] = r["full_name"]
        else:
            # Customers see their own name and a role label for staff; staff identities are not exposed.
            item["author_name"] = r["full_name"] if r["author_role"] == "customer" else "کارشناس پشتیبانی"
        out.append(item)
    return out


def _detail(conn, row, *, staff: bool) -> dict:
    return {"ticket": _ticket_view(conn, row, staff=staff), "messages": _messages(conn, row["id"], staff=staff)}


def _get(conn, ticket_id: int):
    return conn.execute("SELECT * FROM support_tickets WHERE id=?", (ticket_id,)).fetchone()


def _owned(conn, user_id: int, ticket_id: int):
    row = conn.execute("SELECT * FROM support_tickets WHERE id=? AND user_id=?", (ticket_id, user_id)).fetchone()
    if row is None:
        raise NotFoundError("تیکت یافت نشد")
    return row


def _staff_ticket(conn, ticket_id: int):
    row = _get(conn, ticket_id)
    if row is None:
        raise NotFoundError("تیکت یافت نشد")
    return row


# ── customer ──

def meta(conn, user_id: int) -> dict:
    orders = conn.execute("""SELECT order_number, status, placed_at FROM orders WHERE user_id=?
                             ORDER BY placed_at DESC, id DESC LIMIT 20""", (user_id,)).fetchall()
    return {
        "categories": [{"value": k, "label": v} for k, v in CATEGORIES.items()],
        "priorities": [{"value": k, "label": v} for k, v in PRIORITIES.items()],
        "statuses": [{"value": k, "label": v} for k, v in STATUSES.items()],
        "orders": [{"order_number": o["order_number"], "status": o["status"], "placed_at": o["placed_at"]} for o in orders],
        "limits": {"subject_max": SUBJECT_MAX, "body_max": BODY_MAX, "tickets_per_hour": TICKETS_PER_HOUR,
                   "max_open_tickets": MAX_OPEN_TICKETS, "messages_per_10_min": MESSAGES_PER_10_MIN},
    }


def list_mine(conn, user_id: int, status: str | None = None) -> list[dict]:
    sql, args = "SELECT * FROM support_tickets WHERE user_id=?", [user_id]
    if status == "active":
        sql += " AND status<>'closed'"
    elif status:
        _choice(status, STATUSES, "status")
        sql += " AND status=?"
        args.append(status)
    rows = conn.execute(sql + " ORDER BY last_message_at DESC, id DESC LIMIT 100", args).fetchall()
    return [_ticket_view(conn, r, staff=False) for r in rows]


def get_mine(conn, user_id: int, ticket_id: int) -> dict:
    return _detail(conn, _owned(conn, user_id, ticket_id), staff=False)


def create(conn, *, user_id: int, data, idempotency_key, ip: str | None = None) -> tuple[dict, bool]:
    if not isinstance(data, dict):
        raise ValidationError("بدنهٔ درخواست باید JSON باشد")
    key = _key(idempotency_key)
    category = _choice(data.get("category"), CATEGORIES, "category")
    priority = _choice(data.get("priority"), PRIORITIES, "priority", "normal")
    subject = _text(data.get("subject"), "subject", SUBJECT_MIN, SUBJECT_MAX, single_line=True)
    body = _text(data.get("body"), "body", BODY_MIN, BODY_MAX)
    raw_order = data.get("order_number")
    order_number = normalize_digits(raw_order).strip().upper() if raw_order not in (None, "") else None
    if order_number is not None and (not isinstance(raw_order, (str, int)) or len(order_number) > 64):
        raise ValidationError("شمارهٔ سفارش نامعتبر است", details={"order_number": "invalid"})
    payload = {"category": category, "priority": priority, "subject": subject, "body": body, "order_number": order_number}
    digest = _hash(payload)

    old = conn.execute("SELECT * FROM support_tickets WHERE user_id=? AND idempotency_key=?", (user_id, key)).fetchone()
    if old is not None:
        if old["payload_hash"] != digest:
            raise ConflictError("این شناسه قبلاً برای تیکت دیگری به کار رفته است", code="idempotency_conflict")
        return _detail(conn, old, staff=False), False

    order_id = None
    if order_number:
        o = conn.execute("SELECT id FROM orders WHERE order_number=? AND user_id=?", (order_number, user_id)).fetchone()
        if o is None:  # someone else's order looks exactly like a missing one
            raise ValidationError("این شماره سفارش در سفارش‌های شما پیدا نشد", code="order_not_found",
                                  details={"order_number": "not_found"})
        order_id = o["id"]

    recent = conn.execute("SELECT COUNT(*) FROM support_tickets WHERE user_id=? AND created_at>=?",
                          (user_id, _since(hours=1))).fetchone()[0]
    if recent >= TICKETS_PER_HOUR:
        raise RateLimitedError("در یک ساعت گذشته تیکت‌های زیادی ثبت کرده‌اید؛ لطفاً در همان تیکت‌ها پیام بدهید یا کمی بعد تلاش کنید.")
    active = conn.execute("SELECT COUNT(*) FROM support_tickets WHERE user_id=? AND status<>'closed'",
                          (user_id,)).fetchone()[0]
    if active >= MAX_OPEN_TICKETS:
        raise RateLimitedError(f"حداکثر {MAX_OPEN_TICKETS} تیکت باز می‌توانید داشته باشید؛ ابتدا تیکت‌های حل‌شده را ببندید.",
                               code="too_many_open_tickets")
    _message_rate(conn, user_id)

    now = _ts()
    tid = conn.execute("""INSERT INTO support_tickets (user_id, order_id, category, subject, status, priority,
                          idempotency_key, payload_hash, created_at, updated_at, last_message_at)
                          VALUES (?,?,?,?, 'open', ?,?,?,?,?,?)""",
                       (user_id, order_id, category, subject, priority, key, digest, now, now, now)).lastrowid
    conn.execute("""INSERT INTO support_ticket_messages (ticket_id, author_user_id, author_role, body, created_at)
                    VALUES (?,?, 'customer', ?, ?)""", (tid, user_id, body, now))
    audit_service.record(conn, action="support_ticket_created", entity_type="support_ticket", entity_id=tid,
                         actor_user_id=user_id, metadata={"category": category, "priority": priority,
                                                          "order_linked": order_id is not None}, ip_address=ip)
    return _detail(conn, _get(conn, tid), staff=False), True


def _append(conn, *, ticket, author_id: int, role: str, data, idempotency_key) -> tuple[bool, str]:
    """Append one message; returns (created, body). Same key + same body → replay, no second message."""
    if not isinstance(data, dict):
        raise ValidationError("بدنهٔ درخواست باید JSON باشد")
    key = _key(idempotency_key)
    body = _text(data.get("body"), "body", BODY_MIN, BODY_MAX)
    digest = _hash({"body": body})
    old = conn.execute("""SELECT payload_hash FROM support_ticket_messages
                          WHERE ticket_id=? AND author_user_id=? AND idempotency_key=?""",
                       (ticket["id"], author_id, key)).fetchone()
    if old is not None:
        if old["payload_hash"] != digest:
            raise ConflictError("این شناسه قبلاً برای پیام دیگری به کار رفته است", code="idempotency_conflict")
        return False, body
    _message_rate(conn, author_id)
    now = _ts()
    conn.execute("""INSERT INTO support_ticket_messages (ticket_id, author_user_id, author_role, body,
                    idempotency_key, payload_hash, created_at) VALUES (?,?,?,?,?,?,?)""",
                 (ticket["id"], author_id, role, body, key, digest, now))
    new_status = "waiting_support" if role == "customer" else "waiting_customer"
    conn.execute("UPDATE support_tickets SET status=?, updated_at=?, last_message_at=? WHERE id=?",
                 (new_status, now, now, ticket["id"]))
    return True, body


def reply_mine(conn, *, user_id: int, ticket_id: int, data, idempotency_key) -> tuple[dict, bool]:
    ticket = _owned(conn, user_id, ticket_id)
    if ticket["status"] == "closed":
        # A replay of a message that was accepted before the ticket closed is still answered from the record.
        key = (idempotency_key or "").strip() if isinstance(idempotency_key, str) else ""
        if key and conn.execute("SELECT 1 FROM support_ticket_messages WHERE ticket_id=? AND author_user_id=? AND idempotency_key=?",
                                (ticket_id, user_id, key)).fetchone():
            return _detail(conn, ticket, staff=False), False
        raise ConflictError("این تیکت بسته شده است؛ برای موضوع تازه یک تیکت جدید ثبت کنید", code="ticket_closed")
    created, _ = _append(conn, ticket=ticket, author_id=user_id, role="customer", data=data, idempotency_key=idempotency_key)
    if created and ticket["assigned_user_id"]:
        notify(conn, ticket["assigned_user_id"], "support_customer_reply",
               f"پیام تازهٔ مشتری در تیکت {ticket_number(ticket_id)}", ticket["subject"], f"/admin/support?ticket={ticket_id}")
    return _detail(conn, _get(conn, ticket_id), staff=False), created


def close_mine(conn, *, user_id: int, ticket_id: int, ip: str | None = None) -> dict:
    ticket = _owned(conn, user_id, ticket_id)
    if ticket["status"] != "closed":
        now = _ts()
        conn.execute("UPDATE support_tickets SET status='closed', closed_at=?, closed_by_user_id=?, updated_at=? WHERE id=?",
                     (now, user_id, now, ticket_id))
        audit_service.record(conn, action="support_ticket_closed", entity_type="support_ticket", entity_id=ticket_id,
                             actor_user_id=user_id, metadata={"by": "customer"}, ip_address=ip)
    return _detail(conn, _get(conn, ticket_id), staff=False)


# ── staff ──

def agents(conn) -> list[dict]:
    """Who a ticket may be assigned to: active super-admins and active holders of the 'support' staff role."""
    rows = conn.execute("""SELECT DISTINCT u.id, u.full_name FROM users u
                           LEFT JOIN staff_role_assignments s ON s.user_id=u.id AND s.role='support' AND s.revoked_at IS NULL
                           WHERE u.is_active=1 AND (u.role='admin' OR s.id IS NOT NULL)
                           ORDER BY u.full_name, u.id""").fetchall()
    return [{"id": r["id"], "full_name": r["full_name"]} for r in rows]


def _is_agent(conn, user_id: int) -> bool:
    return any(a["id"] == user_id for a in agents(conn))


def queue(conn, *, actor_id: int, args) -> dict:
    where, params = [], []
    status = (args.get("status") or "").strip()
    if status == "active" or status == "":
        where.append("t.status<>'closed'")
    elif status != "all":
        _choice(status, STATUSES, "status")
        where.append("t.status=?"); params.append(status)
    if args.get("priority"):
        where.append("t.priority=?"); params.append(_choice(args.get("priority"), PRIORITIES, "priority"))
    if args.get("category"):
        where.append("t.category=?"); params.append(_choice(args.get("category"), CATEGORIES, "category"))
    assigned = (args.get("assigned") or "").strip()
    if assigned == "me":
        where.append("t.assigned_user_id=?"); params.append(actor_id)
    elif assigned == "none":
        where.append("t.assigned_user_id IS NULL")
    elif assigned:
        try:
            where.append("t.assigned_user_id=?"); params.append(int(normalize_digits(assigned)))
        except ValueError:
            raise ValidationError("مقدار assigned نامعتبر است")
    q = normalize_digits(args.get("q") or "").strip()[:100]
    if q:
        tid = parse_ticket_number(q)
        like = "%" + q.replace("%", "").replace("_", "") + "%"
        clause = "(t.subject LIKE ? OR u.full_name LIKE ? OR u.phone LIKE ? OR o.order_number LIKE ?"
        params.extend([like, like, like, like.upper()])
        if tid is not None:
            clause += " OR t.id=?"; params.append(tid)
        where.append(clause + ")")
    try:
        page = max(1, int(normalize_digits(args.get("page") or 1)))
    except ValueError:
        page = 1
    size = 30
    base = (" FROM support_tickets t JOIN users u ON u.id=t.user_id LEFT JOIN orders o ON o.id=t.order_id"
            + (" WHERE " + " AND ".join(where) if where else ""))
    total = conn.execute("SELECT COUNT(*)" + base, params).fetchone()[0]
    rows = conn.execute("SELECT t.*" + base + """ ORDER BY CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END,
                        t.last_message_at DESC, t.id DESC LIMIT ? OFFSET ?""", [*params, size, (page - 1) * size]).fetchall()
    counts = {k: 0 for k in STATUSES}
    for r in conn.execute("SELECT status, COUNT(*) AS n FROM support_tickets GROUP BY status"):
        counts[r["status"]] = r["n"]
    mine = conn.execute("SELECT COUNT(*) FROM support_tickets WHERE assigned_user_id=? AND status<>'closed'",
                        (actor_id,)).fetchone()[0]
    unassigned = conn.execute("SELECT COUNT(*) FROM support_tickets WHERE assigned_user_id IS NULL AND status<>'closed'").fetchone()[0]
    return {"items": [_ticket_view(conn, r, staff=True) for r in rows], "total": total, "page": page, "page_size": size,
            "counts": {**counts, "mine_active": mine, "unassigned_active": unassigned}}


def staff_get(conn, ticket_id: int) -> dict:
    return _detail(conn, _staff_ticket(conn, ticket_id), staff=True)


def staff_reply(conn, *, actor_id: int, ticket_id: int, data, idempotency_key, ip: str | None = None) -> tuple[dict, bool]:
    ticket = _staff_ticket(conn, ticket_id)
    if ticket["status"] == "closed":
        raise ConflictError("تیکت بسته است؛ برای پاسخ، ابتدا آن را باز کنید", code="ticket_closed")
    created, _ = _append(conn, ticket=ticket, author_id=actor_id, role="staff", data=data, idempotency_key=idempotency_key)
    if created:
        if ticket["assigned_user_id"] is None:  # first responder takes the ticket
            conn.execute("UPDATE support_tickets SET assigned_user_id=? WHERE id=?", (actor_id, ticket_id))
        audit_service.record(conn, action="support_ticket_replied", entity_type="support_ticket", entity_id=ticket_id,
                             actor_user_id=actor_id, metadata={"auto_assigned": ticket["assigned_user_id"] is None}, ip_address=ip)
        notify(conn, ticket["user_id"], "support_reply", f"پاسخ پشتیبانی به تیکت {ticket_number(ticket_id)}",
               ticket["subject"], f"/support/{ticket_id}")
    return _detail(conn, _get(conn, ticket_id), staff=True), created


def staff_assign(conn, *, actor_id: int, ticket_id: int, data, ip: str | None = None) -> dict:
    ticket = _staff_ticket(conn, ticket_id)
    if not isinstance(data, dict) or "assigned_user_id" not in data:
        raise ValidationError("assigned_user_id لازم است (یا null برای برداشتن)")
    target = data.get("assigned_user_id")
    if target is not None:
        if isinstance(target, bool) or not isinstance(target, int) or not _is_agent(conn, target):
            raise ValidationError("این کاربر کارشناس فعال پشتیبانی نیست", code="invalid_agent")
    if target != ticket["assigned_user_id"]:
        conn.execute("UPDATE support_tickets SET assigned_user_id=?, updated_at=? WHERE id=?", (target, _ts(), ticket_id))
        audit_service.record(conn, action="support_ticket_assigned", entity_type="support_ticket", entity_id=ticket_id,
                             actor_user_id=actor_id, metadata={"from": ticket["assigned_user_id"], "to": target}, ip_address=ip)
        if target and target != actor_id:
            notify(conn, target, "support_assigned", f"تیکت {ticket_number(ticket_id)} به شما سپرده شد",
                   ticket["subject"], f"/admin/support?ticket={ticket_id}")
    return _detail(conn, _get(conn, ticket_id), staff=True)


def staff_priority(conn, *, actor_id: int, ticket_id: int, data, ip: str | None = None) -> dict:
    ticket = _staff_ticket(conn, ticket_id)
    priority = _choice((data or {}).get("priority") if isinstance(data, dict) else None, PRIORITIES, "priority")
    if priority != ticket["priority"]:
        conn.execute("UPDATE support_tickets SET priority=?, updated_at=? WHERE id=?", (priority, _ts(), ticket_id))
        audit_service.record(conn, action="support_ticket_priority", entity_type="support_ticket", entity_id=ticket_id,
                             actor_user_id=actor_id, metadata={"from": ticket["priority"], "to": priority}, ip_address=ip)
    return _detail(conn, _get(conn, ticket_id), staff=True)


def staff_close(conn, *, actor_id: int, ticket_id: int, ip: str | None = None) -> dict:
    ticket = _staff_ticket(conn, ticket_id)
    if ticket["status"] != "closed":
        now = _ts()
        conn.execute("UPDATE support_tickets SET status='closed', closed_at=?, closed_by_user_id=?, updated_at=? WHERE id=?",
                     (now, actor_id, now, ticket_id))
        audit_service.record(conn, action="support_ticket_closed", entity_type="support_ticket", entity_id=ticket_id,
                             actor_user_id=actor_id, metadata={"by": "staff"}, ip_address=ip)
        notify(conn, ticket["user_id"], "support_closed", f"تیکت {ticket_number(ticket_id)} بسته شد",
               ticket["subject"], f"/support/{ticket_id}")
    return _detail(conn, _get(conn, ticket_id), staff=True)


def staff_reopen(conn, *, actor_id: int, ticket_id: int, ip: str | None = None) -> dict:
    ticket = _staff_ticket(conn, ticket_id)
    if ticket["status"] == "closed":
        conn.execute("UPDATE support_tickets SET status='waiting_support', closed_at=NULL, closed_by_user_id=NULL, updated_at=? WHERE id=?",
                     (_ts(), ticket_id))
        audit_service.record(conn, action="support_ticket_reopened", entity_type="support_ticket", entity_id=ticket_id,
                             actor_user_id=actor_id, metadata={}, ip_address=ip)
    return _detail(conn, _get(conn, ticket_id), staff=True)

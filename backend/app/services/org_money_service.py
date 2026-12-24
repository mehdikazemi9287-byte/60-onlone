"""Organization money desk (Stitch 009, 010): budgets per department, payment notices, settlement schedule, payroll deduction.

Rules
* Budgets are the organization's own planning. Spent = its orders placed by members of that department in the period, except
  cancelled/refunded ones. Going over is shown, never blocked: who may approve a purchase stays with org_approval_rules.
* A payment notice only says «we paid / here is a cheque». Money is recorded once, by platform finance, on the credit contract.
* Payroll deduction is between the organization and its employee. The organization switches it on with a cap; approving a request
  gives the employee ordinary organization credit (credit_service.allocate_credit). We never touch anyone's salary.
"""
from __future__ import annotations

from datetime import date

from app.core.errors import ConflictError, NotFoundError, PermissionError_, ValidationError
from app.services import audit_service

FINANCE = ("organization_admin", "organization_finance")
MAX_MINOR = 10 ** 15
_NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')"
_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
STEPS = ("prepay", "shipped", "delivered")


def text(value, label: str, lo: int, hi: int) -> str | None:
    t = value.strip() if isinstance(value, str) else ""
    if not lo <= len(t) <= hi:
        raise ValidationError(f"{label} باید بین {lo} تا {hi} نویسه باشد")
    return t or None


def amount(value, label: str = "مبلغ") -> int:
    if isinstance(value, bool) or not isinstance(value, int) or not 0 < value <= MAX_MINOR:
        raise ValidationError(f"{label} نامعتبر است")
    return value


def day(value, label: str) -> str:
    try:
        return date.fromisoformat(value).isoformat()
    except (TypeError, ValueError):
        raise ValidationError(f"{label} نامعتبر است")


def member(conn, org: int, user_id: int, *, finance: bool = True):
    m = conn.execute("SELECT m.* FROM organization_memberships m JOIN organizations o ON o.id=m.organization_id AND o.status='active' "
                     "WHERE m.organization_id=? AND m.user_id=? AND m.status='active'", (org, user_id)).fetchone()
    if m is None or (finance and m["role"] not in FINANCE):
        raise PermissionError_("این بخش برای مدیر یا مالی همین سازمان است" if finance else "عضو این سازمان نیستید")
    return m


# ── budgets ──
def budgets(conn, org: int) -> dict:
    rows = []
    for b in conn.execute("SELECT * FROM org_department_budgets WHERE organization_id=? ORDER BY ends_on DESC, department LIMIT 200", (org,)).fetchall():
        total = int(conn.execute("SELECT COALESCE(SUM(amount_minor),0) FROM org_budget_entries WHERE budget_id=?", (b["id"],)).fetchone()[0])
        spent = int(conn.execute("SELECT COALESCE(SUM(o.total_minor),0) FROM orders o JOIN organization_memberships m ON m.organization_id=o.organization_id AND m.user_id=o.user_id "
                                 "WHERE o.organization_id=? AND m.department=? AND o.status NOT IN ('cancelled','refunded') AND substr(o.placed_at,1,10) BETWEEN ? AND ?",
                                 (org, b["department"], b["starts_on"], b["ends_on"])).fetchone()[0])
        rows.append({"id": b["id"], "department": b["department"], "starts_on": b["starts_on"], "ends_on": b["ends_on"], "budget_minor": total, "spent_minor": spent, "left_minor": total - spent,
                     "entries": [dict(e) for e in conn.execute("SELECT amount_minor, reason, created_at FROM org_budget_entries WHERE budget_id=? ORDER BY id DESC LIMIT 5", (b["id"],))]})
    deps = [r[0] for r in conn.execute("SELECT DISTINCT department FROM organization_memberships WHERE organization_id=? AND status='active' AND department IS NOT NULL AND department<>'' ORDER BY department", (org,))]
    return {"items": rows, "departments": deps,
            "members_without_department": conn.execute("SELECT COUNT(*) FROM organization_memberships WHERE organization_id=? AND status='active' AND COALESCE(department,'')=''", (org,)).fetchone()[0]}


def _budget(conn, org: int, bid):
    b = conn.execute("SELECT * FROM org_department_budgets WHERE id=? AND organization_id=?", (bid if isinstance(bid, int) else -1, org)).fetchone()
    if b is None:
        raise NotFoundError("بودجه یافت نشد")
    return b


def _budget_total(conn, bid: int) -> int:
    return int(conn.execute("SELECT COALESCE(SUM(amount_minor),0) FROM org_budget_entries WHERE budget_id=?", (bid,)).fetchone()[0])


def set_budget(conn, *, org: int, user_id: int, data: dict) -> dict:
    dep, a, b = text(data.get("department"), "نام واحد", 1, 120), day(data.get("starts_on"), "تاریخ شروع"), day(data.get("ends_on"), "تاریخ پایان")
    if b < a:
        raise ValidationError("پایان دوره پیش از شروع است")
    want, reason = amount(data.get("budget_minor"), "بودجه"), text(data.get("reason"), "دلیل", 3, 300)
    if conn.execute("SELECT 1 FROM org_department_budgets WHERE organization_id=? AND department=? AND starts_on<=? AND ends_on>=? AND NOT (starts_on=? AND ends_on=?)", (org, dep, b, a, a, b)).fetchone():
        raise ConflictError("برای این واحد بودجه‌ای با دورهٔ هم‌پوشان ثبت شده است", code="budget_overlap")
    row = conn.execute("SELECT id FROM org_department_budgets WHERE organization_id=? AND department=? AND starts_on=? AND ends_on=?", (org, dep, a, b)).fetchone()
    bid = row["id"] if row else conn.execute("INSERT INTO org_department_budgets (organization_id, department, starts_on, ends_on, created_by) VALUES (?,?,?,?,?)", (org, dep, a, b, user_id)).lastrowid
    diff = want - _budget_total(conn, bid)
    if diff:
        conn.execute("INSERT INTO org_budget_entries (budget_id, amount_minor, reason, created_by) VALUES (?,?,?,?)", (bid, diff, reason, user_id))
    return budgets(conn, org)


def move_budget(conn, *, org: int, user_id: int, data: dict) -> dict:
    src, dst, amt, reason = _budget(conn, org, data.get("from_id")), _budget(conn, org, data.get("to_id")), amount(data.get("amount_minor")), text(data.get("reason"), "دلیل", 3, 300)
    if src["id"] == dst["id"]:
        raise ValidationError("واحد مبدأ و مقصد یکی است")
    left = next(x["left_minor"] for x in budgets(conn, org)["items"] if x["id"] == src["id"])
    if amt > left:
        raise ConflictError("مبلغ جابه‌جایی از ماندهٔ واحد مبدأ بیشتر است", code="budget_short")
    for b, other, v in ((src, dst, -amt), (dst, src, amt)):
        conn.execute("INSERT INTO org_budget_entries (budget_id, amount_minor, other_id, reason, created_by) VALUES (?,?,?,?,?)", (b["id"], v, other["id"], reason, user_id))
    return budgets(conn, org)


# ── payment notices ──
NOTICE_FA = {"pending": "در انتظار بررسی", "held": "چک دریافت شد", "settled": "به حساب اعتبار نشست", "rejected": "رد شد"}


def _notice(r, *, image: bool = False) -> dict:
    d = {k: r[k] for k in ("id", "organization_id", "kind", "amount_minor", "reference", "bank_name", "pay_date", "note", "status", "answer", "created_at", "handled_at")}
    return d | {"status_fa": NOTICE_FA[r["status"]], "has_image": bool(r["receipt_image"])} | ({"image": r["receipt_image"]} if image else {})


def notices(conn, org: int) -> list[dict]:
    return [_notice(r) for r in conn.execute("SELECT * FROM org_payment_notices WHERE organization_id=? ORDER BY id DESC LIMIT 100", (org,))]


def send_notice(conn, *, org: int, user_id: int, data: dict, ip: str | None) -> list[dict]:
    kind = data.get("kind")
    if kind not in ("transfer", "cheque"):
        raise ValidationError("نوع پرداخت نامعتبر است")
    ref = (text(data.get("reference"), "شماره", 4, 60) or "").translate(_DIGITS).replace(" ", "")
    if kind == "cheque" and not (ref.isdigit() and len(ref) == 16):
        raise ValidationError("شناسهٔ صیادی ۱۶ رقم است", details={"field": "reference"})
    image = None
    if data.get("image_base64"):
        from app.api.v1.admin_media import decode_image
        import base64
        image = "data:image/webp;base64," + base64.b64encode(decode_image(data["image_base64"])[1]).decode()
    if conn.execute("SELECT 1 FROM org_payment_notices WHERE organization_id=? AND kind=? AND reference=? AND status<>'rejected'", (org, kind, ref)).fetchone():
        raise ConflictError("این شماره قبلاً ثبت شده است", code="duplicate_reference")
    nid = conn.execute("INSERT INTO org_payment_notices (organization_id, kind, amount_minor, reference, bank_name, pay_date, note, receipt_image, created_by) VALUES (?,?,?,?,?,?,?,?,?)",
                       (org, kind, amount(data.get("amount_minor")), ref, text(data.get("bank_name"), "نام بانک", 0, 80), day(data.get("pay_date"), "تاریخ"), text(data.get("note"), "توضیح", 0, 500), image, user_id)).lastrowid
    audit_service.record(conn, action="org.payment_notice", entity_type="org_payment_notice", entity_id=nid, actor_user_id=user_id, ip_address=ip, metadata={"organization_id": org, "kind": kind})
    return notices(conn, org)


def notice_image(conn, notice_id: int, org: int | None = None) -> dict:
    r = conn.execute("SELECT * FROM org_payment_notices WHERE id=?", (notice_id,)).fetchone()
    if r is None or (org is not None and r["organization_id"] != org):
        raise NotFoundError("فیش یافت نشد")
    return _notice(r, image=True)


def notice_queue(conn) -> list[dict]:
    from app.services import credit_contract_service as ccs
    return [_notice(r) | {"organization": r["org_name"], "has_contract": ccs.live_contract(conn, r["organization_id"]) is not None} for r in conn.execute(
        "SELECT n.*, o.display_name AS org_name FROM org_payment_notices n JOIN organizations o ON o.id=n.organization_id WHERE n.status IN ('pending','held') ORDER BY n.id LIMIT 200").fetchall()]


def decide_notice(conn, *, notice_id: int, actor: int, data: dict, ip: str | None) -> list[dict]:
    from app.services import credit_contract_service as ccs
    from app.services.commerce_ops_service import notify
    r = conn.execute("SELECT * FROM org_payment_notices WHERE id=?", (notice_id,)).fetchone()
    action = data.get("action")
    if r is None or r["status"] not in ("pending", "held"):
        raise ConflictError("این فیش قبلاً بررسی شده است")
    if action not in ("hold", "settle", "reject") or (action == "hold" and (r["kind"] != "cheque" or r["status"] != "pending")):
        raise ValidationError("اقدام نامعتبر است")
    answer, pay_id = text(data.get("answer"), "پاسخ", 3 if action == "reject" else 0, 500), None
    if action == "settle":
        contract = ccs.live_contract(conn, r["organization_id"])
        if contract is None:
            raise ConflictError("این سازمان قرارداد اعتباری فعال ندارد؛ پرداخت سفارش نقدی را از خود سفارش ثبت کنید", code="no_contract")
        _, out = ccs.record_payment(conn, contract["id"], amount_minor=int(r["amount_minor"]), idempotency_key=f"org-notice-{notice_id}", actor_user_id=actor,
                                    external_reference=r["reference"], note="فیش ثبت‌شده از پنل سازمان" if r["kind"] == "transfer" else "وصول چک")
        pay_id = out["payment"]["id"]
    status = {"hold": "held", "settle": "settled", "reject": "rejected"}[action]
    conn.execute(f"UPDATE org_payment_notices SET status=?, answer=?, contract_payment_id=?, handled_by=?, handled_at={_NOW} WHERE id=?", (status, answer, pay_id, actor, notice_id))
    audit_service.record(conn, action=f"org.payment_notice_{status}", entity_type="org_payment_notice", entity_id=notice_id, actor_user_id=actor, ip_address=ip, metadata={"answer": answer})
    notify(conn, r["created_by"], "wallet", f"فیش پرداخت سازمان: {NOTICE_FA[status]}", answer, "/organization/credit")
    return notice_queue(conn)


# ── settlement schedule of one organization order ──
def schedule(conn, order_id: int) -> list[dict]:
    rows = {r["step"]: r for r in conn.execute("SELECT * FROM org_order_schedule WHERE order_id=?", (order_id,))}
    return [{k: rows[s][k] for k in ("step", "amount_minor", "paid_reference", "paid_at")} for s in STEPS if s in rows]


def org_schedules(conn, org: int) -> list[dict]:
    ids = conn.execute("SELECT DISTINCT o.id, o.order_number, o.total_minor FROM orders o JOIN org_order_schedule s ON s.order_id=o.id WHERE o.organization_id=? ORDER BY o.id DESC LIMIT 100", (org,)).fetchall()
    return [{"order_number": r["order_number"], "total_minor": r["total_minor"], "steps": schedule(conn, r["id"])} for r in ids]


def _org_order(conn, number):
    o = conn.execute("SELECT id, order_number, total_minor, status FROM orders WHERE order_number=? AND organization_id IS NOT NULL", (str(number)[:64],)).fetchone()
    if o is None:
        raise NotFoundError("سفارش سازمانی یافت نشد")
    return o


def admin_schedule(conn, number: str) -> dict:
    o = _org_order(conn, number)
    return {"order_number": o["order_number"], "total_minor": o["total_minor"], "status": o["status"], "steps": schedule(conn, o["id"])}


def set_schedule(conn, *, number: str, actor: int, data: dict, ip: str | None) -> dict:
    o = _org_order(conn, number)
    if o["status"] in ("pending", "cancelled", "refunded"):
        raise ConflictError("برنامهٔ تسویه فقط برای سفارش قطعی‌شده ثبت می‌شود")
    steps = data.get("steps")
    if not isinstance(steps, dict) or not steps or set(steps) - set(STEPS):
        raise ValidationError("مرحله‌ها نامعتبر است")
    if any(s["paid_at"] for s in schedule(conn, o["id"])):
        raise ConflictError("یک مرحله پرداخت شده است؛ برنامه دیگر عوض نمی‌شود")
    if sum(amount(v) for v in steps.values()) != int(o["total_minor"]):
        raise ValidationError("جمع مرحله‌ها باید برابر مبلغ سفارش باشد")
    conn.execute("DELETE FROM org_order_schedule WHERE order_id=?", (o["id"],))
    for s in STEPS:
        if s in steps:
            conn.execute("INSERT INTO org_order_schedule (order_id, step, amount_minor, updated_by) VALUES (?,?,?,?)", (o["id"], s, steps[s], actor))
    audit_service.record(conn, action="org.schedule_set", entity_type="order", entity_id=o["id"], actor_user_id=actor, ip_address=ip, metadata={k: str(v) for k, v in steps.items()})
    return admin_schedule(conn, number)


def pay_step(conn, *, number: str, actor: int, data: dict, ip: str | None) -> dict:
    o, ref = _org_order(conn, number), text(data.get("reference"), "مرجع بانکی", 4, 60)
    if not conn.execute(f"UPDATE org_order_schedule SET paid_reference=?, paid_at={_NOW}, updated_by=? WHERE order_id=? AND step=? AND paid_at IS NULL", (ref, actor, o["id"], data.get("step"))).rowcount:
        raise ConflictError("این مرحله وجود ندارد یا پرداخت شده است")
    audit_service.record(conn, action="org.schedule_paid", entity_type="order", entity_id=o["id"], actor_user_id=actor, ip_address=ip, metadata={"step": data.get("step"), "reference": ref})
    return admin_schedule(conn, number)


# ── payroll deduction ──
def payroll_policy(conn, org: int) -> dict:
    p = conn.execute("SELECT * FROM org_payroll_policies WHERE organization_id=?", (org,)).fetchone()
    return {"enabled": bool(p and p["enabled"]), "max_minor": p["max_minor"] if p else None, "max_months": p["max_months"] if p else None}


def set_payroll_policy(conn, *, org: int, user_id: int, data: dict, ip: str | None) -> dict:
    months, on = data.get("max_months"), data.get("enabled")
    if not isinstance(on, bool) or isinstance(months, bool) or not isinstance(months, int) or not 1 <= months <= 24:
        raise ValidationError("تنظیم کسر از حقوق نامعتبر است (۱ تا ۲۴ ماه)")
    cap = amount(data.get("max_minor"), "سقف")
    conn.execute(f"INSERT INTO org_payroll_policies (organization_id, enabled, max_minor, max_months, updated_by) VALUES (?,?,?,?,?) ON CONFLICT(organization_id) DO UPDATE SET "
                 f"enabled=excluded.enabled, max_minor=excluded.max_minor, max_months=excluded.max_months, updated_by=excluded.updated_by, updated_at={_NOW}", (org, int(on), cap, months, user_id))
    audit_service.record(conn, action="org.payroll_policy", entity_type="organization", entity_id=org, actor_user_id=user_id, ip_address=ip, metadata={"enabled": on, "max_minor": str(cap), "max_months": months})
    return payroll_policy(conn, org)


def deductions(conn, org: int, *, user_id: int | None = None) -> list[dict]:
    return [dict(r) for r in conn.execute("SELECT d.id, d.amount_minor, d.months, d.note, d.status, d.answer, d.created_at, d.decided_at, u.full_name, m.employee_code, m.department FROM org_payroll_deductions d "
                                          "JOIN organization_memberships m ON m.id=d.membership_id JOIN users u ON u.id=m.user_id WHERE d.organization_id=?" + (" AND m.user_id=?" if user_id else "")
                                          + " ORDER BY d.id DESC LIMIT 500", (org, user_id) if user_id else (org,))]


def request_deduction(conn, *, org: int, user_id: int, data: dict) -> list[dict]:
    m, p, months, amt = member(conn, org, user_id, finance=False), payroll_policy(conn, org), data.get("months"), amount(data.get("amount_minor"))
    if not p["enabled"]:
        raise ConflictError("سازمان شما کسر از حقوق را فعال نکرده است", code="payroll_off")
    if isinstance(months, bool) or not isinstance(months, int) or not 1 <= months <= p["max_months"]:
        raise ValidationError(f"تعداد ماه باید بین ۱ تا {p['max_months']} باشد")
    today, used = date.today(), 0
    for r in conn.execute("SELECT amount_minor, months, status, decided_at FROM org_payroll_deductions WHERE membership_id=? AND status IN ('requested','approved')", (m["id"],)):
        if r["status"] == "approved":
            y, mo, _ = (int(x) for x in r["decided_at"][:10].split("-"))
            if (today.year - y) * 12 + today.month - mo > r["months"]:
                continue  # fully deducted by now
        used += int(r["amount_minor"])
    if amt + used > p["max_minor"]:
        raise ConflictError("از سقف کسر از حقوق سازمان بیشتر می‌شود", code="payroll_cap")
    conn.execute("INSERT INTO org_payroll_deductions (organization_id, membership_id, amount_minor, months, note) VALUES (?,?,?,?,?)", (org, m["id"], amt, months, text(data.get("note"), "توضیح", 0, 300)))
    return deductions(conn, org, user_id=user_id)


def decide_deduction(db, *, org: int, user_id: int, deduction_id: int, data: dict, ip: str | None) -> list[dict]:
    """Approve = allocate organization credit once (idempotent key), then close the request."""
    from app.services import credit_service
    from app.services.commerce_ops_service import notify
    ok = data.get("approve")
    if not isinstance(ok, bool):
        raise ValidationError("تصمیم نامعتبر است")
    with db.read_transaction() as conn:
        member(conn, org, user_id)
        d = conn.execute("SELECT d.*, m.user_id AS uid FROM org_payroll_deductions d JOIN organization_memberships m ON m.id=d.membership_id WHERE d.id=? AND d.organization_id=?", (deduction_id, org)).fetchone()
    if d is None or d["status"] != "requested":
        raise ConflictError("این درخواست باز نیست")
    if d["uid"] == user_id:
        raise PermissionError_("درخواست خودتان را نمی‌توانید تأیید کنید")
    answer, ref = text(data.get("answer"), "دلیل رد", 0 if ok else 3, 300), None
    if ok:
        _, alloc = credit_service.allocate_credit(db, organization_id=org, actor_user_id=user_id, membership_id=d["membership_id"], amount_minor=int(d["amount_minor"]),
                                                  idempotency_key=f"payroll-deduction-{deduction_id}", note="کسر از حقوق", ip_address=ip)
        ref = alloc.get("reference")
    with db.write_transaction() as conn:
        if not conn.execute(f"UPDATE org_payroll_deductions SET status=?, answer=?, allocation_reference=?, decided_by=?, decided_at={_NOW} WHERE id=? AND status='requested'",
                            ("approved" if ok else "rejected", answer, ref, user_id, deduction_id)).rowcount:
            raise ConflictError("این درخواست هم‌زمان بررسی شد")
        audit_service.record(conn, action="org.payroll_decided", entity_type="org_payroll_deduction", entity_id=deduction_id, actor_user_id=user_id, ip_address=ip, metadata={"approved": ok, "allocation": ref})
        notify(conn, d["uid"], "wallet", "درخواست کسر از حقوق تأیید شد" if ok else "درخواست کسر از حقوق رد شد", answer, "/benefits")
        return deductions(conn, org)


def deductions_csv(conn, org: int) -> str:
    import csv
    import io
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["نام", "کد پرسنلی", "واحد", "مبلغ کل (ریال)", "تعداد ماه", "قسط ماهانه (ریال)", "قسط آخر (ریال)", "تاریخ تأیید"])
    safe = lambda v: "'" + v if isinstance(v, str) and v[:1] in "=+-@" else (v or "")
    for d in deductions(conn, org):
        if d["status"] == "approved":
            each = d["amount_minor"] // d["months"]
            w.writerow([safe(d["full_name"]), safe(d["employee_code"]), safe(d["department"]), d["amount_minor"], d["months"], each, d["amount_minor"] - each * (d["months"] - 1), (d["decided_at"] or "")[:10]])
    return "\ufeff" + out.getvalue()

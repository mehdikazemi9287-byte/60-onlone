import re, secrets
from datetime import date
from flask import Blueprint
from app.core.deps import client_ip, get_db, get_settings, current_user, require_auth
from app.core.errors import ValidationError, ConflictError, NotFoundError
from app.api.v1.admin_content import assert_admin, body, text, now
from app.api.v1.infra_admin import number, required, admin
from app.services import otp_service as otp

leads = Blueprint("event_leads", __name__, url_prefix="/api/v1/event-leads")


@leads.post("/code")
def code():
    settings = get_settings()
    with get_db().write_transaction() as c:
        plan = otp.reserve_code(
            c,
            phone=body().get("phone"),
            secret=settings.secret_key + ":event-leads",
            ip_address=client_ip(),
            production=settings.is_production,
            app_env=settings.app_env,
        )
    return otp.deliver_code(plan)


def history(c, lid, actor):
    c.execute(
        """INSERT INTO event_lead_history(lead_id,actor_id,status,owner_id,note,created_at)
    SELECT id,?,status,owner_id,note,? FROM event_leads WHERE id=?""",
        (actor, now(), lid),
    )


@leads.post("")
def create_lead():
    d = body()
    phone = otp.normalize_phone(d.get("phone"))
    try:
        need = date.fromisoformat(required(d, "need_date")).isoformat()
    except ValueError as exc:
        raise ValidationError("تاریخ نامعتبر") from exc
    qty = number(d.get("quantity"))
    if qty > 1000000:
        raise ValidationError("تعداد نامعتبر")
    fields = (
        required(d, "name"),
        phone,
        required(d, "occasion"),
        required(d, "wanted"),
        qty,
        need,
        text(d.get("description", "")),
    )
    with get_db().write_transaction() as c:
        cid = otp.claim_attempt(c, phone=phone, purpose="login")
    with get_db().write_transaction() as c:
        otp._check(
            c,
            challenge_id=cid,
            phone=phone,
            code=d.get("code"),
            secret=get_settings().secret_key + ":event-leads",
            now=otp._now(),
        )
        if (
            c.execute(
                "UPDATE otp_challenges SET consumed_at=? WHERE id=? AND consumed_at IS NULL",
                (now(), cid),
            ).rowcount
            != 1
        ):
            raise ConflictError("کد مصرف شده")
        tracking = secrets.token_hex(10)
        lid = c.execute(
            """INSERT INTO event_leads(tracking,name,phone,occasion,wanted,quantity,need_date,description,status,created_at)
        VALUES(?,?,?,?,?,?,?,?,'new',?)""",
            (tracking, *fields, now()),
        ).lastrowid
        history(c, lid, None)
    return {"tracking": tracking}, 201


@admin.get("/leads")
@require_auth("admin")
def queue():
    with get_db().read_transaction() as c:
        assert_admin(c)
        return {
            "items": [
                dict(r)
                for r in c.execute(
                    "SELECT id,name,status,tracking FROM event_leads ORDER BY id DESC"
                )
            ]
        }


def lead(c, lid):
    row = c.execute("SELECT * FROM event_leads WHERE id=?", (lid,)).fetchone()
    if not row:
        raise NotFoundError("درخواست پیدا نشد")
    return dict(row)


@admin.get("/leads/<int:lid>")
@require_auth("admin")
def case(lid):
    with get_db().read_transaction() as c:
        assert_admin(c)
        return {
            "lead": lead(c, lid),
            "history": [
                dict(r)
                for r in c.execute(
                    "SELECT * FROM event_lead_history WHERE lead_id=? ORDER BY id",
                    (lid,),
                )
            ],
        }


@admin.post("/follow")
@require_auth("admin")
def follow():
    d = body()
    lid = number(d.get("lead"))
    status = required(d, "status")
    if status not in ("new", "contact", "quoted", "closed", "rejected"):
        raise ValidationError("وضعیت نامعتبر")
    owner = number(d.get("owner"))
    with get_db().write_transaction() as c:
        assert_admin(c)
        lead(c, lid)
        if not c.execute(
            "SELECT id FROM users u WHERE id=? AND is_active=1 AND (role='admin' OR EXISTS (SELECT 1 FROM staff_role_assignments s "
            "WHERE s.user_id=u.id AND s.role='sales' AND s.revoked_at IS NULL))", (owner,)
        ).fetchone():
            raise ValidationError("مسئول نامعتبر")
        c.execute(
            "UPDATE event_leads SET status=?,owner_id=?,note=? WHERE id=?",
            (status, owner, text(d.get("note", "")), lid),
        )
        history(c, lid, current_user()["id"])
    return {"id": lid}


@admin.post("/convert")
@require_auth("admin")
def convert():
    d = body()
    lid = number(d.get("lead"))
    name = required(d, "organization")
    nid = required(d, "national_id")
    if not re.fullmatch("[0-9]{11}", nid) or d.get("verified") != "on":
        raise ValidationError("احراز هویت سازمان لازم است")
    with get_db().write_transaction() as c:
        assert_admin(c)
        row = lead(c, lid)
        if (
            row["organization_id"]
            or c.execute(
                "SELECT id FROM organizations WHERE national_id=?", (nid,)
            ).fetchone()
        ):
            raise ConflictError("قبلا ثبت شده")
        uid = current_user()["id"]
        oid = c.execute(
            """INSERT INTO organizations(legal_name,display_name,national_id,status,credit_policy,billing_phone,created_by_user_id)
        VALUES(?,?,?,'active','none',?,?)""",
            (name, name, nid, row["phone"], uid),
        ).lastrowid
        if (
            c.execute(
                "UPDATE event_leads SET organization_id=?,status='closed' WHERE id=? AND organization_id IS NULL",
                (oid, lid),
            ).rowcount
            != 1
        ):
            raise ConflictError("قبلا ثبت شده")
        history(c, lid, uid)
    return {"organization_id": oid}

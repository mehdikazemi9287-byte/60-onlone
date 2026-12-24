"""Read-only general ledger / treasury API (Stitch 68). Super-admin and the ``finance`` staff role only.

No endpoint here writes anything: no adjusting entries, no account creation, no audit
rows, no network calls. Money is integer minor units (ریال) serialised as strings.
"""
from __future__ import annotations

import csv
import io

from flask import Blueprint, Response, jsonify, request

from app.adapters.accounting.finance_formats import safe_cell
from app.core.deps import get_db, require_auth
from app.core.errors import ValidationError
from app.services import ledger_report_service as svc

bp = Blueprint("admin_ledger", __name__, url_prefix="/api/v1/admin/ledger")


def _s(value):
    """Integer minor amounts → string (BigInt-safe in the browser); recurse into dicts/lists."""
    if isinstance(value, dict):
        return {k: (str(v) if k.endswith("_minor") and isinstance(v, int) and not isinstance(v, bool) else _s(v))
                for k, v in value.items()}
    if isinstance(value, list):
        return [_s(v) for v in value]
    return value


def _page() -> int:
    raw = svc.normalise_digits(request.args.get("page", "1").strip() or "1")
    try:
        p = int(raw)
    except ValueError:
        raise ValidationError("صفحه نامعتبر است")
    if not 1 <= p <= 1_000_000:
        raise ValidationError("صفحه نامعتبر است")
    return p


def _range():
    return svc.parse_range(request.args.get("from"), request.args.get("to"))


@bp.get("/accounts")
@require_auth("admin")
def accounts():
    with get_db().read_transaction() as c:
        return jsonify(_s({"items": svc.chart_of_accounts(c), "balance_definition": "derived_from_entries"}))


@bp.get("/summary")
@require_auth("admin")
def summary():
    with get_db().read_transaction() as c:
        tb = svc.trial_balance(c, None, None)
        return jsonify(_s({
            "vat_payable": svc.account_balance(c, svc.ACCOUNT_VAT_PAYABLE),
            "customer_refundable": svc.account_balance(c, svc.ACCOUNT_CUSTOMER_REFUNDABLE),
            "trial_balance_totals": tb["totals"], "balanced": tb["balanced"],
            "transaction_count": tb["transaction_count"],
            "supplier_payables": svc.supplier_payables(c)["totals"],
        }))


@bp.get("/trial-balance")
@require_auth("admin")
def trial_balance():
    d_from, d_to = _range()
    with get_db().read_transaction() as c:
        return jsonify(_s(svc.trial_balance(c, d_from, d_to)))


@bp.get("/trial-balance.csv")
@require_auth("admin")
def trial_balance_csv():
    d_from, d_to = _range()
    with get_db().read_transaction() as c:
        tb = svc.trial_balance(c, d_from, d_to)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["code", "account", "type", "currency", "debit_minor", "credit_minor", "closing_balance_minor"])
    for r in tb["rows"]:
        w.writerow([safe_cell(str(v)) for v in (r["code"], r["name_fa"], r["type"], r["currency"],
                                                 r["debit_minor"], r["credit_minor"], r["closing_balance_minor"])])
    for t in tb["totals"]:
        w.writerow([safe_cell(str(v)) for v in ("TOTAL", "", "", t["currency"], t["debit_minor"], t["credit_minor"],
                                                 "balanced" if t["balanced"] else "UNBALANCED")])
    name = f"60online-trial-balance-{tb['from'] or 'start'}_{tb['to'] or 'now'}.csv"
    return Response("﻿" + buf.getvalue(), mimetype="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{name}"', "Cache-Control": "no-store"})


@bp.get("/journal")
@require_auth("admin")
def journal():
    d_from, d_to = _range()
    account = svc.parse_account_code(request.args.get("account"))
    ref = request.args.get("reference", "").strip()[:120] or None
    with get_db().read_transaction() as c:
        return jsonify(_s(svc.journal(c, page=_page(), d_from=d_from, d_to=d_to, account_code=account, reference=ref)))


@bp.get("/supplier-payables")
@require_auth("admin")
def supplier_payables():
    with get_db().read_transaction() as c:
        return jsonify(_s(svc.supplier_payables(c)))

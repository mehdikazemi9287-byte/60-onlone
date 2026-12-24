"""Read-only reports over the double-entry ledger (Stitch 68, wave 3).

Nothing here writes: no ``ensure_accounts``, no adjusting entries, no network.
Every balance is derived by folding ``ledger_entries`` (never a stored column),
and amounts stay integer minor units (ریال) end to end; the API layer turns them
into strings so JavaScript never sees a float.

Date ranges filter on the *transaction* timestamp, not the entry timestamp, so
a transaction can never be split across a range boundary and every range stays
balanced. Timestamps are TEXT in both backends (SQLite 'YYYY-MM-DD HH:MM:SS',
PostgreSQL ISO-8601), so a 'YYYY-MM-DD' prefix comparison works on both.
"""
from __future__ import annotations

import re
from datetime import date, timedelta

from app.core.errors import ValidationError
from app.services.ledger_service import DEBIT_POSITIVE_TYPES

ACCOUNT_VAT_PAYABLE = "2010"
ACCOUNT_CUSTOMER_REFUNDABLE = "2060"
JOURNAL_PAGE_SIZE = 25
_FA_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_CODE = re.compile(r"^[0-9A-Za-z_-]{1,20}$")


def normalise_digits(value: str) -> str:
    return value.translate(_FA_DIGITS)


def parse_date(raw: str | None, field: str) -> date | None:
    if raw is None or raw.strip() == "":
        return None
    s = normalise_digits(raw.strip())
    if not _DATE.match(s):
        raise ValidationError(f"تاریخ {field} باید به صورت YYYY-MM-DD (میلادی) باشد")
    try:
        return date.fromisoformat(s)
    except ValueError as exc:
        raise ValidationError(f"تاریخ {field} نامعتبر است") from exc


def parse_range(raw_from: str | None, raw_to: str | None) -> tuple[date | None, date | None]:
    d_from, d_to = parse_date(raw_from, "شروع"), parse_date(raw_to, "پایان")
    if d_from and d_to and d_from > d_to:
        raise ValidationError("تاریخ شروع نباید بعد از تاریخ پایان باشد")
    return d_from, d_to


def parse_account_code(raw: str | None) -> str | None:
    if raw is None or raw.strip() == "":
        return None
    s = normalise_digits(raw.strip())
    if not _CODE.match(s):
        raise ValidationError("کد حساب نامعتبر است")
    return s


def _range_sql(d_from: date | None, d_to: date | None, column: str = "t.created_at") -> tuple[str, list]:
    """Half-open [from, to+1day) on the TEXT timestamp; empty when unbounded."""
    parts, args = [], []
    if d_from:
        parts.append(f"{column} >= ?")
        args.append(d_from.isoformat())
    if d_to:
        parts.append(f"{column} < ?")
        args.append((d_to + timedelta(days=1)).isoformat())
    return " AND ".join(parts), args


def _balance(type_: str, debit: int, credit: int) -> int:
    """Balance on the account's normal side (assets/expenses debit-positive)."""
    return debit - credit if type_ in DEBIT_POSITIVE_TYPES else credit - debit


def _int(v) -> int:
    return int(v or 0)


def chart_of_accounts(conn) -> list[dict]:
    """Every account with all-time debit/credit totals and derived balance, per currency."""
    accounts = conn.execute("SELECT id, code, name_fa, type, currency FROM ledger_accounts ORDER BY code").fetchall()
    sums = conn.execute(
        """
        SELECT account_id, currency,
               COUNT(*) AS n,
               COALESCE(SUM(CASE WHEN direction='debit'  THEN amount_minor ELSE 0 END),0) AS d,
               COALESCE(SUM(CASE WHEN direction='credit' THEN amount_minor ELSE 0 END),0) AS c
        FROM ledger_entries GROUP BY account_id, currency
        """
    ).fetchall()
    by_account: dict[int, list] = {}
    for r in sums:
        by_account.setdefault(int(r["account_id"]), []).append(r)
    out = []
    for a in accounts:
        rows = by_account.get(int(a["id"])) or []
        lines = [{"currency": r["currency"], "entry_count": _int(r["n"]), "debit_minor": _int(r["d"]),
                  "credit_minor": _int(r["c"]), "balance_minor": _balance(a["type"], _int(r["d"]), _int(r["c"]))}
                 for r in sorted(rows, key=lambda r: r["currency"])]
        if not lines:
            lines = [{"currency": a["currency"], "entry_count": 0, "debit_minor": 0, "credit_minor": 0, "balance_minor": 0}]
        out.append({"code": a["code"], "name_fa": a["name_fa"], "type": a["type"],
                    "normal_side": "debit" if a["type"] in DEBIT_POSITIVE_TYPES else "credit", "balances": lines})
    return out


def account_balance(conn, code: str) -> dict:
    """Derived all-time balance of one account per currency; ``exists`` False if the row was never created."""
    for acc in chart_of_accounts(conn):
        if acc["code"] == code:
            return {"code": code, "name_fa": acc["name_fa"], "exists": True, "balances": acc["balances"]}
    return {"code": code, "name_fa": None, "exists": False, "balances": []}


def trial_balance(conn, d_from: date | None, d_to: date | None) -> dict:
    """Movements per account/currency within the range plus closing balance at range end.

    ``totals`` per currency must satisfy debit == credit; ``balanced`` is the AND over currencies.
    """
    where, args = _range_sql(d_from, d_to)
    movement = conn.execute(
        f"""
        SELECT a.code, a.name_fa, a.type, e.currency,
               COALESCE(SUM(CASE WHEN e.direction='debit'  THEN e.amount_minor ELSE 0 END),0) AS d,
               COALESCE(SUM(CASE WHEN e.direction='credit' THEN e.amount_minor ELSE 0 END),0) AS c
        FROM ledger_entries e
        JOIN ledger_transactions t ON t.id = e.transaction_id
        JOIN ledger_accounts a ON a.id = e.account_id
        {"WHERE " + where if where else ""}
        GROUP BY a.code, a.name_fa, a.type, e.currency
        ORDER BY a.code, e.currency
        """,
        args,
    ).fetchall()
    close_where, close_args = _range_sql(None, d_to)
    closing = {(r["code"], r["currency"]): (_int(r["d"]), _int(r["c"])) for r in conn.execute(
        f"""
        SELECT a.code, e.currency,
               COALESCE(SUM(CASE WHEN e.direction='debit'  THEN e.amount_minor ELSE 0 END),0) AS d,
               COALESCE(SUM(CASE WHEN e.direction='credit' THEN e.amount_minor ELSE 0 END),0) AS c
        FROM ledger_entries e
        JOIN ledger_transactions t ON t.id = e.transaction_id
        JOIN ledger_accounts a ON a.id = e.account_id
        {"WHERE " + close_where if close_where else ""}
        GROUP BY a.code, e.currency
        """,
        close_args,
    ).fetchall()}
    rows, totals = [], {}
    for r in movement:
        d, c = _int(r["d"]), _int(r["c"])
        cd, cc = closing.get((r["code"], r["currency"]), (0, 0))
        rows.append({"code": r["code"], "name_fa": r["name_fa"], "type": r["type"], "currency": r["currency"],
                     "debit_minor": d, "credit_minor": c, "closing_balance_minor": _balance(r["type"], cd, cc)})
        t = totals.setdefault(r["currency"], {"currency": r["currency"], "debit_minor": 0, "credit_minor": 0})
        t["debit_minor"] += d
        t["credit_minor"] += c
    tot = sorted(totals.values(), key=lambda t: t["currency"])
    for t in tot:
        t["balanced"] = t["debit_minor"] == t["credit_minor"]
    tx_where, tx_args = _range_sql(d_from, d_to)
    tx_count = conn.execute(
        f"SELECT COUNT(*) FROM ledger_transactions t {'WHERE ' + tx_where if tx_where else ''}", tx_args).fetchone()[0]
    return {"from": d_from.isoformat() if d_from else None, "to": d_to.isoformat() if d_to else None,
            "rows": rows, "totals": tot, "balanced": all(t["balanced"] for t in tot),
            "transaction_count": int(tx_count)}


def _like_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def journal(conn, *, page: int, d_from: date | None, d_to: date | None,
            account_code: str | None, reference: str | None) -> dict:
    """Paginated transactions (newest first) with all their entries."""
    parts, args = [], []
    where, wargs = _range_sql(d_from, d_to)
    if where:
        parts.append(where)
        args += wargs
    if account_code:
        parts.append("EXISTS (SELECT 1 FROM ledger_entries x JOIN ledger_accounts xa ON xa.id = x.account_id "
                     "WHERE x.transaction_id = t.id AND xa.code = ?)")
        args.append(account_code)
    if reference:
        parts.append("t.reference LIKE ? ESCAPE '\\'")
        args.append("%" + _like_escape(reference) + "%")
    clause = ("WHERE " + " AND ".join(parts)) if parts else ""
    total = int(conn.execute(f"SELECT COUNT(*) FROM ledger_transactions t {clause}", args).fetchone()[0])
    off = (page - 1) * JOURNAL_PAGE_SIZE
    txs = conn.execute(
        f"SELECT t.id, t.reference, t.description, t.created_at FROM ledger_transactions t {clause} "
        "ORDER BY t.created_at DESC, t.id DESC LIMIT ? OFFSET ?",
        [*args, JOURNAL_PAGE_SIZE, off],
    ).fetchall()
    items = []
    if txs:
        ids = [int(t["id"]) for t in txs]
        marks = ",".join("?" for _ in ids)
        entries = conn.execute(
            f"""
            SELECT e.transaction_id, e.id, a.code AS account_code, a.name_fa AS account_name,
                   e.direction, e.amount_minor, e.currency
            FROM ledger_entries e JOIN ledger_accounts a ON a.id = e.account_id
            WHERE e.transaction_id IN ({marks})
            ORDER BY e.transaction_id, CASE WHEN e.direction='debit' THEN 0 ELSE 1 END, e.id
            """,
            ids,
        ).fetchall()
        grouped: dict[int, list] = {}
        for e in entries:
            grouped.setdefault(int(e["transaction_id"]), []).append(e)
        for t in txs:
            es = grouped.get(int(t["id"]), [])
            debit = sum(_int(e["amount_minor"]) for e in es if e["direction"] == "debit")
            credit = sum(_int(e["amount_minor"]) for e in es if e["direction"] == "credit")
            items.append({
                "id": int(t["id"]), "reference": t["reference"], "description": t["description"],
                "created_at": t["created_at"], "currency": es[0]["currency"] if es else None,
                "debit_minor": debit, "credit_minor": credit, "balanced": debit == credit,
                "entries": [{"account_code": e["account_code"], "account_name": e["account_name"],
                             "direction": e["direction"], "amount_minor": _int(e["amount_minor"]),
                             "currency": e["currency"]} for e in es],
            })
    return {"items": items, "total": total, "page": page, "page_size": JOURNAL_PAGE_SIZE}


def supplier_payables(conn) -> dict:
    """Per-supplier totals of the append-only supplier_payable_entries (gross; commission is applied at batching)."""
    rows = conn.execute(
        """
        SELECT s.id AS supplier_id, s.display_name,
               COUNT(*) AS n,
               COALESCE(SUM(CASE WHEN p.status='unbatched' THEN p.gross_minor ELSE 0 END),0) AS unbatched,
               COALESCE(SUM(CASE WHEN p.status='batched'   THEN p.gross_minor ELSE 0 END),0) AS in_batch,
               COALESCE(SUM(CASE WHEN p.status='settled'   THEN p.gross_minor ELSE 0 END),0) AS settled,
               COALESCE(SUM(p.gross_minor),0) AS total
        FROM supplier_payable_entries p JOIN suppliers s ON s.id = p.supplier_id
        GROUP BY s.id, s.display_name
        ORDER BY s.id
        """
    ).fetchall()
    items = [{"supplier_id": int(r["supplier_id"]), "display_name": r["display_name"], "entry_count": _int(r["n"]),
              "unbatched_minor": _int(r["unbatched"]), "in_batch_minor": _int(r["in_batch"]),
              "settled_minor": _int(r["settled"]), "total_gross_minor": _int(r["total"])} for r in rows]
    totals = {k: sum(i[k] for i in items) for k in ("unbatched_minor", "in_batch_minor", "settled_minor", "total_gross_minor")}
    return {"items": items, "totals": totals, "currency": "IRR",
            "money_definition": "gross_supplier_payable_before_commission"}

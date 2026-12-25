"""Club rewards, missions and wheel (Stitch 53, 68, 188, 189). Every prize, limit and chance is entered by the owner.

* A reward is a real item (staff deliver it and mark it) or 60Coins (credited at once through the loyalty ledger).
* The three ways to get one: pay coins for it, win it on the wheel, or finish a mission. The wheel is free: coins have a money
  value, so paying coins for a chance is not offered.
* The result of a spin is drawn here with ``secrets``; the page only shows it. The customer sees the real chance of each prize.
* Orders and spending count only when delivered, so a cancelled order never earns a prize.
"""
from __future__ import annotations

import secrets
import sqlite3
from datetime import timedelta

from app.core.errors import ConflictError, NotFoundError, ValidationError
from app.services import audit_service, commerce_ops_service, loyalty_service
from app.services.org_money_service import text
from app.services.site_ops_service import _IMAGE, _stamp, iso, now

METRICS = ("orders", "spend", "reviews")


def _opt_int(data: dict, key: str, label: str, lo: int = 1, hi: int = 10 ** 12):
    v = data.get(key)
    if v is None:
        return None
    if type(v) is not int or not lo <= v <= hi:
        raise ValidationError(f"{label} نامعتبر است")
    return v


def _reward(r) -> dict:
    return {k: r[k] for k in ("id", "title", "description", "kind", "coins_amount", "image_url", "stock", "per_user_limit", "cost_coins", "wheel_weight")} | {"is_active": bool(r["is_active"])}


# ── owner's tables ──
def admin_view(conn) -> dict:
    s = conn.execute("SELECT * FROM club_settings WHERE id=1").fetchone()
    return {"settings": {"wheel_on": bool(s["wheel_on"]), "spins_per_day": s["spins_per_day"], "min_orders": s["min_orders"], "blank_weight": s["blank_weight"]},
            "rewards": [_reward(r) for r in conn.execute("SELECT * FROM club_rewards ORDER BY is_active DESC, id DESC")],
            "missions": [dict(r) | {"is_active": bool(r["is_active"])} for r in conn.execute(
                "SELECT m.id, m.title, m.metric, m.target, m.reward_id, w.title AS reward, m.starts_at, m.ends_at, m.is_active FROM club_missions m JOIN club_rewards w ON w.id=m.reward_id ORDER BY m.is_active DESC, m.id DESC")],
            "wins": [dict(r) for r in conn.execute(
                "SELECT w.id, w.title, w.source, w.status, w.note, w.created_at, u.full_name, u.phone, u.email FROM club_wins w JOIN users u ON u.id=w.user_id JOIN club_rewards r ON r.id=w.reward_id "
                "WHERE r.kind='item' ORDER BY CASE w.status WHEN 'pending' THEN 0 ELSE 1 END, w.id DESC LIMIT 200")]}


def save_settings(conn, data: dict, actor: int) -> None:
    v = [_opt_int(data, "spins_per_day", "تعداد چرخش", 1, 20), _opt_int(data, "min_orders", "حداقل خرید", 0, 1000), _opt_int(data, "blank_weight", "وزن پوچ", 0, 1_000_000)]
    on = data.get("wheel_on")
    if None in v or not isinstance(on, bool):
        raise ValidationError("تنظیمات گردونه کامل نیست")
    if on and not conn.execute("SELECT 1 FROM club_rewards WHERE is_active=1 AND wheel_weight>0").fetchone():
        raise ConflictError("اول دست‌کم یک جایزهٔ فعال با وزن گردونه ثبت کنید")
    conn.execute("UPDATE club_settings SET wheel_on=?, spins_per_day=?, min_orders=?, blank_weight=? WHERE id=1", (int(on), *v))
    audit_service.record(conn, actor_user_id=actor, action="club.settings_saved", entity_type="club_settings", entity_id="1", metadata={"wheel_on": on, "spins_per_day": v[0], "min_orders": v[1], "blank_weight": v[2]})


def save_reward(conn, data: dict, actor: int, reward_id: int | None = None) -> None:
    kind, active, image = data.get("kind"), data.get("is_active"), (data.get("image_url") or "").strip() if isinstance(data.get("image_url"), str) else ""
    if kind not in ("item", "coins") or not isinstance(active, bool):
        raise ValidationError("نوع یا وضعیت جایزه نامعتبر است")
    if image and (not _IMAGE.match(image) or not conn.execute("SELECT 1 FROM media_assets WHERE id=? AND status='public'", (image.rsplit("/", 1)[1],)).fetchone()):
        raise ValidationError("یک عکس تأییدشده از کتابخانهٔ عکس انتخاب کنید")
    coins = _opt_int(data, "coins_amount", "مقدار کوین", 1, 10_000_000) if kind == "coins" else None
    if kind == "coins" and coins is None:
        raise ValidationError("مقدار کوین جایزه را بنویسید")
    v = (text(data.get("title"), "نام جایزه", 2, 120), text(data.get("description"), "توضیح", 0, 500) or "", kind, coins, image or None,
         _opt_int(data, "stock", "تعداد موجود", 0), _opt_int(data, "per_user_limit", "سقف هر نفر", 1, 100000), _opt_int(data, "cost_coins", "بهای کوین", 1, 10 ** 9),
         _opt_int(data, "wheel_weight", "وزن گردونه", 0, 1_000_000) or 0, int(active), actor)
    if reward_id is None:
        reward_id = conn.execute("INSERT INTO club_rewards (title, description, kind, coins_amount, image_url, stock, per_user_limit, cost_coins, wheel_weight, is_active, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)", v).lastrowid
    elif not conn.execute("UPDATE club_rewards SET title=?, description=?, kind=?, coins_amount=?, image_url=?, stock=?, per_user_limit=?, cost_coins=?, wheel_weight=?, is_active=?, updated_by=?, updated_at=? WHERE id=?", (*v, iso(now()), reward_id)).rowcount:
        raise NotFoundError("جایزه یافت نشد")
    audit_service.record(conn, actor_user_id=actor, action="club.reward_saved", entity_type="club_reward", entity_id=str(reward_id),
                         metadata={"title": v[0], "stock": v[5], "per_user_limit": v[6], "cost_coins": v[7], "wheel_weight": v[8], "is_active": active})


def save_mission(conn, data: dict, actor: int, mission_id: int | None = None) -> None:
    metric, target, active, rid = data.get("metric"), _opt_int(data, "target", "هدف"), data.get("is_active"), data.get("reward_id")
    if metric not in METRICS or target is None or not isinstance(active, bool):
        raise ValidationError("کار، هدف یا وضعیت مأموریت نامعتبر است")
    if type(rid) is not int or not conn.execute("SELECT 1 FROM club_rewards WHERE id=?", (rid,)).fetchone():
        raise ValidationError("جایزهٔ مأموریت را انتخاب کنید")
    start, end = _stamp(data.get("starts_at"), "زمان شروع"), _stamp(data.get("ends_at"), "زمان پایان")
    if end <= start:
        raise ValidationError("پایان باید بعد از شروع باشد")
    v = (text(data.get("title"), "عنوان مأموریت", 3, 120), metric, target, rid, start, end, int(active), actor)
    if mission_id is None:
        mission_id = conn.execute("INSERT INTO club_missions (title, metric, target, reward_id, starts_at, ends_at, is_active, updated_by) VALUES (?,?,?,?,?,?,?,?)", v).lastrowid
    elif not conn.execute("UPDATE club_missions SET title=?, metric=?, target=?, reward_id=?, starts_at=?, ends_at=?, is_active=?, updated_by=?, updated_at=? WHERE id=?", (*v, iso(now()), mission_id)).rowcount:
        raise NotFoundError("مأموریت یافت نشد")
    audit_service.record(conn, actor_user_id=actor, action="club.mission_saved", entity_type="club_mission", entity_id=str(mission_id), metadata={"title": v[0], "target": target, "reward_id": rid, "is_active": active})


def handle_win(conn, win_id: int, data: dict, actor: int) -> None:
    status, note = data.get("status"), text(data.get("note"), "توضیح", 3, 300)
    if status not in ("delivered", "cancelled"):
        raise ValidationError("وضعیت نامعتبر است")
    w = conn.execute("SELECT w.*, r.kind, r.cost_coins FROM club_wins w JOIN club_rewards r ON r.id=w.reward_id WHERE w.id=?", (win_id,)).fetchone()
    if w is None:
        raise NotFoundError("جایزه یافت نشد")
    if conn.execute("UPDATE club_wins SET status=?, note=?, handled_by=?, handled_at=? WHERE id=? AND status='pending'", (status, note, actor, iso(now()), win_id)).rowcount != 1:
        raise ConflictError("این جایزه قبلاً بسته شده است")
    if status == "cancelled":  # the item goes back to stock, and coins paid for it go back to the customer
        conn.execute("UPDATE club_rewards SET stock=stock+1 WHERE id=? AND stock IS NOT NULL", (w["reward_id"],))
        paid = conn.execute("SELECT amount_coins FROM loyalty_ledger_entries WHERE idempotency_key=?", (f"club:{w['request_id']}",)).fetchone()
        if w["source"] == "coins" and paid:
            loyalty_service.post_adjustment_conn(conn, user_id=w["user_id"], amount_coins=-int(paid["amount_coins"]), order_id=None, idempotency_key=f"club-back:{win_id}", actor_user_id=actor, note=f"برگشت کوین جایزهٔ {w['title']}")
    commerce_ops_service.notify(conn, w["user_id"], "club_reward", f"جایزهٔ «{w['title']}» " + ("تحویل شد" if status == "delivered" else "لغو شد"), note, "/60club")
    audit_service.record(conn, actor_user_id=actor, action="club.win_" + status, entity_type="club_win", entity_id=str(win_id))


# ── customer ──
def _progress(conn, user_id: int, metric: str, start: str, end: str) -> int:
    end = min(end, iso(now()))
    if metric == "reviews":
        q = "SELECT COUNT(*) n FROM product_reviews WHERE user_id=? AND status='approved' AND created_at>=? AND created_at<=?"
    else:
        q = f"SELECT COALESCE({'COUNT(*)' if metric == 'orders' else 'SUM(total_minor)'},0) n FROM orders WHERE user_id=? AND status='delivered' AND placed_at>=? AND placed_at<=?"
    return int(conn.execute(q, (user_id, start, end)).fetchone()["n"])


def _taken(conn, user_id: int, reward_id: int) -> int:
    return conn.execute("SELECT COUNT(*) n FROM club_wins WHERE user_id=? AND reward_id=? AND status<>'cancelled'", (user_id, reward_id)).fetchone()["n"]


def _wheel(conn, user_id: int) -> dict:
    s = conn.execute("SELECT * FROM club_settings WHERE id=1").fetchone()
    if not s["wheel_on"]:
        return {"on": False}
    prizes = [r for r in conn.execute("SELECT * FROM club_rewards WHERE is_active=1 AND wheel_weight>0 AND (stock IS NULL OR stock>0) ORDER BY id")
              if r["per_user_limit"] is None or _taken(conn, user_id, r["id"]) < r["per_user_limit"]]
    if not prizes:
        return {"on": False}
    total = s["blank_weight"] + sum(r["wheel_weight"] for r in prizes)
    day = (now() + timedelta(hours=3, minutes=30)).date().isoformat()
    used = conn.execute("SELECT COUNT(*) n FROM club_spins WHERE user_id=? AND day=?", (user_id, day)).fetchone()["n"]
    orders = conn.execute("SELECT COUNT(*) n FROM orders WHERE user_id=? AND status='delivered'", (user_id,)).fetchone()["n"]
    pct = lambda w: round(w * 100 / total, 2)
    return {"on": True, "left": max(0, s["spins_per_day"] - used), "needs_orders": max(0, s["min_orders"] - orders), "day": day, "used": used, "rows": prizes, "blank": s["blank_weight"], "total": total,
            "slices": [{"id": r["id"], "title": r["title"], "chance": pct(r["wheel_weight"])} for r in prizes] + ([{"id": 0, "title": "پوچ", "chance": pct(s["blank_weight"])}] if s["blank_weight"] else [])}


def my_view(conn, user_id: int) -> dict:
    w, at = _wheel(conn, user_id), iso(now())
    missions = []
    for m in conn.execute("SELECT m.*, r.title AS reward FROM club_missions m JOIN club_rewards r ON r.id=m.reward_id WHERE m.is_active=1 AND r.is_active=1 AND m.starts_at<=? AND m.ends_at>? ORDER BY m.ends_at", (at, at)).fetchall():
        done = _progress(conn, user_id, m["metric"], m["starts_at"], m["ends_at"])
        missions.append({"id": m["id"], "title": m["title"], "metric": m["metric"], "target": m["target"], "progress": min(done, m["target"]), "reward": m["reward"], "ends_at": m["ends_at"],
                         "claimed": conn.execute("SELECT 1 FROM club_wins WHERE request_id=?", (f"mission:{m['id']}:{user_id}",)).fetchone() is not None})
    return {"wheel": {k: w[k] for k in ("on", "left", "needs_orders", "slices") if k in w}, "missions": missions, "balance_coins": loyalty_service.balance(conn, user_id),
            "rewards": [{k: r[k] for k in ("id", "title", "description", "image_url", "cost_coins")} for r in conn.execute(
                "SELECT * FROM club_rewards WHERE is_active=1 AND cost_coins IS NOT NULL AND kind='item' AND (stock IS NULL OR stock>0) ORDER BY cost_coins")],
            "wins": [dict(r) for r in conn.execute("SELECT id, title, source, status, note, created_at FROM club_wins WHERE user_id=? ORDER BY id DESC LIMIT 30", (user_id,))]}


def _give(conn, user_id: int, reward_id: int, source: str, request_id: str) -> int:
    """Take one from stock and record the win. The UPDATE comes first: it locks the reward row, so limits hold under concurrency."""
    if conn.execute("UPDATE club_rewards SET stock=CASE WHEN stock IS NULL THEN NULL ELSE stock-1 END WHERE id=? AND is_active=1 AND (stock IS NULL OR stock>0)", (reward_id,)).rowcount != 1:
        raise ConflictError("این جایزه تمام شده است", code="reward_out_of_stock")
    r = conn.execute("SELECT * FROM club_rewards WHERE id=?", (reward_id,)).fetchone()
    if r["per_user_limit"] is not None and _taken(conn, user_id, reward_id) >= r["per_user_limit"]:
        raise ConflictError("سهم شما از این جایزه پر شده است", code="reward_limit")
    coins = r["kind"] == "coins"
    wid = conn.execute("INSERT INTO club_wins (user_id, reward_id, title, source, request_id, status) VALUES (?,?,?,?,?,?)", (user_id, reward_id, r["title"], source, request_id, "delivered" if coins else "pending")).lastrowid
    if coins:
        loyalty_service.post_adjustment_conn(conn, user_id=user_id, amount_coins=int(r["coins_amount"]), order_id=None, idempotency_key=f"club-win:{wid}", actor_user_id=None, note=f"جایزهٔ باشگاه: {r['title']}")
    commerce_ops_service.notify(conn, user_id, "club_reward", f"جایزهٔ شما: {r['title']}", "کوین به حساب شما اضافه شد." if coins else "برای تحویل با شما تماس می‌گیریم.", "/60club")
    audit_service.record(conn, actor_user_id=user_id, action="club.won", entity_type="club_win", entity_id=str(wid), metadata={"reward_id": reward_id, "source": source})
    return wid


def _request_id(data: dict) -> str:
    v = data.get("request_id")
    if not isinstance(v, str) or not 8 <= len(v) <= 64:
        raise ValidationError("شناسهٔ درخواست نامعتبر است")
    return v


def redeem(conn, user_id: int, reward_id: int, data: dict) -> None:
    rid = f"coins:{user_id}:{_request_id(data)}"
    if conn.execute("SELECT 1 FROM club_wins WHERE request_id=?", (rid,)).fetchone():
        return
    r = conn.execute("SELECT cost_coins, title, kind FROM club_rewards WHERE id=? AND is_active=1", (reward_id,)).fetchone()
    if r is None or r["cost_coins"] is None or r["kind"] != "item":
        raise NotFoundError("جایزه یافت نشد")
    if data.get("cost_coins") != r["cost_coins"]:
        raise ConflictError("بهای این جایزه عوض شده است؛ صفحه را تازه کنید", code="cost_changed")
    _give(conn, user_id, reward_id, "coins", rid)
    if loyalty_service.balance(conn, user_id) < r["cost_coins"]:
        raise ConflictError("کوین شما کافی نیست", code="loyalty_insufficient")
    loyalty_service.post_adjustment_conn(conn, user_id=user_id, amount_coins=-int(r["cost_coins"]), order_id=None, idempotency_key=f"club:{rid}", actor_user_id=user_id, note=f"دریافت جایزهٔ {r['title']}")


def claim(conn, user_id: int, mission_id: int) -> None:
    at = iso(now())
    m = conn.execute("SELECT * FROM club_missions WHERE id=? AND is_active=1 AND starts_at<=? AND ends_at>?", (mission_id, at, at)).fetchone()
    if m is None:
        raise NotFoundError("مأموریت فعال یافت نشد")
    rid = f"mission:{mission_id}:{user_id}"
    if conn.execute("SELECT 1 FROM club_wins WHERE request_id=?", (rid,)).fetchone():
        raise ConflictError("جایزهٔ این مأموریت را گرفته‌اید", code="already_claimed")
    if _progress(conn, user_id, m["metric"], m["starts_at"], m["ends_at"]) < m["target"]:
        raise ConflictError("مأموریت هنوز کامل نشده است", code="mission_incomplete")
    _give(conn, user_id, m["reward_id"], "mission", rid)


def spin(conn, user_id: int) -> dict:
    w = _wheel(conn, user_id)
    if not w["on"]:
        raise ConflictError("گردونه الان فعال نیست", code="wheel_off")
    if w["needs_orders"]:
        raise ConflictError("گردونه بعد از خرید تحویل‌شده باز می‌شود", code="wheel_needs_order")
    if not w["left"]:
        raise ConflictError("چرخش امروز شما تمام شده است", code="no_spins_left")
    n = w["used"] + 1
    try:
        conn.execute("INSERT INTO club_spins (user_id, day, n) VALUES (?,?,?)", (user_id, w["day"], n))
    except sqlite3.IntegrityError:
        raise ConflictError("چرخش دیگری در حال ثبت است", code="spin_in_progress") from None
    pick = secrets.randbelow(w["total"])
    for r in w["rows"]:
        if pick < r["wheel_weight"]:
            wid = _give(conn, user_id, r["id"], "wheel", f"wheel:{user_id}:{w['day']}:{n}")
            conn.execute("UPDATE club_spins SET win_id=? WHERE user_id=? AND day=? AND n=?", (wid, user_id, w["day"], n))
            return {"id": r["id"], "title": r["title"]}
        pick -= r["wheel_weight"]
    return {"id": 0, "title": "پوچ"}

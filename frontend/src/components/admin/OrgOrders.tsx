"use client";
// Orders placed by organization members at /org, and their handling (GET/POST /admin/infra/buying-orders).
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { adminDate, adminMoney, adminNumber } from "@/lib/admin-labels";
import c from "@/components/content/content.module.css";
import a from "./admin.module.css";
import t from "./panel.module.css";

type Status = "new" | "confirmed" | "shipped" | "delivered" | "cancelled";
type Order = { id: number; created_at: string; organization_name: string; level_name: string; quantity: number; amount_minor: number; currency: string; status: Status; staff_note: string | null;
  title_fa: string; sku: string; buyer: string; phone: string | null; next: Status[] };
type Data = { items: Order[]; counts: Partial<Record<Status, number>>; total: number; page: number; pages: number };
const STATUS: Record<Status, string> = { new: "تازه", confirmed: "تأییدشده", shipped: "ارسال‌شده", delivered: "تحویل‌شده", cancelled: "لغوشده" };
const MOVE: Record<Status, string> = { new: "", confirmed: "تأیید سفارش", shipped: "ثبت ارسال", delivered: "ثبت تحویل", cancelled: "لغو" };

export default function OrgOrders() {
  const { token } = useAuth();
  const [status, setStatus] = useState<Status | "">("new"), [page, setPage] = useState(1), [data, setData] = useState<Data | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({}), [busy, setBusy] = useState(0), [error, setError] = useState(""), [notice, setNotice] = useState(""), [reload, setReload] = useState(0);
  useEffect(() => {
    if (!token) return;
    let live = true;
    apiRequest<Data>(`/admin/infra/buying-orders?status=${status}&page=${page}`, { token })
      .then((d) => { if (live) { setData(d); setError(""); } }).catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [token, status, page, reload]);
  async function move(o: Order, next: Status) {
    if (next === "cancelled" && !window.confirm(`سفارش ${adminNumber(o.id)} لغو شود؟`)) return;
    setBusy(o.id); setError(""); setNotice("");
    try {
      await apiRequest(`/admin/infra/buying-orders/${o.id}`, { token: token!, method: "POST", body: JSON.stringify({ status: next, note: notes[o.id] ?? "" }) });
      setNotice(`سفارش ${adminNumber(o.id)}: ${STATUS[next]}. به خریدار اعلان داده شد.`); setReload((x) => x + 1);
    } catch (e) { setError((e as Error).message); } finally { setBusy(0); }
  }
  return (
    <section className={c.editor}>
      <header className={c.toolbar}><div><h1>سفارش‌های سازمانی</h1><p>سفارش‌هایی که اعضای سازمان‌ها در درگاه سازمانی ثبت کرده‌اند. قیمت هر سفارش همان قیمت لحظهٔ ثبت است.</p></div></header>
      {error && <p role="alert" className={c.message}>{error}</p>}
      {notice && <p role="status" className={c.message}>{notice}</p>}
      <div className={t.actions} role="group" aria-label="وضعیت سفارش">
        {([["new", "تازه"], ["confirmed", "تأییدشده"], ["shipped", "ارسال‌شده"], ["delivered", "تحویل‌شده"], ["cancelled", "لغوشده"], ["", "همه"]] as [Status | "", string][]).map(([k, l]) => (
          <button key={k} aria-pressed={status === k} className={status === k ? t.ok : undefined} onClick={() => { setStatus(k); setPage(1); }}>{l}{k && data ? ` (${adminNumber(data.counts[k] ?? 0)})` : ""}</button>))}
      </div>
      <div className={c.panel}>
        {!data ? <p role="status">در حال دریافت…</p> : !data.items.length ? <p>سفارشی در این وضعیت نیست.</p> : <div className={t.scroll}><table className={t.table}>
          <thead><tr><th>سفارش</th><th>سازمان و خریدار</th><th>کالا</th><th>تعداد و قیمت</th><th>وضعیت</th><th>اقدام</th></tr></thead>
          <tbody>{data.items.map((o) => (
            <tr key={o.id}>
              <td><b>{adminNumber(o.id)}</b><span className={t.sub}>{adminDate(o.created_at)}</span></td>
              <td><b>{o.organization_name}</b><span className={t.sub}>{o.buyer}{o.phone && <> · <a href={`tel:${o.phone}`} dir="ltr">{o.phone}</a></>}</span></td>
              <td>{o.title_fa}<span className={t.sub}>{o.sku}</span></td>
              <td>{adminNumber(o.quantity)} × {adminMoney(o.amount_minor, o.currency)}<span className={t.sub}>جمع {adminMoney(o.amount_minor * o.quantity, o.currency)} · {o.level_name}</span></td>
              <td><span className={`${t.chip} ${o.status === "new" ? t.warn : o.status === "cancelled" ? "" : t.ok}`}>{STATUS[o.status]}</span>{o.staff_note && <span className={t.sub}>{o.staff_note}</span>}</td>
              <td>{o.next.length > 0 && <div style={{ display: "grid", gap: 6 }}>
                <input aria-label={`یادداشت سفارش ${o.id}`} placeholder="یادداشت برای خریدار" maxLength={500} value={notes[o.id] ?? ""} onChange={(e) => setNotes((n) => ({ ...n, [o.id]: e.target.value }))} />
                <div className={t.actions}>{o.next.map((n) => <button key={n} disabled={busy === o.id} onClick={() => move(o, n)}>{MOVE[n]}</button>)}</div></div>}</td>
            </tr>))}</tbody></table></div>}
        {data && data.pages > 1 && <nav className={t.pager} aria-label="صفحه‌ها">
          <button className={a.secondary} disabled={page <= 1} onClick={() => setPage(page - 1)}>قبلی</button><span>صفحهٔ {adminNumber(page)} از {adminNumber(data.pages)}</span>
          <button className={a.secondary} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>بعدی</button></nav>}
      </div>
    </section>
  );
}

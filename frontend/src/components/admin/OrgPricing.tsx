"use client";
// Quantity steps («پله»), their price per product, and which organization holds which step.
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { adminNumber } from "@/lib/admin-labels";
import c from "@/components/content/content.module.css";
import a from "./admin.module.css";
import t from "./panel.module.css";

type Level = { id: number; name: string; min_qty: number };
type Data = { items: { id: number; title_fa: string; sku: string; prices: Record<string, number> }[]; levels: Level[]; organizations: { id: number; name: string; levels: number[] }[]; total: number; page: number; pages: number };
const PRESET: [string, number][] = [["خرید خرد (۱ تا ۹۹)", 1], ["عمدهٔ ۱۰۰ به بالا", 100], ["عمدهٔ ۱۰۰۰ به بالا", 1000], ["عمدهٔ ۵۰۰۰ به بالا", 5000]];
const whole = (v: string) => {
  const x = v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[,٬\s]/g, "");
  return /^\d+$/.test(x) && Number(x) > 0 ? Number(x) : null;
};

export default function OrgPricing() {
  const { token } = useAuth();
  const [data, setData] = useState<Data | null>(null), [q, setQ] = useState(""), [search, setSearch] = useState(""), [priced, setPriced] = useState(false), [page, setPage] = useState(1);
  const [draft, setDraft] = useState<Record<string, string>>({}), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [reload, setReload] = useState(0);
  useEffect(() => {
    if (!token) return;
    let live = true;
    apiRequest<Data>(`/admin/infra/buying-prices?page=${page}&priced=${priced ? 1 : 0}&q=${encodeURIComponent(search)}`, { token })
      .then((d) => { if (live) { setData(d); setDraft({}); setError(""); } }).catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [token, page, priced, search, reload]);
  async function run(work: () => Promise<string>) {
    setBusy(true); setError(""); setNotice("");
    try { setNotice(await work()); setReload((x) => x + 1); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  const post = (path: string, body: object) => apiRequest("/admin/infra/" + path, { token: token!, method: "POST", body: JSON.stringify(body) });
  const addLevel = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form), min = whole(String(f.get("min") ?? ""));
    if (!min) { setError("حداقل تعداد باید عدد صحیح مثبت باشد."); return; }
    void run(async () => { await post("levels", { name: String(f.get("name")), min_qty: min }); form.reset(); return "پله ذخیره شد."; });
  };
  const savePrices = () => {
    const changes = Object.entries(draft).map(([k, v]) => ({ key: k.split(":"), toman: whole(v) }));
    if (changes.some((x) => !x.toman)) { setError("قیمت باید عدد صحیح مثبت (تومان) باشد؛ خانهٔ خالی ذخیره نمی‌شود."); return; }
    void run(async () => {
      for (const x of changes) await post("prices", { product: Number(x.key[0]), level: Number(x.key[1]), amount_minor: x.toman! * 10 });
      return `${adminNumber(changes.length)} قیمت ذخیره شد.`;
    });
  };
  const toggleOrg = (org: number, level: number, on: boolean) => run(async () => { await post("access", { organization: org, level, enabled: on ? "on" : "off" }); return "دسترسی سازمان ذخیره شد."; });
  const levels = data?.levels ?? [];
  return (
    <section className={c.editor}>
      <header className={c.toolbar}><div><h1>قیمت پلکانی سازمان‌ها</h1><p>قیمت از روی تعداد سفارش خودکار انتخاب می‌شود و فقط اعضای مجاز همان سازمان آن را می‌بینند.</p></div><Link className={a.secondary} href="/admin/org-orders">سفارش‌های سازمانی</Link></header>
      {error && <p role="alert" className={c.message}>{error}</p>}
      {notice && <p role="status" className={c.message}>{notice}</p>}
      <div className={c.panel}><h2>۱. پله‌های تعداد</h2>
        {!data ? <p role="status">در حال دریافت…</p> : levels.length ? <div className={t.scroll}><table className={t.table}><thead><tr><th>نام پله</th><th>بازهٔ تعداد</th></tr></thead><tbody>{levels.map((l, i) => {
          const next = levels.slice(i + 1).find((x) => x.min_qty > l.min_qty);
          return <tr key={l.id}><td>{l.name}</td><td>{next ? `${adminNumber(l.min_qty)} تا ${adminNumber(next.min_qty - 1)} عدد` : `${adminNumber(l.min_qty)} عدد به بالا`}</td></tr>;
        })}</tbody></table></div> : <p>هنوز پله‌ای نیست. <button className={a.primary} disabled={busy} onClick={() => run(async () => { for (const [name, min_qty] of PRESET) await post("levels", { name, min_qty }); return "چهار پلهٔ پیشنهادی ساخته شد."; })}>ساخت چهار پلهٔ پیشنهادی (۱، ۱۰۰، ۱۰۰۰ و ۵۰۰۰)</button></p>}
        <form onSubmit={addLevel} className={t.formGrid}><label>نام پله (نام تکراری، همان پله را ویرایش می‌کند)<input name="name" required maxLength={100} /></label><label>از چند عدد به بالا<input name="min" inputMode="numeric" required /></label><button className={`${a.secondary} mt-4 justify-self-start`} disabled={busy}>ذخیرهٔ پله</button></form>
      </div>
      {levels.length > 0 && data && <>
        <div className={c.panel}><h2>۲. قیمت هر کالا در هر پله (تومان، برای یک عدد)</h2>
          <form className={t.filters} onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(q); }}><label>جست‌وجوی کالا<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="نام یا کد کالا" /></label>
            <label>نمایش<select value={priced ? "1" : ""} onChange={(e) => { setPriced(e.target.value === "1"); setPage(1); }}><option value="">همهٔ کالاها</option><option value="1">فقط قیمت‌دار</option></select></label><span /><button className={a.primary}>جست‌وجو</button></form>
          <div className={t.scroll}><table className={t.table}><thead><tr><th>کالا</th>{levels.map((l) => <th key={l.id}>از {adminNumber(l.min_qty)} عدد</th>)}</tr></thead>
            <tbody>{data.items.map((p) => <tr key={p.id}><td><b>{p.title_fa}</b><span className={t.sub}>{p.sku}</span></td>{levels.map((l) => {
              const key = `${p.id}:${l.id}`, saved = p.prices[l.id];
              return <td key={l.id}><input inputMode="numeric" style={{ minWidth: 110 }} aria-label={`قیمت ${p.title_fa} از ${l.min_qty} عدد`} placeholder="—" value={draft[key] ?? (saved ? adminNumber(saved / 10) : "")} onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))} /></td>;
            })}</tr>)}</tbody></table></div>
          {!data.items.length && <p>کالایی پیدا نشد.</p>}
          <div className={t.pager}><button className={a.secondary} disabled={page <= 1} onClick={() => setPage(page - 1)}>قبلی</button><span>{adminNumber(data.total)} کالا · صفحهٔ {adminNumber(page)}</span><button className={a.secondary} disabled={page >= data.pages} onClick={() => setPage(page + 1)}>بعدی</button>
            <button className={a.primary} disabled={busy || !Object.keys(draft).length} onClick={savePrices}>ذخیرهٔ قیمت‌ها{Object.keys(draft).length ? ` (${adminNumber(Object.keys(draft).length)})` : ""}</button></div>
        </div>
        <div className={c.panel}><h2>۳. هر سازمان کدام پله‌ها را دارد</h2><p className={c.note}>مدیر همان سازمان بعداً تعیین می‌کند کدام عضو کدام پله را ببیند.</p>
          {data.organizations.length ? <div className={t.scroll}><table className={t.table}><thead><tr><th>سازمان</th>{levels.map((l) => <th key={l.id}>{l.name}</th>)}</tr></thead>
            <tbody>{data.organizations.map((o) => <tr key={o.id}><td>{o.name}</td>{levels.map((l) => <td key={l.id}><input type="checkbox" aria-label={`${l.name} برای ${o.name}`} disabled={busy} checked={o.levels.includes(l.id)} onChange={(e) => toggleOrg(o.id, l.id, e.target.checked)} /></td>)}</tr>)}</tbody></table></div> : <p>سازمان فعالی ثبت نشده است.</p>}
        </div></>}
    </section>
  );
}

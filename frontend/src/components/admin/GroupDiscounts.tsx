"use client";
// Owner's table for the group-purchase discount: from how many packs, what percentage, and which roles bear the cost.
import { useEffect, useState } from "react";
import { Percent, Users, Wallet } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStaffCan } from "@/lib/admin-access";
import { latinDigits } from "@/lib/shops";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection, T } from "@/components/stitch/ops/OpsUi";

type Payer = { id: number; title: string; is_active: boolean };
type Tier = { id: number; min_units: number; percent_bps: number; starts_at: string | null; ends_at: string | null; is_active: boolean; payers: { payer_id: number; title: string; share_bps: number }[] };
type Data = { tiers: Tier[]; payers: Payer[]; costs: { title: string; orders: number; amount_minor: number }[] };
const input = "mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm";
/** «۱۲٫۵» → 1250 basis points. */
const bps = (v: string) => { const n = Number(latinDigits(v).replace(/[٫,/]/g, ".").replace(/[٪%\s]/g, "")); return Number.isFinite(n) ? Math.round(n * 100) : 0; };
const pct = (b: number) => toPersianNum(String(b / 100).replace(".", "٫"));

export default function GroupDiscounts() {
  const { token } = useAuth(), can = useStaffCan();
  const [d, setD] = useState<Data | null>(null), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [id, setId] = useState<number | null>(null), [units, setUnits] = useState(""), [percent, setPercent] = useState(""), [shares, setShares] = useState<Record<number, string>>({}), [role, setRole] = useState("");
  useEffect(() => { if (token) apiRequest<Data>("/admin/group-discounts", { token, cache: "no-store" }).then(setD).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token]);
  const send = async (path: string, method: string, body: object, ok: string) => { setMsg(null); try { setD(await apiRequest<Data>("/admin/group-discounts" + path, { token: token!, method, body: JSON.stringify(body) })); setMsg({ ok: true, text: ok }); return true; } catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } };
  const reset = () => { setId(null); setUnits(""); setPercent(""); setShares({}); };
  const list = Object.entries(shares).map(([k, v]) => ({ payer_id: Number(k), share_bps: bps(v) })).filter((x) => x.share_bps > 0), sum = list.reduce((a, x) => a + x.share_bps, 0);
  const edit = (t: Tier) => { setId(t.id); setUnits(String(t.min_units)); setPercent(String(t.percent_bps / 100)); setShares(Object.fromEntries(t.payers.map((p) => [p.payer_id, String(p.share_bps / 100)]))); };
  const body = (t: Tier, is_active: boolean) => ({ min_units: t.min_units, percent_bps: t.percent_bps, starts_at: t.starts_at, ends_at: t.ends_at, is_active, payers: t.payers.map((p) => ({ payer_id: p.payer_id, share_bps: p.share_bps })) });
  const current = d?.tiers.find((t) => t.id === id);
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={Percent} eyebrow="فروش" title="جدول تخفیف خرید گروهی" desc="وقتی همکاران یک سازمان با هم پک سفارش می‌دهند، درصد از روی جمع تعداد پک‌ها از این جدول برداشته می‌شود. تا پله‌ای ثبت نکنید تخفیفی داده نمی‌شود." />
    {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}
    {!d ? <EmptyState>در حال دریافت…</EmptyState> : <>
      <OpsSection icon={Percent} title="پله‌های تخفیف" desc="تغییر جدول روی گروه‌هایی که قبلاً نهایی شده‌اند اثر ندارد.">{!d.tiers.length ? <EmptyState>هنوز پله‌ای ندارید.</EmptyState> : <div className={T.wrap}><table className={T.table}><thead className={T.thead}><tr>{["از چند پک", "تخفیف", "هزینه با", "وضعیت", ""].map((h) => <th key={h} className={T.th}>{h}</th>)}</tr></thead>
        <tbody>{d.tiers.map((t) => <tr key={t.id} className={T.tr}><td className={T.td}>{toPersianNum(t.min_units)}</td><td className={`${T.td} font-black`}>{pct(t.percent_bps)}٪</td><td className={T.td}>{t.payers.map((p) => `${p.title} ${pct(p.share_bps)}٪`).join("، ")}</td><td className={T.td}><Chip tone={t.is_active ? "mint" : "navy"}>{t.is_active ? "فعال" : "خاموش"}</Chip></td>
          <td className={T.td}>{can && <span className="flex flex-wrap gap-2"><OpsButton onClick={() => edit(t)}>ویرایش</OpsButton><OpsButton onClick={() => void send(`/tiers/${t.id}`, "PUT", body(t, !t.is_active), t.is_active ? "پله خاموش شد." : "پله فعال شد.")}>{t.is_active ? "خاموش کن" : "فعال کن"}</OpsButton></span>}</td></tr>)}</tbody></table></div>}
        {can && <form className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={async (e) => { e.preventDefault(); if (await send("/tiers" + (id ? `/${id}` : ""), id ? "PUT" : "POST", { min_units: Number(latinDigits(units)), percent_bps: bps(percent), is_active: current?.is_active ?? true, starts_at: current?.starts_at ?? null, ends_at: current?.ends_at ?? null, payers: list }, "پله ذخیره شد.")) reset(); }}>
          <label className="text-sm font-bold">از چند پک به بالا<input required inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value)} className={input} /></label>
          <label className="text-sm font-bold">درصد تخفیف<input required inputMode="decimal" value={percent} onChange={(e) => setPercent(e.target.value)} className={input} /></label>
          {d.payers.filter((p) => p.is_active).map((p) => <label key={p.id} className="text-sm font-bold">سهم {p.title} از هزینه (٪)<input inputMode="decimal" value={shares[p.id] ?? ""} onChange={(e) => setShares({ ...shares, [p.id]: e.target.value })} className={input} /></label>)}
          <div className="flex flex-wrap items-center gap-2 sm:col-span-full"><OpsButton primary type="submit" disabled={sum !== 10000 || !units || !bps(percent)}>{id ? "ذخیرهٔ پله" : "افزودن پله"}</OpsButton>{id && <OpsButton onClick={reset}>انصراف</OpsButton>}<span className={`text-xs ${sum === 10000 ? "text-success-700" : "text-neutral-500"}`}>جمع سهم‌ها: {pct(sum)}٪ از ۱۰۰٪</span></div></form>}</OpsSection>
      <OpsSection icon={Users} title="نقش‌های پرداخت‌کننده"><ul className="flex flex-wrap gap-2">{d.payers.map((p) => <li key={p.id} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-sm"><b className={p.is_active ? "" : "text-neutral-400"}>{p.title}</b>{can && <button type="button" className="min-h-8 text-xs underline" onClick={() => void send(`/payers/${p.id}`, "PUT", { title: p.title, is_active: !p.is_active }, "نقش ذخیره شد.")}>{p.is_active ? "خاموش کن" : "فعال کن"}</button>}</li>)}</ul>
        {can && <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await send("/payers", "POST", { title: role }, "نقش اضافه شد.")) setRole(""); }}><label className="text-sm font-bold">نقش تازه<input required minLength={2} maxLength={60} value={role} onChange={(e) => setRole(e.target.value)} className={input} /></label><OpsButton primary type="submit">افزودن نقش</OpsButton></form>}</OpsSection>
      <OpsSection icon={Wallet} title="سهم هر نقش تا امروز" desc="این فقط حساب است؛ از فروشنده یا سازمان چیزی خودکار کم نمی‌شود.">{!d.costs.length ? <EmptyState>هنوز تخفیف گروهی مصرف نشده است.</EmptyState> : <ul className="divide-y divide-line">{d.costs.map((c) => <li key={c.title} className="flex justify-between py-2 text-sm"><span>{c.title} · {toPersianNum(c.orders)} سفارش</span><b>{formatPrice(c.amount_minor)}</b></li>)}</ul>}</OpsSection></>}
  </div>;
}

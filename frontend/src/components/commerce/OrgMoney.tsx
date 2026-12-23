"use client";
// Stitch 009–011 on the organization side: department budgets, payment notices (receipt / Sayyad cheque), settlement schedule,
// payroll-deduction requests. Server rules: backend/app/services/org_money_service.py.
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { downloadAuthed } from "@/lib/commerce";
import { latinDigits } from "@/lib/shops";
import { isoToJalali, jalaliMonthLength, jalaliToIso } from "@/lib/procurement/jalali";
import { faDate, formatPrice, toPersianNum } from "@/lib/utils";
import { Card, Flash, btnCls, btnGhost, inputCls } from "@/components/commerce/ui";

type Msg = { ok: boolean; text: string } | null;
export const toman = (v: string) => { const t = parseInt(latinDigits(v).replace(/[^\d]/g, ""), 10); return Number.isFinite(t) && t > 0 ? t * 10 : 0; };
const today = () => new Date().toISOString().slice(0, 10);

const faNumeric = (iso: string) => { const { jy, jm, jd } = isoToJalali(iso.slice(0, 10)); return toPersianNum(`${jy}/${String(jm).padStart(2, "0")}/${String(jd).padStart(2, "0")}`); };
const parseJalali = (v: string) => {
  const m = latinDigits(v).trim().match(/^(1[34]\d\d)[/.-](\d{1,2})[/.-](\d{1,2})$/);
  if (!m) return "";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return mo >= 1 && mo <= 12 && d >= 1 && d <= jalaliMonthLength(y, mo) ? jalaliToIso(y, mo, d).slice(0, 10) : "";
};
/** Jalali text field (۱۴۰۵/۱۰/۰۲) that hands an ISO date to the form; empty string while the text is not a date. */
export function JalaliField({ label, value, onChange }: { label: string; value: string; onChange: (iso: string) => void }) {
  const [text, setText] = useState(value ? faNumeric(value) : "");
  return <label className="text-sm font-bold">{label}<input required inputMode="numeric" dir="ltr" value={text} placeholder="۱۴۰۵/۱۰/۰۲" className={inputCls}
    onChange={(e) => { setText(e.target.value); onChange(parseJalali(e.target.value)); }} /></label>;
}
function useAct() {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<Msg>(null);
  const act = async (fn: () => Promise<string>) => { setBusy(true); setMsg(null); try { setMsg({ ok: true, text: await fn() }); return true; } catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } finally { setBusy(false); } };
  return { busy, msg, act };
}
const Row = ({ children }: { children: React.ReactNode }) => <li className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">{children}</li>;

type Budget = { id: number; department: string; starts_on: string; ends_on: string; budget_minor: number; spent_minor: number; left_minor: number };
type Budgets = { items: Budget[]; departments: string[]; members_without_department: number };
export function OrgBudgets({ token, orgId }: { token: string; orgId: string }) {
  const url = `/orgs/${orgId}/budgets`, [d, setD] = useState<Budgets | null>(null), { busy, msg, act } = useAct();
  const [f, setF] = useState({ department: "", amount: "", starts_on: "", ends_on: "", reason: "" }), [m, setM] = useState({ from: "", to: "", amount: "", reason: "" });
  useEffect(() => { apiRequest<Budgets>(url, { token }).then(setD).catch(() => setD({ items: [], departments: [], members_without_department: 0 })); }, [url, token]);
  const save = (e: React.FormEvent) => { e.preventDefault(); void act(async () => { setD(await apiRequest<Budgets>(url, { token, method: "PUT", body: JSON.stringify({ department: f.department, budget_minor: toman(f.amount), starts_on: f.starts_on, ends_on: f.ends_on, reason: f.reason }) })); return "بودجه ثبت شد."; }); };
  const move = (e: React.FormEvent) => { e.preventDefault(); void act(async () => { setD(await apiRequest<Budgets>(url + "/move", { token, method: "POST", body: JSON.stringify({ from_id: Number(m.from), to_id: Number(m.to), amount_minor: toman(m.amount), reason: m.reason }) })); setM({ from: "", to: "", amount: "", reason: "" }); return "بودجه جابه‌جا شد."; }); };
  const label = (b: Budget) => `${b.department} (${faDate(b.starts_on)} تا ${faDate(b.ends_on)})`;
  return <Card title="بودجهٔ واحدها">
    <p className="text-xs leading-6 text-neutral-500">مصرف هر واحد از سفارش‌های اعضای همان واحد حساب می‌شود. گذشتن از بودجه خرید را نمی‌بندد؛ تأیید خرید با «قواعد تأیید خرید» است.</p>
    {!!d?.members_without_department && <p className="mt-2 text-xs text-[#8A6516]">{toPersianNum(d.members_without_department)} عضو هنوز واحد ندارند و خریدشان در هیچ بودجه‌ای نمی‌آید. واحد را در «اعضا و سطح خرید» بنویسید.</p>}
    <ul className="divide-y divide-line">{d?.items.map((b) => { const pct = b.budget_minor > 0 ? Math.round(b.spent_minor * 100 / b.budget_minor) : 100; return <li key={b.id} className="py-3 text-sm">
      <div className="flex flex-wrap justify-between gap-2"><b>{label(b)}</b><span className={b.left_minor < 0 ? "font-bold text-danger-700" : ""}>{b.left_minor < 0 ? `${formatPrice(-b.left_minor)} بیشتر از بودجه` : `مانده ${formatPrice(b.left_minor)}`}</span></div>
      <div className="mt-2 h-2 rounded-full bg-neutral-100" role="img" aria-label={`${toPersianNum(pct)} درصد مصرف شده`}><div className={`h-2 rounded-full ${pct > 100 ? "bg-danger-600" : "bg-mm-blue"}`} style={{ width: `${Math.min(100, pct)}%` }} /></div>
      <p className="mt-1 text-xs text-neutral-500">{formatPrice(b.spent_minor)} از {formatPrice(b.budget_minor)}</p></li>; })}</ul>
    <Flash msg={msg} />
    <details className="mt-3"><summary className="min-h-11 cursor-pointer py-2 text-sm font-bold">تعیین یا تغییر بودجه</summary><form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-bold">واحد<input required list="deps" maxLength={120} value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} className={inputCls} /><datalist id="deps">{d?.departments.map((x) => <option key={x} value={x} />)}</datalist></label>
      <label className="text-sm font-bold">بودجه (تومان)<input required inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} className={inputCls} /></label>
      <JalaliField label="از تاریخ" value={f.starts_on} onChange={(v) => setF({ ...f, starts_on: v })} /><JalaliField label="تا تاریخ" value={f.ends_on} onChange={(v) => setF({ ...f, ends_on: v })} />
      <label className="text-sm font-bold sm:col-span-2">دلیل یا مناسبت<input required minLength={3} maxLength={300} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} className={inputCls} /></label>
      <div><button className={btnCls} disabled={busy || !toman(f.amount) || !f.starts_on || !f.ends_on}>ثبت بودجه</button></div></form></details>
    {(d?.items.length ?? 0) > 1 && <details><summary className="min-h-11 cursor-pointer py-2 text-sm font-bold">جابه‌جایی بین واحدها</summary><form onSubmit={move} className="grid gap-3 sm:grid-cols-2">
      {(["from", "to"] as const).map((k) => <label key={k} className="text-sm font-bold">{k === "from" ? "از" : "به"}<select required value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value })} className={inputCls}><option value="">انتخاب کنید</option>{d!.items.map((b) => <option key={b.id} value={b.id}>{label(b)}</option>)}</select></label>)}
      <label className="text-sm font-bold">مبلغ (تومان)<input required inputMode="numeric" value={m.amount} onChange={(e) => setM({ ...m, amount: e.target.value })} className={inputCls} /></label>
      <label className="text-sm font-bold">دلیل<input required minLength={3} value={m.reason} onChange={(e) => setM({ ...m, reason: e.target.value })} className={inputCls} /></label>
      <div><button className={btnGhost} disabled={busy || !toman(m.amount)}>جابه‌جا کن</button></div></form></details>}
  </Card>;
}

export type Notice = { id: number; kind: "transfer" | "cheque"; amount_minor: number; reference: string; bank_name: string | null; pay_date: string; note: string | null; status: string; status_fa: string; answer: string | null; has_image: boolean; created_at: string };
type Schedule = { order_number: string; total_minor: number; steps: { step: string; amount_minor: number; paid_reference: string | null; paid_at: string | null }[] };
export const STEP_FA: Record<string, string> = { prepay: "پیش‌پرداخت", shipped: "پس از ارسال", delivered: "پس از تحویل" };
export const readImage = (f: File) => new Promise<string>((ok, bad) => { if (f.size > 2 * 1024 * 1024) { bad(new Error("حجم عکس حداکثر ۲ مگابایت است.")); return; } const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = () => bad(new Error("عکس خوانده نشد.")); r.readAsDataURL(f); });
export function OrgPayments({ token, orgId }: { token: string; orgId: string }) {
  const url = `/orgs/${orgId}/payment-notices`, [items, setItems] = useState<Notice[]>([]), [plans, setPlans] = useState<Schedule[]>([]), { busy, msg, act } = useAct();
  const [kind, setKind] = useState<"transfer" | "cheque">("transfer"), [amount, setAmount] = useState(""), [ref, setRef] = useState(""), [bank, setBank] = useState(""), [date, setDate] = useState(today()), [file, setFile] = useState<File | null>(null);
  useEffect(() => { apiRequest<{ items: Notice[]; schedules: Schedule[] }>(url, { token }).then((r) => { setItems(r.items); setPlans(r.schedules); }).catch(() => {}); }, [url, token]);
  const send = async (e: React.FormEvent) => { e.preventDefault(); if (await act(async () => {
    setItems((await apiRequest<{ items: Notice[] }>(url, { token, method: "POST", body: JSON.stringify({ kind, amount_minor: toman(amount), reference: ref, bank_name: bank, pay_date: date, ...(file ? { image_base64: await readImage(file) } : {}) }) })).items);
    return "ثبت شد. بعد از بررسی مالی شصت‌آنلاین در حساب سازمان می‌نشیند."; })) { setAmount(""); setRef(""); setFile(null); } };
  return <div className="grid gap-4 lg:grid-cols-2"><Card title="ثبت فیش واریز یا چک صیادی">
    <form onSubmit={send} className="grid gap-3 sm:grid-cols-2"><label className="text-sm font-bold">نوع<select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className={inputCls}><option value="transfer">واریز پایا، ساتنا یا کارت</option><option value="cheque">چک صیادی</option></select></label>
      <label className="text-sm font-bold">مبلغ (تومان)<input required inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} /></label>
      <label className="text-sm font-bold">{kind === "cheque" ? "شناسهٔ صیادی (۱۶ رقم)" : "شمارهٔ پیگیری"}<input required dir="ltr" inputMode="numeric" value={ref} onChange={(e) => setRef(e.target.value)} className={inputCls} /></label>
      <label className="text-sm font-bold">بانک<input maxLength={80} value={bank} onChange={(e) => setBank(e.target.value)} className={inputCls} /></label>
      <JalaliField label={kind === "cheque" ? "سررسید" : "تاریخ واریز"} value={date} onChange={setDate} />
      <label className="text-sm font-bold">عکس (اختیاری)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-xs" /></label>
      <div><button className={btnCls} disabled={busy || !toman(amount) || !date}>ثبت</button></div></form><Flash msg={msg} />
    <ul className="mt-3 divide-y divide-line">{items.map((i) => <Row key={i.id}><span>{i.kind === "cheque" ? "چک" : "واریز"} <span dir="ltr">{i.reference}</span> · {formatPrice(i.amount_minor)} · {faDate(i.pay_date)}</span><b>{i.status_fa}{i.answer ? `: ${i.answer}` : ""}</b></Row>)}</ul></Card>
    <Card title="برنامهٔ تسویهٔ سفارش‌ها">{!plans.length ? <p className="text-sm text-neutral-500">برای هیچ سفارشی تسویهٔ مرحله‌ای تعیین نشده است. کارشناس شصت‌آنلاین آن را با توافق شما ثبت می‌کند.</p>
      : <ul className="divide-y divide-line">{plans.map((p) => <li key={p.order_number} className="py-3 text-sm"><b dir="ltr">{p.order_number}</b> · {formatPrice(p.total_minor)}<ul className="mt-1 text-xs leading-6">{p.steps.map((s) => <li key={s.step}>{STEP_FA[s.step]}: {formatPrice(s.amount_minor)} · {s.paid_at ? `پرداخت شد (${faDate(s.paid_at)})` : "مانده"}</li>)}</ul></li>)}</ul>}</Card></div>;
}

type Deduction = { id: number; amount_minor: number; months: number; note: string | null; status: "requested" | "approved" | "rejected" | "withdrawn"; answer: string | null; created_at: string; full_name: string; employee_code: string | null; department: string | null };
type Policy = { enabled: boolean; max_minor: number | null; max_months: number | null };
const DED = { requested: "در انتظار تأیید سازمان", approved: "تأییدشده", rejected: "ردشده", withdrawn: "پس‌گرفته" };
export function OrgPayroll({ token, orgId, isAdmin }: { token: string; orgId: string; isAdmin: boolean }) {
  const url = `/orgs/${orgId}/payroll`, [p, setP] = useState<Policy | null>(null), [items, setItems] = useState<Deduction[]>([]), [cap, setCap] = useState(""), [months, setMonths] = useState("3"), { busy, msg, act } = useAct();
  const take = useCallback((x: Policy) => { setP(x); setCap(x.max_minor ? String(x.max_minor / 10) : ""); setMonths(String(x.max_months ?? 3)); }, []);
  useEffect(() => { apiRequest<{ policy: Policy; items: Deduction[] }>(url, { token }).then((r) => { take(r.policy); setItems(r.items); }).catch(() => {}); }, [url, token, take]);
  const save = (enabled: boolean) => act(async () => { take((await apiRequest<{ policy: Policy }>(url, { token, method: "PUT", body: JSON.stringify({ enabled, max_minor: toman(cap), max_months: Number(latinDigits(months)) }) })).policy); return enabled ? "کسر از حقوق فعال است." : "کسر از حقوق بسته شد."; });
  const decide = (d: Deduction, approve: boolean) => { const answer = approve ? undefined : window.prompt(`دلیل رد درخواست ${d.full_name}؟`)?.trim(); if (!approve && !answer) return;
    if (approve && !window.confirm(`${formatPrice(d.amount_minor)} اعتبار به ${d.full_name} داده شود؟ کسر ${toPersianNum(d.months)} ماههٔ آن از حقوق با سازمان شماست.`)) return;
    void act(async () => { setItems((await apiRequest<{ items: Deduction[] }>(`${url}/${d.id}/decide`, { token, method: "POST", body: JSON.stringify({ approve, answer }) })).items); return approve ? "اعتبار به کارمند داده شد." : "درخواست رد شد."; }); };
  return <Card title="کسر از حقوق کارکنان" action={items.some((i) => i.status === "approved") ? <button className={btnGhost} onClick={() => void act(async () => { await downloadAuthed(`${url}.csv`, token, "payroll.csv"); return "فایل حقوق دانلود شد."; })}>خروجی برای حقوق</button> : undefined}>
    <p className="text-xs leading-6 text-neutral-500">کارمند درخواست می‌دهد، شما تأیید می‌کنید، همان مبلغ به‌صورت اعتبار سازمان به او می‌رسد. کم کردن از حقوق را خود سازمان با خروجی اکسل انجام می‌دهد.</p>
    {isAdmin && p && <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"><label className="text-sm font-bold">سقف هر نفر (تومان)<input inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value)} className={inputCls} /></label>
      <label className="text-sm font-bold">حداکثر ماه<input inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} className={inputCls} /></label>
      <div className="flex gap-2"><button className={btnCls} disabled={busy || !toman(cap)} onClick={() => void save(true)}>{p.enabled ? "ذخیره" : "فعال کردن"}</button>{p.enabled && <button className={btnGhost} disabled={busy} onClick={() => void save(false)}>بستن</button>}</div></div>}
    <Flash msg={msg} />
    <ul className="mt-3 divide-y divide-line">{items.map((d) => <Row key={d.id}><span><b>{d.full_name}</b>{d.department ? ` · ${d.department}` : ""} · {formatPrice(d.amount_minor)} در {toPersianNum(d.months)} ماه{d.note ? ` · ${d.note}` : ""}</span>
      {d.status === "requested" ? <span className="flex gap-2"><button className={btnCls} disabled={busy} onClick={() => decide(d, true)}>تأیید</button><button className={btnGhost} disabled={busy} onClick={() => decide(d, false)}>رد</button></span> : <span>{DED[d.status]}{d.answer ? `: ${d.answer}` : ""}</span>}</Row>)}</ul>
  </Card>;
}

/** Employee side, on /benefits. Hidden when the organization has not switched it on and nothing was ever requested. */
export function MyPayroll({ token, orgId, orgName }: { token: string; orgId: number; orgName: string }) {
  const url = `/me/payroll/${orgId}`, [p, setP] = useState<Policy | null>(null), [items, setItems] = useState<Deduction[]>([]), [amount, setAmount] = useState(""), [months, setMonths] = useState("1"), { busy, msg, act } = useAct();
  useEffect(() => { apiRequest<{ policy: Policy; items: Deduction[] }>(url, { token }).then((r) => { setP(r.policy); setItems(r.items); }).catch(() => {}); }, [url, token]);
  if (!p || (!p.enabled && !items.length)) return null;
  const minor = toman(amount), m = Number(months);
  return <div id="payroll" className="scroll-mt-28"><Card title={`خرید با کسر از حقوق · ${orgName}`}>
    {p.enabled && <form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" onSubmit={async (e) => { e.preventDefault(); if (await act(async () => { setItems((await apiRequest<{ items: Deduction[] }>(url, { token, method: "POST", body: JSON.stringify({ amount_minor: minor, months: m }) })).items); return "درخواست به سازمان شما رسید."; })) setAmount(""); }}>
      <label className="text-sm font-bold">مبلغ (تومان)<input required inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} /></label>
      <label className="text-sm font-bold">در چند ماه<select value={months} onChange={(e) => setMonths(e.target.value)} className={inputCls}>{Array.from({ length: p.max_months ?? 1 }, (_, i) => <option key={i} value={i + 1}>{toPersianNum(i + 1)} ماه</option>)}</select></label>
      <button className={btnCls} disabled={busy || !minor}>درخواست</button>
      <p className="text-xs leading-6 text-neutral-500 sm:col-span-3">سقف هر نفر {formatPrice(p.max_minor ?? 0)}.{minor > 0 ? ` هر ماه حدود ${formatPrice(Math.floor(minor / m))} از حقوق کم می‌شود.` : ""} بعد از تأیید سازمان، مبلغ به اعتبار خرید شما اضافه می‌شود.</p></form>}
    <Flash msg={msg} /><ul className="mt-2 divide-y divide-line">{items.map((d) => <Row key={d.id}><span>{formatPrice(d.amount_minor)} در {toPersianNum(d.months)} ماه · {faDate(d.created_at)}</span><b>{DED[d.status]}{d.answer ? `: ${d.answer}` : ""}</b></Row>)}</ul></Card></div>;
}

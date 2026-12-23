"use client";
// Finance: payment notices sent by organizations, and the settlement schedule of one organization order.
import { useEffect, useState } from "react";
import { FileCheck2 } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useStaffCan } from "@/lib/admin-access";
import { faDate, formatPrice } from "@/lib/utils";
import { STEP_FA, toman, type Notice } from "@/components/commerce/OrgMoney";
import { Alert, Chip, EmptyState, OpsButton, OpsSection } from "@/components/stitch/ops/OpsUi";

type Q = Notice & { organization: string; has_contract: boolean };
type Plan = { order_number: string; total_minor: number; status: string; steps: { step: string; amount_minor: number; paid_reference: string | null; paid_at: string | null }[] };
const STEPS = ["prepay", "shipped", "delivered"], input = "mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm";
export function OrgPaymentQueue({ token }: { token: string }) {
  const can = useStaffCan("finance"), [items, setItems] = useState<Q[] | null>(null), [image, setImage] = useState<{ id: number; src: string } | null>(null), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [no, setNo] = useState(""), [plan, setPlan] = useState<Plan | null>(null), [amt, setAmt] = useState<Record<string, string>>({});
  useEffect(() => { apiRequest<{ items: Q[] }>("/admin/org-payments", { token, cache: "no-store" }).then((r) => setItems(r.items)).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token]);
  const run = async (fn: () => Promise<string>) => { setMsg(null); try { setMsg({ ok: true, text: await fn() }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } };
  const decide = (n: Q, action: "hold" | "settle" | "reject") => { const answer = action === "reject" ? window.prompt("دلیل رد؟ سازمان آن را می‌بیند.")?.trim() : undefined; if (action === "reject" && !answer) return;
    if (action === "settle" && !window.confirm(`${formatPrice(n.amount_minor)} در حساب بانکی دیده شده است؟ بعد از تأیید در قرارداد اعتباری «${n.organization}» ثبت می‌شود و برنمی‌گردد.`)) return;
    void run(async () => { setItems((await apiRequest<{ items: Q[] }>(`/admin/org-payments/${n.id}/decide`, { token, method: "POST", body: JSON.stringify({ action, answer }) })).items); return "ثبت شد."; }); };
  const url = `/admin/org-payments/schedule/${encodeURIComponent(no.trim())}`, take = (p: Plan) => { setPlan(p); setAmt(Object.fromEntries(p.steps.map((s) => [s.step, String(s.amount_minor / 10)]))); };
  return <OpsSection id="org-payments" icon={FileCheck2} title="پرداخت‌های سازمان‌ها" desc="فیش و چکی که سازمان ثبت کرده؛ فقط بعد از دیدن پول در حساب بانکی تأیید کنید.">
    {msg && <div className="mb-3"><Alert ok={msg.ok}>{msg.text}</Alert></div>}
    {!items ? <EmptyState>در حال دریافت…</EmptyState> : !items.length ? <EmptyState>فیش منتظری نیست.</EmptyState> : <ul className="divide-y divide-line">{items.map((n) => <li key={n.id} className="py-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2">
      <span className="flex flex-wrap items-center gap-2"><b>{n.organization}</b><Chip tone={n.status === "held" ? "honey" : undefined}>{n.kind === "cheque" ? "چک" : "واریز"} · {n.status_fa}</Chip>{formatPrice(n.amount_minor)} · <span dir="ltr">{n.reference}</span> · {n.kind === "cheque" ? "سررسید " : ""}{faDate(n.pay_date)}{!n.has_contract && <Chip tone="danger">بدون قرارداد اعتباری</Chip>}</span>
      <span className="flex flex-wrap gap-2">{n.has_image && <OpsButton onClick={() => void run(async () => { setImage({ id: n.id, src: (await apiRequest<{ notice: { image: string } }>(`/admin/org-payments/${n.id}`, { token })).notice.image }); return "عکس باز شد."; })}>دیدن عکس</OpsButton>}
        {can && <>{n.kind === "cheque" && n.status === "pending" && <OpsButton onClick={() => decide(n, "hold")}>چک رسید</OpsButton>}<OpsButton primary disabled={!n.has_contract} onClick={() => decide(n, "settle")}>{n.kind === "cheque" ? "وصول شد" : "پول رسید"}</OpsButton><OpsButton onClick={() => decide(n, "reject")}>رد</OpsButton></>}</span></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {image?.id === n.id && <img src={image.src} alt="فیش پرداخت" className="mt-3 max-h-96 rounded-xl border border-line" />}</li>)}</ul>}
    <form className="mt-5 flex flex-wrap items-end gap-3 border-t border-line pt-4" onSubmit={(e) => { e.preventDefault(); void run(async () => { take(await apiRequest<Plan>(url, { token })); return "سفارش باز شد."; }); }}>
      <label className="text-sm font-bold">تسویهٔ مرحله‌ای سفارش شمارهٔ<input required dir="ltr" value={no} onChange={(e) => { setNo(e.target.value); setPlan(null); }} className={input} /></label><OpsButton type="submit">بازکردن</OpsButton></form>
    {plan && <div className="mt-3 text-sm"><p>مبلغ سفارش: <b>{formatPrice(plan.total_minor)}</b></p><div className="mt-2 grid gap-3 sm:grid-cols-3">{STEPS.map((s) => { const cur = plan.steps.find((x) => x.step === s); return <div key={s}><label className="text-xs font-bold">{STEP_FA[s]} (تومان)<input inputMode="numeric" disabled={!can || plan.steps.some((x) => x.paid_at)} value={amt[s] ?? ""} onChange={(e) => setAmt({ ...amt, [s]: e.target.value })} className={input} /></label>
      {cur && (cur.paid_at ? <p className="mt-1 text-xs text-success-700">پرداخت شد · {cur.paid_reference}</p> : can && <button type="button" className="mt-1 min-h-10 text-xs font-bold underline" onClick={() => { const reference = window.prompt("مرجع بانکی پرداخت؟")?.trim(); if (reference) void run(async () => { take(await apiRequest<Plan>(url + "/paid", { token, method: "POST", body: JSON.stringify({ step: s, reference }) })); return "پرداخت مرحله ثبت شد."; }); }}>ثبت پرداخت این مرحله</button>)}</div>; })}</div>
      {can && !plan.steps.some((x) => x.paid_at) && <div className="mt-3"><OpsButton primary onClick={() => void run(async () => { take(await apiRequest<Plan>(url, { token, method: "PUT", body: JSON.stringify({ steps: Object.fromEntries(STEPS.filter((s) => toman(amt[s] ?? "")).map((s) => [s, toman(amt[s])])) }) })); return "برنامهٔ تسویه ثبت شد و سازمان آن را می‌بیند."; })}>ثبت برنامه</OpsButton></div>}</div>}
  </OpsSection>;
}

"use client";
// Finance queue: money owed to customers whose paid order was cancelled. Nothing is transferred here; finance records what the bank did.
import { useCallback, useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStaffCan } from "@/lib/admin-access";
import { faDate, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, T, groupMinor } from "@/components/stitch/ops/OpsUi";

type Refund = { id: number; order_number: string; amount_minor: number; status: "pending_finance" | "paid"; bank_reference: string | null; created_at: string };

export default function AdminRefunds() {
  const { token } = useAuth(), canPay = useStaffCan("finance");
  const [tab, setTab] = useState<Refund["status"]>("pending_finance"), [rows, setRows] = useState<Refund[] | null>(null);
  const [error, setError] = useState(""), [notice, setNotice] = useState(""), [open, setOpen] = useState<number | null>(null), [ref, setRef] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!token) return;
    setRows(null);
    apiRequest<{ items: Refund[] }>("/admin/order-refunds?status=" + tab, { token, cache: "no-store" }).then((r) => { setRows(r.items); setError(""); }).catch((e: Error) => setError(e.message));
  }, [token, tab]);
  useEffect(load, [load]);
  const pay = async (r: Refund) => {
    setBusy(true); setError("");
    try {
      await apiRequest(`/admin/order-refunds/${r.id}/mark-paid`, { token: token!, method: "POST", body: JSON.stringify({ bank_reference: ref.trim() }) });
      setNotice(`بازپرداخت سفارش ${r.order_number} ثبت شد.`); setOpen(null); setRef(""); load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const canDecide = canPay;
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={Wallet} eyebrow="مالی" title="بازپرداخت و برداشت مشتری" desc="این صفحه پولی جابه‌جا نمی‌کند. اول مبلغ را به مشتری برگردانید، بعد مرجع بانکی را این‌جا ثبت کنید." />
    <div className="flex gap-2" role="group" aria-label="وضعیت">{([["pending_finance", "منتظر پرداخت"], ["paid", "پرداخت‌شده"]] as const).map(([k, l]) =>
      <OpsButton key={k} primary={tab === k} onClick={() => { setTab(k); setOpen(null); setNotice(""); }}>{l}</OpsButton>)}</div>
    <h2 className="text-base font-black">بازپرداخت سفارش‌های لغوشده</h2>
    {error && <Alert>{error}</Alert>}{notice && <p role="status" className="rounded-xl bg-mm-mint p-3 text-sm">{notice}</p>}
    {!rows ? !error && <EmptyState>در حال دریافت…</EmptyState> : !rows.length ? <EmptyState>{tab === "paid" ? "هنوز بازپرداختی ثبت نشده است." : "بازپرداختی منتظر نیست."}</EmptyState>
      : <div className={T.wrap}><table className={T.table}>
        <thead className={T.thead}><tr><th className={T.th}>سفارش</th><th className={T.th}>مبلغ (ریال)</th><th className={T.th}>وضعیت</th><th className={T.th}><span className="sr-only">اقدام</span></th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} className={T.tr}>
          <td className={T.td}><p dir="ltr" className="text-right font-black">{r.order_number}</p><p className="text-[11px] text-neutral-500">{toPersianNum(faDate(r.created_at))}</p></td>
          <td className={T.td + " font-black tabular-nums"}>{groupMinor(r.amount_minor) ?? "—"}</td>
          <td className={T.td}><Chip tone={r.status === "paid" ? "mint" : "honey"}>{r.status === "paid" ? "پرداخت‌شده" : "منتظر پرداخت"}</Chip>{r.bank_reference && <p dir="ltr" className="mt-1 text-right text-[11px] text-neutral-500">{r.bank_reference}</p>}</td>
          <td className={T.td}>{r.status === "pending_finance" && canPay && (open === r.id
            ? <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void pay(r); }}>
              <input autoFocus aria-label="مرجع بانکی" placeholder="مرجع بانکی" maxLength={200} value={ref} onChange={(e) => setRef(e.target.value)} className="h-11 min-w-0 rounded-xl border border-line px-3 text-sm" />
              <OpsButton type="submit" primary disabled={busy || ref.trim().length < 3}>ثبت پرداخت</OpsButton><OpsButton onClick={() => setOpen(null)}>انصراف</OpsButton></form>
            : <OpsButton onClick={() => { setOpen(r.id); setRef(""); }}>پرداخت شد</OpsButton>)}</td>
        </tr>)}</tbody></table></div>}
    <Withdrawals token={token} tab={tab} canDecide={canDecide} />
  </div>;
}

type Withdrawal = { id: number; reference: string; amount_minor: number; status: "pending_finance" | "paid" | "rejected"; bank_reference: string | null; staff_note: string | null; created_at: string;
  bank_account?: { bank_name: string; holder_name: string; sheba?: string | null; sheba_masked?: string | null } | null };

/** Wallet balance the customer asked to receive in their bank account. Hidden for roles the server refuses (support). */
function Withdrawals({ token, tab, canDecide }: { token: string | null; tab: Refund["status"]; canDecide: boolean }) {
  const [rows, setRows] = useState<Withdrawal[] | null>(null), [hidden, setHidden] = useState(false), [error, setError] = useState(""), [text, setText] = useState<Record<number, string>>({}), [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!token) return;
    apiRequest<{ items: Withdrawal[] }>("/admin/wallet/withdrawals?status=" + tab, { token, cache: "no-store" }).then((r) => { setRows(r.items); setError(""); })
      .catch((e: Error & { status?: number }) => { if (e.status === 403) setHidden(true); else setError(e.message); });
  }, [token, tab]);
  useEffect(load, [load]);
  const decide = async (w: Withdrawal, action: "mark_paid" | "reject") => {
    const v = (text[w.id] ?? "").trim();
    setBusy(true); setError("");
    try { await apiRequest(`/admin/wallet/withdrawals/${w.id}/decide`, { token: token!, method: "POST", body: JSON.stringify(action === "mark_paid" ? { action, bank_reference: v } : { action, note: v }) }); load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  if (hidden) return null;
  return <section className="flex flex-col gap-3"><h2 className="text-base font-black">برداشت از کیف پول</h2>
    {error && <Alert>{error}</Alert>}
    {!rows ? !error && <EmptyState>در حال دریافت…</EmptyState> : !rows.length ? <EmptyState>{tab === "paid" ? "هنوز برداشتی پرداخت نشده است." : "درخواست برداشتی منتظر نیست."}</EmptyState>
      : <div className={T.wrap}><table className={T.table}>
        <thead className={T.thead}><tr><th className={T.th}>درخواست</th><th className={T.th}>مبلغ (ریال)</th><th className={T.th}>حساب مقصد</th><th className={T.th}><span className="sr-only">اقدام</span></th></tr></thead>
        <tbody>{rows.map((w) => <tr key={w.id} className={T.tr}>
          <td className={T.td}><p dir="ltr" className="text-right font-black">{w.reference}</p><p className="text-[11px] text-neutral-500">{toPersianNum(faDate(w.created_at))}</p></td>
          <td className={T.td + " font-black tabular-nums"}>{groupMinor(w.amount_minor) ?? "—"}</td>
          <td className={T.td}>{w.bank_account ? <>{w.bank_account.holder_name} · {w.bank_account.bank_name}<p dir="ltr" className="text-right text-[11px]">{w.bank_account.sheba ?? w.bank_account.sheba_masked}</p></> : "—"}</td>
          <td className={T.td}>{w.status !== "pending_finance" ? <span className="text-xs text-neutral-500">{w.bank_reference ?? w.staff_note}</span> : canDecide
            ? <div className="flex flex-wrap items-center gap-2"><input aria-label={`مرجع بانکی یا علت رد ${w.reference}`} placeholder="مرجع بانکی یا علت رد" maxLength={200} value={text[w.id] ?? ""} onChange={(e) => setText((x) => ({ ...x, [w.id]: e.target.value }))} className="h-11 min-w-0 rounded-xl border border-line px-3 text-sm" />
              <OpsButton primary disabled={busy || (text[w.id] ?? "").trim().length < 3} onClick={() => void decide(w, "mark_paid")}>پرداخت شد</OpsButton>
              <OpsButton disabled={busy || (text[w.id] ?? "").trim().length < 3} onClick={() => void decide(w, "reject")}>رد و برگشت به کیف پول</OpsButton></div>
            : <span className="text-xs text-neutral-500">ثبت پرداخت با مدیر مالی</span>}</td>
        </tr>)}</tbody></table></div>}
  </section>;
}

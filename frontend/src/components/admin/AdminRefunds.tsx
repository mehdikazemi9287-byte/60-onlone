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
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={Wallet} eyebrow="مالی" title="بازپرداخت سفارش‌های لغوشده" desc="این صفحه پولی جابه‌جا نمی‌کند. اول مبلغ را به مشتری برگردانید، بعد مرجع بانکی را این‌جا ثبت کنید." />
    <div className="flex gap-2" role="group" aria-label="وضعیت">{([["pending_finance", "منتظر پرداخت"], ["paid", "پرداخت‌شده"]] as const).map(([k, l]) =>
      <OpsButton key={k} primary={tab === k} onClick={() => { setTab(k); setOpen(null); setNotice(""); }}>{l}</OpsButton>)}</div>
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
  </div>;
}

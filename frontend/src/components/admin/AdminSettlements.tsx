"use client";
// Platform finance: retail marketplace supplier settlement. Batches are built only from REAL unbatched payables
// (created when a fulfillment order is delivered). Completing a batch records the accounting entry with the bank
// reference of a transfer made outside the system; no bank payout is triggered from here (no bank integration).
import { useCallback, useEffect, useState } from "react";
import { apiRequest, newIdempotencyKey } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useCanUseAdmin } from "@/lib/admin-access";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { Banknote, CheckCircle2, Hourglass, Layers, Wallet } from "lucide-react";
import { Alert, Chip, EmptyState, Kpi, OpsButton, OpsHero, OpsSection, Soon, T } from "@/components/stitch/ops/OpsUi";

type Supplier = { id: number; display_name: string; status: string };
type Payable = { id: number; fulfillment_order_id: number; order_id: number | null; gross_minor: number; created_at: string };
type Batch = { id: number; supplier_id: number; status: string; gross_minor: number; commission_minor: number; shipping_charge_minor: number;
  net_minor: number; items_count: number; commission_rate_bps: number; created_at: string; completed_at?: string | null;
  created_by_user_id?: number | null; completed_by_user_id?: number | null };

const BATCH_FA: Record<string, string> = { pending: "در انتظار پرداخت", completed: "پرداخت‌شده", cancelled: "لغوشده" };
const faDigits = (v: string) => v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

export function AdminSettlements() {
  const { token, user, loading } = useAuth();
  const canAdmin = useCanUseAdmin(user?.role);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]), [sid, setSid] = useState<number | null>(null);
  const [payables, setPayables] = useState<Payable[]>([]), [batches, setBatches] = useState<Batch[]>([]);
  const [picked, setPicked] = useState<number[]>([]), [commission, setCommission] = useState("10"), [refs, setRefs] = useState<Record<number, string>>({});
  const [summary, setSummary] = useState<{ unbatched_minor: number; in_batch_minor: number; settled_minor: number } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    apiRequest<{ suppliers?: Supplier[]; items?: Supplier[] }>("/admin/suppliers?limit=200", { token })
      .then((r) => setSuppliers(r.suppliers ?? r.items ?? [])).catch((e) => setMsg({ ok: false, text: e.message }));
  }, [token]);
  const load = useCallback(async () => {
    if (!token || !sid) return;
    const [p, b] = await Promise.all([
      apiRequest<{ payables: Payable[] }>(`/admin/suppliers/${sid}/payables`, { token }),
      apiRequest<{ batches: Batch[] }>(`/admin/settlement-batches?supplier_id=${sid}`, { token }),
    ]);
    setPayables(p.payables); setBatches(b.batches); setPicked([]);
    // Authoritative per-supplier totals (Stitch 67 KPI row); a failure only hides the tiles.
    apiRequest<{ unbatched_minor: number; in_batch_minor: number; settled_minor: number }>(`/admin/suppliers/${sid}/payables/summary`, { token })
      .then(setSummary).catch(() => setSummary(null));
  }, [token, sid]);
  useEffect(() => { setSummary(null); load().catch((e) => setMsg({ ok: false, text: e.message })); }, [load]);

  if (loading) return <div className="h-40 animate-pulse rounded-xl bg-neutral-100" />;
  if (!canAdmin) return <p className="p-8">دسترسی مدیریت لازم است.</p>;

  const create = async () => {
    const pct = Number(faDigits(commission));
    if (!picked.length || !Number.isFinite(pct) || pct < 0 || pct > 100) { setMsg({ ok: false, text: "اقلام و درصد کارمزد معتبر را مشخص کنید" }); return; }
    setBusy(true); setMsg(null);
    try {
      await apiRequest("/admin/settlement-batches", { token: token!, method: "POST", body: JSON.stringify({
        supplier_id: sid, payable_entry_ids: picked, commission_rate_bps: Math.round(pct * 100), idempotency_key: newIdempotencyKey() }) });
      setMsg({ ok: true, text: "دسته تسویه ساخته شد و در انتظار تأیید نفر دوم است." }); await load();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "ساخت دسته ناموفق بود" }); } finally { setBusy(false); }
  };
  const complete = async (b: Batch) => {
    const ref = (refs[b.id] || "").trim();
    if (!ref) { setMsg({ ok: false, text: "شماره پیگیری انتقال بانکی الزامی است" }); return; }
    setBusy(true); setMsg(null);
    try {
      await apiRequest(`/admin/settlement-batches/${b.id}/complete`, { token: token!, method: "POST", body: JSON.stringify({ payment_reference: ref }) });
      setMsg({ ok: true, text: `پرداخت دسته ${toPersianNum(b.id)} ثبت شد.` }); await load();
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : "ثبت پرداخت ناموفق بود" }); } finally { setBusy(false); }
  };

  const supplierName = suppliers.find((x) => x.id === sid)?.display_name;
  const pickedGross = payables.filter((p) => picked.includes(p.id)).reduce((a, p) => a + p.gross_minor, 0);
  // Stitch 67 «تسویهٔ فروشندگان» — same flows (maker/checker, external bank transfer reference) restyled.
  return (
    <div className="flex flex-col gap-5" dir="rtl">
      <OpsHero icon={Banknote} eyebrow="مالی و تسویه" title="تسویه با تأمین‌کنندگان (فروش خرد)"
        desc="دسته‌های تسویه فقط از بدهی‌های واقعی تسویه‌نشده ساخته می‌شوند (پس از تحویل سفارش تأمین). ثبت پرداخت با نفر دوم انجام می‌شود."
        actions={<OpsButton href="/admin">بازگشت به مدیریت</OpsButton>}>
        <label className="mt-4 grid max-w-md gap-1 border-t border-line pt-3 text-sm font-bold text-neutral-800">تأمین‌کننده
          <select aria-label="تأمین‌کننده" value={sid ?? ""} onChange={(e) => setSid(e.target.value ? Number(e.target.value) : null)} className="h-11 rounded-xl border border-line bg-white px-3">
            <option value="">انتخاب کنید</option>
            {suppliers.map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}
          </select></label>
      </OpsHero>
      <p className="rounded-xl bg-honey-tint p-3 text-sm leading-7 text-[#6B4E10]">اتصال بانکی وجود ندارد: انتقال وجه بیرون از سامانه انجام می‌شود و اینجا فقط ثبت حسابداری آن با شماره پیگیری بانک انجام می‌شود.</p>
      {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}
      {sid && <>
        {summary && <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label={`خلاصهٔ تسویهٔ ${supplierName ?? ""}`}>
          <Kpi feature icon={Wallet} label="تسویه‌نشده (آمادهٔ دسته‌بندی)" value={formatPrice(summary.unbatched_minor)} note="ناخالص بدهی‌های تحویل‌شده" />
          <Kpi icon={Hourglass} tone="honey" label="در دستهٔ تسویهٔ باز" value={formatPrice(summary.in_batch_minor)} note="منتظر ثبت پرداخت" />
          <Kpi icon={CheckCircle2} tone="mint" label="تسویه‌شدهٔ ثبت‌شده" value={formatPrice(summary.settled_minor)} note="با شمارهٔ پیگیری بانکی" />
        </section>}
        <OpsSection id="payables" icon={Layers} title={`بدهی‌های تسویه‌نشده (${toPersianNum(payables.length)})`} aria-label="بدهی‌های تسویه‌نشده"
          desc="اقلام موردنظر را انتخاب و درصد کارمزد را مشخص کنید.">
          {!payables.length ? <EmptyState>برای این تأمین‌کننده بدهی تسویه‌نشده‌ای ثبت نشده است (بدهی پس از تحویل سفارش ایجاد می‌شود).</EmptyState> : <>
            <div className={T.wrap}><table className={T.table}><thead className={T.thead}><tr><th className={T.th}>انتخاب</th><th className={T.th}>سفارش تأمین</th><th className={T.th}>مبلغ ناخالص</th><th className={T.th}>تاریخ</th></tr></thead>
              <tbody>{payables.map((p) => <tr key={p.id} className={T.tr}>
                <td className={T.td}><input type="checkbox" aria-label={`انتخاب ${p.id}`} checked={picked.includes(p.id)} onChange={(e) => setPicked((x) => e.target.checked ? [...x, p.id] : x.filter((i) => i !== p.id))} /></td>
                <td className={T.td + " font-bold text-brand-navy"}>{toPersianNum(p.fulfillment_order_id)}</td><td className={T.td + " tabular-nums"}>{formatPrice(p.gross_minor)}</td>
                <td className={T.td + " text-neutral-500"}>{new Date(p.created_at).toLocaleDateString("fa-IR")}</td></tr>)}</tbody></table></div>
            <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl bg-neutral-50 p-3">
              <label className="grid gap-1 text-xs font-bold">کارمزد (درصد)<input inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} className="h-11 w-24 rounded-xl border border-line bg-white px-3" /></label>
              <p className="text-xs text-neutral-600">ناخالص انتخاب‌شده: <b className="tabular-nums text-neutral-900">{formatPrice(pickedGross)}</b></p>
              <OpsButton primary disabled={busy || !picked.length} onClick={create}>ساخت دسته تسویه ({toPersianNum(picked.length)} قلم)</OpsButton>
            </div></>}
        </OpsSection>
        <OpsSection id="batches" icon={Banknote} title="دسته‌های تسویه" aria-label="دسته‌های تسویه">
          {!batches.length ? <EmptyState>دسته‌ای ثبت نشده است.</EmptyState> : (
            <ul className="divide-y divide-line">{batches.map((b) => <li key={b.id} className="grid gap-2 py-3 text-sm md:grid-cols-[1fr_auto] md:items-center">
              <div><b className="text-neutral-900">دسته {toPersianNum(b.id)}</b> <Chip tone={b.status === "completed" ? "mint" : b.status === "cancelled" ? "danger" : "honey"}>{b.status === "pending" && b.created_by_user_id ? "در انتظار تأیید نفر دوم" : (BATCH_FA[b.status] ?? b.status)}</Chip> · {toPersianNum(b.items_count)} قلم
                {b.status === "pending" && b.created_by_user_id === user?.id && <div className="text-xs text-[#8A6516]">این دسته را خودتان ساخته‌اید؛ ثبت پرداخت باید توسط همکار مالی دیگری انجام شود.</div>}
                <div className="mt-1 text-xs text-neutral-600">ناخالص {formatPrice(b.gross_minor)} · کارمزد {formatPrice(b.commission_minor)} · ارسال {formatPrice(b.shipping_charge_minor)} · <b className="text-neutral-900">خالص پرداختی {formatPrice(b.net_minor)}</b></div></div>
              {b.status === "pending" && <div className="flex flex-wrap gap-2">
                <input aria-label={`شماره پیگیری بانکی دسته ${b.id}`} placeholder="شماره پیگیری انتقال بانکی" value={refs[b.id] ?? ""} onChange={(e) => setRefs((r) => ({ ...r, [b.id]: e.target.value }))} className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-white px-3" />
                <OpsButton disabled={busy || (!!b.created_by_user_id && b.created_by_user_id === user?.id)} onClick={() => complete(b)}>ثبت پرداخت</OpsButton>
              </div>}
            </li>)}</ul>)}
        </OpsSection></>}
      <Soon title="صورتحساب الکترونیک مودیان برای هر تسویه" text="ارسال خودکار صورتحساب تسویه به سامانهٔ مودیان از این صفحه هنوز API ندارد؛ وضعیت صورتحساب‌ها در «صورتحساب مودیان» دیده می‌شود." />
    </div>
  );
}

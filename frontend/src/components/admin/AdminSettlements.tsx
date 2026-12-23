"use client";
// Platform finance: retail marketplace supplier settlement. Batches are built only from REAL unbatched payables
// (created when a fulfillment order is delivered). Completing a batch records the accounting entry with the bank
// reference of a transfer made outside the system; no bank payout is triggered from here (no bank integration).
import { useCallback, useEffect, useState } from "react";
import { apiRequest, newIdempotencyKey } from "@/lib/api";
import { useAdminShellAccess } from "@/lib/admin-access";
import { OrgPaymentQueue } from "./OrgPaymentQueue";
import { SettlementRequests } from "./SettlementRequests";
import { useStaffCan } from "@/lib/admin-access";
import { useAuth } from "@/lib/auth-context";
import { useCanUseAdmin } from "@/lib/admin-access";
import { faDate, formatPrice, toPersianNum } from "@/lib/utils";
import { Banknote, Building2, CheckCircle2, CreditCard, Hourglass, Layers, Wallet } from "lucide-react";
import Link from "next/link";
import { Alert, Chip, EmptyState, Kpi, OpsButton, OpsHero, OpsSection, Soon, T } from "@/components/stitch/ops/OpsUi";

type Supplier = { id: number; display_name: string; status: string };
type Payable = { id: number; fulfillment_order_id: number; order_id: number | null; gross_minor: number; created_at: string };
type Profile = { id: number; display_name: string; legal_name?: string | null; national_id?: string | null; status: string;
  bank_name?: string | null; bank_account?: string | null; sheba?: string | null; payout_hold?: number | boolean | null; commission_rate_bps?: number | null };
const SUP_FA: Record<string, string> = { active: "فعال", inactive: "غیرفعال", suspended: "تعلیق‌شده", pending: "در انتظار بررسی" };
type Batch = { id: number; supplier_id: number; status: string; gross_minor: number; commission_minor: number; shipping_charge_minor: number;
  net_minor: number; items_count: number; commission_rate_bps: number; created_at: string; completed_at?: string | null;
  created_by_user_id?: number | null; completed_by_user_id?: number | null };

const BATCH_FA: Record<string, string> = { pending: "در انتظار پرداخت", completed: "پرداخت‌شده", cancelled: "لغوشده" };
const faDigits = (v: string) => v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

export function AdminSettlements() {
  const canPay = useStaffCan("finance");
  const { token, user, loading } = useAuth();
  const canAdmin = useCanUseAdmin(user?.role);
  const isAdmin = !!useAdminShellAccess()?.super_admin;
  const [suppliers, setSuppliers] = useState<Supplier[]>([]), [sid, setSid] = useState<number | null>(null);
  const [payables, setPayables] = useState<Payable[]>([]), [batches, setBatches] = useState<Batch[]>([]);
  const [picked, setPicked] = useState<number[]>([]), [commission, setCommission] = useState("10"), [refs, setRefs] = useState<Record<number, string>>({});
  const [summary, setSummary] = useState<{ unbatched_minor: number; in_batch_minor: number; settled_minor: number } | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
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
    apiRequest<{ supplier: Profile }>(`/admin/suppliers/${sid}`, { token }).then((r) => setProfile(r.supplier)).catch(() => setProfile(null));
    apiRequest<{ unbatched_minor: number; in_batch_minor: number; settled_minor: number }>(`/admin/suppliers/${sid}/payables/summary`, { token })
      .then(setSummary).catch(() => setSummary(null));
  }, [token, sid]);
  useEffect(() => { setSummary(null); setProfile(null); load().catch((e) => setMsg({ ok: false, text: e.message })); }, [load]);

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
        {profile && <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-neutral-600">
          <Chip tone={profile.status === "active" ? "mint" : "honey"}>{SUP_FA[profile.status] ?? "وضعیت نامشخص"}</Chip>
          {profile.legal_name && <span>{profile.legal_name}</span>}
          {profile.national_id && <span>شناسهٔ ملی: <b dir="ltr" className="tabular-nums">{profile.national_id}</b></span>}
          {profile.payout_hold ? <Chip tone="danger">پرداخت متوقف؛ شبای تازه بررسی نشده</Chip> : null}
          {profile.payout_hold && isAdmin && token ? <OpsButton onClick={async () => { if (!window.confirm("نام صاحب این شبا را با صاحب غرفه مطابقت داده‌اید؟")) return; try { await apiRequest(`/admin/shops/${profile.id}/verify-payout`, { token, method: "POST", body: "{}" }); setProfile({ ...profile, payout_hold: false }); setMsg({ ok: true, text: "شبا تأیید شد و پرداخت باز است." }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } }}>تأیید شبا</OpsButton> : null}
        </div>}
      </OpsHero>
      {token && <SettlementRequests token={token} onPick={setSid} />}
      {token && <OrgPaymentQueue token={token} />}
      <p className="rounded-xl bg-honey-tint p-3 text-sm leading-7 text-[#6B4E10]">اتصال بانکی وجود ندارد: انتقال وجه بیرون از سامانه انجام می‌شود و اینجا فقط ثبت حسابداری آن با شماره پیگیری بانک انجام می‌شود.</p>
      {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}
      {!sid && <EmptyState>برای دیدن مانده، بدهی‌های تسویه‌نشده و دسته‌های تسویه، یک تأمین‌کننده را از فهرست بالا انتخاب کنید.</EmptyState>}
      {sid && <>
        {summary && <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label={`خلاصهٔ تسویهٔ ${supplierName ?? ""}`}>
          <Kpi feature icon={Wallet} label="تسویه‌نشده (آمادهٔ دسته‌بندی)" value={formatPrice(summary.unbatched_minor)} note="ناخالص بدهی‌های تحویل‌شده" />
          <Kpi icon={Hourglass} tone="honey" label="در دستهٔ تسویهٔ باز" value={formatPrice(summary.in_batch_minor)} note="منتظر ثبت پرداخت" />
          <Kpi icon={CheckCircle2} tone="mint" label="تسویه‌شدهٔ ثبت‌شده" value={formatPrice(summary.settled_minor)} note="با شمارهٔ پیگیری بانکی" />
        </section>}
        {profile && <OpsSection id="bank" icon={CreditCard} title="مشخصات حساب بانکی و تسویهٔ رسمی" desc="واریزهای دوره‌ای فقط به شمارهٔ شبای ثبت‌شده در پروندهٔ تأمین‌کننده انجام می‌شود."
          action={<OpsButton href={`/admin/suppliers/${profile.id}`}><Building2 size={15} aria-hidden />پروندهٔ تأمین‌کننده</OpsButton>}>
          {profile.sheba ? <dl className="grid gap-3 rounded-xl bg-[#EEF3F9] p-4 sm:grid-cols-3">
            <div><dt className="text-[11px] text-neutral-500">شمارهٔ شبا</dt><dd dir="ltr" className="mt-1 text-right font-black tracking-wider text-brand-navy">{profile.sheba}</dd></div>
            <div><dt className="text-[11px] text-neutral-500">بانک</dt><dd className="mt-1 font-bold text-neutral-900">{profile.bank_name || "ثبت نشده"}</dd></div>
            <div><dt className="text-[11px] text-neutral-500">به نام</dt><dd className="mt-1 font-bold text-neutral-900">{profile.legal_name || profile.display_name}</dd></div>
          </dl> : <EmptyState>شمارهٔ شبا برای این تأمین‌کننده ثبت نشده است؛ پیش از ثبت پرداخت، آن را در <Link className="font-bold text-brand-navy underline" href={`/admin/suppliers/${profile.id}`}>پروندهٔ تأمین‌کننده</Link> کامل کنید.</EmptyState>}
        </OpsSection>}
        <OpsSection id="payables" icon={Layers} title={`بدهی‌های تسویه‌نشده (${toPersianNum(payables.length)})`} aria-label="بدهی‌های تسویه‌نشده"
          desc="اقلام موردنظر را انتخاب و درصد کارمزد را مشخص کنید.">
          {!payables.length ? <EmptyState>برای این تأمین‌کننده بدهی تسویه‌نشده‌ای ثبت نشده است (بدهی پس از تحویل سفارش ایجاد می‌شود).</EmptyState> : <>
            <div className={T.wrap}><table className={T.table}><thead className={T.thead}><tr><th className={T.th}>انتخاب</th><th className={T.th}>سفارش تأمین</th><th className={T.th}>سفارش مشتری</th><th className={T.th}>مبلغ ناخالص</th><th className={T.th}>تاریخ</th></tr></thead>
              <tbody>{payables.map((p) => <tr key={p.id} className={T.tr}>
                <td className={T.td}><input type="checkbox" aria-label={`انتخاب ${p.id}`} checked={picked.includes(p.id)} onChange={(e) => setPicked((x) => e.target.checked ? [...x, p.id] : x.filter((i) => i !== p.id))} /></td>
                <td className={T.td + " font-bold text-brand-navy"}>{toPersianNum(p.fulfillment_order_id)}</td><td className={T.td + " tabular-nums text-neutral-600"}>{p.order_id ? toPersianNum(p.order_id) : "—"}</td><td className={T.td + " tabular-nums"}>{formatPrice(p.gross_minor)}</td>
                <td className={T.td + " text-neutral-500"}>{toPersianNum(faDate(p.created_at))}</td></tr>)}</tbody></table></div>
            <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl bg-neutral-50 p-3">
              <label className="grid gap-1 text-xs font-bold">کارمزد (درصد)<input inputMode="decimal" value={commission} onChange={(e) => setCommission(e.target.value)} className="h-11 w-24 rounded-xl border border-line bg-white px-3" /></label>
              <p className="text-xs text-neutral-600">ناخالص انتخاب‌شده: <b className="tabular-nums text-neutral-900">{formatPrice(pickedGross)}</b></p>
              <OpsButton primary disabled={busy || !picked.length} onClick={create}>ساخت دسته تسویه ({toPersianNum(picked.length)} قلم)</OpsButton>
            </div></>}
        </OpsSection>
        <OpsSection id="batches" icon={Banknote} title="ریز صورت‌های تسویه" desc="کارمزد پلتفرم، هزینهٔ ارسال و خالص پرداختی هر دسته؛ پرداخت با شمارهٔ پیگیری بانکی ثبت می‌شود." aria-label="دسته‌های تسویه">
          {!batches.length ? <EmptyState>دسته‌ای ثبت نشده است.</EmptyState> : (
            <div className={T.wrap}><table className={T.table + " min-w-[900px]"}><thead className={T.thead}><tr>
              <th className={T.th}>دسته</th><th className={T.th}>تاریخ</th><th className={T.th}>اقلام</th><th className={T.th}>مبلغ ناخالص</th><th className={T.th}>کارمزد پلتفرم</th>
              <th className={T.th}>هزینهٔ ارسال</th><th className={T.th}>خالص پرداختی</th><th className={T.th}>وضعیت</th><th className={T.th}>ثبت پرداخت</th></tr></thead>
              <tbody>{batches.map((b) => <tr key={b.id} className={T.tr}>
                <td className={T.td + " font-black text-brand-navy"}>{toPersianNum(b.id)}</td>
                <td className={T.td + " text-neutral-500"}>{toPersianNum(faDate(b.created_at))}</td>
                <td className={T.td + " tabular-nums"}>{toPersianNum(b.items_count)}</td>
                <td className={T.td + " tabular-nums"}>{formatPrice(b.gross_minor)}</td>
                <td className={T.td + " tabular-nums"}>{formatPrice(b.commission_minor)}<span className="block text-[10px] text-neutral-500">{toPersianNum((b.commission_rate_bps / 100).toString())}٪</span></td>
                <td className={T.td + " tabular-nums"}>{formatPrice(b.shipping_charge_minor)}</td>
                <td className={T.td + " font-black tabular-nums text-mm-blue"}>{formatPrice(b.net_minor)}</td>
                <td className={T.td}><Chip tone={b.status === "completed" ? "mint" : b.status === "cancelled" ? "danger" : "honey"}>{b.status === "pending" && b.created_by_user_id ? "در انتظار تأیید نفر دوم" : (BATCH_FA[b.status] ?? "وضعیت نامشخص")}</Chip>
                  {b.status === "pending" && b.created_by_user_id === user?.id && <p className="mt-1 max-w-[220px] text-[10px] leading-5 text-[#8A6516]">این دسته را خودتان ساخته‌اید؛ ثبت پرداخت با همکار مالی دیگر است.</p>}</td>
                <td className={T.td}>{b.status === "pending" && !canPay ? <span className="text-xs text-neutral-500">ثبت پرداخت با مدیر مالی</span> : b.status === "pending" ? <div className="flex min-w-[260px] gap-2">
                  <input aria-label={`شماره پیگیری بانکی دسته ${b.id}`} placeholder="شماره پیگیری انتقال بانکی" value={refs[b.id] ?? ""} onChange={(e) => setRefs((r) => ({ ...r, [b.id]: e.target.value }))} className="h-10 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-xs" />
                  <OpsButton disabled={busy || (!!b.created_by_user_id && b.created_by_user_id === user?.id)} onClick={() => complete(b)}>ثبت</OpsButton>
                </div> : <span className="text-xs text-neutral-500">{b.completed_at ? toPersianNum(faDate(b.completed_at)) : "—"}</span>}</td>
              </tr>)}</tbody></table></div>)}
        </OpsSection></>}
      <Soon title="صورتحساب الکترونیک مودیان برای هر تسویه" text="ارسال خودکار صورتحساب تسویه به سامانهٔ مودیان از این صفحه هنوز API ندارد؛ وضعیت صورتحساب‌ها در «صورتحساب مودیان» دیده می‌شود." />
    </div>
  );
}

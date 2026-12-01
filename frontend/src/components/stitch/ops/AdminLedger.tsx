"use client";
// /admin/reports — Stitch 68 «پیشخوان خزانه‌داری و دفتر کل», bound ONLY to the real report the backend has:
//   GET /api/v1/admin/reports/overview → personal_orders_by_status, organization_requests_by_status,
//   document_totals_by_currency (total_minor is an integer STRING; money_definition = stored order document
//   totals, NOT collected revenue). Wave 3: the double-entry ledger part (trial balance, journal, chart of
//   accounts, VAT 2010 / refundable 2060, supplier payables) lives in LedgerBooks → /api/v1/admin/ledger/*
//   (read-only, super-admin + «مالی»). Bank reconciliation, Vandapay installments and Moadian aggregates
//   have no data source → «به‌زودی» with no numbers.
import { useCallback, useEffect, useState } from "react";
import { BarChart3, Building2, FilePenLine, Landmark, Receipt, RefreshCw, Scale, ShoppingBag, Wallet } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest } from "@/lib/api";
import { toPersianNum } from "@/lib/utils";
import { statusInfo } from "@/components/stitch/account/orderStatus";
import LedgerBooks from "./LedgerBooks";
import { Alert, Chip, EmptyState, Kpi, OpsButton, OpsHero, OpsSection, Soon, T, groupMinor } from "./OpsUi";

type Count = { status: string; count: number };
type Total = { currency: string; count: number; total_minor: string | null };
type Overview = { personal_orders_by_status?: Count[]; organization_requests_by_status?: Count[];
  document_totals_by_currency?: Total[]; as_of?: string; money_definition?: string };

const sum = (rows: Count[] | undefined) => (rows ?? []).reduce((a, r) => a + (Number.isFinite(r.count) ? r.count : 0), 0);
const unit = (c: string) => (c === "IRR" ? "ریال" : c);

function StatusBars({ rows, label }: { rows: Count[]; label: (s: string) => string }) {
  const total = sum(rows);
  if (!rows.length) return <EmptyState>داده‌ای در این محدوده ثبت نشده است.</EmptyState>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => {
        const pct = total ? Math.round((r.count / total) * 100) : 0;
        return (
          <li key={r.status}>
            <div className="mb-1 flex items-center justify-between gap-2 text-sm">
              <span className="font-bold text-neutral-800">{label(r.status)}</span>
              <span className="tabular-nums text-neutral-600">{toPersianNum(r.count)} <span className="text-[11px] text-neutral-400">({toPersianNum(pct)}٪)</span></span>
            </div>
            <div className="h-2 rounded-full bg-neutral-100" aria-hidden="true"><div className="h-2 rounded-full bg-mm-blue" style={{ width: `${pct}%` }} /></div>
          </li>
        );
      })}
    </ul>
  );
}

export default function AdminLedger() {
  const { token } = useAuth();
  const [data, setData] = useState<Overview | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setError("");
    try { setData(await apiRequest<Overview>("/admin/reports/overview", { token })); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }, [token]);
  useEffect(() => { setData(null); void load(); }, [load]);

  const personal = data?.personal_orders_by_status ?? [];
  const orgs = data?.organization_requests_by_status ?? [];
  const totals = data?.document_totals_by_currency ?? [];
  const irr = totals.find((t) => t.currency === "IRR");
  const asOf = data?.as_of ? new Date(data.as_of).toLocaleString("fa-IR") : null;

  return (
    <div className="flex flex-col gap-5" dir="rtl">
      <OpsHero icon={Landmark} eyebrow="گزارش‌های مدیریتی" title="پیشخوان خزانه‌داری و گزارش‌های مالی"
        desc={<>نمای کلی سفارش‌ها و درخواست‌های سازمانی، و دفتر کل دوطرفهٔ پلتفرم (تراز آزمایشی، دفتر روزنامه، مالیات پرداختنی و بدهی‌ها). در نمای کلی، مبلغ <b>جمع مبلغ ثبت‌شدهٔ اسناد سفارش</b> است، نه درآمد وصول‌شده؛ ارقام دفتر کل از آرتیکل‌های قطعی محاسبه می‌شوند.</>}
        actions={<OpsButton primary disabled={busy || !token} onClick={load}><RefreshCw size={16} aria-hidden="true" />به‌روزرسانی</OpsButton>}>
        {asOf && <p className="mt-3 border-t border-line pt-3 text-xs text-neutral-500">آخرین دریافت: {asOf}</p>}
      </OpsHero>
      {error && <Alert>{error}</Alert>}
      {!data && busy && <EmptyState>در حال دریافت اطلاعات…</EmptyState>}
      {data && <>
        <section className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4" aria-label="شاخص‌ها">
          <Kpi feature icon={Wallet} label="جمع مبلغ اسناد سفارش شخصی (ریال)" value={groupMinor(irr?.total_minor)} unit="ریال"
            note={irr ? `${toPersianNum(irr.count)} سند · مبلغ سند، نه وجه وصول‌شده` : "سند ریالی ثبت نشده است."} />
          <Kpi icon={ShoppingBag} label="سفارش‌های شخصی" value={toPersianNum(sum(personal))} note="همهٔ وضعیت‌ها" href="/admin/orders" />
          <Kpi icon={Building2} label="درخواست‌های سازمانی واقعی" value={toPersianNum(sum(orgs))} note="فقط سازمان‌های با منشأ واقعی" href="/admin/cases" />
          <Kpi icon={Receipt} tone="honey" label="ارزهای ثبت‌شده در اسناد" value={toPersianNum(totals.length)} note="هر ارز جداگانه گزارش می‌شود" />
        </section>
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <OpsSection id="personal-status" icon={BarChart3} title="سفارش شخصی بر اساس وضعیت">
            <StatusBars rows={personal} label={(s) => statusInfo(s).label} />
          </OpsSection>
          <OpsSection id="org-status" icon={Building2} title="درخواست سازمانی واقعی بر اساس وضعیت">
            <StatusBars rows={orgs} label={(s) => s} />
          </OpsSection>
        </div>
        <OpsSection id="doc-totals" icon={Scale} title="مجموع مبلغ اسناد سفارش به تفکیک ارز"
          desc="ارقام زیر جمع مبلغ ثبت‌شدهٔ اسناد هستند؛ درآمد وصول‌شده یا ماندهٔ تسویه نیستند. ارزها با هم جمع نمی‌شوند.">
          {totals.length ? <div className={T.wrap}><table className={T.table}>
            <thead className={T.thead}><tr><th className={T.th}>ارز</th><th className={T.th}>تعداد سند</th><th className={T.th}>جمع مبلغ سند (واحد خرد)</th></tr></thead>
            <tbody>{totals.map((t) => <tr key={t.currency} className={T.tr}>
              <td className={T.td}><Chip>{t.currency}</Chip></td>
              <td className={T.td + " tabular-nums"}>{toPersianNum(t.count)}</td>
              <td className={T.td + " font-black tabular-nums text-neutral-900"}>{groupMinor(t.total_minor) ?? "—"} <span className="text-xs font-normal text-neutral-500">{unit(t.currency)}</span></td>
            </tr>)}</tbody></table></div> : <EmptyState>داده‌ای در این محدوده ثبت نشده است.</EmptyState>}
        </OpsSection>
      </>}
      <LedgerBooks />
      <div className="grid gap-3 md:grid-cols-2">
        <Soon icon={RefreshCw} title="موتور تطبیق خودکار بانکی (شاپرک/پایا)" text="اتصال بانکی و صورت‌حساب بانک به سامانه وصل نیست؛ پرداخت تسویه‌ها بیرون از سامانه انجام و در «مالی و تسویه» با شمارهٔ پیگیری ثبت می‌شود." />
        <Soon icon={Receipt} title="تجمیع فصلی مالیات و ارسال کارپوشهٔ مودیان" text="ماندهٔ حساب مالیات پرداختنی (۲۰۱۰) بالا نمایش داده شده است؛ گزارش فصلی اظهارنامه و ارسال تجمیعی به سامانهٔ مودیان هنوز API ندارد. صورتحساب‌ها از بخش «صورتحساب مودیان» قابل پیگیری است." />
        <Soon icon={Wallet} title="اقساط وندایپی و مطالبات معوق" text="داده‌ای از سرویس اقساط به این پیشخوان متصل نشده است." />
        <Soon icon={FilePenLine} title="صدور سند دستی اصلاحی" text="دفتر کل فقط‌افزودنی است و این صفحه عمداً فقط‌خواندنی است؛ ثبت سند اصلاحی نیازمند روال تأیید دونفره است که هنوز طراحی و پیاده نشده است." />
      </div>
    </div>
  );
}

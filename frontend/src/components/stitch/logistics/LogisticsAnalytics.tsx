"use client";
// /admin/logistics — Stitch 36 «تحلیل عملکرد لجستیک و نرخ مغایرت ناوگان» (+ 38: row → discrepancy cases).
// Bound ONLY to GET /admin/logistics/analytics (backend/app/services/logistics_docs_service.analytics): counts and rates
// over logistics_shipments, applied tracking events and discrepancy reports (migration 0091). A rate with no data is
// null and shown as «—». Design blocks without data: driver/vehicle table (no driver or vehicle fields; shown per
// carrier instead), customer satisfaction (CSAT), AI recommendations, damage compensation paid → «به‌زودی».
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, BarChart3, Clock3, Download, FileWarning, Gauge, PackageCheck, RefreshCw, ShieldCheck, Sparkles, Truck, Users } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { errText, SHIP_STATUS_FA } from "@/lib/commerce";
import { cn } from "@/lib/utils";
import { jalaliToIso } from "@/lib/jalali";
import { Alert, Chip, EmptyState, Kpi, OpsButton, OpsHero, OpsSection, Soon, T } from "@/components/stitch/ops/OpsUi";
import { fa, toman } from "./A4";
import { REASON_FA } from "./Discrepancy";

type Stats = { shipments: number; delivered: number; delivered_on_time: number; on_time_rate_pct: number | null; otif_rate_pct: number | null;
  shipped_on_time_rate_pct: number | null; late_open: number; failed: number; returned: number; failure_rate_pct: number | null;
  shipments_with_discrepancy: number; discrepancy_rate_pct: number | null; avg_transit_days: number | null };
type Analytics = { totals: Stats; by_status: Record<string, number>; by_carrier: (Stats & { provider_code: string; name_fa: string })[];
  weekly: { week: string; shipments: number; delivered: number; delivered_on_time: number; on_time_rate_pct: number | null; discrepancy_rate_pct: number | null; late_open: number }[];
  discrepancies: { open_reports: number; resolved_reports: number; by_reason: Record<string, { lines: number; units: number }>; loss_value_minor: number };
  carriers: { provider_code: string; name_fa: string }[] };

const pct = (v: number | null | undefined) => (v === null || v === undefined ? null : fa(v.toFixed(1).replace(/\.0$/, "")) + "٪");
const REASON_COLOR: Record<string, string> = { shortage: "#0a2735", damaged: "#1F4FA8", wrong_item: "#E07A1F", overage: "#8A949A" };

function Donut({ parts }: { parts: { key: string; value: number }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (!total) return null;
  let acc = 0;
  const stops = parts.map((p) => { const from = (acc / total) * 360; acc += p.value; return `${REASON_COLOR[p.key]} ${from}deg ${(acc / total) * 360}deg`; });
  return (
    <div className="relative mx-auto h-40 w-40 shrink-0 rounded-full" style={{ background: `conic-gradient(${stops.join(",")})` }} role="img" aria-label="سهم علت‌های مغایرت">
      <div className="absolute inset-5 flex flex-col items-center justify-center rounded-full bg-white">
        <b className="text-2xl font-black">{fa(total)}</b><span className="text-[11px] text-neutral-500">ردیف مغایرت</span></div>
    </div>
  );
}

export default function LogisticsAnalytics() {
  const { token } = useAuth();
  const [data, setData] = useState<Analytics | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(""), [to, setTo] = useState(""), [provider, setProvider] = useState("");
  const [range, setRange] = useState<{ from?: string; to?: string }>({});
  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true); setErr(null);
    const p = new URLSearchParams();
    if (range.from) p.set("from", range.from); if (range.to) p.set("to", range.to); if (provider) p.set("provider", provider);
    try { setData(await apiRequest<Analytics>(`/admin/logistics/analytics${p.toString() ? "?" + p : ""}`, { token })); }
    catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }, [token, range, provider]);
  useEffect(() => { load(); }, [load]);

  const applyRange = (e: React.FormEvent) => {
    e.preventDefault();
    const f = from.trim() ? jalaliToIso(from.trim()) : undefined, t = to.trim() ? jalaliToIso(to.trim()) : undefined;
    if ((from.trim() && !f) || (to.trim() && !t)) { setErr("تاریخ را به شکل ۱۴۰۵/۰۹/۰۱ وارد کنید."); return; }
    setRange({ from: f ?? undefined, to: t ?? undefined });
  };
  const exportCsv = () => {
    if (!data) return;
    const head = ["carrier", "shipments", "delivered", "on_time_rate_pct", "otif_rate_pct", "failure_rate_pct", "discrepancy_rate_pct", "avg_transit_days", "late_open"];
    const rows = data.by_carrier.map((c) => [c.name_fa, c.shipments, c.delivered, c.on_time_rate_pct ?? "", c.otif_rate_pct ?? "", c.failure_rate_pct ?? "", c.discrepancy_rate_pct ?? "", c.avg_transit_days ?? "", c.late_open]);
    const csv = "﻿" + [head, ...rows].map((r) => r.map((v) => `"${(typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? "'" + v : String(v)).replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `logistics-carriers-${range.from ?? "all"}-${range.to ?? "now"}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };

  const t = data?.totals;
  const reasons = data ? Object.entries(data.discrepancies.by_reason).map(([key, v]) => ({ key, value: v.lines })) : [];
  const maxWeek = Math.max(1, ...(data?.weekly ?? []).map((w) => w.shipments));
  return (
    <div className="space-y-6" dir="rtl">
      <OpsHero icon={BarChart3} eyebrow="لجستیک و ارسال" title="تحلیل عملکرد لجستیک و نرخ مغایرت ناوگان"
        desc="شاخص‌ها فقط از مرسوله‌های ثبت‌شده، رویدادهای رهگیری شرکت حمل و صورت‌جلسه‌های مغایرت محاسبه می‌شوند. بازه بر اساس تاریخ صدور مرسوله است."
        actions={<><OpsButton href="/admin/logistics/fleet"><Truck className="h-4 w-4" aria-hidden />ناوگان و رانندگان</OpsButton><OpsButton href="/admin/logistics/shipments"><Truck className="h-4 w-4" aria-hidden />مرسوله‌ها</OpsButton>
          <OpsButton href="/admin/logistics/discrepancies"><FileWarning className="h-4 w-4" aria-hidden />مغایرت‌ها</OpsButton>
          <OpsButton onClick={exportCsv} disabled={!data?.by_carrier.length}><Download className="h-4 w-4" aria-hidden />خروجی CSV</OpsButton></>}>
        <form onSubmit={applyRange} className="mt-4 flex flex-wrap items-end gap-2 border-t border-line pt-4">
          <label className="grid gap-1 text-xs font-bold text-neutral-700">از تاریخ<input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="۱۴۰۵/۰۹/۰۱" className="form-input w-36" dir="ltr" /></label>
          <label className="grid gap-1 text-xs font-bold text-neutral-700">تا تاریخ<input value={to} onChange={(e) => setTo(e.target.value)} placeholder="۱۴۰۵/۰۹/۳۰" className="form-input w-36" dir="ltr" /></label>
          <label className="grid gap-1 text-xs font-bold text-neutral-700">شرکت حمل<select value={provider} onChange={(e) => setProvider(e.target.value)} className="form-input">
            <option value="">همهٔ حامل‌ها</option>{(data?.carriers ?? []).map((c) => <option key={c.provider_code} value={c.provider_code}>{c.name_fa}</option>)}</select></label>
          <OpsButton type="submit">اعمال</OpsButton>
          <OpsButton onClick={load} disabled={busy}><RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} aria-hidden />بازخوانی</OpsButton>
        </form>
      </OpsHero>
      {err && <Alert>{err}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi feature icon={ShieldCheck} label="تحویل سالم و به‌موقع (OTIF)" value={pct(t?.otif_rate_pct)} busy={!data && !err}
          note={t ? `${fa(t.delivered)} مرسولهٔ تحویل‌شده؛ به‌موقع و بدون صورت‌جلسهٔ مغایرت` : undefined} />
        <Kpi icon={AlertTriangle} tone="danger" label="نرخ مغایرت بارنامه" value={pct(t?.discrepancy_rate_pct)} busy={!data && !err}
          note={t ? `${fa(t.shipments_with_discrepancy)} از ${fa(t.shipments)} مرسوله` : undefined} href="/admin/logistics/discrepancies" />
        <Kpi icon={Clock3} label="میانگین زمان صدور تا تحویل" value={t?.avg_transit_days != null ? fa(t.avg_transit_days) : null} unit="روز" busy={!data && !err}
          note={t ? `تحویل به‌موقع: ${pct(t.on_time_rate_pct) ?? "—"} | ارسال به‌موقع از انبار: ${pct(t.shipped_on_time_rate_pct) ?? "—"}` : undefined} />
        <Kpi icon={Gauge} tone="honey" label="ارزش کسری و آسیب ثبت‌شده" value={data ? toman(data.discrepancies.loss_value_minor) : null} unit="تومان" busy={!data && !err}
          note="به بهای فروش اقلام؛ خسارت پرداخت‌شده/بیمه ثبت نمی‌شود" />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <OpsSection icon={FileWarning} title="توزیع علت‌های مغایرت و آسیب" desc={data ? `${fa(data.discrepancies.open_reports)} پروندهٔ باز | ${fa(data.discrepancies.resolved_reports)} بسته‌شده` : undefined}>
          {!data ? <EmptyState>در حال بارگذاری…</EmptyState> : reasons.every((r) => !r.value) ? <EmptyState>در این بازه مغایرتی ثبت نشده است.</EmptyState> : (
            <div className="flex flex-col items-center gap-5 sm:flex-row">
              <Donut parts={reasons} />
              <ul className="w-full space-y-2">{reasons.map((r) => (
                <li key={r.key} className="flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2 text-sm">
                  <span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: REASON_COLOR[r.key] }} aria-hidden />{REASON_FA[r.key]}</span>
                  <b>{fa(r.value)} ردیف | {fa(data.discrepancies.by_reason[r.key].units)} عدد</b></li>))}</ul>
            </div>)}
        </OpsSection>
        <OpsSection icon={BarChart3} title="روند هفتگی مرسوله‌ها و تحویل به‌موقع" desc="هر ستون: تعداد مرسولهٔ صادرشده در هفته؛ بخش تیره: تحویل به‌موقع">
          {!data ? <EmptyState>در حال بارگذاری…</EmptyState> : data.weekly.length === 0 ? <EmptyState>در این بازه مرسوله‌ای صادر نشده است.</EmptyState> : (
            <div className="flex h-52 items-end gap-3 overflow-x-auto border-b border-line pb-2">{data.weekly.slice(-8).map((w) => (
              <div key={w.week} className="flex min-w-[56px] flex-1 flex-col items-center gap-1 text-[11px]">
                <span className="font-bold">{pct(w.on_time_rate_pct) ?? "—"}</span>
                <div className="relative w-full rounded-t-lg bg-[#C9DDF0]" style={{ height: `${(w.shipments / maxWeek) * 140}px` }} title={`${w.shipments} مرسوله`}>
                  <div className="absolute inset-x-0 bottom-0 rounded-t-lg bg-mm-navy" style={{ height: `${w.shipments ? (w.delivered_on_time / w.shipments) * 100 : 0}%` }} />
                </div>
                <span className="text-neutral-500">هفتهٔ {fa(Number(w.week.split("-W")[1]))} سال {fa(w.week.split("-W")[0])}</span>
                <span>{fa(w.shipments)} مرسوله</span>
              </div>))}</div>)}
        </OpsSection>
      </div>

      <OpsSection icon={Sparkles} title="هشدارها و پیشنهادهای هوشمند لجستیک" desc="پیشنهادهای خودکار بهینه‌سازی باربری و انبارداری">
        <Soon icon={Sparkles} title="موتور پیشنهاد هنوز راه‌اندازی نشده" text="پیشنهادهای خودکار بهینه‌سازی باربری هنوز موتور و داده ندارد؛ هیچ توصیهٔ نمونه‌ای نمایش داده نمی‌شود." />
      </OpsSection>

      <OpsSection icon={Truck} title="جدول کارایی تفکیکی ناوگان و شرکت‌های حمل" desc="برای ناوگان اختصاصی، راننده و خودرو هنوز فیلدی در سامانه ثبت نمی‌شود؛ کارایی به تفکیک شرکت حمل نمایش داده می‌شود.">
        {!data ? <EmptyState>در حال بارگذاری…</EmptyState> : data.by_carrier.length === 0 ? <EmptyState>در این بازه مرسوله‌ای ثبت نشده است.</EmptyState> : (
          <div className={T.wrap}><table className={cn(T.table, "min-w-[760px]")}>
            <thead className={T.thead}><tr>{["شرکت حمل", "کل مرسوله‌ها", "تحویل‌شده", "تحویل به‌موقع", "OTIF", "نرخ مغایرت", "ناموفق/مرجوع", "میانگین روز تحویل", "باز و دیرکرد"].map((h) =>
              <th key={h} scope="col" className={T.th}>{h}</th>)}</tr></thead>
            <tbody>{data.by_carrier.map((c) => (
              <tr key={c.provider_code} className={T.tr}>
                <td className={cn(T.td, "font-bold")}>{c.name_fa}</td><td className={T.td}>{fa(c.shipments)}</td><td className={T.td}>{fa(c.delivered)}</td>
                <td className={T.td}>{pct(c.on_time_rate_pct) ?? "—"}</td><td className={T.td}>{pct(c.otif_rate_pct) ?? "—"}</td>
                <td className={T.td}>{c.discrepancy_rate_pct ? <Chip tone={c.discrepancy_rate_pct > 2 ? "danger" : "mint"}>{pct(c.discrepancy_rate_pct)}</Chip> : pct(c.discrepancy_rate_pct) ?? "—"}</td>
                <td className={T.td}>{pct(c.failure_rate_pct) ?? "—"}</td><td className={T.td}>{c.avg_transit_days != null ? fa(c.avg_transit_days) : "—"}</td>
                <td className={T.td}>{c.late_open ? <Chip tone="danger">{fa(c.late_open)}</Chip> : "—"}</td>
              </tr>))}</tbody></table></div>)}
      </OpsSection>

      <OpsSection icon={PackageCheck} title="وضعیت مرسوله‌ها">
        {!data ? <EmptyState>در حال بارگذاری…</EmptyState> : (
          <div className="flex flex-wrap gap-2">{Object.entries(data.by_status).map(([k, v]) =>
            <Link key={k} href="/admin/logistics/shipments" className="rounded-xl border border-line px-3 py-2 text-sm"><span className="text-neutral-500">{SHIP_STATUS_FA[k] ?? k}: </span><b>{fa(v)}</b></Link>)}
            {data.totals.late_open > 0 && <Chip tone="danger">{fa(data.totals.late_open)} مرسولهٔ باز از مهلت تحویل گذشته</Chip>}</div>)}
      </OpsSection>

      <div className="grid gap-4 md:grid-cols-2">
        <Soon icon={Users} title="راننده و خودروی ناوگان اختصاصی" text="جدول راننده/پلاک/نوع خودرو API و داده ندارد؛ پس از ثبت ناوگان در سامانه اضافه می‌شود." />
        <Soon icon={ShieldCheck} title="شاخص رضایت گیرنده (CSAT)" text="نظرسنجی پس از تحویل هنوز ثبت نمی‌شود." />
      </div>
    </div>
  );
}

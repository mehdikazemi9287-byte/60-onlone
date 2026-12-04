"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, RefreshCw, Clock3, ShieldCheck, LayoutDashboard, Inbox, Building2, FileText, ImageOff, Truck, Wallet, ListChecks, Plug, BarChart3, Store } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { faDate, toPersianNum } from "@/lib/utils";
import { ORDER_STATUS_FA } from "@/lib/commerce";
import {
  attentionLabels, filterAttention, formatSnapshotTime, metricValue,
  operationsState, parseDashboard, queueFilters,
  type Dashboard, type QueueFilter,
} from "./dashboard-state";
import { Alert, Chip, EmptyState, Kpi, OpsButton, OpsHero, OpsSection, Soon, T, groupMinor } from "@/components/stitch/ops/OpsUi";

type RecentOrder = { id: number; order_number: string; full_name?: string | null; placed_at?: string | null; status: string; total_minor: string | number; currency?: string };
/** Stitch 86 main table «مدیریت سفارش‌ها» — latest real personal orders from /admin/orders (hidden when the role cannot read it). */
function RecentOrders({ token }: { token: string }) {
  const [rows, setRows] = useState<RecentOrder[] | null>(null);
  const [total, setTotal] = useState<number | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "hidden" | "error">("loading");
  useEffect(() => {
    const c = new AbortController();
    apiRequest<{ items: RecentOrder[]; total?: number }>("/admin/orders?page=1&page_size=6", { token, signal: c.signal, cache: "no-store" })
      .then((r) => { setRows(r.items.slice(0, 6)); setTotal(typeof r.total === "number" ? r.total : null); setState("ready"); })
      .catch((e: { status?: number }) => { if (!c.signal.aborted) setState(e?.status === 403 || e?.status === 404 ? "hidden" : "error"); });
    return () => c.abort();
  }, [token]);
  if (state === "hidden") return null;
  return <OpsSection id="recent-orders" icon={FileText} title="مدیریت سفارش‌های اخیر" desc="آخرین سفارش‌های ثبت‌شده در سامانه؛ برای جزئیات سند، پرداخت و ارسال وارد هر سفارش شوید."
    action={<OpsButton href="/admin/orders">همهٔ سفارش‌ها<ArrowLeft size={15} aria-hidden="true" /></OpsButton>}>
    {state === "loading" ? <EmptyState>در حال دریافت سفارش‌ها…</EmptyState>
      : state === "error" ? <EmptyState>فهرست سفارش‌ها دریافت نشد.</EmptyState>
      : !rows?.length ? <EmptyState>هنوز سفارشی ثبت نشده است.</EmptyState>
      : <div className={T.wrap}><table className={T.table}>
        <thead className={T.thead}><tr><th className={T.th}>شناسه و تاریخ</th><th className={T.th}>خریدار</th><th className={T.th}>مبلغ کل (ریال)</th><th className={T.th}>وضعیت</th><th className={T.th}><span className="sr-only">اقدام</span></th></tr></thead>
        <tbody>{rows.map((o) => <tr key={o.id} className={T.tr}>
          <td className={T.td}><p dir="ltr" className="text-right font-black text-mm-blue">{o.order_number}</p><p className="text-[11px] text-neutral-500">{toPersianNum(faDate(o.placed_at))}</p></td>
          <td className={T.td + " font-bold text-neutral-900"}>{o.full_name || "—"}</td>
          <td className={T.td + " font-black tabular-nums text-neutral-900"}>{groupMinor(o.total_minor) ?? "—"}</td>
          <td className={T.td}><Chip tone={o.status === "cancelled" ? "danger" : o.status === "delivered" ? "mint" : o.status === "pending" ? "honey" : "navy"}>{ORDER_STATUS_FA[o.status] ?? "وضعیت نامشخص"}</Chip></td>
          <td className={T.td}><Link href={`/admin/orders/${o.id}`} className="inline-flex items-center gap-1 text-xs font-bold text-brand-navy">جزئیات سند<ArrowLeft size={14} aria-hidden="true" /></Link></td>
        </tr>)}</tbody></table></div>}
    {state === "ready" && total !== null && rows && rows.length > 0 && <p className="mt-3 text-[11px] text-neutral-500">نمایش {toPersianNum(rows.length)} از {toPersianNum(total)} سفارش</p>}
  </OpsSection>;
}

const cards = [
  ["personal_today", "استعلام شخصی امروز", "/admin/inquiries", "در بازهٔ روزِ منطقه زمانی انتخاب‌شده"],
  ["org_waiting", "درخواست سازمانی منتظر بررسی", "/admin/cases", "ارسال‌شده یا در حال بررسی"],
  ["quotes_submitted", "Quote ارسال‌شده", "/admin/cases", "پیشنهاد تأمین‌کننده در وضعیت ارسال‌شده"],
  ["missing_images", "کالای بدون تصویر", "/admin/catalog-review", "کالای مرجع واقعی و فعال، بدون URL تصویر"],
  ["suppliers_inactive", "تأمین‌کننده غیرفعال", "/admin/suppliers", "حساب واقعی با وضعیت غیر فعال"],
  ["settlements_pending", "تسویه منتظر ثبت پرداخت", "/admin/settlements", "صورت تسویهٔ واقعی در انتظار پرداخت"],
] as const;
const entryLinks = [
  ["/admin/catalog/new", "ایجاد مستقیم کالا"],
  ["/admin/catalog#catalog-import", "ورود گروهی CSV"],
  ["/admin/media", "کتابخانه رسانه"],
] as const;
const shortcuts = [
  ["/admin/inquiries", "استعلام مشتریان"],
  ["/admin/catalog-review", "کیفیت و انتشار کاتالوگ"],
  ["/operations/requests", "میز کار عملیات"],
] as const;
type RequestState = {
  key: string;
  status: "loading" | "ready" | "error";
  data: Dashboard | null;
  message: string;
};

export default function AdminDashboard() {
  const { token } = useAuth();
  const [zone, setZone] = useState("Asia/Tehran");
  const [retry, setRetry] = useState(0);
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [request, setRequest] = useState<RequestState | null>(null);
  // Scope displayed results to the current session, timezone and refresh, even
  // during the render before effect cleanup. This key is never persisted/logged.
  const requestKey = `${token ?? ""}\u0000${zone}\u0000${retry}`;
  const current = request?.key === requestKey ? request : null;
  const data = token && current?.status === "ready" ? current.data : null;
  const busy = Boolean(token) && (!current || current.status === "loading");
  const error = !token
    ? "برای دریافت اطلاعات، دوباره وارد حساب مدیریت شوید."
    : current?.status === "error" ? current.message : "";

  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    setRequest({ key: requestKey, status: "loading", data: null, message: "" });
    apiRequest<unknown>("/admin/dashboard?timezone=" + encodeURIComponent(zone), {
      token, signal: controller.signal, cache: "no-store",
    }).then((response) => {
      if (controller.signal.aborted) return;
      const snapshot = parseDashboard(response);
      setRequest({ key: requestKey, status: "ready", data: snapshot, message: "" });
    }).catch((cause: unknown) => {
      if (controller.signal.aborted) return;
      setRequest({ key: requestKey, status: "error", data: null,
        message: cause instanceof Error ? cause.message : "ارتباط با سرور برقرار نشد." });
    });
    return () => controller.abort();
  }, [token, zone, requestKey]);

  const attention = data ? filterAttention(data.attention, filter) : [];
  const opsState = operationsState(data?.operations ?? null, busy);
  const asOf = data ? formatSnapshotTime(data.as_of, data.timezone) : null;
  const refresh = () => setRetry((value) => value + 1);

  const tiles: { icon: typeof Inbox; tone: "navy" | "honey" | "mint" | "danger" }[] = [
    { icon: Inbox, tone: "navy" }, { icon: Building2, tone: "navy" }, { icon: FileText, tone: "honey" },
    { icon: ImageOff, tone: "danger" }, { icon: Truck, tone: "honey" }, { icon: Wallet, tone: "mint" },
  ];

  // Stitch 86 «مرکز فرماندهی» — same data/permissions as before; only the presentation changed.
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={LayoutDashboard} eyebrow="پیشخوان عملیات" title="مرکز فرماندهی شصت‌آنلاین"
      desc="استعلام‌ها، تأمین، کیفیت کاتالوگ و کارهای مالی را از همین‌جا پیگیری کنید. همهٔ ارقام از سرور و در محدودهٔ دسترسی شما خوانده می‌شود."
      actions={<>
        {entryLinks.map(([href, label]) => <OpsButton key={href} href={href}>{label}<ArrowLeft size={15} aria-hidden="true" /></OpsButton>)}
        <OpsButton primary disabled={busy || !token} onClick={refresh}><RefreshCw size={16} aria-hidden="true" />به‌روزرسانی</OpsButton>
      </>}>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-line pt-3 text-xs text-neutral-500">
        <span className="inline-flex items-center gap-1.5"><Clock3 size={14} aria-hidden="true" />آخرین دریافت: {asOf ?? "—"}</span>
        <span>حوزه: دسترسی‌های شما</span>
        <label className="inline-flex items-center gap-2">منطقه زمانی <select dir="ltr" className="rounded-lg border border-line bg-white px-2 py-1" value={zone} onChange={(event) => setZone(event.target.value)}>
          <option value="Asia/Tehran">Asia/Tehran</option><option value="UTC">UTC</option>
        </select></label>
      </div>
    </OpsHero>
    {data?.environment === "test" && <p className="rounded-xl bg-honey-tint p-3 text-sm leading-7 text-[#6B4E10]" role="status">
      محیط آزمایشی · حساب‌ها و اسناد این پیش‌نمایش آزمایشی‌اند و اثر مالی واقعی ندارند.
    </p>}
    {error ? <Alert>
      <b>اطلاعات پیشخوان دریافت نشد</b><p>{error}</p>
      <div className="mt-2">{token ? <OpsButton onClick={refresh}>تلاش دوباره</OpsButton>
        : <OpsButton href="/login?next=%2Fadmin">ورود مجدد</OpsButton>}</div>
    </Alert> : <>
      <section className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-3" aria-label="شاخص‌های عملیاتی" aria-busy={busy}>
        {cards.map(([key, title, href, note], i) => {
          const value = metricValue(data?.metrics[key]);
          return <Kpi key={key} icon={tiles[i].icon} tone={tiles[i].tone} label={title} href={href} busy={busy} feature={i === 0}
            value={value === null ? null : toPersianNum(value)}
            note={busy ? "در حال دریافت…" : value === null ? "اطلاعات این شاخص در دسترس نیست." : note} />;
        })}
      </section>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(280px,1fr)]">
        <OpsSection id="attention" icon={ListChecks} title="صف رسیدگی" desc="نمونهٔ موارد باز هر حوزه" aria-busy={busy}>
          <div className="mb-3 hidden flex-wrap gap-2 md:flex" role="group" aria-label="فیلتر نوع کار">
            {queueFilters.map(({ value, label }) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}
              className={filter === value ? "rounded-full bg-mm-navy px-3 py-1.5 text-xs font-bold text-white" : "rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-neutral-600"}>{label}</button>)}
          </div>
          <label className="mb-3 flex items-center gap-2 text-xs font-bold md:hidden">نوع مورد
            <select className="h-10 flex-1 rounded-xl border border-line bg-white px-2" value={filter} onChange={(event) => setFilter(event.target.value as QueueFilter)}>
              {queueFilters.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          {busy ? <EmptyState><b>در حال دریافت کارهای باز…</b><br />اطلاعات پس از دریافت از سرور نمایش داده می‌شود.</EmptyState>
            : attention.length ? <div className={T.wrap}><table className={T.table}>
              <thead className={T.thead}><tr><th className={T.th}>حوزه</th><th className={T.th}>شناسه</th><th className={T.th}>عنوان</th><th className={T.th}><span className="sr-only">اقدام</span></th></tr></thead>
              <tbody>{attention.map((item) => <tr key={`${item.kind}:${item.id}`} className={T.tr}>
                <td className={T.td}><Chip>{attentionLabels[item.kind]}</Chip></td>
                <td className={T.td + " tabular-nums text-neutral-500"}>{toPersianNum(item.id)}</td>
                <td className={T.td + " font-bold text-neutral-900"}>{item.title}</td>
                <td className={T.td}><Link href={item.href} className="inline-flex items-center gap-1 text-xs font-bold text-brand-navy">رسیدگی<ArrowLeft size={14} aria-hidden="true" /></Link></td>
              </tr>)}</tbody></table></div>
            : <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-neutral-500" role="status">
              <ShieldCheck size={30} aria-hidden="true" /><h3 className="font-black text-neutral-800">موردی در این نمونهٔ صف دیده نشد</h3>
              <p>برای بررسی همهٔ سوابق، بخش مربوط را از منو باز کنید.</p>
            </div>}
          {data?.attention_is_sample && <p className="mt-3 text-[11px] leading-6 text-neutral-500">این صف نمونه است؛ فیلترها فقط روی همین موارد دریافت‌شده اعمال می‌شوند.</p>}
        </OpsSection>
        <div className="flex flex-col gap-5">
          <OpsSection id="operations" icon={Building2} title="عملیات سازمانی من" aria-busy={busy}>
            {opsState === "pending" ? <p role="status" className="text-xs text-neutral-500">در حال دریافت محدودهٔ مجاز شما…</p>
              : opsState === "ready" && data ? <ul className="divide-y divide-line">{data.operations.items.map((item) =>
                <li key={`${item.organization_id}:${item.id}`}><Link className="flex items-center justify-between gap-3 py-3 text-sm font-bold text-neutral-900" href={`/operations/cases/${item.organization_id}/${item.id}`}>
                  {item.title}<ArrowLeft size={16} aria-hidden="true" />
                </Link></li>)}</ul>
              : <p className="text-xs leading-6 text-neutral-500" role="status">{opsState === "forbidden"
                ? "برای نمایش صف، مجوز عملیات مستقل هر سازمان لازم است."
                : opsState === "empty" ? "در محدودهٔ مجاز شما پرونده‌ای در صف نیست."
                : "وضعیت عملیات هنوز دریافت نشده است."}</p>}
            {data?.operations.has_more && <p className="mt-2 text-xs text-neutral-500">موارد بیشتری در میز کار عملیات وجود دارد.</p>}
            <Link className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs font-bold text-brand-navy" href="/operations/requests">میز کار عملیات<ArrowLeft size={15} aria-hidden="true" /></Link>
          </OpsSection>
          <OpsSection id="integration" icon={Plug} title="اتصال‌های مالی">
            <div className="flex items-center justify-between text-sm"><b className="text-neutral-900">سپیدار</b>
              <Chip tone={busy ? "navy" : "danger"}>{busy ? "در حال دریافت…"
                : data?.integrations.sepidar === "not_connected" ? "وصل نیست" : "نیازمند بررسی"}</Chip></div>
            <p className="mt-2 text-xs leading-6 text-neutral-500">{busy ? "وضعیت اتصال از سرور دریافت می‌شود."
              : data?.integrations.sepidar === "not_connected"
                ? "ثبت و ارسال خودکار اسناد سپیدار فعال نشده است."
                : "وضعیت عملیاتی اتصال هنوز تأیید نشده است."}</p>
            <Link className="mt-3 flex items-center justify-between border-t border-line pt-3 text-xs font-bold text-brand-navy" href="/admin/access">بررسی سیاست‌ها و دسترسی‌ها<ArrowLeft size={15} aria-hidden="true" /></Link>
          </OpsSection>
        </div>
      </div>
      {token && <RecentOrders token={token} />}
      <div className="grid gap-3 md:grid-cols-2">
        <Soon icon={BarChart3} title="تفکیک فروش بر اساس هاب استانی و نمودار ساعتی" text="سرور هنوز گزارش فروش به تفکیک استان/ساعت ارائه نمی‌کند؛ تا آماده شدن آن، عددی نمایش داده نمی‌شود. گزارش وضعیت سفارش‌ها در «گزارش‌ها» موجود است." />
        <Soon icon={Store} title="غرفه‌داران و تأمین‌کنندگان برتر" text="رتبه‌بندی بر اساس فروش و رضایت خریدار هنوز API ندارد. فهرست تأمین‌کنندگان از منوی «تأمین‌کنندگان» در دسترس است." />
      </div>
    </>}
    <OpsSection id="shortcuts" title="دسترسی سریع">
      <div className="flex flex-wrap gap-2">{shortcuts.map(([href, label]) => <OpsButton key={href} href={href}>
        {label}<ArrowLeft size={15} aria-hidden="true" />
      </OpsButton>)}</div>
    </OpsSection>
  </div>;
}

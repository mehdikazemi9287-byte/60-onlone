"use client";

// Stitch 26 «پنل سازمانی (دسکتاپ)» — the top of /org in the design's order:
// welcome card → 4 KPI cards → «آخرین سفارش‌ها و درخواست‌ها» table with status tabs → supply contracts + support.
// Every value comes from real endpoints, already role-gated on the server:
//   GET /organizations/:id                → legal name, national id, status (any member)
//   GET /orgs/:id/orders                  → organization orders + line summary (readers: admin/finance/procurement)
//   GET /orgs/:id/credit-contract         → credit KPI (finance roles only; server enforces too)
//   GET /me/recurring (+ pause/resume)    → the caller's own recurring supply lists for this organization
// No API (hidden or «به‌زودی», see docs/design/stitch/fidelity-2026-12-04/org/matrix.csv): «صرفه‌جویی امسال»,
// «رتبهٔ طلایی», tax statement download, dedicated account manager name/phone, per-order delivery address.

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BadgeCheck, CalendarClock, FileSpreadsheet, Gift, PackagePlus, ChevronLeft, ClipboardList, FileText, Headphones, Landmark, MessageSquareText,
  PackageSearch, PlusCircle, Repeat, Search, TrendingUp, Truck, Wallet,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { FINANCE_ROLES, FREQ_FA, ORDER_STATUS_FA, type CreditContract, type RecurringList } from "@/lib/commerce";
import { formatPrice, toPersianNum } from "@/lib/utils";

type OrgInfo = { id: number; display_name: string; legal_name: string | null; national_id: string | null; status: string };
type OrderRow = {
  id: number; order_number: string; status: string; placed_at: string; total_minor: number; credit_minor: number; cash_minor: number;
  po_reference: string | null; payment_method: string | null; cash_status: string | null;
  line_count?: number; item_quantity?: number; first_item_title?: string | null;
};
type Props = { orgId: string; role: string; orgName: string };

const ROLE_FA: Record<string, string> = { organization_admin: "مدیر سازمان", organization_finance: "مالی سازمان", procurement_agent: "کارپرداز", employee: "کارمند" };
const PAY_FA: Record<string, string> = { credit: "اعتبار سازمانی", prepayment: "پیش‌پرداخت", mixed: "اعتبار + نقدی", cash: "نقدی", cheque: "چک", invoice: "فاکتور" };
const ACTIVE = ["paid", "processing", "fulfilling", "shipped"];
const TABS = [
  { key: "all", label: "همه", test: () => true },
  { key: "active", label: "جاری", test: (r: OrderRow) => ACTIVE.includes(r.status) },
  { key: "delivered", label: "تحویل شده", test: (r: OrderRow) => r.status === "delivered" },
  { key: "finance", label: "در انتظار تأیید مالی", test: (r: OrderRow) => r.status === "pending" || r.cash_status === "pending" },
] as const;

const card = "rounded-2xl border border-warm-beige bg-white";
const faDate = (iso: string) => { const d = new Date(iso.replace(" ", "T") + (iso.endsWith("Z") ? "" : "Z")); return isNaN(+d) ? iso : d.toLocaleDateString("fa-IR"); };
const pill = (tone: "navy" | "blue" | "gray" | "honey") => ({
  navy: "bg-mm-deep text-white", blue: "bg-warm-sage text-petrol", gray: "bg-warm-sand text-mm-muted", honey: "bg-honey-tint text-[#8A6414]",
})[tone];
const statusTone = (s: string) => (s === "delivered" ? "gray" : s === "shipped" ? "navy" : s === "cancelled" || s === "refunded" ? "gray" : s === "pending" ? "honey" : "blue");

function useLoad<T>(path: string | null, token: string | null, retry = 0): [T | null | undefined, string] {
  const [data, setData] = useState<T | null | undefined>(undefined);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!path || !token) { setData(null); return; }
    const ac = new AbortController();
    setData(undefined); setError("");
    apiRequest<T>(path, { token, signal: ac.signal })
      .then((r) => { if (!ac.signal.aborted) setData(r); })
      .catch((e) => { if (!ac.signal.aborted) { setData(null); setError(e?.message ?? "خطا"); } });
    return () => ac.abort();
  }, [path, token, retry]);
  return [data, error];
}

export function OrgOverview({ orgId, role, orgName }: Props) {
  const { token, user } = useAuth();
  const finance = FINANCE_ROLES.includes(role);
  const [orgR] = useLoad<{ organization: OrgInfo }>(`/organizations/${orgId}`, token);
  const [ordersR, ordersErr] = useLoad<{ items: OrderRow[] }>(`/orgs/${orgId}/orders`, token);
  const [creditR, creditErr] = useLoad<{ contract: CreditContract | null }>(finance ? `/orgs/${orgId}/credit-contract` : null, token);
  const [recRetry, setRecRetry] = useState(0);
  const [recR] = useLoad<{ items: RecurringList[] }>("/me/recurring", token, recRetry);
  const org = orgR?.organization;
  const orders = ordersR?.items;
  const contracts = useMemo(() => (recR?.items ?? []).filter((l) => String(l.organization_id) === orgId && l.status !== "cancelled"), [recR, orgId]);
  const activeContracts = contracts.filter((l) => l.status === "active");

  return (
    <div className="space-y-6" dir="rtl">
      {/* Welcome card */}
      <section className={`${card} flex flex-wrap items-center justify-between gap-4 p-6`}>
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-bold text-petrol">
            <BadgeCheck size={16} aria-hidden />
            {org ? (org.status === "active" ? "سازمان حقوقی فعال" : "سازمان در انتظار تأیید") : "پنل سازمانی"}
            <span className="font-normal text-mm-muted">· {ROLE_FA[role] ?? role}</span>
          </p>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
            <h1 className="text-lg font-extrabold text-mm-text">{user ? `خوش‌آمدید، ${user.full_name}` : "خوش‌آمدید"}</h1>
            <p className="text-sm font-medium text-mm-muted">
              {org?.legal_name ?? orgName}{org?.national_id ? ` (شناسهٔ ملی: ${toPersianNum(org.national_id)})` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {finance && (
            <Link href="/organization/statement" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-warm-sand px-5 text-sm font-bold text-mm-text hover:bg-warm-beige">
              <FileText size={16} aria-hidden /> صورت‌حساب ماهانهٔ سازمان
            </Link>
          )}
          <Link href="/organization/compose" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-cta px-5 text-sm font-bold text-white hover:bg-cta-hover">
            <PlusCircle size={16} aria-hidden /> ثبت سفارش شرکتی جدید
          </Link>
        </div>
      </section>

      {/* KPI cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="شاخص‌های سازمان">
        {finance ? <CreditCard c={creditR} err={creditErr} /> : (
          <Kpi icon={Wallet} title="اعتبار سازمانی فعال" value="ویژهٔ مدیر و مالی" sub="سقف و مانده فقط برای نقش مالی نمایش داده می‌شود" />
        )}
        <Kpi icon={PackageSearch} title="سفارش‌های در حال پردازش"
          value={orders === undefined ? "…" : orders ? `${toPersianNum(orders.filter((r) => ACTIVE.includes(r.status)).length)} سفارش فعال` : "دسترسی ندارید"}
          sub={orders ? <span className="flex flex-wrap gap-3">
            <span><i className="me-1 inline-block size-1.5 rounded-full bg-petrol align-middle" />{toPersianNum(orders.filter((r) => ["paid", "processing", "fulfilling"].includes(r.status)).length)} در حال آماده‌سازی</span>
            <span><i className="me-1 inline-block size-1.5 rounded-full bg-brand-coral align-middle" />{toPersianNum(orders.filter((r) => r.status === "shipped").length)} در مسیر تحویل</span>
          </span> : ordersErr || "سفارش‌های ثبت‌شدهٔ سازمان"} />
        <Kpi icon={TrendingUp} title="صرفه‌جویی تدارکات امسال" value={<span className="rounded-full bg-honey-tint px-2 py-0.5 text-xs font-bold text-[#8A6414]">به‌زودی</span>}
          sub="محاسبهٔ صرفه‌جویی هنوز در سامانه ثبت نمی‌شود" />
        <Kpi icon={Repeat} title="قراردادهای دوره‌ای فعال"
          value={recR === undefined ? "…" : `${toPersianNum(activeContracts.length)} پیمان تأمین`}
          sub={activeContracts.length ? activeContracts.slice(0, 2).map((l) => l.title).join("، ") : "فهرست‌های دوره‌ای شما برای این سازمان"} />
      </section>

      <QuickActions orgId={orgId} finance={finance} />

      <LatestOrders orders={orders} error={ordersErr} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <SupplyContractsCard lists={recR === undefined ? undefined : contracts} token={token} onChanged={() => setRecRetry((x) => x + 1)} />
        <SupportCard />
      </div>
    </div>
  );
}

/** Stitch 160/161 quick actions — every tile opens an existing page; benefits only for finance roles (orgRouteAllowed). */
function QuickActions({ orgId, finance }: { orgId: string; finance: boolean }) {
  const items: [typeof Wallet, string, string, string, string][] = [
    [FileSpreadsheet, "ثبت سفارش عمده با فایل", "فهرست اکسل یا CSV؛ قیمت هر ردیف همان لحظه", "/organization/bulk-upload", "bg-warm-peach text-cta"],
    [PackagePlus, "سفارش عمده و مراسم", "فرم دستی با جستجوی کالا، به نام سازمان", `/bulk?buyer=organization&org=${encodeURIComponent(orgId)}#bulk-form`, "bg-sun-soft text-[#8A6414]"],
    [ClipboardList, "درخواست خرید و پیش‌فاکتور", "استعلام از تأمین‌کننده و پیگیری پیشنهادها", "/organization/requests", "bg-warm-sage text-petrol"],
    finance
      ? [Gift, "تخصیص اعتبار پرسنل", "اعتبار خرید و مزایای کارکنان", "/organization/benefits", "bg-warm-rose text-mm-navy"]
      : [Truck, "تحویل و مرجوعی", "مقصدهای تحویل و وضعیت رسیدگی", "/organization/delivery", "bg-warm-rose text-mm-navy"],
  ];
  return (
    <section aria-labelledby="org-quick" className="space-y-3">
      <h2 id="org-quick" className="text-base font-extrabold text-mm-text">کارهای پرتکرار</h2>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {items.map(([Icon, t, d, href, tone]) => (
          <Link key={href} href={href} className={`${card} group flex items-start gap-3 p-4 transition hover:border-cta/40`}>
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${tone}`}><Icon size={20} aria-hidden /></span>
            <span className="min-w-0"><b className="block text-sm font-extrabold text-mm-text group-hover:text-cta">{t}</b><span className="mt-1 block text-xs leading-6 text-mm-muted">{d}</span></span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Kpi({ icon: Icon, title, value, sub }: { icon: typeof Wallet; title: string; value: React.ReactNode; sub: React.ReactNode }) {
  return (
    <div className={`${card} flex flex-col gap-3 p-5`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-mm-muted">{title}</p>
          <p className="mt-1 text-base font-extrabold text-mm-text">{value}</p>
        </div>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warm-sand text-mm-deep"><Icon size={20} aria-hidden /></span>
      </div>
      <div className="mt-auto text-xs leading-6 text-mm-muted">{sub}</div>
    </div>
  );
}

function CreditCard({ c, err }: { c: { contract: CreditContract | null } | null | undefined; err: string }) {
  const k = c?.contract;
  const limit = k ? (k.effective_limit_minor ?? k.limit_minor) : 0;
  const pct = k && limit > 0 ? Math.min(100, Math.round((k.outstanding_minor * 100) / limit)) : 0;
  return (
    <Link href="/organization/credit" className={`${card} flex flex-col gap-3 p-5 hover:border-cta/40`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-mm-muted">اعتبار سازمانی فعال</p>
          <p className="mt-1 text-base font-extrabold text-mm-text">{err ? "در دسترس نیست" : c === undefined ? "…" : k ? formatPrice(k.headroom_minor) : "قرارداد اعتباری ندارد"}</p>
        </div>
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-warm-sand text-mm-deep"><Landmark size={20} aria-hidden /></span>
      </div>
      {k && limit > 0 && (
        <div role="meter" aria-label="درصد مصرف اعتبار" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 overflow-hidden rounded-full bg-warm-sand">
          <i className={`block h-full rounded-full ${pct >= 80 || k.status === "frozen" ? "bg-brand-coral" : "bg-mm-deep"}`} style={{ width: `${Math.max(pct, 2)}%` }} />
        </div>
      )}
      <p className="mt-auto flex justify-between text-xs text-mm-muted">
        <span>{k ? `سقف مصوب: ${formatPrice(limit)}` : "سقف و مانده از قرارداد واقعی"}</span>
        {k && <span className="font-bold text-petrol">{k.status === "frozen" ? "مسدود" : "فعال"}</span>}
      </p>
    </Link>
  );
}

function LatestOrders({ orders, error }: { orders: OrderRow[] | null | undefined; error: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("all");
  const [q, setQ] = useState("");
  const rows = useMemo(() => {
    const t = TABS.find((x) => x.key === tab)!;
    return (orders ?? []).filter((r) => t.test(r) && (!q || [r.order_number, r.first_item_title, r.po_reference].join(" ").includes(q.trim())));
  }, [orders, tab, q]);
  const shown = rows.slice(0, 6);
  return (
    <section className={`${card} overflow-hidden`} aria-labelledby="org-latest-orders">
      <div className="flex flex-wrap items-start justify-between gap-4 p-6">
        <div>
          <h2 id="org-latest-orders" className="flex flex-wrap items-center gap-3 text-base font-extrabold text-mm-text">
            آخرین سفارش‌ها و درخواست‌های تدارکات سازمان
            {orders && <span className="rounded-full bg-warm-sand px-3 py-1 text-xs font-bold text-mm-muted">{toPersianNum(orders.length)} سفارش اخیر</span>}
          </h2>
          <p className="mt-1 text-sm text-mm-muted">فهرست فاکتورها و وضعیت سفارش‌های ثبت‌شدهٔ سازمان</p>
        </div>
        <div className="flex flex-col gap-2">
          <div role="tablist" aria-label="فیلتر وضعیت سفارش" className="flex flex-wrap gap-1 rounded-xl bg-warm-sand p-1">
            {TABS.map((t) => {
              const n = (orders ?? []).filter(t.test).length;
              return (
                <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
                  className={`min-h-9 rounded-lg px-3 text-sm font-bold transition ${tab === t.key ? "bg-white text-mm-text shadow-sm" : "text-mm-muted hover:text-mm-text"}`}>
                  {t.label}{t.key !== "all" && n > 0 ? ` (${toPersianNum(n)})` : ""}
                </button>
              );
            })}
          </div>
          <label className="flex items-center gap-2 rounded-xl bg-warm-sand px-3">
            <Search size={16} className="text-mm-muted" aria-hidden />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="فیلتر کد سفارش یا کالا…" aria-label="فیلتر کد سفارش یا کالا"
              className="min-h-10 w-full bg-transparent text-sm outline-none" />
          </label>
        </div>
      </div>
      {error ? <p role="alert" className="px-6 pb-6 text-sm text-mm-muted">{error}</p> : orders === undefined ? <p role="status" className="px-6 pb-6 text-sm text-mm-muted">در حال دریافت سفارش‌ها…</p> : !shown.length ? (
        <div className="border-t border-warm-beige px-6 py-10 text-center text-sm text-mm-muted">
          <ClipboardList className="mx-auto mb-2" aria-hidden />
          {orders && orders.length ? "سفارشی با این فیلتر پیدا نشد." : "هنوز سفارش سازمانی ثبت نشده است؛ درخواست خرید پس از تأیید به سفارش تبدیل می‌شود."}
        </div>
      ) : (
        <>
        <ul className="divide-y divide-warm-beige border-t border-warm-beige md:hidden">
          {shown.map((r) => (
            <li key={r.id} className="space-y-1 px-5 py-4 text-sm">
              <div className="flex items-center justify-between gap-2"><b dir="ltr">{r.order_number}</b><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${pill(statusTone(r.status))}`}>{ORDER_STATUS_FA[r.status] ?? r.status}</span></div>
              <p className="text-mm-text">{r.first_item_title ?? "—"}{(r.line_count ?? 0) > 1 ? ` و ${toPersianNum((r.line_count ?? 1) - 1)} قلم دیگر` : ""}</p>
              <p className="flex flex-wrap justify-between gap-2 text-xs text-mm-muted"><span>{faDate(r.placed_at)} · {PAY_FA[r.payment_method ?? ""] ?? r.payment_method ?? "—"}</span><b className="text-mm-text">{formatPrice(r.total_minor)}</b></p>
            </li>))}
        </ul>
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-warm-cream text-right text-mm-text">
              <tr>{["شمارهٔ سفارش", "تاریخ ثبت", "عنوان اقلام و شرح خرید", "تعداد اقلام", "مبلغ فاکتور", "شیوهٔ تسویه", "وضعیت فرایند", "عملیات"].map((h) => <th key={h} className="px-5 py-4 font-bold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {shown.map((r, i) => (
                <tr key={r.id} className={i % 2 ? "bg-warm-cream/60" : ""}>
                  <td className="px-5 py-4 font-bold" dir="ltr">{r.order_number}</td>
                  <td className="px-5 py-4 text-mm-muted">{faDate(r.placed_at)}</td>
                  <td className="px-5 py-4">
                    <span className="font-medium text-mm-text">{r.first_item_title ?? "—"}{(r.line_count ?? 0) > 1 ? ` و ${toPersianNum((r.line_count ?? 1) - 1)} قلم دیگر` : ""}</span>
                    {r.po_reference && <span className="block text-xs text-mm-muted">مرجع خرید: <span dir="ltr">{r.po_reference}</span></span>}
                  </td>
                  <td className="px-5 py-4 font-bold">{r.item_quantity != null ? `${toPersianNum(r.item_quantity)} قلم` : "—"}</td>
                  <td className="px-5 py-4 font-bold">{formatPrice(r.total_minor)}</td>
                  <td className="px-5 py-4"><span className={`rounded-full px-3 py-1 text-xs font-bold ${pill(r.payment_method === "credit" ? "blue" : "gray")}`}>{PAY_FA[r.payment_method ?? ""] ?? r.payment_method ?? "—"}</span></td>
                  <td className="px-5 py-4"><span className={`rounded-full px-3 py-1 text-xs font-bold ${pill(statusTone(r.status))}`}>{ORDER_STATUS_FA[r.status] ?? r.status}</span></td>
                  <td className="px-5 py-4">
                    <Link href="/organization/b2b-orders" className="inline-flex size-9 items-center justify-center rounded-lg bg-warm-sand text-mm-deep hover:bg-warm-beige" aria-label={`فاکتور سفارش ${r.order_number}`} title="فاکتور و جزئیات">
                      <FileText size={16} aria-hidden />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      {orders && orders.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-warm-cream px-6 py-3 text-sm text-mm-muted">
          <span>نمایش {toPersianNum(shown.length)} سفارش از کل {toPersianNum(orders.length)} سفارش ثبت‌شدهٔ سازمان</span>
          <Link href="/organization/b2b-orders" className="rounded-lg bg-white px-4 py-2 font-bold text-mm-text shadow-sm hover:bg-warm-sand">مشاهدهٔ تمام تاریخچهٔ سفارش‌ها</Link>
        </div>
      )}
    </section>
  );
}

function SupplyContractsCard({ lists, token, onChanged }: { lists: RecurringList[] | undefined; token: string | null; onChanged: () => void }) {
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const toggle = useCallback(async (l: RecurringList) => {
    if (!token) return;
    setBusy(l.id); setErr("");
    try { await apiRequest(`/me/recurring/${l.id}/${l.status === "active" ? "pause" : "resume"}`, { method: "POST", token }); onChanged(); }
    catch (e) { setErr((e as Error).message); }
    finally { setBusy(null); }
  }, [token, onChanged]);
  return (
    <section className={`${card} p-6`} aria-labelledby="org-supply">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="org-supply" className="flex items-center gap-2 text-base font-extrabold text-mm-text"><Truck size={18} aria-hidden /> قراردادهای تأمین دوره‌ای و شارژ خودکار</h2>
          <p className="mt-1 text-sm text-mm-muted">سفارش‌گذاری خودکار اقلام مصرفی بدون نیاز به تأیید مجدد هر بار</p>
        </div>
        <Link href="/organization/supply-contracts" className="text-sm font-bold text-petrol">مدیریت قراردادها</Link>
      </div>
      {err && <p role="alert" className="mb-2 text-sm text-red-700">{err}</p>}
      {lists === undefined ? <p role="status" className="text-sm text-mm-muted">در حال دریافت…</p> : !lists.length ? (
        <div className="rounded-xl bg-warm-cream p-5 text-sm text-mm-muted">هنوز قرارداد تأمین دوره‌ای برای این سازمان نساخته‌اید. <Link href="/organization/supply-contracts" className="font-bold text-petrol">ساخت قرارداد</Link></div>
      ) : (
        <ul className="space-y-3">
          {lists.slice(0, 4).map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 rounded-xl bg-warm-cream p-4">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-mm-deep text-white"><Repeat size={18} aria-hidden /></span>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 font-bold text-mm-text">{l.title}<span className="rounded-md bg-petrol/10 px-2 py-0.5 text-xs text-petrol">{FREQ_FA[l.frequency] ?? l.frequency}</span></p>
                  <p className="text-xs text-mm-muted"><CalendarClock size={12} className="me-1 inline" aria-hidden />تحویل بعدی: {faDate(l.next_run_on)} · {toPersianNum(l.items.length)} قلم</p>
                </div>
              </div>
              <button type="button" role="switch" aria-checked={l.status === "active"} disabled={busy === l.id} onClick={() => toggle(l)}
                aria-label={`${l.status === "active" ? "توقف" : "ادامهٔ"} ${l.title}`}
                className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${l.status === "active" ? "bg-mm-deep" : "bg-neutral-300"}`}>
                <i className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${l.status === "active" ? "left-0.5" : "left-[22px]"}`} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SupportCard() {
  return (
    <section className={`${card} flex flex-col p-6`} aria-labelledby="org-support">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 id="org-support" className="flex items-center gap-2 text-base font-extrabold text-petrol"><Headphones size={18} aria-hidden /> پشتیبانی سازمانی</h2>
        <span className="rounded-full bg-honey-tint px-2 py-0.5 text-[11px] font-bold text-[#8A6414]">کارشناس اختصاصی به‌زودی</span>
      </div>
      <p className="rounded-xl bg-warm-cream p-4 text-sm leading-7 text-mm-muted">
        برای افزایش سقف اعتبار، استعلام اقلام خاص یا پیگیری سفارش‌های سازمان، تیکت پشتیبانی ثبت کنید؛ پاسخ در همین حساب و در مرکز اعلان‌ها می‌آید.
      </p>
      <div className="mt-auto flex flex-wrap gap-2 pt-5">
        <Link href="/support" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-mm-deep px-4 text-sm font-bold text-white hover:bg-mm-navy"><MessageSquareText size={16} aria-hidden /> ارسال تیکت تدارکات</Link>
        <Link href="/contact" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-warm-sand px-4 text-sm font-bold text-mm-text hover:bg-warm-beige">راه‌های تماس <ChevronLeft size={16} aria-hidden /></Link>
      </div>
    </section>
  );
}

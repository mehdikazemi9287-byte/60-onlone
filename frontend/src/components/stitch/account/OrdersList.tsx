"use client";
// /orders — Stitch 90 (desktop) + 91 (mobile). Data: GET /orders (paged, 50 max per page),
// and for the newest in-progress order GET /orders/:n + GET /me/orders/:id/tracking.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, PackageCheck, PackageX, Search, Truck, LogOut } from "lucide-react";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { orders as ordersApi, ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { FulfillmentOrder, Order } from "@/lib/types";
import { ItemThumb, OrderTimeline, PanelCard, StatusChip } from "./OrderBits";
import { ACTIVE_STATUSES, buildTimeline, faDateTime, matchesTab, type OrderTab, type Shipment } from "./orderStatus";

export type ListOrder = Order & { item_count?: number };
const PAGE_SIZE = 50;

const TABS: { key: OrderTab; label: string }[] = [
  { key: "all", label: "همه" },
  { key: "active", label: "جاری" },
  { key: "delivered", label: "تحویل‌شده" },
  { key: "stopped", label: "لغو / بازپرداخت" },
];

/** Order list per shopping mode (live panels release 2026-11-28): personal → /orders, staff → /benefits/orders,
 *  org → /business/orders (also /organization/store-orders). The list is filtered server-side by shopping_mode. */
export type OrdersMode = "personal" | "staff" | "org";
export const ordersBase = (mode: OrdersMode) => mode === "staff" ? "/benefits/orders" : mode === "org" ? "/business/orders" : "/orders";

export default function OrdersList({ mode = "personal" }: { mode?: OrdersMode }) {
  const { user } = useAuth();
  return <OrdersBody key={`${user?.id ?? "guest"}:${mode}`} mode={mode} />;
}

function OrdersBody({ mode }: { mode: OrdersMode }) {
  const base = ordersBase(mode);
  const { token, loading: authLoading, logout } = useAuth();
  const [orders, setOrders] = useState<ListOrder[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [tab, setTab] = useState<OrderTab>("all");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let live = true;
    setOrders(null); setError(null); setPage(1);
    if (!authLoading && token)
      ordersApi.list(token, 1, PAGE_SIZE, mode)
        .then((res) => { if (live) { setOrders(res.items as ListOrder[]); setTotal(res.total); } })
        .catch((e) => { if (live) setError(e instanceof ApiError ? e.message : "خطا در دریافت سفارش‌ها"); });
    return () => { live = false; };
  }, [token, authLoading, retry, mode]);

  const loadMore = async () => {
    if (!token) return;
    setLoadingMore(true);
    try {
      const res = await ordersApi.list(token, page + 1, PAGE_SIZE, mode);
      setOrders((prev) => [...(prev ?? []), ...(res.items as ListOrder[])]);
      setTotal(res.total); setPage((p) => p + 1);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "خطا در دریافت سفارش‌ها");
    } finally { setLoadingMore(false); }
  };

  const complete = orders !== null && orders.length >= total;
  const counts = useMemo(() => {
    const c: Record<OrderTab, number> = { all: 0, active: 0, delivered: 0, stopped: 0 };
    for (const o of orders ?? []) for (const t of TABS) if (matchesTab(o.status, t.key)) c[t.key] += 1;
    return c;
  }, [orders]);
  const live = orders?.find((o) => ACTIVE_STATUSES.includes(o.status) && o.status !== "pending") ?? null;
  const q = query.trim().replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).toLowerCase();
  const visible = (orders ?? []).filter((o) => matchesTab(o.status, tab) && (!q || o.order_number.toLowerCase().includes(q)));

  if (!authLoading && !token) {
    return (
      <div className="internal-page container-page py-24 text-center" dir="rtl">
        <h1 className="mb-2 text-lg font-black text-mm-text">برای مشاهده سفارش‌ها وارد شوید</h1>
        <Link href={`/login?next=${base}`} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-mm-deep px-6 text-sm font-bold text-white">
          ورود به حساب کاربری
        </Link>
      </div>
    );
  }

  return (
    <div className="internal-page container-page py-6 md:py-8" dir="rtl">
      <nav aria-label="مسیر صفحه" className="mb-3 flex items-center gap-1.5 text-xs text-mm-muted">
        <Link href="/" className="hover:text-mm-blue">خانه</Link>
        <ChevronLeft className="h-3 w-3" aria-hidden="true" />
        <Link href="/account" className="hover:text-mm-blue">حساب من</Link>
        <ChevronLeft className="h-3 w-3" aria-hidden="true" />
        <span className="font-bold text-mm-navy">سفارش‌های من</span>
      </nav>

      {/* Title + summary stats (Stitch 90 header) */}
      <header className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-xl font-black text-mm-navy md:text-[26px]">سفارش‌های من و رهگیری</h1>
          <p className="mt-1 text-sm text-mm-muted">
            {orders ? `${toPersianNum(total)} سفارش ثبت‌شده در حساب شما` : "در حال دریافت سفارش‌ها…"}
          </p>
        </div>
        {orders && complete && total > 0 && (
          <div className="hidden gap-3 md:flex">
            <Stat icon={Truck} label="سفارش‌های جاری" value={counts.active} />
            <Stat icon={PackageCheck} label="تحویل‌شده" value={counts.delivered} />
            <Stat icon={PackageX} label="لغو / بازپرداخت" value={counts.stopped} />
          </div>
        )}
      </header>

      {/* Filter bar: tabs (mobile = pill row like Stitch 91) + search by order number */}
      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-line bg-white p-3 md:flex-row md:items-center md:justify-between">
        <div role="tablist" aria-label="فیلتر وضعیت سفارش" className="flex gap-1 overflow-x-auto rounded-xl bg-canvas p-1">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={cn("min-h-10 shrink-0 rounded-lg px-3 text-sm font-bold transition-colors",
                tab === t.key ? "bg-mm-navy text-white" : "text-mm-muted hover:text-mm-navy")}>
              {t.label}{orders && complete ? ` (${toPersianNum(counts[t.key])})` : ""}
            </button>
          ))}
        </div>
        <label className="relative block md:w-80">
          <span className="sr-only">جستجو با شمارهٔ سفارش</span>
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mm-muted" aria-hidden="true" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جستجو با شمارهٔ سفارش…" dir="rtl"
            className="h-11 w-full rounded-xl border border-line bg-canvas pr-9 pl-3 text-sm outline-none focus:border-mm-blue" />
        </label>
      </div>
      {orders && !complete && (
        <p className="-mt-3 mb-4 text-xs text-mm-muted">فیلتر و جستجو روی {toPersianNum(orders.length)} سفارشِ بارگذاری‌شده از {toPersianNum(total)} سفارش اعمال می‌شود.</p>
      )}

      {error && (
        <div role="alert" className="mb-4 rounded-xl bg-danger-50 p-3 text-sm text-danger-700">
          {error}
          <button type="button" onClick={() => setRetry((v) => v + 1)} className="mr-4 font-bold underline">تلاش مجدد</button>
        </div>
      )}

      {error && !orders ? null : orders === null ? (
        <div className="space-y-3">{[0, 1, 2].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-neutral-100" />)}</div>
      ) : orders.length === 0 ? (
        <PanelCard className="py-16 text-center">
          <p className="mb-4 text-sm text-mm-muted">هنوز سفارشی ثبت نکرده‌اید</p>
          <Link href="/search" className="inline-flex min-h-11 items-center rounded-full bg-honey px-6 text-sm font-black text-mm-deep hover:bg-honey-hover">مشاهده محصولات</Link>
        </PanelCard>
      ) : (
        <div className="space-y-6">
          {live && token && (tab === "all" || tab === "active") && !q && <LiveOrder token={token} order={live} base={base} />}

          <section aria-labelledby="orders-list-title">
            <h2 id="orders-list-title" className="mb-3 text-lg font-black text-mm-navy">
              {tab === "delivered" ? "سفارش‌های تحویل‌شده" : tab === "stopped" ? "سفارش‌های لغو یا بازپرداخت‌شده" : tab === "active" ? "سفارش‌های جاری" : "همهٔ سفارش‌ها"}
            </h2>
            {visible.length === 0 ? (
              <PanelCard className="py-10 text-center text-sm text-mm-muted">سفارشی با این فیلتر پیدا نشد.</PanelCard>
            ) : (
              <ul className="space-y-3">
                {visible.map((o) => <OrderRow key={o.order_number} order={o} base={base} />)}
              </ul>
            )}
            {!complete && (
              <div className="mt-4 text-center">
                <button type="button" onClick={loadMore} disabled={loadingMore}
                  className="min-h-11 rounded-xl border border-line bg-white px-5 text-sm font-bold text-mm-navy disabled:opacity-60">
                  {loadingMore ? "در حال دریافت…" : "نمایش سفارش‌های بیشتر"}
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Help strip (Stitch 90 footer band) — static copy + real routes only */}
      <PanelCard className="mt-8 flex flex-col gap-3 bg-mm-mint md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-base font-black text-mm-navy">مرجوعی و انصراف از خرید</h2>
          <p className="mt-1 text-sm text-mm-muted">درخواست مرجوعی یا لغو هر سفارش از صفحهٔ جزئیات همان سفارش ثبت می‌شود.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/help/returns" className="inline-flex min-h-11 items-center rounded-xl border border-line bg-white px-4 text-sm font-bold text-mm-navy">رویهٔ مرجوعی کالا</Link>
          <button type="button" onClick={logout} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-bold text-danger-700 hover:bg-danger-50">
            <LogOut className="h-4 w-4" aria-hidden="true" />خروج
          </button>
        </div>
      </PanelCard>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Truck; label: string; value: number }) {
  return (
    <div className="flex min-w-[150px] items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-mm-blue/10 text-mm-blue"><Icon className="h-5 w-5" aria-hidden="true" /></span>
      <span>
        <span className="block text-xs text-mm-muted">{label}</span>
        <span className="block text-lg font-black tabular-nums text-mm-navy">{toPersianNum(value)} <span className="text-xs font-bold text-mm-muted">سفارش</span></span>
      </span>
    </div>
  );
}

export function OrderRow({ order, base = "/orders" }: { order: ListOrder; base?: string }) {
  return (
    <li>
      <Link href={`${base}/${order.order_number}`}
        className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 transition-colors hover:border-mm-blue/40 md:flex-row md:items-center md:justify-between md:p-5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-black text-mm-text">سفارش <span dir="ltr" className="tabular-nums">#{order.order_number}</span></span>
            <StatusChip status={order.status} />
          </div>
          <p className="mt-1 text-xs text-mm-muted">
            {faDateTime(order.placed_at) || order.placed_at}
            {typeof order.item_count === "number" && ` · ${toPersianNum(order.item_count)} قلم کالا`}
          </p>
        </div>
        <div className="flex items-center justify-between gap-4 md:justify-end">
          <span className="text-left">
            <span className="block text-[11px] text-mm-muted">مبلغ کل</span>
            <span className="block text-base font-black tabular-nums text-mm-navy">{formatPrice(order.total_minor)}</span>
          </span>
          <span className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-canvas px-3 text-xs font-bold text-mm-blue">
            جزئیات<ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
      </Link>
    </li>
  );
}

/** Expanded card for the newest in-progress order: real items, totals and progress. */
export function LiveOrder({ token, order, base = "/orders" }: { token: string; order: ListOrder; base?: string }) {
  const [detail, setDetail] = useState<{ order: Order; fos: FulfillmentOrder[] } | null>(null);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  useEffect(() => {
    let live = true;
    ordersApi.get(token, order.order_number)
      .then((r) => { if (live) setDetail({ order: r.order, fos: r.fulfillment_orders }); })
      .catch(() => {});
    apiRequest<{ shipments: Shipment[] }>(`/me/orders/${order.id}/tracking`, { token })
      .then((r) => { if (live) setShipments(r.shipments); })
      .catch(() => {});
    return () => { live = false; };
  }, [token, order.order_number, order.id]);

  const steps = buildTimeline({
    status: order.status, placedAt: order.placed_at,
    fulfillmentStatuses: detail?.fos.map((f) => f.status), shipments,
  });
  const fwd = shipments.find((s) => s.direction === "forward");
  const items = detail?.order.items ?? [];

  return (
    <section aria-labelledby="live-order-title" className="overflow-hidden rounded-2xl border border-line bg-white">
      <div className="flex flex-col gap-3 bg-mm-blue/[0.06] p-4 md:flex-row md:items-center md:justify-between md:p-5">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-mm-navy text-white"><Truck className="h-5 w-5" aria-hidden="true" /></span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="live-order-title" className="text-base font-black text-mm-navy">سفارش جاری</h2>
              <StatusChip status={order.status} />
            </div>
            <p className="mt-1 text-xs text-mm-muted">
              شمارهٔ سفارش: <span dir="ltr" className="font-bold tabular-nums text-mm-text">{order.order_number}</span>
              {faDateTime(order.placed_at) && ` · ثبت: ${faDateTime(order.placed_at)}`}
            </p>
          </div>
        </div>
        <Link href={`${base}/${order.order_number}`} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-mm-navy px-4 text-sm font-bold text-white">
          مشاهدهٔ جزئیات کامل
        </Link>
      </div>
      <div className="space-y-5 p-4 md:p-6">
        {steps && (
          <div>
            <h3 className="mb-4 text-sm font-black text-mm-text">روند پردازش و ارسال</h3>
            <OrderTimeline steps={steps} />
          </div>
        )}
        {fwd && (
          <p className="rounded-xl bg-canvas p-3 text-xs text-mm-muted">
            کد رهگیری مرسوله: <span dir="ltr" className="font-bold text-mm-text">{fwd.tracking_number}</span>
            {fwd.deliver_by_at && ` · تحویل تا ${faDateTime(fwd.deliver_by_at)}`}
          </p>
        )}
        {items.length > 0 && (
          <ul className="grid gap-2 md:grid-cols-2">
            {items.slice(0, 4).map((it, i) => (
              <li key={it.product_id} className={cn("items-center gap-3 rounded-xl bg-canvas p-3", i >= 2 ? "hidden md:flex" : "flex")}>
                <ItemThumb />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-sm font-bold leading-6 text-mm-text">{it.title_fa}</span>
                  <span className="block text-xs text-mm-muted">تعداد: {toPersianNum(it.quantity)}</span>
                </span>
                <span className="text-sm font-black tabular-nums text-mm-navy">{formatPrice(it.line_total_minor)}</span>
              </li>
            ))}
          </ul>
        )}
        {items.length > 2 && <p className="text-xs text-mm-muted md:hidden">و {toPersianNum(items.length - 2)} قلم دیگر در جزئیات سفارش</p>}
        {items.length > 4 && <p className="hidden text-xs text-mm-muted md:block">و {toPersianNum(items.length - 4)} قلم دیگر در جزئیات سفارش</p>}
        <div className="flex items-center justify-between rounded-xl border border-line p-3">
          <span className="text-sm text-mm-muted">مبلغ کل سفارش</span>
          <span className="text-lg font-black tabular-nums text-mm-navy">{formatPrice(order.total_minor)}</span>
        </div>
      </div>
    </section>
  );
}

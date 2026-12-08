"use client";
// 2026-12-08 wave 1: colours aligned to the Stitch 12-07 harmonized account/receipt screens (170/171, 168/169).
// /orders/[order_number] — Stitch 90 live-tracking card + 91 mobile, with the 77 return/refund block.
// Data: GET /orders/:n (order, fulfillment_orders, cancellation), GET /me/orders/:id/tracking,
// POST /orders/:n/cancel (OrderCancel), returns + withdrawal components (unchanged, re-placed).
import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { ChevronLeft, MapPin, RotateCw, ShoppingCart, Truck } from "lucide-react";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { orders as ordersApi, cart as cartApi, ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { OrderReturns } from "@/components/OrderReturns";
import { OrderWithdrawal } from "@/components/OrderWithdrawal";
import { PickupChooser } from "@/components/inperson/PickupChooser";
import { OrderTracking } from "@/components/OrderTracking";
import { OrderCancel } from "@/components/OrderCancel";
import { OrderReviewEntry } from "@/components/stitch/reviews/OrderReviewEntry";
import type { FulfillmentOrder, Order, OrderCancellationStatus } from "@/lib/types";
import { ItemThumb, OrderTimeline, PanelCard, StatusChip } from "./OrderBits";
import { buildTimeline, faDateTime, type Shipment } from "./orderStatus";

const FO_STATUS_FA: Record<string, string> = {
  pending_assignment: "در انتظار ارجاع", assigned: "ارجاع‌شده", accepted: "پذیرفته‌شده", preparing: "در حال آماده‌سازی",
  ready: "آماده ارسال", dispatched: "ارسال‌شده", delivered: "تحویل‌شده", cancelled: "لغوشده",
};

export default function OrderDetail() {
  const params = useParams<{ order_number: string }>();
  // Same page serves /orders, /benefits/orders, /business/orders and /organization/store-orders (live panels release).
  const path = usePathname();
  const base = path.startsWith("/benefits/") ? "/benefits/orders" : path.startsWith("/business/") || path.startsWith("/organization/") ? "/business/orders" : "/orders";
  const { token, loading: authLoading } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [fulfillmentOrders, setFulfillmentOrders] = useState<FulfillmentOrder[]>([]);
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cancellation, setCancellation] = useState<OrderCancellationStatus | null>(null);

  useEffect(() => {
    if (authLoading || !token) return;
    ordersApi
      .get(token, params.order_number)
      .then((res) => {
        setOrder(res.order);
        setFulfillmentOrders(res.fulfillment_orders);
        setCancellation(res.cancellation ?? null);
      })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 404) setNotFound(true);
        else setError(e instanceof ApiError ? e.message : "خطا در دریافت سفارش");
      });
  }, [token, authLoading, params.order_number]);

  // Same endpoint OrderTracking reads; used here only to date the progress steps.
  useEffect(() => {
    if (!token || !order) return;
    let live = true;
    apiRequest<{ shipments: Shipment[] }>(`/me/orders/${order.id}/tracking`, { token })
      .then((r) => { if (live) setShipments(r.shipments); })
      .catch(() => {});
    return () => { live = false; };
  }, [token, order]);

  if (!authLoading && !token) {
    return (
      <div className="internal-page container-page py-24 text-center" dir="rtl">
        <h1 className="mb-2 text-lg font-black text-mm-text">برای مشاهده این سفارش وارد شوید</h1>
        <Link href={`/login?next=${base}/${params.order_number}`} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-mm-deep px-6 text-sm font-bold text-white">
          ورود به حساب کاربری
        </Link>
      </div>
    );
  }
  if (notFound) return <div className="internal-page container-page py-24 text-center text-mm-muted">این سفارش یافت نشد</div>;
  if (error) return <div role="alert" className="internal-page container-page py-24 text-center text-danger-600">{error}</div>;
  if (!order) {
    return (
      <div className="internal-page container-page py-6 md:py-8">
        <div className="h-64 animate-pulse rounded-2xl bg-neutral-100" />
      </div>
    );
  }

  const steps = buildTimeline({
    status: order.status, placedAt: order.placed_at,
    fulfillmentStatuses: fulfillmentOrders.map((f) => f.status), shipments,
  });

  return (
    <div className="internal-page container-page py-6 md:py-8" dir="rtl">
      <nav aria-label="مسیر صفحه" className="mb-3 flex items-center gap-1.5 text-xs text-mm-muted">
        <Link href="/" className="hover:text-petrol">خانه</Link>
        <ChevronLeft className="h-3 w-3" aria-hidden="true" />
        <Link href={base} className="hover:text-petrol">سفارش‌های من</Link>
        <ChevronLeft className="h-3 w-3" aria-hidden="true" />
        <span className="font-bold text-mm-navy" dir="ltr">#{order.order_number}</span>
      </nav>

      <div className="overflow-hidden rounded-2xl border border-warm-beige bg-white">
        {/* Header band (Stitch 90) */}
        <header className="flex flex-col gap-3 bg-warm-sand p-4 md:flex-row md:items-center md:justify-between md:p-6">
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-petrol text-white"><Truck className="h-5 w-5" aria-hidden="true" /></span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-black text-mm-navy md:text-xl">سفارش <span dir="ltr" className="tabular-nums">#{order.order_number}</span></h1>
                <StatusChip status={order.status} />
              </div>
              <p className="mt-1 text-xs text-mm-muted">تاریخ ثبت: {faDateTime(order.placed_at) || order.placed_at}</p>
            </div>
          </div>
          {token && <ReorderButton token={token} items={order.items} />}
        </header>

        <div className="space-y-6 p-4 md:p-6">
          {steps ? (
            <section aria-labelledby="progress-title">
              <h2 id="progress-title" className="text-base font-black text-mm-text">روند پردازش و ارسال</h2>
              <p className="mb-5 mt-1 text-xs text-mm-muted">مراحل فقط از وضعیت ثبت‌شدهٔ سفارش و رویدادهای مرسوله ساخته می‌شوند.</p>
              <OrderTimeline steps={steps} />
            </section>
          ) : (
            <p className="rounded-xl bg-danger-50 p-3 text-sm font-bold text-danger-700">این سفارش {order.status === "refunded" ? "بازپرداخت" : "لغو"} شده است و مرحلهٔ ارسالی ندارد.</p>
          )}

          <div className="grid gap-4 lg:grid-cols-3">
            {/* Items */}
            <section aria-labelledby="items-title" className="lg:col-span-2">
              <h2 id="items-title" className="mb-3 text-base font-black text-mm-text">اقلام سفارش ({toPersianNum(order.items.length)} ردیف کالا)</h2>
              <ul className="space-y-2">
                {order.items.map((item) => (
                  <li key={item.product_id} className="flex items-center gap-3 rounded-xl bg-warm-cream p-3">
                    <ItemThumb />
                    <div className="min-w-0 flex-1">
                      {item.slug ? (
                        <Link href={`/products/${item.slug}`} className="line-clamp-2 text-sm font-bold leading-6 text-mm-text hover:text-petrol">{item.title_fa}</Link>
                      ) : <p className="line-clamp-2 text-sm font-bold leading-6 text-mm-text">{item.title_fa}</p>}
                      <p className="mt-0.5 text-xs text-mm-muted">
                        تعداد: {toPersianNum(item.quantity)} · فی واحد: {formatPrice(item.unit_price_minor)}
                      </p>
                    </div>
                    <p className="text-sm font-black tabular-nums text-mm-navy">{formatPrice(item.line_total_minor)}</p>
                  </li>
                ))}
              </ul>
            </section>

            {/* Side column: address + internal fulfillment */}
            <div className="space-y-4">
              {order.shipping_address && (
                <PanelCard aria-label="نشانی تحویل" className="bg-white">
                  <h2 className="mb-2 flex items-center gap-2 text-sm font-black text-mm-text"><MapPin className="h-4 w-4 text-petrol" aria-hidden="true" />نشانی تحویل</h2>
                  <p className="text-sm font-bold text-mm-text">{order.shipping_address.recipient_name} — <span dir="ltr">{order.shipping_address.recipient_phone}</span></p>
                  <p className="mt-1 text-xs leading-6 text-mm-muted">{order.shipping_address.province}، {order.shipping_address.city}، {order.shipping_address.line1}</p>
                </PanelCard>
              )}
              {/* Internal fulfillment progress only; public supplier identity is withheld until verified. */}
              {fulfillmentOrders.length > 0 && (
                <PanelCard aria-label="وضعیت پردازش سفارش">
                  <h2 className="mb-3 text-sm font-black text-mm-text">وضعیت پردازش سفارش</h2>
                  <div className="space-y-2">
                    {fulfillmentOrders.map((fo) => (
                      <div key={fo.id}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="text-mm-muted">مرحله پردازش داخلی</span>
                          <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold", fo.status === "delivered" ? "bg-mm-mint text-success-700" : "bg-mm-blue/10 text-petrol")}>{FO_STATUS_FA[fo.status] ?? "در حال بررسی"}</span>
                        </div>
                        {token && <PickupChooser token={token} foId={fo.id} />}
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 border-t border-warm-beige pt-3 text-xs leading-6 text-mm-muted">اطلاعات تأمین‌کننده و رهگیری شرکت حمل هنوز برای نمایش عمومی تأیید نشده است. این بخش فقط مرحله پردازش داخلی سفارش را نشان می‌دهد.</p>
                </PanelCard>
              )}
            </div>
          </div>

          {/* Stitch 78: review entry, only when the backend reports delivered lines of this order. */}
          {token && <OrderReviewEntry token={token} orderNumber={order.order_number} />}

          {/* Totals */}
          <section aria-label="خلاصهٔ مبلغ" className="rounded-xl border border-warm-beige bg-warm-cream p-4 text-sm">
            <dl className="space-y-2">
              <div className="flex justify-between"><dt className="text-mm-muted">جمع کالاها</dt><dd className="tabular-nums">{formatPrice(order.subtotal_minor)}</dd></div>
              <div className="flex justify-between"><dt className="text-mm-muted">هزینه ارسال</dt>
                <dd className={order.shipping_fee_minor === 0 ? "text-success-600" : "tabular-nums"}>{order.shipping_fee_minor === 0 ? "رایگان" : formatPrice(order.shipping_fee_minor)}</dd></div>
              <div className="flex justify-between"><dt className="text-mm-muted">مالیات</dt><dd className="tabular-nums">{formatPrice(order.tax_minor)}</dd></div>
              {order.credit_minor > 0 && (
                <div className="flex justify-between text-success-600"><dt>اعتبار سازمانی</dt><dd className="tabular-nums">−{formatPrice(order.credit_minor)}</dd></div>
              )}
              <div className="flex justify-between border-t border-warm-beige pt-2 font-black text-mm-navy">
                <dt>مجموع پرداخت‌شده</dt><dd className="text-base tabular-nums">{formatPrice(order.total_minor)}</dd>
              </div>
            </dl>
          </section>
        </div>
      </div>

      {/* Shipment tracking, cancellation, withdrawal and returns — existing components, unchanged behaviour (Stitch 77 block). */}
      <div className="mt-2 grid gap-x-4 lg:grid-cols-2">
        <div>
          {token && <OrderTracking token={token} orderId={order.id} />}
          {token && <OrderCancel token={token} orderNumber={order.order_number} status={cancellation}
            onCancelled={(o, c) => {
              setOrder(o);
              setCancellation({ cancellable: false, code: "already_cancelled", message: null, cancellation: c });
              // Fulfillment rows changed server-side; re-read them so the progress card says «لغوشده».
              ordersApi.get(token, order.order_number).then((r) => setFulfillmentOrders(r.fulfillment_orders)).catch(() => {});
            }} />}
        </div>
        <div>
          {token && <OrderWithdrawal token={token} orderNumber={order.order_number} />}
          {token && <OrderReturns token={token} orderNumber={order.order_number} status={order.status}
            items={(order.items as unknown as { product_id: number; title_fa: string; quantity: number }[])} />}
        </div>
      </div>
    </div>
  );
}

/** «خرید مجدد»: adds each line back to the cart through the real cart API; the server decides availability/price. */
function ReorderButton({ token, items }: { token: string; items: Order["items"] }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!items.length) return null;
  const run = async () => {
    setBusy(true); setMsg(null);
    let ok = 0; const failed: string[] = [];
    for (const it of items) {
      try { await cartApi.add(token, it.product_id, it.quantity); ok += 1; }
      catch { failed.push(it.title_fa); }
    }
    setBusy(false);
    setMsg(failed.length
      ? { ok: ok > 0, text: `${toPersianNum(ok)} قلم به سبد اضافه شد؛ ${toPersianNum(failed.length)} قلم در دسترس نبود: ${failed.join("، ")}` }
      : { ok: true, text: `${toPersianNum(ok)} قلم به سبد خرید اضافه شد. قیمت نهایی در سبد محاسبه می‌شود.` });
  };
  return (
    <div className="flex flex-col items-stretch gap-2 md:items-end">
      <div className="flex gap-2">
        <button type="button" onClick={run} disabled={busy}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-honey px-4 text-sm font-black text-mm-deep hover:bg-honey-hover disabled:opacity-60">
          <RotateCw className={cn("h-4 w-4", busy && "animate-spin")} aria-hidden="true" />{busy ? "در حال افزودن…" : "خرید مجدد"}
        </button>
        {msg?.ok && (
          <Link href="/cart" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-warm-beige bg-white px-4 text-sm font-bold text-mm-navy">
            <ShoppingCart className="h-4 w-4" aria-hidden="true" />سبد خرید
          </Link>
        )}
      </div>
      {msg && <p role="status" className={cn("max-w-md text-xs", msg.ok ? "text-success-700" : "text-danger-700")}>{msg.text}</p>}
    </div>
  );
}

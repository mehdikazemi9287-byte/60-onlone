"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { cart as cartApi, ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { Cart, CartItem } from "@/lib/types";
import { MODES, useShoppingMode } from "@/lib/shopping-mode";
import { ModeSwitch } from "@/components/layout/ModeSwitch";
import { ChevronLeft, FileText, Minus, Plus, ReceiptText, ShoppingCart, Sparkles, Trash2, X } from "lucide-react";
import { Chip, ItemThumb, SectionCard, StickyActions, TotalsRow, primaryBtn, secondaryBtn } from "@/components/stitch/cart-checkout/ui";

// 2026-12-08 wave 1: warm Stitch 162/163 palette (warm canvas from cart/layout.tsx, orange CTA via cart-checkout/ui.tsx).
// 2026-12-13: Stitch _14 (desktop) / _12 (mobile) — items grouped in one card with divided rows, navy title,
// yellow count chip. Presentation only: every handler, API call and number below is unchanged.
// ── Cart item row (Stitch 11: image, title, unit price, remove ×, qty stepper, row total) ─────────────────

function CartRow({
  item,
  onQtyChange,
  onRemove,
  busy,
}: {
  item: CartItem;
  onQtyChange: (productId: number, qty: number) => void;
  onRemove: (productId: number) => void;
  busy: boolean;
}) {
  const available = item.quantity_available ?? Infinity;
  const overStock = item.quantity > available;

  return (
    <article className={cn("relative flex gap-3 py-4 first:pt-0 last:pb-0 md:gap-4", overStock && "-mx-2 rounded-xl bg-danger-50/60 px-2")}>
      {/* Image — real photo when the linked master product has one, the item's own emoji otherwise. */}
      <ItemThumb src={item.image_url} alt={item.title_fa} emoji={item.image_emoji} size="lg" />

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start gap-2">
          <Link
            href={item.slug ? `/products/${item.slug}` : "#"}
            className="line-clamp-2 flex-1 text-[15px] font-semibold leading-6 text-[#0A2735] transition-colors hover:text-[#004E72]"
          >
            {item.title_fa}
          </Link>
          {/* Remove */}
          <button
            disabled={busy}
            onClick={() => onRemove(item.product_id)}
            aria-label={`حذف ${item.title_fa} از سبد`}
            title="حذف"
            className="-mt-1 -ml-1 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-neutral-400 transition-colors hover:bg-danger-50 hover:text-danger-500 disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-1 text-xs leading-5 text-[#304A59]">
          قیمت واحد: <span className="font-medium tabular-nums text-[#0A2735]">{formatPrice(item.unit_price_minor)}</span>
        </p>
        {overStock && (
          <p className="mt-1 text-2xs text-danger-600">
            فقط {toPersianNum(available)} عدد موجود است — تعداد را کاهش دهید
          </p>
        )}

        <div className="mt-auto flex flex-wrap items-end justify-between gap-3 pt-3">
          {/* Qty */}
          <div className="flex items-center gap-2 rounded-[10px] border border-[#E4E2DD] bg-white p-1">
            <button
              disabled={busy || item.quantity >= available}
              onClick={() => onQtyChange(item.product_id, item.quantity + 1)}
              aria-label="افزایش تعداد"
              className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#F6F4EF] text-[#0A2735] hover:bg-[#F2F1EC] disabled:opacity-30"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <span className="w-9 text-center text-sm font-black tabular-nums" aria-live="polite">{toPersianNum(item.quantity)}</span>
            <button
              disabled={busy}
              onClick={() => onQtyChange(item.product_id, item.quantity - 1)}
              aria-label={item.quantity === 1 ? "حذف از سبد" : "کاهش تعداد"}
              className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#F6F4EF] text-[#0A2735] hover:bg-[#F2F1EC] disabled:opacity-40"
            >
              {item.quantity === 1 ? <Trash2 className="h-3.5 w-3.5 text-danger-500" /> : <Minus className="h-3.5 w-3.5" />}
            </button>
          </div>

          {/* Line total */}
          <div className="text-left">
            <p className="text-2xs text-[#304A59]">مجموع ردیف</p>
            <p className="text-lg font-bold leading-7 tabular-nums text-[#0A2735]">{formatPrice(item.line_total_minor)}</p>
          </div>
        </div>
      </div>
    </article>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function CartPage() {
  const { token, loading: authLoading } = useAuth();
  const [cart, setCart] = useState<Cart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  // Each shopping mode has its own cart on the server; switching the mode shows that mode's cart.
  const [mode] = useShoppingMode();
  const modeLabel = MODES.find((m) => m.key === mode)?.label ?? "شخصی";

  useEffect(() => {
    if (authLoading) return;
    if (!token) {
      setCart(null);
      return;
    }
    let off = false;
    setCart(null);
    setError(null);
    cartApi
      .get(token)
      .then((c) => { if (!off) setCart(c); })
      .catch((e) => { if (!off) setError(e instanceof ApiError ? e.message : "خطا در دریافت سبد خرید"); });
    return () => { off = true; };
  }, [token, authLoading, mode]);

  const handleQtyChange = async (productId: number, qty: number) => {
    if (!token) return;
    setBusyId(productId);
    setError(null);
    try {
      const updated =
        qty < 1 ? await cartApi.remove(token, productId) : await cartApi.update(token, productId, qty);
      setCart(updated);
    } catch (e) {
      // Real server-side rejection (e.g. requested qty exceeds real stock) —
      // the cart is re-fetched so the displayed quantity always matches what
      // the server actually holds, never a locally-guessed value.
      setError(e instanceof ApiError ? e.message : "به‌روزرسانی سبد ناموفق بود");
      cartApi.get(token).then(setCart).catch(() => {});
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (productId: number) => {
    if (!token) return;
    setBusyId(productId);
    setError(null);
    try {
      setCart(await cartApi.remove(token, productId));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "حذف از سبد ناموفق بود");
    } finally {
      setBusyId(null);
    }
  };

  const handleClear = async () => {
    if (!token) return;
    setError(null);
    try {
      setCart(await cartApi.clear(token));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "پاک کردن سبد ناموفق بود");
    }
  };

  if (!authLoading && !token) {
    return (
      <div className="internal-page container-page py-24 text-center">
        <h2 className="text-lg font-bold text-neutral-900 mb-2">برای مشاهده سبد خرید وارد شوید</h2>
        <Link
          href="/login?next=/cart"
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-coral text-white font-semibold text-sm hover:brightness-95 transition-[filter] mt-2"
        >
          ورود به حساب کاربری
        </Link>
      </div>
    );
  }

  const items = cart?.items ?? [];
  const hasStockIssue = items.some((i) => (i.quantity_available ?? Infinity) < i.quantity);
  const modeBlocked = cart?.mode_access?.allowed === false;

  return (
    <div className="internal-page container-page py-6 md:py-8">
      {/* Breadcrumb */}
      <nav className="mb-6 flex items-center gap-2 text-xs leading-5 text-[#304A59]" aria-label="مسیر صفحه">
        <Link href="/" className="hover:text-brand-navy">صفحه اصلی</Link>
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
        <span className="font-medium text-[#0A2735]" aria-current="page">سبد خرید</span>
      </nav>

      {/* Title row (Stitch 11): «سبد خرید شما» + count chip, clear-cart link; mode switch beside it. */}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-[28px] font-extrabold leading-[38px] text-[#0A2735] md:text-[36px] md:leading-[48px]">سبد خرید شما <span className="text-sm font-bold text-neutral-500 md:text-base">— {modeLabel}</span></h1>
          {cart && items.length > 0 && <Chip tone="yellow" className="text-xs">{toPersianNum(cart.item_count)} کالا در سبد</Chip>}
        </div>
        <ModeSwitch tone="light" />
      </div>
      <p className="mb-6 text-xs leading-5 text-[#304A59]">هر حالت خرید سبد جداگانه دارد؛ با تغییر حالت، سبد همان حالت نمایش داده می‌شود و چیزی پاک نمی‌شود.</p>
      {modeBlocked && (
        <div role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {cart?.mode_access?.reason ?? "این حالت خرید برای حساب شما فعال نیست."} می‌توانید کالاها را از این سبد حذف کنید، اما پرداخت آن ممکن نیست.
        </div>
      )}

      {error && (
        <div role="alert" className="mb-4 text-sm text-danger-600 bg-danger-50 rounded-xl p-3">{error}</div>
      )}

      {cart === null ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-3">
            <div className="h-36 rounded-2xl animate-pulse bg-neutral-100" />
            <div className="h-36 rounded-2xl animate-pulse bg-neutral-100" />
          </div>
          <div className="h-64 rounded-2xl animate-pulse bg-neutral-100" />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-[18px] border border-[#E4E2DD] bg-white px-4 py-20 text-center">
          <div className="w-20 h-20 rounded-full bg-warm-peach flex items-center justify-center mx-auto mb-4 text-cta">
            <ShoppingCart className="w-9 h-9" strokeWidth={1.5} aria-hidden />
          </div>
          <h2 className="text-lg font-bold text-neutral-900 mb-2">سبد خرید شما خالی است</h2>
          <p className="text-sm text-neutral-500 mb-6">محصولات موردعلاقه‌تان را اضافه کنید</p>
          <Link
            href="/search"
            className="inline-flex min-h-11 items-center gap-2 rounded-[10px] bg-[#FF6D41] px-6 py-2 text-sm font-semibold text-[#0A2735] transition-opacity duration-150 hover:opacity-90"
          >
            مشاهده محصولات
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3 lg:gap-8">
          {/* Items */}
          <div className="lg:col-span-2 space-y-3">
            <SectionCard
              title="اقلام سبد خرید شما"
              className="[&>header]:border-b [&>header]:border-warm-beige [&>header]:pb-3"
              action={
                <button
                  onClick={handleClear}
                  className="flex items-center gap-1 text-xs text-neutral-500 hover:text-danger-500 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden /> پاک کردن سبد
                </button>
              }
            >
            <div className="divide-y divide-[#E4E2DD]">
            {items.map((item) => (
              <CartRow
                key={item.product_id}
                item={item}
                onQtyChange={handleQtyChange}
                onRemove={handleRemove}
                busy={busyId === item.product_id}
              />
            ))}
            </div>
            </SectionCard>
            <p className="flex items-center gap-1.5 px-1 text-xs text-neutral-500">
              <Sparkles className="h-3.5 w-3.5 text-cta" aria-hidden />
              {mode === "staff" ? "استفاده از ۶۰کوین و اعتبار سازمانی (در صورت وجود) در مرحلهٔ پرداخت انجام می‌شود." : "استفاده از ۶۰کوین (در صورت وجود) در مرحلهٔ پرداخت انجام می‌شود."}
            </p>
          </div>

          {/* Summary — every number here comes straight from the server's
              cart response; nothing is computed client-side. Final tax/total
              (VAT, org credit, etc.) is computed again, authoritatively, on
              the checkout page via /checkout/quote. */}
          <div className="space-y-4 lg:sticky lg:top-24">
            <SectionCard icon={<ReceiptText />} title="خلاصه سبد">
              <div className="space-y-2.5 text-sm">
                <TotalsRow label="جمع کالاها" value={formatPrice(cart.subtotal_minor)} />
                <TotalsRow
                  label="هزینه ارسال"
                  value={cart.shipping_fee_minor === 0 ? "رایگان" : formatPrice(cart.shipping_fee_minor)}
                  tone={cart.shipping_fee_minor === 0 ? "success" : "default"}
                />
                <p className="text-2xs text-neutral-400">مالیات در مرحله تسویه‌حساب محاسبه می‌شود</p>
              </div>
              {cart.total_minor !== undefined && (
                <div className="mt-4 rounded-[10px] bg-[#F6F4EF] p-4 max-md:hidden">
                  <TotalsRow label={<span className="font-bold text-brand-navy">جمع سبد پیش از مالیات</span>} value={formatPrice(cart.total_minor)} strong />
                </div>
              )}

              <StickyActions
                className="mt-4"
                summaryLabel={cart.total_minor !== undefined ? "جمع سبد پیش از مالیات" : "جمع کالاها"}
                summaryValue={formatPrice(cart.total_minor ?? cart.subtotal_minor)}
              >
                {modeBlocked ? (
                  <p className="w-full text-xs text-center text-amber-900 bg-amber-50 rounded-xl p-3">
                    پرداخت سبد این حالت برای حساب شما ممکن نیست
                  </p>
                ) : hasStockIssue ? (
                  <p className="w-full text-xs text-center text-danger-600 bg-danger-50 rounded-xl p-3">
                    موجودی برخی کالاها کافی نیست — قبل از ادامه، تعداد را اصلاح کنید
                  </p>
                ) : (
                  <Link href="/checkout" className={cn(primaryBtn, "w-full")}>
                    ادامه و پرداخت
                  </Link>
                )}
              </StickyActions>
              {!modeBlocked && <ProformaButton />}
              <Link
                href="/search"
                className="mt-2 block w-full text-center py-2.5 rounded-xl text-sm text-neutral-500 hover:bg-neutral-50 transition-colors"
              >
                ادامه خرید
              </Link>
              {/* 60AI contextual entry point — additive only, no change to
                  the existing cart/summary logic or numbers. */}
              <Link
                href="/assistant"
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-honey/60 bg-honey-tint py-2.5 text-xs font-medium text-amber-900 hover:border-honey transition-colors"
              >
                <span className="text-sm">✦</span> هزینه را با 60AI کمتر کن
              </Link>
            </SectionCard>
          </div>
        </div>
      )}
    </div>
  );
}

function ProformaButton() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const make = async () => {
    setBusy(true); setErr(null);
    try {
      const t = window.localStorage.getItem("60online_token") ?? undefined;
      const r = await apiRequest<{ number: string }>("/me/proformas", { token: t, method: "POST", body: "{}" });
      window.location.href = `/me/proformas/${encodeURIComponent(r.number)}`;
    } catch (e) { setErr(e instanceof ApiError ? e.message : "ناموفق بود"); setBusy(false); }
  };
  return (
    <>
      <button type="button" disabled={busy} onClick={make}
        className={cn(secondaryBtn, "mt-2 w-full")}>
        <FileText className="h-4 w-4" aria-hidden /> دریافت پیش‌فاکتور (۷۲ ساعت معتبر)
      </button>
      {err && <p role="alert" className="mt-1 text-center text-xs text-red-700">{err}</p>}
    </>
  );
}

"use client";

// Staff-credit allocation block (Stitch 83 «تخصیص سهمیه و تأیید تسویه»). Shown by the checkout page ONLY in the
// «پرسنل سازمان» shopping mode. Every value comes from the server:
//   * allocation, credit share, remaining due → /checkout/quote (quote_service.build_quote)
//   * allocated items → the staff cart the checkout page already loaded (/cart, X-Shopping-Mode: staff)
//   * welfare wallet share → /checkout/welfare (the server decides the final share at checkout)
// Nothing is computed beyond displaying these. Stitch elements without an API are not rendered (item swap,
// optional discounted add-ons, delivery-point choice) or shown as «به‌زودی» (payroll deduction — no API).

import { useEffect, useState } from "react";
import { BadgeCheck, CalendarClock, HandCoins, Inbox, ShieldAlert, UserCheck, WalletCards } from "lucide-react";
import { checkout as checkoutApi } from "@/lib/api";
import { faDate, formatPrice, toPersianNum } from "@/lib/utils";
import type { Cart, CheckoutQuote, PaymentMethod } from "@/lib/types";
import { Chip, ItemThumb, SectionCard, TotalsRow } from "./ui";

// The server also returns `reference` and `category_slugs` on the allocation (quote_service.py); the shared
// CheckoutQuote type does not declare them yet, so they are read defensively here without changing lib types.
type AllocationExtra = { reference?: string | null; category_slugs?: string[] | null };
type Welfare = { available: boolean; allowed_minor: number; remaining_minor: number };

export function StaffAllocationCard({ quote, method, cart, token }: { quote: CheckoutQuote; method: PaymentMethod; cart?: Cart; token?: string }) {
  const alloc = quote.allocation as (CheckoutQuote["allocation"] & AllocationExtra) | null;
  const usesCredit = method !== "card";
  const [welfare, setWelfare] = useState<Welfare | null>(null);
  useEffect(() => {
    if (!token) return;
    checkoutApi.welfare(token).then(setWelfare).catch(() => setWelfare(null));
  }, [token]);
  const items = cart?.items ?? [];

  return (
    <SectionCard
      icon={<WalletCards />}
      title="تخصیص سهمیه و تأیید تسویه"
      action={alloc ? <Chip tone="success"><BadgeCheck className="h-3.5 w-3.5" />سهمیه قابل استفاده</Chip>
        : <Chip tone="honey">سهمیهٔ اعتباری برای این سبد نیست</Chip>}
    >
      {/* Stitch 83 step strip: verified staff membership (the server accepted the staff cart) → contents → settlement */}
      <ol className="mb-4 grid grid-cols-3 gap-2 text-center text-2xs font-bold">
        <li className="flex items-center justify-center gap-1 rounded-xl bg-success-50 px-2 py-2 text-success-700"><UserCheck className="h-3.5 w-3.5" aria-hidden />عضویت پرسنلی تأیید شد</li>
        <li className="flex items-center justify-center gap-1 rounded-xl bg-mm-blue/10 px-2 py-2 text-mm-blue"><Inbox className="h-3.5 w-3.5" aria-hidden />اقلام سبد پرسنلی</li>
        <li className="flex items-center justify-center gap-1 rounded-xl bg-neutral-100 px-2 py-2 text-neutral-600"><HandCoins className="h-3.5 w-3.5" aria-hidden />تسویهٔ سهم شما</li>
      </ol>

      {alloc && (
        <div className="mb-4 rounded-xl border border-mm-blue/15 bg-mm-blue/[0.04] p-4">
          <div className="flex flex-wrap items-center gap-2">
            {alloc.reference && <Chip tone="blue">کد تخصیص: <span dir="ltr">{alloc.reference}</span></Chip>}
            {quote.organization && <span className="text-xs text-neutral-500">سازمان: <b className="text-mm-text">{quote.organization.display_name}</b></span>}
          </div>
          <p className="mt-2 text-sm leading-7 text-neutral-700">
            سقف قابل استفاده از اعتبار سازمان برای همین سبد: <b className="tabular-nums text-mm-blue">{formatPrice(quote.eligible_credit_minor)}</b>
          </p>
          {alloc.expires_at && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-neutral-500">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden /> اعتبار تا {faDate(alloc.expires_at)}
            </p>
          )}
          {!!alloc.category_slugs?.length && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
              فقط برای دسته‌های:
              {alloc.category_slugs.map((c) => <Chip key={c} dir="ltr">{c}</Chip>)}
            </div>
          )}
        </div>
      )}

      {/* «اقلام تخصیص‌یافته» — the real lines of the staff cart */}
      <div className="mb-4">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-bold text-mm-text">اقلام سبد پرسنلی</p>
          <Chip>{toPersianNum(items.length)} قلم</Chip>
        </div>
        {items.length ? (
          <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-100">
            {items.map((it) => (
              <li key={it.product_id} className="flex items-center gap-3 p-2.5">
                <ItemThumb src={it.image_url} alt={it.title_fa} emoji={it.image_emoji} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm text-mm-text">{it.title_fa}</span>
                <span className="text-xs text-neutral-500">{toPersianNum(it.quantity)} عدد</span>
                <span className="whitespace-nowrap text-sm font-bold tabular-nums text-mm-text">{formatPrice(it.line_total_minor)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="rounded-xl bg-neutral-50 p-3 text-xs text-neutral-500">سبد پرسنلی خالی است.</p>}
      </div>

      <div>
        <p className="mb-2 text-sm font-bold text-mm-text">صورت‌حساب شفاف تسویه</p>
        <div className="space-y-2 text-sm">
          <TotalsRow label="جمع کل سبد (با مالیات و ارسال)" value={formatPrice(quote.final_payable_minor)} />
          {alloc && <TotalsRow label="سهم اعتبار سازمان" value={`−${formatPrice(quote.credit_to_use_minor)}`} tone="success" />}
          {welfare?.available && (
            <TotalsRow label="کیف پول رفاهی (قابل استفاده در این سبد، با انتخاب شما در مرحلهٔ بعد)" value={`تا ${formatPrice(welfare.allowed_minor)}`} />
          )}
          <div className="border-t border-neutral-100 pt-2">
            <TotalsRow label="ماندهٔ پرداخت شما" value={formatPrice(quote.cash_due_minor)} strong />
          </div>
        </div>
        {alloc && !usesCredit && (
          <p className="mt-2 rounded-lg bg-honey-tint p-2 text-xs leading-6 text-amber-900">
            برای استفاده از این سهمیه، روش «اعتبار سازمانی» یا «ترکیبی» را در پایین انتخاب کنید؛ با «پرداخت آنلاین با کارت» کل مبلغ با کارت پرداخت می‌شود.
          </p>
        )}
      </div>

      {/* Stitch 83 «کسر از حقوق» — no payroll-deduction API exists (only an HR payroll CSV export) */}
      <div className="mt-4 flex items-start gap-3 rounded-xl border border-dashed border-neutral-200 p-3 opacity-80" aria-disabled>
        <HandCoins className="mt-0.5 h-5 w-5 flex-shrink-0 text-neutral-400" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-neutral-600">پرداخت مانده با کسر از حقوق <Chip tone="honey">به‌زودی</Chip></p>
          <p className="text-xs leading-6 text-neutral-500">این روش هنوز در سامانه فعال نیست؛ فعلاً مانده را با کارت یا اعتبار سازمانی بپردازید.</p>
        </div>
      </div>

      {quote.restrictions.length > 0 && (
        <ul className="mt-3 space-y-1.5 text-xs leading-6 text-amber-900">
          {quote.restrictions.map((r) => (
            <li key={r.code} className="flex items-start gap-1.5 rounded-lg bg-amber-50 p-2">
              <ShieldAlert className="mt-1 h-3.5 w-3.5 flex-shrink-0" aria-hidden />{r.message}
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}

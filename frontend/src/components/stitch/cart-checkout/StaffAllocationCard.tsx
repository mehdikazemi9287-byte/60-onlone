"use client";

// Staff-credit allocation block (Stitch 83 «تخصیص سهمیه»). Shown by the checkout page ONLY in the «پرسنل سازمان»
// shopping mode and ONLY when the server's quote reports organization credit (has_organization_credit).
// Every value comes from /checkout/quote (quote_service.build_quote); nothing is computed or invented here.
// Stitch elements without an API (allocated item list, optional add-ons, delivery choices) are not rendered.

import { BadgeCheck, CalendarClock, ShieldAlert, WalletCards } from "lucide-react";
import { faDate, formatPrice } from "@/lib/utils";
import type { CheckoutQuote, PaymentMethod } from "@/lib/types";
import { Chip, SectionCard, TotalsRow } from "./ui";

// The server also returns `reference` and `category_slugs` on the allocation (quote_service.py); the shared
// CheckoutQuote type does not declare them yet, so they are read defensively here without changing lib types.
type AllocationExtra = { reference?: string | null; category_slugs?: string[] | null };

export function StaffAllocationCard({ quote, method }: { quote: CheckoutQuote; method: PaymentMethod }) {
  const alloc = quote.allocation as (CheckoutQuote["allocation"] & AllocationExtra) | null;
  const usesCredit = method !== "card";

  return (
    <SectionCard
      icon={<WalletCards />}
      title="تخصیص سهمیهٔ پرسنلی"
      action={alloc ? <Chip tone="success"><BadgeCheck className="h-3.5 w-3.5" />قابل استفاده در این سبد</Chip> : <Chip tone="honey">فعلاً قابل استفاده نیست</Chip>}
    >
      {alloc ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-mm-blue/15 bg-mm-blue/[0.04] p-4">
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

          <div>
            <p className="mb-2 text-sm font-bold text-mm-text">صورت‌حساب شفاف تسویه</p>
            <div className="space-y-2 text-sm">
              <TotalsRow label="جمع کل سبد (با مالیات و ارسال)" value={formatPrice(quote.final_payable_minor)} />
              <TotalsRow label="سهم اعتبار سازمان" value={`−${formatPrice(quote.credit_to_use_minor)}`} tone="success" />
              <div className="border-t border-neutral-100 pt-2">
                <TotalsRow label="ماندهٔ پرداخت شما" value={formatPrice(quote.cash_due_minor)} strong />
              </div>
            </div>
            {!usesCredit && (
              <p className="mt-2 rounded-lg bg-honey-tint p-2 text-xs leading-6 text-amber-900">
                برای استفاده از این سهمیه، روش «اعتبار سازمانی» یا «ترکیبی» را در پایین انتخاب کنید؛ با «پرداخت آنلاین با کارت» کل مبلغ با کارت پرداخت می‌شود.
              </p>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm leading-7 text-neutral-600">برای این سبد سهمیهٔ قابل استفاده‌ای پیدا نشد. دلیل‌هایی که سرور اعلام کرده:</p>
      )}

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

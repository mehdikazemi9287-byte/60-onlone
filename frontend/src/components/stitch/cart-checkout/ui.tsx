"use client";

// Presentation-only building blocks for /cart and /checkout (Stitch screens 11, 24, 29, 83;
// 2026-12-08 restyled to the harmonized Stitch 162/163 warm palette; 2026-12-13 aligned to Stitch _14/_12:
// navy #0A2735 headings/selection, blue #004E72 icons, orange #FF6D41 CTA, yellow #F2C14E count chip).
// No data, no API calls, no money logic lives here: every number shown through these components is
// passed in by the page, straight from the server's cart/quote responses.

import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { cn, toPersianNum } from "@/lib/utils";

/** Section card with an icon + title header and an optional action on the left (Stitch 24/29). */
export function SectionCard({
  icon, title, action, children, className, id,
}: {
  icon?: ReactNode;
  title: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section id={id} className={cn("rounded-[18px] border border-[#E4E2DD] bg-white p-4 md:p-6", className)}>
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E2DD] pb-4">
        <h2 className="flex items-center gap-2 text-lg font-bold leading-7 text-[#0A2735]">
          {icon && <span className="flex h-6 w-6 items-center justify-center text-[#004E72] [&_svg]:h-5 [&_svg]:w-5" aria-hidden>{icon}</span>}
          {title}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Small rounded label used for counts and states («۳ قلم کالا», «پیش‌فرض», «تأیید شده»). */
export function Chip({ children, tone = "neutral", className, dir }: { children: ReactNode; tone?: "neutral" | "blue" | "honey" | "yellow" | "success" | "ink"; className?: string; dir?: "ltr" | "rtl" }) {
  const tones = {
    neutral: "bg-warm-sand text-ink-soft",
    blue: "bg-petrol/10 text-petrol",
    honey: "bg-sun-soft text-[#7A5A10] ring-1 ring-sun/60",
    yellow: "bg-[#F2C14E] text-brand-navy",
    success: "bg-success-50 text-success-700",
    ink: "bg-ink text-white",
  } as const;
  return <span dir={dir} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-2xs font-bold", tones[tone], className)}>{children}</span>;
}

/** Selectable option card (radio on the right, title/desc, value on the left) — shipping/payment/address rows. */
export function OptionCard({
  selected, children, className, as = "label",
}: {
  selected: boolean;
  children: ReactNode;
  className?: string;
  as?: "label" | "div";
}) {
  const Tag = as;
  return (
    <Tag
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-[14px] border p-4 text-sm transition-colors duration-150",
        selected ? "border-2 border-[#0A2735] bg-[#F6F4EF]" : "border-[#E4E2DD] bg-white hover:border-[#004E72]",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

/** One label/value line of a totals block. */
export function TotalsRow({
  label, value, tone = "default", strong = false,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: "default" | "success" | "danger" | "muted";
  strong?: boolean;
}) {
  return (
    <div className={cn(
      "flex items-start justify-between gap-3",
      tone === "success" && "text-success-700",
      tone === "danger" && "text-danger-600",
      tone === "muted" && "text-neutral-500",
      strong && "font-black text-ink",
    )}>
      <span className={cn(tone === "default" && !strong && "text-neutral-600")}>{label}</span>
      <span className="whitespace-nowrap font-bold tabular-nums">{value}</span>
    </div>
  );
}

/** Checkout progress (Stitch 24 desktop / 29 mobile): «سبد خرید» is always the completed first stage. */
export function CheckoutStepper({ step, steps }: { step: number; steps: string[] }) {
  const all = ["سبد خرید", ...steps];
  const current = step + 1;
  return (
    <ol className="mb-6 flex items-center gap-2 rounded-[18px] border border-[#E4E2DD] bg-white p-4 md:gap-3 md:p-5" aria-label="مراحل خرید">
      {all.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className={cn("flex min-w-0 items-center gap-2 md:gap-3", i < all.length - 1 && "flex-1")} aria-current={active ? "step" : undefined}>
            <span className={cn(
              "flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-sm font-black md:h-10 md:w-10",
              done ? "bg-brand-navy text-white" : active ? "bg-brand-coral text-white ring-4 ring-brand-coral/20" : "bg-warm-sand text-neutral-400",
            )}>
              {done ? <Check className="h-4 w-4" strokeWidth={3} /> : toPersianNum(i + 1)}
            </span>
            <span className="min-w-0 leading-5">
              <span className={cn("block text-2xs font-semibold", done ? "text-petrol" : active ? "text-brand-navy" : "text-neutral-400", "max-md:hidden")}>
                {done ? `مرحله ${toPersianNum(i + 1)} (تکمیل شد)` : active ? "مرحلهٔ جاری" : i === all.length - 1 ? "مرحلهٔ نهایی" : `مرحله ${toPersianNum(i + 1)}`}
              </span>
              {done && i === 0 ? (
                <Link href="/cart" className="block truncate text-xs font-black text-mm-text hover:text-mm-blue md:text-sm">{label}</Link>
              ) : (
                <span className={cn("block truncate text-xs font-black md:text-sm", active || done ? "text-mm-text" : "text-neutral-400", !active && "max-sm:hidden")}>{label}</span>
              )}
            </span>
            {i < all.length - 1 && <span className={cn("h-0.5 min-w-3 flex-1 rounded-full", done ? "bg-brand-navy" : "bg-warm-beige")} aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

// Below md the site's fixed bottom navigation is 68px + the safe-area inset (globals.css .mobile-bottom-nav).
const ABOVE_BOTTOM_NAV: CSSProperties = { bottom: "calc(68px + env(safe-area-inset-bottom))" };

/**
 * Action row that becomes a sticky bottom bar on mobile (Stitch 11/29) and stays inline on desktop.
 * `summaryLabel/summaryValue` (mobile only) must be server values passed by the page.
 */
export function StickyActions({
  children, summaryLabel, summaryValue, className,
}: {
  children: ReactNode;
  summaryLabel?: ReactNode;
  summaryValue?: ReactNode;
  className?: string;
}) {
  return (
    <div
      style={ABOVE_BOTTOM_NAV}
      className={cn(
        "z-30 max-md:sticky max-md:-mx-4 max-md:border-t max-md:border-neutral-200 max-md:bg-white/95 max-md:px-4 max-md:py-3 max-md:shadow-[0_-8px_24px_-16px_rgb(10_39_53/0.35)] max-md:backdrop-blur",
        className,
      )}
    >
      {summaryValue !== undefined && (
        <div className="mb-2 flex items-baseline justify-between md:hidden">
          <span className="text-xs text-neutral-500">{summaryLabel}</span>
          <span className="text-lg font-black tabular-nums text-mm-text">{summaryValue}</span>
        </div>
      )}
      <div className="flex gap-3">{children}</div>
    </div>
  );
}

/** Primary CTA — Stitch _14/_12 orange #FF6D41 (brand.coral). */
export const primaryBtn =
  "flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-[#FF6D41] px-6 py-2 text-sm font-semibold leading-5 text-[#0A2735] transition-opacity duration-150 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
/** Secondary outline button. */
export const secondaryBtn =
  "flex min-h-11 items-center justify-center gap-2 rounded-[10px] border border-[#0A2735] bg-white px-4 py-2 text-sm font-semibold leading-5 text-[#0A2735] transition-colors duration-150 hover:bg-[#F2F1EC] disabled:opacity-50";

/** Product thumbnail: the real image when the product has one, otherwise the item's own emoji (never a stock photo). */
export function ItemThumb({ src, alt, emoji, size = "md" }: { src?: string | null; alt: string; emoji?: string; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "h-12 w-12 text-xl", md: "h-16 w-16 text-2xl", lg: "h-24 w-24 text-3xl md:h-28 md:w-28" } as const;
  return (
    <div className={cn("flex flex-shrink-0 items-center justify-center overflow-hidden rounded-[10px] border border-[#E4E2DD] bg-[#F6F4EF]", sizes[size])}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={alt} className="h-full w-full object-contain p-1.5" />
      ) : (
        <span aria-hidden>{emoji || "📦"}</span>
      )}
    </div>
  );
}

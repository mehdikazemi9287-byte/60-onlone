"use client";
// Shared frame for the personal-tools pages (Stitch 89 / 92 / 70):
// pale page canvas, breadcrumb, a white header card with an icon tile, title, subtitle and an actions slot.
// Visual language follows the megamarket home (mm-* / honey tokens), not Stitch's own brown/orange.
import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export const pCard = "rounded-lg border border-[#E3E8EE] bg-white";
export const pBtnPrimary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-mm-navy px-4 text-sm font-bold text-white transition hover:bg-mm-deep disabled:opacity-50";
export const pBtnSoft =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#EEF2F6] px-4 text-sm font-bold text-mm-navy transition hover:bg-[#E3E9F0] disabled:opacity-50";
export const pBtnOutline =
  "inline-flex min-h-9 items-center justify-center gap-1 rounded-lg border border-[#E3E8EE] bg-white px-3 text-xs font-bold text-mm-navy transition hover:border-mm-blue disabled:opacity-50";

export function PersonalPage({ children, wide = true }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="internal-page bg-[#F5F7FA] pb-12" dir="rtl">
      <div className={cn("container-page py-5 md:py-8", !wide && "max-w-3xl")}>{children}</div>
    </div>
  );
}

export function Crumbs({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav aria-label="مسیر صفحه" className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-mm-muted">
      {items.map((it, i) => (
        <span key={it.label} className="flex items-center gap-1.5">
          {i > 0 && <ChevronLeft className="h-3.5 w-3.5 opacity-60" aria-hidden />}
          {it.href ? <Link href={it.href} className="hover:text-mm-blue">{it.label}</Link> : <span className="font-bold text-mm-text" aria-current="page">{it.label}</span>}
        </span>
      ))}
    </nav>
  );
}

export function PageHeader({ icon, title, subtitle, badge, actions, aside }: {
  icon: ReactNode; title: string; subtitle?: ReactNode; badge?: ReactNode; actions?: ReactNode; aside?: ReactNode;
}) {
  return (
    <header className={cn(pCard, "mb-4 flex flex-col gap-4 p-4 md:mb-5 md:flex-row md:items-center md:justify-between md:p-6")}>
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-mm-navy text-white md:h-12 md:w-12" aria-hidden>{icon}</span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg font-black text-mm-text md:text-[26px] md:leading-[1.4]">{title}</h1>
            {badge}
          </div>
          {subtitle && <p className="mt-1 text-xs leading-6 text-mm-muted md:text-sm">{subtitle}</p>}
        </div>
      </div>
      {(actions || aside) && <div className="flex flex-wrap items-center gap-2 md:justify-end">{aside && <div className="grid w-full grid-cols-2 gap-2 md:flex md:w-auto">{aside}</div>}{actions}</div>}
    </header>
  );
}

export function StatTile({ icon, value, label }: { icon: ReactNode; value: ReactNode; label: string }) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-lg bg-[#EEF2F6] px-2.5 py-2.5 md:min-w-[9.5rem] md:gap-3 md:px-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-mm-navy text-white" aria-hidden>{icon}</span>
      <span className="min-w-0">
        <span className="block text-base font-black tabular-nums text-mm-navy">{value}</span>
        <span className="block truncate text-[11px] text-mm-muted">{label}</span>
      </span>
    </div>
  );
}

export function SoonBadge({ className }: { className?: string }) {
  return <span className={cn("rounded-full bg-honey-tint px-2 py-0.5 text-[11px] font-bold text-[#8A6516]", className)}>به‌زودی</span>;
}

export function LoginPrompt({ title, next }: { title: string; next: string }) {
  return (
    <PersonalPage wide={false}>
      <div className={cn(pCard, "px-6 py-16 text-center")}>
        <h1 className="mb-2 text-lg font-black text-mm-text">{title}</h1>
        <Link href={`/login?next=${encodeURIComponent(next)}`} className={cn(pBtnPrimary, "mt-3 px-6")}>ورود به حساب کاربری</Link>
      </div>
    </PersonalPage>
  );
}

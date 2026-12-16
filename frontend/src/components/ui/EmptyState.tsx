import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChevronLeft } from "lucide-react";

// layout-review 2026-12-13: one helpful empty state for public pages (explanation + real next steps)
// instead of a blank area or a list of «بدون …» rows. Only real routes are linked; no invented data.
export function EmptyState({ icon: Icon, title, text, actions, children }: {
  icon: LucideIcon; title: string; text: string;
  actions?: { label: string; href: string; primary?: boolean }[]; children?: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-warm-beige bg-white px-5 py-10 text-center shadow-sm md:px-10 md:py-14">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-warm-peach text-cta"><Icon className="h-8 w-8" strokeWidth={1.5} aria-hidden /></span>
      <h2 className="mt-4 text-lg font-black text-brand-navy md:text-xl">{title}</h2>
      <p className="mx-auto mt-2 max-w-xl text-sm leading-7 text-mm-muted">{text}</p>
      {actions && actions.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {actions.map((a) => (
            <Link key={a.href} href={a.href}
              className={a.primary
                ? "inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-[#FF6D41] px-5 text-sm font-bold text-white transition hover:brightness-95"
                : "inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-brand-navy/25 bg-white px-5 text-sm font-bold text-brand-navy transition hover:bg-brand-navy hover:text-white"}>
              {a.label}<ChevronLeft className="h-4 w-4" aria-hidden />
            </Link>
          ))}
        </div>
      )}
      {children && <div className="mt-8 border-t border-warm-beige pt-6 text-right">{children}</div>}
    </section>
  );
}

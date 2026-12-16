import Link from "next/link";

// Server-rendered step-by-step guide (2026-12-13, guides-accuracy). Every step must describe a real system step
// (see docs/reports/guides-accuracy.md for the code source of each sentence). Anything the code and the owner's
// decisions do not fix is written as «[تعیین مالک]» — never an invented number or promise.
export type GuideStep = { t: string; d: string; href?: string; cta?: string };

export function StepGuide({ id, title, intro, steps, notes, className = "" }: {
  id: string; title: string; intro?: string; steps: GuideStep[]; notes?: string[]; className?: string;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className={`scroll-mt-28 rounded-2xl border border-warm-beige bg-white p-5 md:p-7 ${className}`}>
      <h2 id={`${id}-h`} className="text-lg font-black text-mm-navy md:text-[22px]">{title}</h2>
      {intro && <p className="mt-1 text-sm leading-7 text-mm-muted">{intro}</p>}
      <ol className="mt-5 space-y-3">
        {steps.map((s, i) => (
          <li key={s.t} className="flex items-start gap-3 rounded-xl bg-warm-cream p-4">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mm-navy text-sm font-black text-white">{(i + 1).toLocaleString("fa-IR")}</span>
            <span className="min-w-0">
              <b className="block text-[15px] font-black text-mm-text">{s.t}</b>
              <span className="mt-1 block text-sm leading-7 text-mm-muted">{s.d}</span>
              {s.href && <Link href={s.href} className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-petrol underline underline-offset-4">{s.cta ?? "ادامه"}</Link>}
            </span>
          </li>
        ))}
      </ol>
      {notes && notes.length > 0 && (
        <ul className="mt-4 space-y-1.5 rounded-xl bg-sun-soft p-4 text-xs leading-6 text-mm-navy">
          {notes.map((n) => <li key={n}>• {n}</li>)}
        </ul>
      )}
    </section>
  );
}

/** Owner decision 2026-12-13: support line for bulk and organization orders. */
export const ORG_SUPPORT_PHONE_FA = "۰۹۱۲۰۵۱۹۱۳۵";
export const ORG_SUPPORT_PHONE_TEL = "tel:+989120519135";
export const LEGAL_OWNER_FA = "شرکت پشتیبانی و بازرگانی ایرانیان کارنامه آزما نوین (سهامی خاص)";

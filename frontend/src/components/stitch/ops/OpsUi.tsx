// Shared Stitch wave-2 "ops" building blocks (supplier portal 71/72, settlement 67, ledger 68, admin command 86).
// Presentational only: every number shown through these comes from the caller, which reads it from the real API.
// Colours use dark-mode-mapped utilities (bg-white, text-neutral-*, text-brand-navy) so the admin/supplier
// dark theme in globals.css keeps working; mm-blue is used only for small accents.
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { ChevronLeft, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";

export function OpsHero({ icon: Icon, eyebrow, title, desc, actions, children, className }: {
  icon: LucideIcon; eyebrow?: string; title: string; desc?: React.ReactNode; actions?: React.ReactNode;
  children?: React.ReactNode; className?: string;
}) {
  return (
    <section className={cn("rounded-2xl border border-line bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.05)] md:p-6", className)}>
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-mm-navy text-white"><Icon className="h-6 w-6" aria-hidden /></span>
          <div className="min-w-0">
            {eyebrow && <p className="mb-1 inline-flex rounded-full bg-mm-blue/10 px-2.5 py-0.5 text-[11px] font-bold text-mm-blue">{eyebrow}</p>}
            <h1 className="text-xl font-black leading-[1.6] text-neutral-900 md:text-2xl">{title}</h1>
            {desc && <div className="mt-1 max-w-3xl text-sm leading-7 text-neutral-600">{desc}</div>}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export function OpsButton({ href, children, primary, onClick, disabled, type = "button" }: {
  href?: string; children: React.ReactNode; primary?: boolean; onClick?: () => void; disabled?: boolean; type?: "button" | "submit";
}) {
  const cls = cn("inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold transition disabled:opacity-50",
    primary ? "bg-mm-navy text-white hover:bg-mm-deep" : "border border-line-strong bg-white text-brand-navy hover:border-mm-navy");
  if (href) return <Link href={href} className={cls}>{children}</Link>;
  return <button type={type} className={cls} onClick={onClick} disabled={disabled}>{children}</button>;
}

const TONES = {
  navy: "bg-[#EAF1F9] text-mm-blue",
  honey: "bg-honey-tint text-[#8A6516]",
  mint: "bg-mm-mint text-success-700",
  danger: "bg-danger-50 text-danger-700",
} as const;

/** KPI tile (Stitch 71/86/67/68). `value === null` renders an honest dash with the reason in `note`. */
export function Kpi({ icon: Icon, label, value, unit, note, tone = "navy", href, busy, feature }: {
  icon: LucideIcon; label: string; value: React.ReactNode | null; unit?: string; note?: React.ReactNode;
  tone?: keyof typeof TONES; href?: string; busy?: boolean; feature?: boolean;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className={cn("text-xs font-bold", feature ? "text-white/80" : "text-neutral-600")}>{label}</span>
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", feature ? "bg-white/10 text-honey" : TONES[tone])}>
          <Icon className="h-5 w-5" aria-hidden />
        </span>
      </div>
      <p className="mt-2 flex items-baseline gap-1.5">
        <strong className={cn("text-2xl font-black tabular-nums md:text-[28px]", feature ? "text-white" : "text-neutral-900")}>
          {busy ? "…" : value ?? "—"}
        </strong>
        {unit && value !== null && !busy && <span className={cn("text-xs", feature ? "text-white/70" : "text-neutral-500")}>{unit}</span>}
      </p>
      {note && <p className={cn("mt-2 text-[11px] leading-6", feature ? "text-white/70" : "text-neutral-500")}>{note}</p>}
      {href && <span className={cn("mt-3 flex items-center justify-between border-t pt-2 text-[11px] font-bold", feature ? "border-white/15 text-white" : "border-line text-brand-navy")}>
        مشاهده و رسیدگی<ChevronLeft className="h-3.5 w-3.5" aria-hidden /></span>}
    </>
  );
  const cls = cn("flex flex-col rounded-2xl p-4 md:p-5", feature
    ? "bg-gradient-to-bl from-mm-navy to-mm-deep text-white shadow-[0_10px_30px_-18px_rgba(10,39,53,0.6)]"
    : "border border-line bg-white shadow-[0_1px_6px_rgba(17,24,39,0.05)]", href && "transition hover:border-mm-navy");
  return href ? <Link href={href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function OpsSection({ icon: Icon, title, desc, action, children, className, id, ...rest }: {
  icon?: LucideIcon; title: string; desc?: React.ReactNode; action?: React.ReactNode; children?: React.ReactNode;
  className?: string; id?: string;
} & Omit<React.HTMLAttributes<HTMLElement>, "title">) {
  const headId = id ? id + "-title" : undefined;
  return (
    <section {...rest} id={id} aria-labelledby={headId} className={cn("min-w-0 rounded-2xl border border-line bg-white p-4 shadow-[0_1px_6px_rgba(17,24,39,0.05)] md:p-5", className)}>
      <div className="mb-4 flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF1F9] text-mm-blue"><Icon className="h-5 w-5" aria-hidden /></span>}
          <div className="min-w-0">
            <h2 id={headId} className="text-base font-black text-neutral-900 md:text-lg">{title}</h2>
            {desc && <div className="mt-0.5 text-xs leading-6 text-neutral-500">{desc}</div>}
          </div>
        </div>
        {action && <div className="flex shrink-0 flex-wrap gap-2">{action}</div>}
      </div>
      {children}
    </section>
  );
}

/** "به‌زودی" placeholder for a Stitch block whose backend API does not exist yet. Never shows sample numbers. */
export function Soon({ title, text, icon: Icon = Clock3 }: { title: string; text: string; icon?: LucideIcon }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-dashed border-line-strong bg-neutral-50 p-4" role="note">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-neutral-500"><Icon className="h-4 w-4" aria-hidden /></span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-black text-neutral-800">{title}
          <span className="rounded-full bg-honey-tint px-2 py-0.5 text-[10px] font-bold text-[#8A6516]">به‌زودی</span></p>
        <p className="mt-1 text-xs leading-6 text-neutral-500">{text}</p>
      </div>
    </div>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl bg-neutral-50 p-4 text-center text-sm leading-7 text-neutral-500" role="status">{children}</p>;
}

export function Alert({ ok, children }: { ok?: boolean; children: React.ReactNode }) {
  return <div role={ok ? "status" : "alert"} className={cn("rounded-xl p-3 text-sm leading-7",
    ok ? "bg-mm-mint text-success-700" : "bg-danger-50 text-danger-700")}>{children}</div>;
}

/** Table classes matching the Stitch light-blue header rows. */
export const T = {
  // `relative` keeps absolutely-positioned descendants (sr-only labels) inside the scroller: without it an RTL
  // table wider than the phone widened the whole page (390px overflow on /admin).
  wrap: "relative overflow-x-auto rounded-xl border border-line",
  table: "w-full min-w-[560px] text-right text-sm",
  thead: "bg-[#EEF3F9] text-xs font-bold text-brand-navy",
  th: "whitespace-nowrap px-3 py-2.5",
  tr: "border-t border-line",
  td: "px-3 py-3 align-middle",
};

export function Chip({ children, tone = "navy" }: { children: React.ReactNode; tone?: keyof typeof TONES }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold", TONES[tone])}>{children}</span>;
}

/** Integer minor-unit string/number → grouped Persian digits (no float math; BigInt-safe). */
export function groupMinor(v: string | number | null | undefined): string | null {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v);
  if (!/^-?\d+$/.test(s)) return null;
  return BigInt(s).toLocaleString("fa-IR");
}

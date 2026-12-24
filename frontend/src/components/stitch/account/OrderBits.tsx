// Small presentational pieces shared by the personal dashboard and the orders pages (Stitch 79/90/91).
import { Check, MapPin, Package, Truck, Receipt, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { faDateTime, statusInfo, TONE_CLASS, type TimelineStep } from "./orderStatus";

export function StatusChip({ status, className }: { status: string; className?: string }) {
  const s = statusInfo(status);
  const t = TONE_CLASS[s.tone];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold", t.chip, className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} aria-hidden="true" />
      {s.label}
    </span>
  );
}

const STEP_ICON: Record<string, typeof Check> = { placed: Receipt, paid: Wallet, preparing: Package, shipped: Truck, delivered: MapPin };

/** Horizontal stepper on md+, vertical list on mobile — both from the same real steps. */
export function OrderTimeline({ steps, className }: { steps: TimelineStep[]; className?: string }) {
  const doneCount = steps.filter((s) => s.state === "done").length;
  const currentIdx = steps.findIndex((s) => s.state === "current");
  const progress = Math.max(doneCount - 1, currentIdx, 0) / (steps.length - 1);
  return (
    <div className={className}>
      {/* desktop */}
      <ol className="relative hidden grid-cols-5 md:grid" aria-label="روند سفارش">
        <span aria-hidden="true" className="absolute inset-x-[10%] top-5 h-1 rounded-full bg-line" />
        <span aria-hidden="true" className="absolute right-[10%] top-5 h-1 rounded-full bg-mm-navy" style={{ width: `${progress * 80}%` }} />
        {steps.map((s) => {
          const Icon = s.state === "done" ? Check : STEP_ICON[s.key] ?? Package;
          return (
            <li key={s.key} className="relative flex flex-col items-center text-center" aria-current={s.state === "current" ? "step" : undefined}>
              <span className={cn("relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-4 border-white",
                s.state === "done" && "bg-mm-navy text-white",
                s.state === "current" && "bg-mm-navy text-white ring-4 ring-mm-blue/20",
                s.state === "todo" && "bg-neutral-100 text-ink-faint")}>
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className={cn("mt-2 text-xs font-black", s.state === "todo" ? "text-ink-faint" : s.state === "current" ? "text-mm-blue" : "text-mm-text")}>{s.label}</span>
              {s.at && <span className="mt-0.5 text-[11px] text-mm-muted">{faDateTime(s.at)}</span>}
              {s.state === "current" && !s.at && <span className="mt-0.5 text-[11px] font-bold text-mm-blue">مرحلهٔ فعلی</span>}
            </li>
          );
        })}
      </ol>
      {/* mobile */}
      <ol className="space-y-3 md:hidden" aria-label="روند سفارش">
        {steps.map((s, i) => {
          const Icon = s.state === "done" ? Check : STEP_ICON[s.key] ?? Package;
          return (
            <li key={s.key} className="relative flex items-start gap-3" aria-current={s.state === "current" ? "step" : undefined}>
              {i < steps.length - 1 && <span aria-hidden="true" className={cn("absolute right-[13px] top-7 h-[calc(100%-12px)] w-0.5", s.state === "done" ? "bg-mm-navy" : "bg-line")} />}
              <span className={cn("relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full",
                s.state === "todo" ? "bg-neutral-100 text-ink-faint" : "bg-mm-navy text-white")}>
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className={cn("block text-sm font-black", s.state === "todo" ? "text-ink-faint" : s.state === "current" ? "text-mm-blue" : "text-mm-text")}>{s.label}</span>
                {s.at ? <span className="block text-xs text-mm-muted">{faDateTime(s.at)}</span>
                  : s.state === "current" ? <span className="block text-xs font-bold text-mm-blue">مرحلهٔ فعلی</span> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function PanelCard({ className, children, ...rest }: React.HTMLAttributes<HTMLElement>) {
  return (
    <section {...rest} className={cn("rounded-2xl border border-line bg-white p-4 md:p-5", className)}>
      {children}
    </section>
  );
}

export function ItemThumb() {
  // Order items carry no verified product image; show a neutral icon instead of a placeholder photo.
  return (
    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-line bg-canvas text-ink-faint" aria-hidden="true">
      <Package className="h-5 w-5" />
    </span>
  );
}

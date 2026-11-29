"use client";

// Quantity stepper (Stitch 08/12: − value + pill). Keeps a numeric input so typing large quantities still works.
import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

export function QtyStepper({ value, min, max, onChange, label, className, compact }: {
  value: number; min: number; max: number; onChange: (n: number) => void; label: string; className?: string; compact?: boolean;
}) {
  const btn = cn("flex h-11 items-center justify-center text-ink disabled:opacity-30", compact ? "w-8" : "w-10");
  const clamp = (n: number) => Math.min(max, Math.max(min, Math.floor(n) || min));
  return (
    <div className={cn("flex h-11 items-center rounded-xl border border-neutral-200 bg-white", className)}>
      <button type="button" onClick={() => onChange(clamp(value + 1))} disabled={value >= max} aria-label="افزایش تعداد"
        className={btn}><Plus className="h-4 w-4" /></button>
      <input type="number" inputMode="numeric" min={min} max={max} value={value} aria-label={label}
        onChange={(e) => onChange(clamp(Number(e.target.value)))}
        className={cn("h-full min-w-0", compact ? "w-9" : "w-14", " border-0 bg-transparent text-center text-base font-black tabular-nums text-ink outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none")} />
      <button type="button" onClick={() => onChange(clamp(value - 1))} disabled={value <= min} aria-label="کاهش تعداد"
        className={btn}><Minus className="h-4 w-4" /></button>
    </div>
  );
}

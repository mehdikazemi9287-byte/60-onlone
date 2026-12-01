// Shared presentational pieces for customer reviews (Stitch 78). Every number comes from the caller (real API).
import { Star } from "lucide-react";
import { cn, toPersianNum } from "@/lib/utils";

/** Read-only stars. `value` may be fractional (average); rendered with a clipped overlay, no invented values. */
export function Stars({ value, size = "h-4 w-4", className }: { value: number; size?: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = Math.max(0, Math.min(1, value - (i - 1)));
        return (
          <span key={i} className={cn("relative inline-block", size)}>
            <Star className={cn("absolute inset-0 text-neutral-300", size)} />
            {fill > 0 && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star className={cn("fill-honey text-honey", size)} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

/** Interactive 1–5 picker (radio group, keyboard accessible). */
export function StarPicker({ value, onChange, labels }: { value: number; onChange: (v: number) => void; labels: Record<number, string> }) {
  return (
    <div role="radiogroup" aria-label="امتیاز کلی شما" className="flex gap-1">
      {[1, 2, 3, 4, 5].map((i) => (
        <button key={i} type="button" role="radio" aria-checked={value === i} aria-label={`${toPersianNum(i)} از ۵ — ${labels[i]}`}
          onClick={() => onChange(i)}
          className="flex h-11 w-11 items-center justify-center rounded-xl transition hover:bg-honey-tint focus-visible:outline focus-visible:outline-2 focus-visible:outline-mm-blue">
          <Star className={cn("h-7 w-7", i <= value ? "fill-honey text-honey" : "text-neutral-300")} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

export function faAverage(avg: number) {
  return toPersianNum(avg.toFixed(1)).replace(".", "٫");
}

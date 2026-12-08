// Description + technical specification cards (Stitch 08 «مشخصات فنی» tile grid / 12 content cards).
// Values come only from the product API (spec_groups, or the legacy specs list when no groups exist).
import { FileText, ListChecks } from "lucide-react";
import type { SpecGroup } from "@/lib/storefront";

const card = "rounded-2xl border border-warm-beige bg-white p-4 sm:p-5";

export function SpecPanel({ description, groups, specs }: {
  description: string; groups: SpecGroup[]; specs: { label: string; value: unknown }[];
}) {
  if (!description && !groups.length && !specs.length) return null;
  return (
    <div className="space-y-4">
      {(groups.length > 0 || specs.length > 0) && (
        <section aria-labelledby="spec-h" className={card}>
          <h2 id="spec-h" className="mb-4 flex items-center gap-2 text-base font-black text-mm-text"><ListChecks className="h-5 w-5 text-ink" aria-hidden="true" />مشخصات فنی</h2>
          {groups.length > 0 ? groups.map((g) => (
            <div key={g.group_fa} className="mb-4 last:mb-0">
              {groups.length > 1 && <h3 className="mb-2 text-xs font-black text-mm-muted">{g.group_fa}</h3>}
              <dl className="grid gap-2 sm:grid-cols-2">
                {g.items.map((i) => (
                  <div key={i.code} className="min-w-0 rounded-xl bg-warm-cream/70 px-3 py-2.5">
                    <dt className="text-xs text-mm-muted">{i.label_fa}</dt>
                    <dd className="mt-0.5 break-words text-sm font-bold text-mm-text">{i.value_fa}</dd>
                  </div>))}
              </dl>
            </div>
          )) : (
            <dl className="grid gap-2 sm:grid-cols-2">
              {specs.map((s) => (
                <div key={s.label} className="min-w-0 rounded-xl bg-warm-cream/70 px-3 py-2.5">
                  <dt className="text-xs text-mm-muted">{s.label}</dt>
                  <dd className="mt-0.5 break-words text-sm font-bold text-mm-text">{typeof s.value === "object" ? JSON.stringify(s.value) : String(s.value)}</dd>
                </div>))}
            </dl>
          )}
        </section>
      )}
      {description && (
        <section aria-labelledby="desc-h" className={card}>
          <h2 id="desc-h" className="mb-2 flex items-center gap-2 text-base font-black text-mm-text"><FileText className="h-5 w-5 text-ink" aria-hidden="true" />معرفی کالا</h2>
          <p className="whitespace-pre-line text-sm leading-8 text-neutral-700">{description}</p>
        </section>
      )}
    </div>
  );
}

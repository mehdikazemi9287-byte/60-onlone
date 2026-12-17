// Description + technical specification cards (Stitch 08 «مشخصات فنی» tile grid / 12 content cards).
// Values come only from the product API (spec_groups, or the legacy specs list when no groups exist).
import { FileText, ListChecks } from "lucide-react";
import type { SpecGroup } from "@/lib/storefront";

const card = "rounded-[18px] border border-[#E4E2DD] bg-white p-6 lg:p-8";

export function SpecPanel({ description, groups, specs }: {
  description: string; groups: SpecGroup[]; specs: { label: string; value: unknown }[];
}) {
  if (!description && !groups.length && !specs.length) return null;
  return (
    <div className="space-y-4">
      {(groups.length > 0 || specs.length > 0) && (
        <section aria-labelledby="spec-h" className={card}>
          <h2 id="spec-h" className="mb-4 flex items-center gap-2 text-lg font-bold leading-7 text-[#0A2735]"><ListChecks className="h-5 w-5 text-[#004E72]" aria-hidden="true" />مشخصات فنی</h2>
          {groups.length > 0 ? groups.map((g) => (
            <div key={g.group_fa} className="mb-4 last:mb-0">
              {groups.length > 1 && <h3 className="mb-2 text-xs font-black text-mm-muted">{g.group_fa}</h3>}
              <dl className="grid gap-x-8 sm:grid-cols-2">
                {g.items.map((i) => (
                  <div key={i.code} className="flex min-w-0 items-center justify-between gap-3 border-b border-[#E4E2DD] py-2">
                    <dt className="text-xs leading-5 text-[#304A59]">{i.label_fa}</dt>
                    <dd className="break-words text-left text-xs font-medium leading-4 text-[#0A2735]">{i.value_fa}</dd>
                  </div>))}
              </dl>
            </div>
          )) : (
            <dl className="grid gap-x-8 sm:grid-cols-2">
              {specs.map((s) => (
                <div key={s.label} className="flex min-w-0 items-center justify-between gap-3 border-b border-[#E4E2DD] py-2">
                  <dt className="text-xs leading-5 text-[#304A59]">{s.label}</dt>
                  <dd className="break-words text-left text-xs font-medium leading-4 text-[#0A2735]">{typeof s.value === "object" ? JSON.stringify(s.value) : String(s.value)}</dd>
                </div>))}
            </dl>
          )}
        </section>
      )}
      {description && (
        <section aria-labelledby="desc-h" className={card}>
          <h2 id="desc-h" className="mb-2 flex items-center gap-2 text-lg font-bold leading-7 text-[#0A2735]"><FileText className="h-5 w-5 text-[#004E72]" aria-hidden="true" />معرفی کالا</h2>
          <p className="whitespace-pre-line text-sm leading-7 text-[#304A59]">{description}</p>
        </section>
      )}
    </div>
  );
}

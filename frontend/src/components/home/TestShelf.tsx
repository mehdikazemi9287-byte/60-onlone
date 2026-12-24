import Link from "next/link";
import { IconTile, TestTag } from "@/components/catalog/TestTag";
import { formatPrice } from "@/lib/utils";

type Item = { slug: string; title_fa: string; category_slug: string; department: string; color: string; test_price_minor: number };

/** Home row of labelled test goods, one per department. Gone as soon as the test catalog is switched off. */
export async function TestShelf() {
  const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
  const items: Item[] = await fetch(origin + "/api/v1/catalog/infra/test-shelf", { cache: "no-store", signal: AbortSignal.timeout(6000) })
    .then((r) => (r.ok ? r.json() : { items: [] })).then((d) => d.items ?? []).catch(() => []);
  if (items.length < 4) return null;
  return (
    <section dir="rtl" aria-labelledby="test-shelf" className="bg-mm-bg">
      <div className="mx-auto w-full max-w-[1280px] px-4 pb-6 sm:px-6 lg:px-8">
        <div className="mb-3 flex items-center gap-2">
          <h2 id="test-shelf" className="text-lg font-black text-mm-text">از هر دسته یک کالا</h2><TestTag good label="کالاهای تست" />
        </div>
        <ul className="flex snap-x gap-3 overflow-x-auto pb-3">
          {items.map((p) => (
            <li key={p.slug} className="w-44 shrink-0 snap-start">
              <Link href={`/products/${encodeURIComponent(p.slug)}`} rel="nofollow" className="flex h-full flex-col rounded-2xl bg-white p-3 ring-1 ring-[#E9EDF2] transition hover:-translate-y-0.5 hover:shadow-lg">
                <IconTile slug={p.category_slug} name={p.department} color={p.color} className="h-32 w-full" />
                <span className="mt-2 text-[11px] font-bold" style={{ color: p.color }}>{p.department}</span>
                <span className="mt-1 line-clamp-2 min-h-10 text-[13px] leading-5 text-mm-text">{p.title_fa}</span>
                <span className="mt-auto pt-2 text-sm font-black text-mm-text">{formatPrice(p.test_price_minor)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

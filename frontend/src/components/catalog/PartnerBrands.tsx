"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { storefront } from "@/lib/storefront";
import { toPersianNum } from "@/lib/utils";

// layout-review 2026-12-13: real brands that have real products (GET /storefront/brands). Nothing → nothing shown.
export function PartnerBrands({ title = "برندهای موجود در شصت‌آنلاین", limit = 12 }: { title?: string; limit?: number }) {
  const [items, setItems] = useState<{ name: string; product_count: number; image_url: string | null; logo_url?: string | null }[] | null>(null);
  useEffect(() => { let off = false; storefront.brands().then((r) => { if (!off) setItems(r.items.filter((b) => b.product_count > 0)); }).catch(() => { if (!off) setItems([]); }); return () => { off = true; }; }, []);
  if (!items || !items.length) return null;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="text-base font-black text-brand-navy">{title}</h3>
        <Link href="/brands" className="text-xs font-bold text-[#004E72] hover:underline">همهٔ برندها</Link>
      </div>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {items.slice(0, limit).map((b) => {
          const logo = b.logo_url || b.image_url;
          return (
            <li key={b.name}>
              <Link href={`/search?brand=${encodeURIComponent(b.name)}`} className="flex h-full flex-col items-center gap-2 rounded-xl border border-warm-beige bg-warm-cream p-3 text-center transition hover:border-brand-navy">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {logo ? <img src={logo} alt={b.name} loading="lazy" referrerPolicy="no-referrer" className="h-10 w-full object-contain" />
                  : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-sm font-black text-brand-navy ring-1 ring-warm-beige" aria-hidden>{b.name.slice(0, 1)}</span>}
                <b className="line-clamp-1 text-xs text-brand-navy">{b.name}</b>
                <small className="text-[11px] tabular-nums text-mm-muted">{toPersianNum(b.product_count)} کالا</small>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

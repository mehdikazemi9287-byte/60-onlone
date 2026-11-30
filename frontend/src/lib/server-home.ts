import "server-only";
// Server-side homepage data (2026-11-30, Stitch 65/66 rebuild). Every value is a real API response from the Flask
// backend; requests are sent WITHOUT a session, so the storefront always answers with personal (retail) prices —
// organizational/wholesale prices can never reach the homepage. Any failure returns null for that part and the
// client component fetches it itself (same public endpoints), so the page never shows invented data.
import { normalizeProduct } from "./api";
import type { Product } from "./types";
import type { PackDetail, PackSummary, TaxNode } from "./storefront";
import type { Shop } from "./shops";
import { RAIL_CATEGORIES, flatCategories } from "@/components/home/homeConfig";
import type { PageContent } from "./content-types";

const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
const REVALIDATE = 120;

async function get<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(origin + "/api/v1" + path, { next: { revalidate: REVALIDATE }, signal: AbortSignal.timeout(6000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

import type { Brand, HomeInitial } from "@/components/home/HomeSections";

type Rows = { items: Parameters<typeof normalizeProduct>[0][]; total: number };
const list = (qs: string) => get<Rows>("/storefront/products?group=family&sort=relevance&" + qs).then((r) => (r ? r.items.map(normalizeProduct) : null));

export async function serverHomeData(): Promise<HomeInitial> {
  const [tax, pool, buyable, packList, brands, shops, content] = await Promise.all([
    get<{ items: TaxNode[] }>("/storefront/taxonomy"),
    list("page=1&page_size=48"),
    list("page=1&page_size=36&availability=purchasable"),
    get<{ items: PackSummary[] }>("/storefront/packs"),
    get<{ items: Brand[] }>("/storefront/brands"),
    get<{ items: Shop[] }>("/shops"),
    get<{ content: PageContent }>("/content/pages/homepage"),
  ]);
  const cats = tax ? flatCategories(tax.items) : null;
  let catProducts: Record<string, Product[]> | null = null;
  if (cats) {
    const top = cats.slice().sort((a, b) => b.product_count - a.product_count).slice(0, RAIL_CATEGORIES);
    const lists = await Promise.all(top.map((c) => list("page=1&page_size=24&category=" + encodeURIComponent(c.slug))));
    if (lists.every((l) => l !== null)) catProducts = Object.fromEntries(top.map((c, i) => [c.slug, lists[i]!]));
  }
  let packs: PackDetail[] | null = null;
  if (packList) {
    const details = await Promise.all(packList.items.slice(0, 12).map((p) => get<{ pack: PackDetail }>("/storefront/packs/" + encodeURIComponent(p.slug))));
    if (details.every((d) => d !== null)) packs = details.map((d) => d!.pack);
  }
  return {
    cats, pool, buyable, catProducts, packs,
    brands: brands?.items ?? null,
    shops: shops?.items ?? null,
    content: content && Array.isArray(content.content?.blocks) ? content.content : null,
  };
}

import "server-only";
import { cache } from "react";
import { normalizeProduct } from "./api";
const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
export const site = "https://60online.ir";
/** Short meta description: first ~155 chars, cut at a word boundary (search snippets are ~160). */
export function metaDescription(text: string | null | undefined, max = 155): string | undefined {
  const t = (text ?? "").replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  if (t.length <= max) return t;
  const cut = t.slice(0, max), sp = cut.lastIndexOf(" ");
  return (sp > max * 0.6 ? cut.slice(0, sp) : cut) + "…";
}
/** cache(): metadata + page share one backend call per request. */
export const serverStorefrontProduct = cache(async (slug: string): Promise<import("./storefront").ProductPage | null> => {
  const res = await fetch(origin + "/api/v1/storefront/products/" + encodeURIComponent(slug), { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("دریافت اطلاعات کالا ناموفق بود");
  return res.json();
});
export async function serverProduct(slug: string) {
  const res = await fetch(
    origin + "/api/v1/products/" + encodeURIComponent(slug),
    { cache: "no-store", signal: AbortSignal.timeout(10000) },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("دریافت اطلاعات کالا ناموفق بود");
  const data = await res.json();
  return normalizeProduct(data.product);
}
/** Every non-empty node of the real taxonomy (department → category → subcategory → product type), flattened. */
/** Real taxonomy tree; React cache() = one backend call per request even when metadata + page both need it. */
export const serverTaxonomy = cache(async (): Promise<import("./storefront").TaxNode[]> => {
  const res = await fetch(origin + "/api/v1/storefront/taxonomy", { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("دریافت دسته‌ها ناموفق بود");
  return ((await res.json()) as { items: import("./storefront").TaxNode[] }).items;
});
/** The shop menu (all departments, «به‌زودی» included). */
export const serverMenu = cache(async (): Promise<import("./storefront").TaxNode[]> => {
  const res = await fetch(origin + "/api/v1/catalog/infra/departments", { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("دریافت منو ناموفق بود");
  return ((await res.json()) as { items: import("./storefront").TaxNode[] }).items;
});
export const serverCategories = cache(async () => {
  const data = { items: await serverTaxonomy() };
  const out: { slug: string; name_fa: string; product_count: number; level: string }[] = [];
  const walk = (n: import("./storefront").TaxNode) => { if (!n.test_only) out.push({ slug: n.slug, name_fa: n.name_fa, product_count: n.product_count, level: n.level }); n.children.forEach(walk); };
  data.items.forEach(walk);
  return out;
});
/** First page of a category listing exactly as SearchCatalog asks for it without filters (anonymous viewer, so
 *  retail prices only — never wholesale/org). Lets /category/[slug] ship its product list in the first HTML. */
export async function serverCategoryFirstPage(category: string) {
  const qs = new URLSearchParams({ group: "family", page: "1", page_size: "24", sort: "relevance", category });
  const res = await fetch(origin + "/api/v1/storefront/products?" + qs, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("دریافت کالاهای دسته ناموفق بود");
  const d = await res.json();
  return {
    items: (d.items as Parameters<typeof normalizeProduct>[0][]).map(normalizeProduct),
    total: d.total as number, pages: Math.max(1, d.total_pages as number),
    packs: (d.packs ?? []) as import("./storefront").PackSummary[],
    facets: (d.facets ?? null) as import("./storefront").Facets | null,
    attribute_facets: (d.attribute_facets ?? []) as import("./storefront").AttributeFacet[],
  };
}
export async function allPublicProducts() {
  // Sitemap source. 2026-12-02: live /sitemap.xml answered 500 — one failed page (timeout / 429 / 5xx) threw and took the
  // whole sitemap down. Now each page is retried briefly, and on a persistent failure the pages already read are returned.
  const items: { slug: string; availability?: string }[] = [];
  const getPage = async (page: number) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(origin + "/api/v1/storefront/products?group=sku&page_size=48&page=" + page,
          { cache: "no-store", signal: AbortSignal.timeout(10000) });
        if (res.ok) return await res.json() as { items: { slug: string; availability?: string }[]; total_pages: number };
        if (res.status < 500 && res.status !== 429) break;
      } catch { /* timeout / network: retry */ }
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
    return null;
  };
  for (let page = 1; page <= 1000; page++) {
    const data = await getPage(page);
    if (!data) { console.error(`[sitemap] catalogue page ${page} failed; serving ${items.length} products`); return items; }
    items.push(...data.items);
    if (page >= data.total_pages) return items;
  }
  return items;
}
/** Public shop page (first page of retail-channel offers only — backend public_shop never returns org/wholesale prices). */
export const serverShop = cache(async (slug: string): Promise<{ shop: import("./shops").Shop; items: import("./shops").ShopItem[];
  total: number; page: number; page_size: number } | null> => {
  const res = await fetch(origin + "/api/v1/shops/" + encodeURIComponent(slug), { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("دریافت اطلاعات غرفه ناموفق بود");
  return res.json();
});
/** Booth extras; null when unavailable, so the goods list still renders. */
export const serverBooth = cache(async (slug: string): Promise<import("./shops").Booth | null> => {
  try {
    const res = await fetch(origin + "/api/v1/shops/" + encodeURIComponent(slug) + "/booth", { cache: "no-store", signal: AbortSignal.timeout(6000) });
    return res.ok ? res.json() : null;
  } catch { return null; }
});
export const serverPack = cache(async (slug: string): Promise<import("./storefront").PackDetail | null> => {
  const res = await fetch(origin + "/api/v1/storefront/packs/" + encodeURIComponent(slug), { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("دریافت اطلاعات پک آماده ناموفق بود");
  return ((await res.json()) as { pack: import("./storefront").PackDetail }).pack;
});
/** Published packs (public list). */
export async function serverPacks(): Promise<{ slug: string }[]> {
  const res = await fetch(origin + "/api/v1/storefront/packs", { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("دریافت پک‌های آماده ناموفق بود");
  return ((await res.json()) as { items: { slug: string }[] }).items;
}
/** Active, approved public shops (the API returns at most 200). */
export async function serverShops(): Promise<{ slug: string | null }[]> {
  const res = await fetch(origin + "/api/v1/shops", { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("دریافت غرفه‌ها ناموفق بود");
  return ((await res.json()) as { items: { slug: string | null }[] }).items;
}

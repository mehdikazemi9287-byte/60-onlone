import "server-only";
import { cache } from "react";
import { normalizeProduct } from "./api";
import { site } from "./server-catalog";
import type { Facets } from "./storefront";

// Brand pages (/brand/<name>): anonymous viewer only, so retail prices only — never wholesale/org.
const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
export const BRAND_PAGE_SIZE = 24;
export type ServerBrand = { name: string; product_count: number; image_url: string | null; logo_url?: string | null };

const get = async (path: string) => {
  const res = await fetch(origin + "/api/v1/storefront/" + path, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error("دریافت اطلاعات برند ناموفق بود");
  return res.json();
};
const norm = (s: string) => s.replace(/[\u200c\s]+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").trim();

export const serverBrands = cache(async () => (await get("brands") as { items: ServerBrand[] }).items.filter((b) => b.product_count > 0));

/** A real brand with at least one visible product, or null (→ 404). */
export async function serverBrand(raw: string): Promise<ServerBrand | null> {
  let name = raw;
  try { name = decodeURIComponent(raw); } catch { return null; }
  return (await serverBrands()).find((b) => norm(b.name) === norm(name)) ?? null;
}

export const serverBrandProducts = cache(async (brand: string, category: string, page: number) => {
  const qs = new URLSearchParams({ group: "family", sort: "relevance", brand, page: String(page), page_size: String(BRAND_PAGE_SIZE) });
  if (category) qs.set("category", category);
  const d = await get("products?" + qs);
  const rows = d.items as { provenance?: string; availability?: string }[];
  return {
    // Search engines get a brand page only when it lists a real product that is not «به‌زودی» (server fields, not names).
    indexable: rows.some((r) => r.provenance !== "test" && r.availability !== "coming_soon"),
    items: (d.items as Parameters<typeof normalizeProduct>[0][]).map(normalizeProduct),
    total: d.total as number, pages: Math.max(1, d.total_pages as number), facets: (d.facets ?? null) as Facets | null,
  };
});

export const brandPath = (name: string) => "/brand/" + encodeURIComponent(name);
export const brandUrl = (name: string) => site + brandPath(name);

import type { MetadataRoute } from "next";
import {
  allPublicProducts,
  serverCategories,
  serverPacks,
  serverShops,
  site,
} from "@/lib/server-catalog";
import { publishedContent } from "@/lib/published-content";
import { LEGAL_PAGES } from "@/lib/legal-pages";
import { brandUrl, serverBrandProducts, serverBrands } from "@/lib/server-brands";
export const dynamic = "force-dynamic";

// CMS-backed help pages: listed only once their official text is published (otherwise they are noindex).
const HELP_PAGES = [
  { path: "/help/buying", cmsSlug: "help-buying" },
  { path: "/help/faq", cmsSlug: "help-faq" },
  { path: "/help/returns", cmsSlug: "help-returns" },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const published = async (cmsSlug: string) => {
    const d = await publishedContent(cmsSlug);
    return !!d && d.kind === "page" && !d.content.seo?.noindex;
  };
  // No single source may turn the sitemap into a 500 (live 500 found 2026-12-02): each falls back to an empty list.
  const safe = <T,>(p: Promise<T>, fallback: T, what: string) => p.catch((e) => { console.error(`[sitemap] ${what} failed:`, e); return fallback; });
  const [products, categories, packs, shops, help, legal] = await Promise.all([
    safe(allPublicProducts(), [], "products"),
    safe(serverCategories(), [], "categories"),
    // Newer sections must not take the whole sitemap down if their API fails.
    serverPacks().catch(() => []),
    serverShops().catch(() => []),
    safe(Promise.all(HELP_PAGES.map(async (p) => ((await published(p.cmsSlug)) ? p.path : null))), [], "help"),
    // Legal/contact pages: the canonical URL only (/terms and /privacy 301 to /help/*), once published.
    safe(Promise.all(LEGAL_PAGES.map(async (p) => ((await published(p.cmsSlug)) ? p.canonical : null))), [], "legal"),
  ]);
  // Province pages only when they hold contracted branches (empty ones stay thin and are not listed).
  const provinces: string[] = await safe(
    fetch(`${process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000"}/api/v1/network/coverage`, { cache: "no-store", signal: AbortSignal.timeout(8000) })
      .then((r) => (r.ok ? r.json() : { provinces: [] }))
      .then((d: { provinces?: { slug: string; branches: number }[] }) => (d.provinces ?? []).filter((p) => p.branches > 0).map((p) => p.slug)),
    [], "provinces");
  // Brand pages: only brands with at least one real, on-sale product; the others are noindex on their page.
  const brands: string[] = await safe((async () => {
    const names = (await serverBrands()).map((b) => b.name), out: string[] = [];
    for (let i = 0; i < names.length; i += 8) {
      const part = await Promise.all(names.slice(i, i + 8).map(async (n) => ((await serverBrandProducts(n, "", 1)).indexable ? n : null)));
      out.push(...part.filter((n): n is string => n !== null));
    }
    return out;
  })(), [], "brands");
  const extra = [...new Set([...help, ...legal].filter((u): u is string => Boolean(u)))];
  return [
    { url: site + "/" },
    { url: site + "/category" },
    ...categories.map((c) => ({ url: site + "/category/" + encodeURIComponent(c.slug) })),
    { url: site + "/assistant" },
    { url: site + "/pack-builder" },
    { url: site + "/shops" },
    { url: site + "/brands" },
    { url: site + "/brand" },
    { url: site + "/stores" },
    { url: site + "/network" },
    { url: site + "/sell" },
    { url: site + "/yalda" },
    { url: site + "/business" },
    { url: site + "/business/register" },
    { url: site + "/business/guide" },
    // Organizational landing pages and about (seo-strong 2026-12-13)
    { url: site + "/business/supply" },
    { url: site + "/business/staff-basket" },
    { url: site + "/business/corporate-gifts" },
    { url: site + "/about" },
    { url: site + "/careers" },
    { url: site + "/hamkari" },
    { url: site + "/hamkari/forsat" },
    { url: site + "/bulk" },
    { url: site + "/packs/catalogs" },
    { url: site + "/shipping-calculator" },
    ...shops.flatMap((s) => (s.slug ? [{ url: site + "/shops/" + encodeURIComponent(s.slug) }] : [])),
    ...packs.map((p) => ({ url: site + "/packs/" + encodeURIComponent(p.slug) })),
    ...provinces.map((slug) => ({ url: site + "/network/" + encodeURIComponent(slug) })),
    ...brands.map((n) => ({ url: brandUrl(n) })),
    ...extra.map((u) => ({ url: site + u })),
    // "coming_soon" products are noindex on their page (outside the launch sale categories): not listed.
    ...products.filter((p) => p.availability !== "coming_soon").map((p) => ({
      url: site + "/products/" + encodeURIComponent(p.slug),
    })),
  ];
}

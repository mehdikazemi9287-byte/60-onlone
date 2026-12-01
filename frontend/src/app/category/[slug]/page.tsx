import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SearchCatalog } from "@/components/stitch/search/SearchCatalog";
import { CatalogLoading } from "@/components/catalog/CatalogLoading";
import { serverCategories, serverCategoryFirstPage, serverTaxonomy, site } from "@/lib/server-catalog";
export const dynamic = "force-dynamic";

const fa = (n: number) => n.toLocaleString("fa-IR");

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const c = (await serverCategories()).find((c) => c.slug === slug);
  if (!c) return { title: "دسته یافت نشد", robots: { index: false } };
  const canonical = site + "/category/" + encodeURIComponent(c.slug);
  // Real name + real count only (taxonomy API); short enough for a search snippet.
  const description = `خرید ${c.name_fa} در شصت‌آنلاین — ${fa(c.product_count)} کالا با قیمت فقط از پیشنهادهای تأییدشدهٔ فروشندگان.`;
  return {
    title: `خرید ${c.name_fa}`,
    description,
    alternates: { canonical },
    openGraph: { title: `خرید ${c.name_fa}`, description, url: canonical, locale: "fa_IR", type: "website" },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const cat = (await serverCategories()).find((c) => c.slug === slug);
  if (!cat) notFound();
  // First page server-side (anonymous = retail view) so product names/links are in the first HTML. If the
  // listing call fails, the page still renders and the client fetches as before.
  const [tree, first] = await Promise.all([serverTaxonomy(), serverCategoryFirstPage(slug).catch(() => null)]);
  const url = site + "/category/" + encodeURIComponent(slug);
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "خانه", item: site },
        { "@type": "ListItem", position: 2, name: "دسته‌بندی‌ها", item: site + "/category" },
        { "@type": "ListItem", position: 3, name: cat.name_fa, item: url },
      ] },
      ...(first?.items.length ? [{ "@type": "ItemList", name: cat.name_fa, url, numberOfItems: first.items.length,
        itemListElement: first.items.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.name, url: site + "/products/" + encodeURIComponent(p.slug) })) }] : []),
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      {/* Fallback title is a <p> (same look) so the page has exactly one H1 — the one inside SearchCatalog. */}
      <Suspense fallback={<div className="container-page py-8"><p className="mb-4 text-2xl font-black text-mm-text">{cat.name_fa}</p><CatalogLoading /></div>}>
        <SearchCatalog categorySlug={slug} initial={first ? { tree, ...first } : undefined} />
      </Suspense>
    </>
  );
}

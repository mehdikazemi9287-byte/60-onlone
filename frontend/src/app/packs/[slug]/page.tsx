import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PackPage } from "@/components/packs/PackViews";
import { serverPack, site } from "@/lib/server-catalog";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const pack = await serverPack(slug).catch(() => null);
  const canonical = `${site}/packs/${encodeURIComponent(slug)}`;
  if (!pack) return { title: "سبد آماده یافت نشد", robots: { index: false, follow: true } };
  const description = (pack.description_fa || pack.purpose_fa || "").slice(0, 160) || undefined;
  return {
    title: pack.title_fa,
    description,
    alternates: { canonical },
    openGraph: { title: pack.title_fa, description, url: canonical, ...(pack.image_url ? { images: [pack.image_url] } : {}) },
  };
}

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  // Server-fetch so the pack title/items are in the first HTML and a missing pack is a real 404.
  const pack = await serverPack(slug);
  if (!pack) notFound();
  const url = `${site}/packs/${encodeURIComponent(pack.slug)}`;
  // ItemList of the pack's real items only (names + product URLs when the item has a public SKU page).
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "خانه", item: site },
        { "@type": "ListItem", position: 2, name: "سبدت رو خودت بچین", item: site + "/pack-builder" },
        { "@type": "ListItem", position: 3, name: pack.title_fa, item: url },
      ] },
      { "@type": "ItemList", name: pack.title_fa, url, numberOfItems: pack.items.length,
        itemListElement: pack.items.map((i, n) => ({ "@type": "ListItem", position: n + 1, name: i.title_fa,
          ...(i.slug ? { url: `${site}/products/${encodeURIComponent(i.slug)}` } : {}) })) },
    ],
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <PackPage slug={pack.slug} initial={pack} />
    </>
  );
}

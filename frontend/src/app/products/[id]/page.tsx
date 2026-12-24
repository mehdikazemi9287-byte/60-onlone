import ProductLoading from "./ProductLoading";
import {cache,Suspense} from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
// 2026-12-13: Stitch _2/_11 layout; ./ProductDetail.tsx is kept as the previous version.
import ProductDetail from "./ProductDetailStitch";
import { metaDescription, serverStorefrontProduct, site } from "@/lib/server-catalog";
import { serverProductInfo, serverProductReviews } from "@/lib/reviews";
import { ProductInfo } from "@/components/stitch/product/ProductInfo";
import { ProductReviews } from "@/components/stitch/reviews/ProductReviews";
export const dynamic = "force-dynamic";
const publicDetail=cache(async (slug:string)=>{
  const data=await serverStorefrontProduct(slug);
  if(!data)return null;
  const offers=data.offers.filter(o=>o.allowed_channels?.includes("retail")).map(o=>({...o,tiers:{retail:o.tiers.retail,organization:[]},list_price_at:null,list_price_minor:null}));
  const priced=offers.some(o=>o.eligible&&o.price_confirmed&&o.price_minor!=null&&o.price_minor>0);
  const related=(rows:typeof data.related)=>rows.filter(p=>p.image_url&&!p.org_only&&p.allowed_channels?.includes("retail"));
  return {...data,offers,related:related(data.related),alternatives:related(data.alternatives),variants:data.variants.filter(v=>v.allowed_channels?.includes("retail")),list_price_at:null,list_price_minor:null,
    price_minor:priced?data.price_minor:null,price_incl_vat_minor:priced?data.price_incl_vat_minor:null,
    cta:!priced&&data.cta==="add_to_cart"?"request_quote" as const:data.cta};
});
function ogImage(p: { images?: unknown; image_url?: unknown }): string | null {
  const first = Array.isArray(p.images) ? p.images.find((x) => typeof x === "string") : typeof p.image_url === "string" ? p.image_url : null;
  return typeof first === "string" && first ? (first.startsWith("http") ? first : site + first) : null;
}
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const d = await publicDetail((await params).id);
  if (!d) return { title: "کالا یافت نشد", robots: { index: false } };
  const p = d.product;
  return {
    title: p.title_fa,
    robots: d.sale_blocker === "category_not_on_sale" ? {index:false,follow:true} : undefined,
    description: metaDescription(d.seo?.meta_description || p.description_fa) || "مشخصات، فروشندگان و استعلام شرایط تأمین " + p.title_fa,
    alternates: { canonical: site + "/products/" + encodeURIComponent(p.slug) },
    // Social/share preview with the product's real catalogue photo (2026-12-02: og:image was missing).
    openGraph: { title: p.title_fa, url: site + "/products/" + encodeURIComponent(p.slug), type: "website",
      ...(ogImage(p) ? { images: [{ url: ogImage(p)! }] } : {}) },
    // Outside the launch sale categories: page stays reachable but is not indexed until it goes on sale.
    ...(d.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const d = await publicDetail((await params).id);
  if (!d) notFound();
  return <Suspense fallback={<ProductLoading/>}><ProductBody d={d}/></Suspense>
}
async function ProductBody({d}:{d:NonNullable<Awaited<ReturnType<typeof publicDetail>>>}){
  const p = d.product;
  // Approved customer reviews only (Stitch 78). products.rating_x10 is an internal admin score and is never used.
  const reviewProductId = typeof p.sku_id === "number" && p.sku_id > 0 ? p.sku_id : null;
  const reviews = reviewProductId ? await serverProductReviews(p.slug) : null;
  const info = reviewProductId ? await serverProductInfo(p.slug) : null;
  const rated = reviews && reviews.summary.count > 0 && reviews.summary.average != null ? reviews : null;
  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "خانه", item: site },
      ...d.breadcrumbs.map((b, i) => ({ "@type": "ListItem", position: i + 2, name: b.name_fa, item: site + "/category/" + encodeURIComponent(b.slug) })),
      { "@type": "ListItem", position: d.breadcrumbs.length + 2, name: p.title_fa, item: site + "/products/" + encodeURIComponent(p.slug) },
    ],
  };
  // Offers/price only when a verified offer exists; never an estimated price in structured data.
  const additionalProperty = d.seo?.product_jsonld?.additionalProperty
    ?? (d.spec_groups ?? []).flatMap((g) => g.items.map((i) => ({ "@type": "PropertyValue" as const, name: i.label_fa, value: i.value_fa })));
  const priced = d.offers.filter((o) => o.price_confirmed && o.price_minor != null && o.price_minor > 0);
  const structured = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.title_fa,
    description: p.description_fa || undefined,
    url: site + "/products/" + encodeURIComponent(p.slug),
    image: p.images[0] ? new URL(p.images[0], site).href : undefined,
    sku: p.sku,
    brand: p.brand_fa ? { "@type": "Brand", name: p.brand_fa } : undefined,
    category: d.breadcrumbs.length ? d.breadcrumbs.map((b) => b.name_fa).join(" > ") : undefined,
    // Typed attributes (Phase 6) as schema.org PropertyValue pairs.
    additionalProperty: additionalProperty.length ? additionalProperty : undefined,
    // price_minor is an integer count of Rials (CURRENCY=IRR, exponent 0): publish it as IRR unchanged.
    offers: priced.length ? priced.map((o) => ({ "@type": "Offer", priceCurrency: "IRR", price: o.price_minor!, seller: { "@type": "Organization", name: o.seller },
      availability: o.stock_state === "in_stock" ? "https://schema.org/InStock" : "https://schema.org/OutOfStock" })) : undefined,
    // Only with at least one approved review; values straight from the backend aggregate.
    aggregateRating: rated ? { "@type": "AggregateRating", ratingValue: rated.summary.average, reviewCount: rated.summary.count, bestRating: 5, worstRating: 1 } : undefined,
    review: rated ? rated.items.map((r) => ({ "@type": "Review", reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      author: { "@type": "Person", name: r.author }, datePublished: r.created_at.slice(0, 10), name: r.title || undefined, reviewBody: r.body })) : undefined,
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, "\\u003c") }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb).replace(/</g, "\\u003c") }} />
      <ProductDetail key={p.slug} initial={d} rating={rated ? { average: rated.summary.average!, count: rated.summary.count } : null}
        reviews={<>{info && <ProductInfo key={p.slug} slug={p.slug} title={p.title_fa} data={info} />}{rated && rated.items.length && reviewProductId ? <ProductReviews key={p.slug} slug={p.slug} productId={reviewProductId} initial={reviews} /> : null}</>} />
    </>
  );
}

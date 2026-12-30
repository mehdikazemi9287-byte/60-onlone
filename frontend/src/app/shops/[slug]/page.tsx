// /shops/[slug] — Stitch 93 brand/shop booth. Server-rendered for SEO (one H1, bio and the first page of products
// in the HTML, Store JSON-LD). Prices come only from the public endpoint GET /api/v1/shops/:slug, whose
// backend query (seller_shop_service.public_shop) restricts offers to the RETAIL channel, so organization /
// wholesale prices (price_entitlement) can never appear here. rating_x10 is an internal
// admin score and is not shown; the booth's reviews are approved buyer reviews of its products (Stitch 075, migration 0112).
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, MapPin, Package, Store } from "lucide-react";
import { serverBooth, serverShop, site } from "@/lib/server-catalog";
import { KIND_LABEL, safeLogo } from "@/lib/shops";
import { toPersianNum } from "@/lib/utils";
import { BoothSections, CheckedDocuments, FollowShop } from "@/components/stitch/shop/BoothSections";
import { ShopItemCard, ShopMoreItems } from "@/components/stitch/shop/ShopBooth";

export default async function ShopPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  let data: Awaited<ReturnType<typeof serverShop>>;
  try { data = await serverShop(slug); }
  catch {
    return <div className="internal-page container-page py-20 text-center text-neutral-500" role="alert">بارگذاری غرفه ناموفق بود. دوباره تلاش کن.</div>;
  }
  if (!data) notFound();
  const booth = await serverBooth(slug);
  const { shop, items, total, page_size } = data;
  const logo = safeLogo(shop.logo_url);
  const place = [shop.province, shop.city].filter(Boolean).join("، ");
  const url = `${site}/shops/${encodeURIComponent(slug)}`;
  const jsonLd = {
    "@context": "https://schema.org", "@type": "Store", name: shop.title, url,
    ...(shop.bio ? { description: shop.bio } : {}),
    ...(logo ? { logo: logo.startsWith("/") ? site + logo : logo } : {}),
    ...(shop.city || shop.province ? { address: { "@type": "PostalAddress", addressCountry: "IR",
      ...(shop.city ? { addressLocality: shop.city } : {}), ...(shop.province ? { addressRegion: shop.province } : {}) } } : {}),
    parentOrganization: { "@type": "Organization", name: "شصت‌آنلاین", url: site },
  };
  return (
    <div className="internal-page bg-mm-bg" dir="rtl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="h-24 bg-gradient-to-b from-[#DCE7F3] to-mm-bg md:h-32" aria-hidden="true" />
      <div className="container-page -mt-14 pb-12 md:-mt-20">
        <header className="rounded-2xl border border-line bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.06)] md:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center">
            {logo ? <img src={logo} alt={`نشان ${shop.title}`} referrerPolicy="no-referrer" className="h-20 w-20 shrink-0 rounded-2xl object-cover ring-1 ring-line" />
              : <span className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl bg-mm-navy text-white">
                  <Store className="h-7 w-7" aria-hidden /><span className="mt-1 text-[10px] font-bold">{KIND_LABEL[shop.kind] ?? "غرفه"}</span></span>}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-black leading-[1.6] text-neutral-900 md:text-2xl">{shop.title}</h1>
                {shop.official && <span className="inline-flex items-center gap-1 rounded-full bg-mm-blue/10 px-2.5 py-0.5 text-[11px] font-bold text-mm-blue">
                  <BadgeCheck className="h-3.5 w-3.5" aria-hidden />برند رسمی تأییدشده</span>}
                {!shop.official && <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-bold text-neutral-600">{KIND_LABEL[shop.kind]}</span>}
                {booth && <CheckedDocuments booth={booth} />}
              </div>
              <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-500">
                {place && <span className="inline-flex items-center gap-1"><MapPin className="h-4 w-4" aria-hidden />{place}</span>}
                <span className="inline-flex items-center gap-1"><Package className="h-4 w-4" aria-hidden />{toPersianNum(total)} کالای فعال</span>
              </p>
            </div>
          </div>
          {shop.bio && <p id="shop-about" className="mt-4 max-w-3xl scroll-mt-40 border-t border-line pt-4 text-sm leading-8 text-neutral-700">{shop.bio}</p>}
          {booth && <div className="mt-4 flex flex-wrap items-center gap-3"><FollowShop slug={slug} followers={booth.followers} />
            {/* Goes to 60Online's own staff, not to the booth (spec 2026-12-25, section 5). */}
            <Link href={`/bulk?shop=${encodeURIComponent(slug)}#bulk-form`} className="inline-flex min-h-11 items-center rounded-xl border border-mm-navy px-4 text-sm font-bold text-mm-navy">درخواست خرید عمده از این غرفه</Link></div>}
        </header>

        {/* Stitch 93 fact row — only facts the public endpoint returns (no invented satisfaction, order or response stats). */}
        <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {([["کالای فعال", toPersianNum(total), Package], ["نوع غرفه", KIND_LABEL[shop.kind] ?? "غرفه", Store],
            ["وضعیت", shop.official ? "برند رسمی" : "تأییدشده", BadgeCheck], ["محل", place || "—", MapPin]] as const).map(([label, value, Icon]) => (
            <div key={label} className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF] text-mm-blue"><Icon className="h-5 w-5" aria-hidden /></span>
              <div className="min-w-0"><dt className="text-xs text-neutral-500">{label}</dt><dd className="truncate text-base font-black text-neutral-900">{value}</dd></div>
            </div>))}
        </dl>

        <nav aria-label="بخش‌های غرفه" className="mt-5 flex gap-2 overflow-x-auto border-b border-line pb-px [scrollbar-width:none]">
          <a href="#shop-items" aria-current="true" className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-t-xl bg-mm-navy px-4 text-sm font-bold text-white">
            <Package className="h-4 w-4" aria-hidden />همهٔ کالاهای غرفه ({toPersianNum(total)})</a>
          {shop.bio && <a href="#shop-about" className="inline-flex min-h-11 shrink-0 items-center px-4 text-sm font-bold text-neutral-600 hover:text-mm-navy">درباره‌ی غرفه</a>}
          {!!booth?.packs.length && <a href="#shop-packs" className="inline-flex min-h-11 shrink-0 items-center px-4 text-sm font-bold text-neutral-600 hover:text-mm-navy">پک‌ها</a>}
          {(booth?.wholesale_terms || booth?.delivery_terms) && <a href="#shop-terms" className="inline-flex min-h-11 shrink-0 items-center px-4 text-sm font-bold text-neutral-600 hover:text-mm-navy">شرایط فروش</a>}
          {([["catalog", "#shop-catalog", "کاتالوگ"], ["gallery", "#shop-gallery", "گالری"]] as const).map(([kind, href, label]) => booth?.files?.some((f) => f.kind === kind)
            && <a key={kind} href={href} className="inline-flex min-h-11 shrink-0 items-center px-4 text-sm font-bold text-neutral-600 hover:text-mm-navy">{label}</a>)}
          {!!booth?.reviews.count && <a href="#shop-reviews" className="inline-flex min-h-11 shrink-0 items-center px-4 text-sm font-bold text-neutral-600 hover:text-mm-navy">نظر خریداران</a>}
        </nav>

        <section aria-labelledby="shop-items" className="mt-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 id="shop-items" className="scroll-mt-40 text-base font-black text-neutral-900 md:text-lg">کالاهای غرفه</h2>
            <p className="text-xs text-neutral-500">قیمت‌ها قیمت خرید عادی (خرده‌فروشی) است.</p>
          </div>
          {items.length === 0 ? <p className="rounded-2xl bg-white p-8 text-center text-neutral-500 ring-1 ring-line">این غرفه هنوز کالایی برای فروش ندارد.</p> : (
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-4">
              {items.map((it) => <li key={it.slug}><ShopItemCard item={it} /></li>)}
              <ShopMoreItems slug={slug} loaded={items.length} total={total} pageSize={page_size} />
            </ul>
          )}
        </section>
        {booth && <BoothSections booth={booth} slug={slug} />}
      </div>
    </div>
  );
}

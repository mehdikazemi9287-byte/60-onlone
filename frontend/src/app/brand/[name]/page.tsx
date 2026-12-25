// «صفحهٔ هر برند»: one brand's real products, by category, plus «سفارش هر کالای دیگر این برند» for order-based supply.
// Independent of /brands (verified official brands) and of the organization world: retail prices only.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ClipboardList } from "lucide-react";
import { SearchProductCard } from "@/components/stitch/search/SearchProductCard";
import { OrderBrandView } from "@/components/brand/OrderBrandView";
import { brandLogo } from "@/lib/brand-logos";
import { orderBrand } from "@/lib/order-brands";
import { brandPath, brandUrl, serverBrand, serverBrandProducts } from "@/lib/server-brands";

export const dynamic = "force-dynamic";
const fa = (n: number) => n.toLocaleString("fa-IR");
type Props = { params: Promise<{ name: string }>; searchParams: Promise<{ category?: string | string[]; page?: string | string[] }> };
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return ""; } };
const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? "";

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const b = await serverBrand((await params).name);
  if (!b) {
    const o = orderBrand(decode((await params).name));
    if (!o) return { title: "برند یافت نشد", robots: { index: false } };
    // No goods yet: reachable and linked, but too thin for search engines until real goods are listed.
    return { title: `سفارش محصولات ${o.name}`, description: `${o.goods.join("، ")} از ${o.name}؛ سفارش بدهید تا شصت‌آنلاین برایتان تهیه کند.`,
      alternates: { canonical: brandUrl(o.name) }, robots: { index: false, follow: true } };
  }
  const q = await searchParams;
  const first = await serverBrandProducts(b.name, "", 1);
  const title = `محصولات ${b.name}؛ قیمت و خرید تکی و عمده`;
  const description = `${fa(first.total)} کالای ${b.name} در شصت‌آنلاین. اگر کالای دیگری از ${b.name} می‌خواهید، سفارش بدهید تا برایتان تهیه کنیم.`;
  return {
    title, description, alternates: { canonical: brandUrl(b.name) },
    ...(!first.indexable || one(q.category) || one(q.page) ? { robots: { index: false, follow: true } } : {}),
    openGraph: { title, description, url: brandUrl(b.name), locale: "fa_IR", type: "website" },
  };
}

export default async function BrandPage({ params, searchParams }: Props) {
  const b = await serverBrand((await params).name);
  if (!b) {
    const o = orderBrand(decode((await params).name));
    if (!o) notFound();
    return <OrderBrandView brand={o} />;
  }
  const q = await searchParams;
  const category = one(q.category), page = Math.min(500, Math.max(1, Number.parseInt(one(q.page), 10) || 1));
  const [all, list] = await Promise.all([serverBrandProducts(b.name, "", 1), serverBrandProducts(b.name, category, page)]);
  // The facet lists every level; a category that holds all of the brand's goods filters nothing, so it is not offered.
  const cats = (all.facets?.categories ?? []).filter((c) => c.count < all.total || c.slug === category).slice(0, 12);
  const current = (all.facets?.categories ?? []).find((c) => c.slug === category);
  const logo = brandLogo(b.name)?.src ?? b.logo_url ?? orderBrand(b.name)?.logo ?? null;
  const base = brandPath(b.name);
  const href = (c: string, p = 1) => {
    const s = new URLSearchParams();
    if (c) s.set("category", c);
    if (p > 1) s.set("page", String(p));
    return base + (s.size ? "?" + s : "");
  };
  const order = "/bulk/request?wanted=" + encodeURIComponent(`${b.name}: `);
  const chip = (on: boolean) => "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold ring-1 transition " +
    (on ? "bg-mm-navy text-white ring-mm-navy" : "bg-white text-mm-text ring-[#E9EDF2] hover:ring-mm-navy");
  const ld = {
    "@context": "https://schema.org", "@type": "CollectionPage", name: `محصولات ${b.name}`, url: brandUrl(b.name),
    about: { "@type": "Brand", name: b.name },
  };
  return (
    <div className="internal-page container-page py-5 md:py-8">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <nav aria-label="مسیر صفحه" className="mb-3 text-xs text-mm-muted">
        <Link href="/" className="hover:text-mm-navy">خانه</Link> / <Link href="/brand" className="hover:text-mm-navy">برندها</Link> / <span aria-current="page">{b.name}</span>
      </nav>

      <header className="flex flex-wrap items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-[#E9EDF2] md:p-6">
        <span className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white ring-1 ring-[#E9EDF2]">
          {logo
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={logo} alt={`لوگوی ${b.name}`} className="h-full w-full object-contain p-2" />
            : <span aria-hidden className="text-3xl font-black text-mm-navy">{b.name.slice(0, 1)}</span>}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-black text-mm-text md:text-2xl">محصولات {b.name}</h1>
          <p className="mt-1 text-sm text-mm-muted">{fa(all.total)} کالا</p>
        </div>
        <Link href={order} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-mm-navy px-5 text-sm font-bold text-white transition hover:opacity-90 sm:w-auto">
          <ClipboardList className="h-4 w-4" aria-hidden />سفارش عمدهٔ {b.name}</Link>
      </header>

      {cats.length > 0 && (
        <nav aria-label={`دسته‌های ${b.name}`} className="my-4 flex gap-2 overflow-x-auto pb-1">
          <Link href={base} aria-current={!category ? "page" : undefined} className={chip(!category)}>همه</Link>
          {cats.map((c) => (
            <Link key={c.slug} href={href(c.slug)} aria-current={c.slug === category ? "page" : undefined} className={chip(c.slug === category)}>
              {c.name_fa}<span className="text-xs font-medium opacity-75">{fa(c.count)}</span></Link>))}
        </nav>
      )}

      <h2 className="mb-3 mt-5 text-base font-black text-mm-text">{current ? `${current.name_fa} ${b.name}` : `همهٔ کالاهای ${b.name}`}</h2>
      {list.items.length > 0
        ? <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
            {list.items.map((p) => <li key={p.id} className="min-w-0"><SearchProductCard product={p} /></li>)}
          </ul>
        : <p className="rounded-2xl bg-white p-8 text-center text-sm text-mm-muted ring-1 ring-[#E9EDF2]">کالایی در این بخش نیست. <Link href={base} className="font-bold text-mm-navy underline">همهٔ کالاهای {b.name}</Link></p>}

      {list.pages > 1 && (
        <nav aria-label="صفحه‌ها" className="mt-6 flex items-center justify-center gap-3 text-sm">
          {page > 1 && <Link href={href(category, page - 1)} className={chip(false)}>صفحهٔ قبل</Link>}
          <span>صفحهٔ {fa(page)} از {fa(list.pages)}</span>
          {page < list.pages && <Link href={href(category, page + 1)} className={chip(false)}>صفحهٔ بعد</Link>}
        </nav>
      )}

      <section aria-labelledby="brand-order" className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-honey-tint p-5">
        <div className="min-w-0 flex-1 basis-64">
          <h2 id="brand-order" className="text-base font-black text-mm-navy">کالای دیگری از {b.name} می‌خواهید؟</h2>
          <p className="mt-1 text-sm leading-7 text-mm-text">نام کالا و تعداد را بنویسید. کارشناس برای قیمت و زمان تحویل با شما تماس می‌گیرد.</p>
        </div>
        <Link href={order} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-bold text-mm-navy ring-1 ring-mm-navy/20 hover:ring-mm-navy">
          ثبت سفارش<ArrowLeft className="h-4 w-4" aria-hidden /></Link>
      </section>
    </div>
  );
}

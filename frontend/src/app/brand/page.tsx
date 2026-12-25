// «همهٔ برندها»: brands we buy to order, then brands that already have goods on the site.
import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/brand/BrandMark";
import { brandLogo } from "@/lib/brand-logos";
import { brandKey, orderBrand, ORDER_BRANDS, ORDER_BRAND_GROUPS, type OrderBrandGroup } from "@/lib/order-brands";
import { brandPath, serverBrands } from "@/lib/server-brands";
import { site } from "@/lib/server-catalog";

export const dynamic = "force-dynamic";
const title = "خرید و سفارش کالا بر اساس برند", description = "برند موردنظرتان را انتخاب کنید؛ کالاهای موجود را ببینید یا سفارش بدهید تا برایتان تهیه کنیم.";
export const metadata: Metadata = { title, description, alternates: { canonical: site + "/brand" }, openGraph: { title, description, url: site + "/brand", locale: "fa_IR", type: "website" } };

type Item = { name: string; logo: string | null; note: string };
const Grid = ({ id, heading, items }: { id: string; heading: string; items: Item[] }) => (
  <section aria-labelledby={id} className="mt-7">
    <h2 id={id} className="mb-3 text-base font-black text-mm-text">{heading}</h2>
    <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-8">
      {items.map((b) => (
        <li key={b.name}><Link href={brandPath(b.name)} className="flex h-full flex-col items-center gap-2 rounded-2xl bg-white p-3 text-center ring-1 ring-[#E9EDF2] transition hover:ring-mm-navy">
          <BrandMark name={b.name} logo={b.logo} className="h-16 w-16 ring-0" />
          <b className="line-clamp-2 text-[13px] text-mm-text">{b.name}</b><small className="text-[11px] text-mm-muted">{b.note}</small></Link></li>))}
    </ul>
  </section>
);

export default async function BrandsIndex() {
  const live = await serverBrands().catch(() => []);
  const seen = new Set(live.map((b) => brandKey(b.name)));
  return (
    <div className="internal-page container-page py-5 md:py-8">
      <h1 className="text-xl font-black text-mm-text md:text-2xl">خرید بر اساس برند</h1>
      <p className="mt-2 text-sm leading-7 text-mm-muted">هر برندی که بخواهید تهیه می‌کنیم. اگر برندتان در این فهرست نیست، <Link href="/bulk/request" className="font-bold text-mm-navy underline">سفارش بدهید</Link>.</p>
      {(Object.keys(ORDER_BRAND_GROUPS) as OrderBrandGroup[]).map((g) => {
        const items = ORDER_BRANDS.filter((b) => b.group === g && !seen.has(brandKey(b.name))).map((b) => ({ name: b.name, logo: b.logo, note: "به سفارش شما" }));
        return items.length > 0 ? <Grid key={g} id={"g-" + g} heading={`${ORDER_BRAND_GROUPS[g]} به سفارش شما`} items={items} /> : null;
      })}
      {live.length > 0 && <Grid id="live" heading="برندهای موجود در سایت" items={live.map((b) => ({
        name: b.name, logo: brandLogo(b.name)?.src ?? b.logo_url ?? orderBrand(b.name)?.logo ?? null, note: b.product_count.toLocaleString("fa-IR") + " کالا" }))} />}
      <p className="mt-7 text-xs leading-6 text-mm-muted">نام و نشان هر برند متعلق به صاحب آن است. نمایش برندهای «به سفارش شما» به معنی نمایندگی رسمی نیست.</p>
    </div>
  );
}

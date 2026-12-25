// Page of a brand that has no goods on the site yet: 60online buys it to order. No price, stock or partnership claim.
import Link from "next/link";
import { ArrowLeft, ClipboardList, PhoneCall, Truck } from "lucide-react";
import { BrandMark } from "@/components/brand/BrandMark";
import { ORDER_BRANDS, ORDER_BRAND_GROUPS, type OrderBrand } from "@/lib/order-brands";

const order = (text: string) => "/bulk/request?wanted=" + encodeURIComponent(text);
const STEPS = [
  { icon: ClipboardList, t: "سفارش بدهید", d: "نام کالا و تعداد را بنویسید." },
  { icon: PhoneCall, t: "قیمت بگیرید", d: "کارشناس قیمت و زمان تحویل را به شما می‌گوید." },
  { icon: Truck, t: "تحویل بگیرید", d: "پس از تأیید شما، کالا را تهیه و ارسال می‌کنیم." },
];

export function OrderBrandView({ brand: b }: { brand: OrderBrand }) {
  const siblings = ORDER_BRANDS.filter((x) => x.group === b.group && x.name !== b.name).slice(0, 8);
  return (
    <div className="internal-page container-page py-5 md:py-8">
      <nav aria-label="مسیر صفحه" className="mb-3 text-xs text-mm-muted">
        <Link href="/" className="hover:text-mm-navy">خانه</Link> / <Link href="/brand" className="hover:text-mm-navy">برندها</Link> / <span aria-current="page">{b.name}</span>
      </nav>
      <header className="flex flex-wrap items-center gap-4 rounded-2xl bg-white p-4 ring-1 ring-[#E9EDF2] md:p-6">
        <BrandMark name={b.name} logo={b.logo} className="h-24 w-24 md:h-28 md:w-28" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-black text-mm-text md:text-2xl">سفارش محصولات {b.name}</h1>
          <p className="mt-1 text-sm text-mm-muted"><bdi>{b.latin}</bdi> · {ORDER_BRAND_GROUPS[b.group]}</p>
        </div>
        <Link href={order(`${b.name}: `)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-mm-navy px-5 text-sm font-bold text-white transition hover:opacity-90 sm:w-auto">
          <ClipboardList className="h-4 w-4" aria-hidden />ثبت سفارش</Link>
      </header>

      <section aria-labelledby="goods" className="mt-6">
        <h2 id="goods" className="mb-3 text-base font-black text-mm-text">چه کالایی از {b.name} می‌خواهید؟</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {b.goods.map((g) => (
            <li key={g}><Link href={order(`${b.name}: ${g}`)} className="flex min-h-14 items-center justify-between gap-2 rounded-2xl bg-white px-4 py-3 text-sm font-bold text-mm-text ring-1 ring-[#E9EDF2] transition hover:ring-mm-navy">
              {g}<ArrowLeft className="h-4 w-4 shrink-0 text-mm-muted" aria-hidden /></Link></li>))}
          <li><Link href={order(`${b.name}: `)} className="flex min-h-14 items-center justify-between gap-2 rounded-2xl bg-honey-tint px-4 py-3 text-sm font-bold text-mm-navy ring-1 ring-honey/40 transition hover:ring-mm-navy">
            کالای دیگر<ArrowLeft className="h-4 w-4 shrink-0" aria-hidden /></Link></li>
        </ul>
      </section>

      <section aria-labelledby="how" className="mt-7">
        <h2 id="how" className="mb-3 text-base font-black text-mm-text">سفارش چطور انجام می‌شود؟</h2>
        <ol className="grid gap-3 md:grid-cols-3">
          {STEPS.map(({ icon: Icon, t, d }) => (
            <li key={t} className="flex items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-[#E9EDF2]">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-honey-tint text-mm-navy"><Icon className="h-5 w-5" aria-hidden /></span>
              <span><b className="block text-sm text-mm-text">{t}</b><span className="text-sm leading-6 text-mm-muted">{d}</span></span>
            </li>))}
        </ol>
      </section>

      {siblings.length > 0 && (
        <nav aria-labelledby="near" className="mt-7">
          <h2 id="near" className="mb-3 text-base font-black text-mm-text">برندهای دیگر {ORDER_BRAND_GROUPS[b.group]}</h2>
          <ul className="grid grid-cols-4 gap-2.5 sm:grid-cols-8">
            {siblings.map((s) => (
              <li key={s.name}><Link href={"/brand/" + encodeURIComponent(s.name)} className="flex flex-col items-center gap-1.5 text-center text-xs font-bold text-mm-text">
                <BrandMark name={s.name} logo={s.logo} className="h-16 w-16" />{s.name}</Link></li>))}
          </ul>
        </nav>
      )}
      <p className="mt-7 text-xs leading-6 text-mm-muted">شصت‌آنلاین این کالاها را به سفارش شما تهیه می‌کند و نمایندهٔ رسمی {b.name} نیست. نام و نشان {b.name} متعلق به صاحب آن است.</p>
    </div>
  );
}

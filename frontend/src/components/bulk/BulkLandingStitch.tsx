import Link from "next/link";
import { Suspense } from "react";
import { Building2, ChevronLeft, ClipboardList, Gift, HandHeart, PartyPopper, Presentation, Tag } from "lucide-react";
import BulkOrder from "@/components/bulk/BulkOrder";

// /bulk — look of Stitch screen _7 «سفارش عمده و مراسم» (2026-12-13): navy banner, 7/5 split with the
// «ثبت درخواست پیش‌فاکتور» form on the right and «الگوهای پرکاربرد مراسم» + «مراحل ثبت و تحویل» beside it.
// UI only: the form is the same BulkOrder island (same API, same flow — docs/specs/BULK-ORDER-SCENARIO-2026-12-07-FA.md).
// Not taken from the design: the phone number, the «گروه کالایی» select, name/phone/total-quantity inputs
// (the API has no such fields: the buyer is the signed-in account, quantity is per line), the sample photos,
// and the step texts that promise packaging/delivery the flow does not cover.
// Chips and presets only pre-fill the form through ?buyer=&occasion= (codes known to the backend).

const CHIPS: [string, string][] = [
  ["عروسی و جشن", "/bulk?buyer=person&occasion=wedding#bulk-form"],
  ["ولیمه و مهمانی", "/bulk?buyer=person&occasion=walimah#bulk-form"],
  ["افطاری و نذری", "/bulk?buyer=group&occasion=nazri#bulk-form"],
  ["همایش و اداری", "/bulk?buyer=person&occasion=event#bulk-form"],
  ["بسته‌ی پرسنل", "/bulk?buyer=person&occasion=staff#bulk-form"],
];

const PRESETS: [typeof Tag, string, string, string][] = [
  [PartyPopper, "پذیرایی عروسی، ولیمه و مهمانی", "برنج، روغن، آجیل و اقلام پذیرایی یک‌جا، با تاریخ مراسم.", "/bulk?buyer=person&occasion=walimah#bulk-form"],
  [HandHeart, "افطاری، نذری، هیئت و خیریه", "اقلام معیشتی و غذایی به تعداد، به نام هیئت یا مجموعه.", "/bulk?buyer=group&occasion=nazri#bulk-form"],
  [Presentation, "پذیرایی همایش و مراسم", "اقلام پذیرایی برای همایش، جلسه و رویداد به تعداد.", "/bulk?buyer=person&occasion=event#bulk-form"],
  [Gift, "بسته‌ی پرسنل و هدیه‌ی مناسبتی", "پک آماده‌ی معیشتی یا مناسبتی برای همکاران، به تعداد.", "/bulk?buyer=person&occasion=staff#bulk-form"],
];

const STEPS: [string, string][] = [
  ["ثبت مناسبت، فهرست و تاریخ نیاز", "کالا را از فروشگاه انتخاب کنید یا نامش را بنویسید؛ برند دلخواه و تعداد را هم بگویید."],
  ["دیدن قیمت و ثبت پیش‌فاکتور", "کالاهای قیمت‌دار همان لحظه حساب می‌شوند؛ برای بقیه استعلام می‌گیریم."],
  ["پیگیری با شماره‌ی پرونده", "هر تغییر در پرونده‌تان را در همین سایت می‌بینید."],
];

const card = "rounded-2xl border border-warm-beige bg-white p-4 shadow-sm md:p-6";

export default function BulkLandingStitch() {
  return (
    <div dir="rtl" className="bg-warm-cream">
      <div className="container-page pb-10 pt-4 md:pt-6">
        <nav aria-label="مسیر صفحه" className="flex items-center gap-1 text-xs text-mm-muted">
          <Link href="/" className="hover:text-brand-navy">صفحه اصلی</Link>
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
          <span aria-current="page" className="font-bold text-brand-navy">سفارش عمده و مراسم</span>
        </nav>

        <section aria-label="معرفی سفارش عمده" className="relative mt-4 overflow-hidden rounded-2xl bg-brand-navy px-5 py-7 text-white md:px-10 md:py-10">
          <span aria-hidden className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-brand-coral/20" />
          <span aria-hidden className="pointer-events-none absolute -bottom-12 left-24 h-32 w-32 rounded-full bg-[#F2C14E]/20" />
          <div className="relative max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F2C14E] px-3 py-1 text-xs font-bold text-brand-navy">
              <Tag className="h-4 w-4" aria-hidden />برای مراسم، مجموعه‌ها و خرید به تعداد
            </span>
            <h1 className="mt-4 text-2xl font-black leading-relaxed md:text-4xl">سفارش عمده و مراسم</h1>
            <p className="mt-3 text-sm leading-8 text-white/85 md:text-base">
              برای ولیمه، عروسی، نذری، افطاری، ختم، هیئت و مسجد، یا بسته‌ی پرسنل، فهرست خریدتان را یک‌جا ثبت کنید و پیش‌فاکتور بگیرید.
              انبار نداریم و هر سفارش مستقیم از تأمین‌کننده‌ی طرف قرارداد تهیه می‌شود.
            </p>
            <p className="mt-2 text-sm text-white/90">مشاوره‌ی سفارش عمده: <a href="tel:+989120519135" className="font-bold underline" dir="ltr">۰۹۱۲۰۵۱۹۱۳۵</a></p>
            <a href="#bulk-form" className="mt-5 inline-flex min-h-12 items-center gap-2 rounded-xl bg-brand-coral px-6 text-[15px] font-bold text-white transition hover:brightness-95">
              <ClipboardList className="h-5 w-5" aria-hidden />ثبت درخواست پیش‌فاکتور
            </a>
          </div>
        </section>

        <div className="mt-6 grid items-start gap-6 lg:grid-cols-12">
          <section aria-labelledby="bulk-form-title" className={card + " lg:col-span-7"}>
            <h2 id="bulk-form-title" className="text-lg font-black text-brand-navy md:text-xl">ثبت درخواست پیش‌فاکتور</h2>
            <p className="mt-1 text-sm leading-7 text-mm-muted">نوع مراسم، اقلام و تاریخ نیاز را مشخص کنید تا قیمت و پیش‌فاکتور در پرونده‌تان ثبت شود.</p>
            <div className="mt-4">
              <p className="text-sm font-bold text-mm-text">نوع سفارش یا مراسم</p>
              <div role="group" aria-label="انتخاب سریع نوع مراسم" className="mt-2 flex flex-wrap gap-2">
                {CHIPS.map(([t, href]) => (
                  <Link key={t} href={href} scroll={false} className="rounded-full border border-warm-beige bg-warm-cream px-3.5 py-2 text-xs font-bold text-brand-navy transition hover:border-brand-coral hover:text-brand-coral">
                    {t}
                  </Link>
                ))}
              </div>
            </div>
            <div id="bulk-form" className="mt-5 scroll-mt-32">
              <Suspense fallback={<p className="py-8 text-sm text-mm-muted">در حال آماده‌سازی فرم…</p>}><BulkOrder /></Suspense>
            </div>
          </section>

          <aside className="space-y-6 lg:sticky lg:top-40 lg:col-span-5">
            <section aria-labelledby="bulk-presets" className={card}>
              <h2 id="bulk-presets" className="text-base font-black text-brand-navy md:text-lg">الگوهای پرکاربرد مراسم</h2>
              <ul className="mt-4 space-y-3">
                {PRESETS.map(([Icon, t, d, href]) => (
                  <li key={t}>
                    <Link href={href} className="group flex items-start gap-3 rounded-xl border border-warm-beige p-3 transition hover:border-brand-coral/60 hover:bg-warm-peach">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warm-sand text-brand-coral"><Icon className="h-5 w-5" aria-hidden /></span>
                      <span><b className="block text-sm font-black text-mm-text group-hover:text-brand-coral">{t}</b><span className="mt-1 block text-xs leading-6 text-mm-muted">{d}</span></span>
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href="/business" className="group flex items-start gap-3 rounded-xl border border-dashed border-brand-navyLight/40 p-3 transition hover:bg-brand-blueLight">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-blueLight text-brand-navyLight"><Building2 className="h-5 w-5" aria-hidden /></span>
                    <span><b className="block text-sm font-black text-mm-text group-hover:text-brand-navyLight">خرید شرکتی و اداری</b><span className="mt-1 block text-xs leading-6 text-mm-muted">با حساب سازمانی: قیمت قراردادی، پیش‌فاکتور رسمی و اعتبار سازمان.</span></span>
                  </Link>
                </li>
              </ul>
            </section>

            <section aria-labelledby="bulk-steps" className={card}>
              <h2 id="bulk-steps" className="text-base font-black text-brand-navy md:text-lg">مراحل ثبت و تحویل</h2>
              <ol className="mt-4 space-y-4">
                {STEPS.map(([t, d], i) => (
                  <li key={t} className="flex gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F2C14E] text-sm font-black text-brand-navy">{["۱", "۲", "۳"][i]}</span>
                    <span><b className="block text-sm font-black text-mm-text">{t}</b><span className="mt-1 block text-xs leading-6 text-mm-muted">{d}</span></span>
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}

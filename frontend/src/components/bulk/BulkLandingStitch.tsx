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

const card = "rounded-[18px] border border-[#E4E2DD] bg-white p-4 md:p-6";

export default function BulkLandingStitch() {
  return (
    <div dir="rtl" className="bg-[#F6F4EF]">
      <div className="container-page pb-10 pt-4 md:pt-6">
        <nav aria-label="مسیر صفحه" className="flex items-center gap-2 text-xs leading-5 text-[#304A59]">
          <Link href="/" className="hover:text-brand-navy">صفحه اصلی</Link>
          <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
          <span aria-current="page" className="font-medium text-[#0A2735]">سفارش عمده و مراسم</span>
        </nav>

        <section aria-label="معرفی سفارش عمده" className="mt-6 flex flex-col gap-6 rounded-[18px] bg-[#004E72] p-6 text-white md:flex-row md:items-center md:justify-between md:gap-8 md:p-8">
          <div className="flex max-w-2xl flex-col gap-2">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#F2C14E] px-4 py-1 text-xs font-medium leading-4 text-[#0A2735]">
              <Tag className="h-3.5 w-3.5" aria-hidden />برای مراسم، مجموعه‌ها و خرید به تعداد
            </span>
            <h1 className="text-balance text-[28px] font-extrabold leading-[38px] md:text-[36px] md:leading-[48px]">سفارش عمده و مراسم</h1>
            <p className="text-pretty text-sm leading-[22px] text-white/90">
              برای ولیمه، عروسی، نذری، افطاری، ختم، هیئت و مسجد، یا بسته‌ی پرسنل، فهرست خریدتان را یک‌جا ثبت کنید و پیش‌فاکتور بگیرید.
              انبار نداریم و هر سفارش مستقیم از تأمین‌کننده‌ی طرف قرارداد تهیه می‌شود.
            </p>
            <a href="#bulk-form" className="mt-2 inline-flex min-h-11 w-fit items-center gap-2 rounded-[10px] bg-[#FF6D41] px-6 py-2 text-sm font-semibold leading-5 text-[#0A2735] transition-opacity duration-150 hover:opacity-90">
              <ClipboardList className="h-4 w-4" aria-hidden />ثبت درخواست پیش‌فاکتور
            </a>
          </div>
          <div className="flex shrink-0 flex-col gap-1 rounded-[14px] bg-[#0A2735] p-6">
            <span className="text-xs font-medium leading-4 text-[#F2C14E]">مشاوره‌ی سفارش عمده</span>
            <a href="tel:+989120519135" dir="ltr" className="text-lg font-bold leading-7 tabular-nums text-white hover:underline">۰۹۱۲۰۵۱۹۱۳۵</a>
          </div>
        </section>

        <div className="mt-8 grid items-start gap-6 lg:grid-cols-12 lg:gap-8">
          <section aria-labelledby="bulk-form-title" className="rounded-[18px] border border-[#E4E2DD] bg-white p-4 md:p-8 lg:col-span-7">
            <h2 id="bulk-form-title" className="text-2xl font-bold leading-[34px] text-[#0A2735]">ثبت درخواست پیش‌فاکتور</h2>
            <p className="mt-1 border-b border-[#E4E2DD] pb-2 text-xs leading-5 text-[#304A59]">نوع مراسم، اقلام و تاریخ نیاز را مشخص کنید تا قیمت و پیش‌فاکتور در پرونده‌تان ثبت شود.</p>
            <div className="mt-4">
              <p className="text-sm font-semibold leading-5 text-[#0A2735]">نوع سفارش یا مراسم</p>
              <div role="group" aria-label="انتخاب سریع نوع مراسم" className="mt-2 flex flex-wrap gap-2">
                {CHIPS.map(([t, href]) => (
                  <Link key={t} href={href} scroll={false} className="rounded-[10px] bg-[#F6F4EF] px-3 py-2 text-xs font-medium leading-4 text-[#0A2735] transition-colors duration-150 hover:bg-[#0A2735] hover:text-white">
                    {t}
                  </Link>
                ))}
              </div>
            </div>
            <div id="bulk-form" className="mt-5 scroll-mt-32">
              <Suspense fallback={<p className="py-8 text-sm text-mm-muted">در حال آماده‌سازی فرم…</p>}><BulkOrder /></Suspense>
            </div>
          </section>

          <aside className="flex flex-col gap-6 lg:sticky lg:top-40 lg:col-span-5">
            <section aria-labelledby="bulk-presets" className={card}>
              <h2 id="bulk-presets" className="text-lg font-bold leading-7 text-[#0A2735]">الگوهای پرکاربرد مراسم</h2>
              <ul className="mt-4 flex flex-col gap-2">
                {PRESETS.map(([Icon, t, d, href]) => (
                  <li key={t}>
                    <Link href={href} className="group flex items-center gap-4 rounded-[14px] border border-[#E4E2DD] bg-[#F6F4EF] p-4 transition-colors duration-150 hover:border-[#004E72]">
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#FF6D41]"><Icon className="h-5 w-5" aria-hidden /></span>
                      <span className="flex flex-col gap-1"><b className="block text-[15px] font-semibold leading-6 text-[#0A2735]">{t}</b><span className="block text-xs leading-5 text-[#304A59]">{d}</span></span>
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href="/business" className="group flex items-center gap-4 rounded-[14px] border border-dashed border-[#004E72]/40 p-4 transition-colors duration-150 hover:border-[#004E72]">
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[10px] bg-[#F6F4EF] text-[#004E72]"><Building2 className="h-5 w-5" aria-hidden /></span>
                    <span className="flex flex-col gap-1"><b className="block text-[15px] font-semibold leading-6 text-[#0A2735]">خرید شرکتی و اداری</b><span className="block text-xs leading-5 text-[#304A59]">با حساب سازمانی: قیمت قراردادی، پیش‌فاکتور رسمی و اعتبار سازمان.</span></span>
                  </Link>
                </li>
              </ul>
            </section>

            <section aria-labelledby="bulk-steps" className="rounded-[18px] bg-[#0A2735] p-6 text-white">
              <h2 id="bulk-steps" className="text-lg font-bold leading-7 text-[#F2C14E]">مراحل ثبت و تحویل</h2>
              <ol className="mt-4 flex flex-col gap-3">
                {STEPS.map(([t, d], i) => (
                  <li key={t} className="flex gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#004E72] text-xs font-medium text-white">{["۱", "۲", "۳"][i]}</span>
                    <span><b className="block text-xs font-semibold leading-6 text-white">{t}</b><span className="block text-xs leading-5 text-white/75">{d}</span></span>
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

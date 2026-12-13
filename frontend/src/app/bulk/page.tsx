import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Building2, CalendarClock, ClipboardList, Gift, HandHeart, PartyPopper, Receipt, Scale, Tag } from "lucide-react";
import BulkOrder from "@/components/bulk/BulkOrder";

// /bulk — «سفارش عمده و مراسم»: one door for ولیمه، عروسی، نذری، افطاری، بسته‌ی پرسنل و هر خرید عمده.
// Intro is server-rendered; the form is a client island (docs/specs/BULK-ORDER-SCENARIO-2026-12-07-FA.md, stage 1).
// 2026-12-08 wave 2: look of Stitch 156 (desktop) / 157 (mobile), warm palette; the approved flow is unchanged.
// Not taken from the design: the public list of items with tiered prices (prices are never shown to visitors here;
// the server prices each line after sign-in), «تخفیف پلکانی تا ۱۸٪», «پاسخ در کمتر از ۲ ساعت» and the phone number.
export const metadata: Metadata = {
  title: { absolute: "خرید عمده برای مراسم و نذری | ۶۰آنلاین" },
  description: "خرید عمده برای نذری، ولیمه، عروسی، افطاری، هیئت و بسته‌ی پرسنل در ۶۰آنلاین (ایرانیان کارنامه آزما نوین): قیمت همان لحظه یا پس از استعلام، با شماره‌ی پیگیری.",
  alternates: { canonical: "/bulk" },
};

const PERKS: [typeof Tag, string, string, string][] = [
  [Scale, "قیمت پلکانی خودکار", "اگر فروشنده برای تعداد بالاتر پله تعریف کرده باشد، قیمت همان تعداد حساب می‌شود.", "bg-warm-peach text-cta"],
  [Receipt, "پیش‌فاکتور با شماره‌ی پیگیری", "هر درخواست یک پرونده دارد؛ قیمت و وضعیت را بدون تماس می‌بینید.", "bg-warm-sage text-petrol"],
  [CalendarClock, "تاریخ نیاز و تحویل", "تاریخ مراسم را بنویسید؛ زمان آماده‌سازی از مهلت فروشنده حساب می‌شود.", "bg-sun-soft text-[#8A6414]"],
];

// Each card pre-fills the form (BulkOrder reads ?buyer= and ?occasion=); nothing else changes.
const PATHS: [typeof Tag, string, string, string][] = [
  [PartyPopper, "ولیمه، عروسی و مهمانی", "برنج، روغن، آجیل و اقلام پذیرایی یک‌جا، با تاریخ مراسم.", "/bulk?buyer=person&occasion=walimah#bulk-form"],
  [HandHeart, "نذری، هیئت و خیریه", "اقلام معیشتی و غذایی به تعداد، به نام هیئت یا مجموعه.", "/bulk?buyer=group&occasion=nazri#bulk-form"],
  [Gift, "بسته‌ی پرسنل و هدیه‌ی مناسبتی", "سبد آماده‌ی معیشتی یا مناسبتی برای همکاران، به تعداد.", "/bulk?buyer=person&occasion=staff#bulk-form"],
  [Building2, "خرید شرکتی و اداری", "با حساب سازمانی: قیمت قراردادی، پیش‌فاکتور رسمی و اعتبار سازمان.", "/business"],
];

const STEPS: [string, string][] = [
  ["فهرست بنویسید", "کالا را از فروشگاه انتخاب کنید یا نامش را بنویسید؛ برند دلخواه و تعداد را هم بگویید."],
  ["قیمت را ببینید", "کالاهای قیمت‌دار همان لحظه حساب می‌شوند؛ برای بقیه استعلام می‌گیریم."],
  ["با شماره‌ی پیگیری دنبال کنید", "هر تغییر در پرونده‌تان را در همین سایت می‌بینید."],
];


// Descriptive links to the organizational landing pages (seo-strong 2026-12-13).
const B2B_LINKS: [string, string][] = [
  ["تأمین کالای سازمانی", "/business/supply"],
  ["سبد کالای پرسنل و بن کارمندی", "/business/staff-basket"],
  ["هدایای مناسبتی سازمانی یلدا و نوروز", "/business/corporate-gifts"],
];

export default function BulkPage() {
  return (
    <div dir="rtl" className="bg-warm-cream">
      <section className="border-b border-warm-beige bg-warm-beige">
        <div className="container-page max-w-5xl py-8 md:py-12">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sun bg-sun-soft px-3 py-1 text-xs font-bold text-[#8A6414]">
            <Tag className="h-4 w-4" aria-hidden />برای مراسم، مجموعه‌ها و خرید به تعداد
          </span>
          <h1 className="mt-4 text-2xl font-black leading-relaxed text-mm-navy md:text-3xl">سفارش عمده برای مراسم و مجموعه‌ها</h1>
          <p className="mt-3 max-w-3xl leading-8 text-mm-muted">
            برای ولیمه، عروسی، نذری، افطاری، ختم، هیئت و مسجد، یا بسته‌ی پرسنل، فهرست خریدتان را یک‌جا ثبت کنید.
            انبار نداریم و هر سفارش مستقیم از تأمین‌کننده‌ی طرف قرارداد تهیه می‌شود.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <a href="#bulk-form" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-cta px-6 text-[15px] font-bold text-white transition hover:bg-cta-hover">
              <ClipboardList className="h-5 w-5" aria-hidden />ثبت فهرست و دیدن قیمت
            </a>
          </div>
          <ul className="mt-6 grid gap-3 sm:grid-cols-3" aria-label="ویژگی‌های سفارش عمده">
            {PERKS.map(([Icon, t, d, tone]) => (
              <li key={t} className="flex items-start gap-3 rounded-xl border border-white/70 bg-white p-4">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-5 w-5" aria-hidden /></span>
                <span><b className="block text-sm font-black text-mm-text">{t}</b><span className="mt-1 block text-xs leading-6 text-mm-muted">{d}</span></span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="container-page max-w-5xl py-8">
        <section aria-labelledby="bulk-paths">
          <h2 id="bulk-paths" className="text-lg font-black text-mm-navy md:text-xl">خرید متناسب با نیاز شما</h2>
          <p className="mt-1 text-sm text-mm-muted">یکی را انتخاب کنید تا فرم برایتان آماده شود.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PATHS.map(([Icon, t, d, href]) => (
              <Link key={t} href={href} className="group flex flex-col gap-2 rounded-xl border border-warm-beige bg-white p-4 transition hover:border-cta/50">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-warm-sand text-cta"><Icon className="h-5 w-5" aria-hidden /></span>
                <b className="text-[15px] font-black text-mm-text group-hover:text-cta">{t}</b>
                <span className="text-xs leading-6 text-mm-muted">{d}</span>
              </Link>
            ))}
          </div>
        </section>

        <ol className="mt-8 grid gap-3 sm:grid-cols-3">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="flex gap-3 rounded-xl border border-warm-beige bg-white p-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-warm-sand text-sm font-black text-mm-navy">{["۱", "۲", "۳"][i]}</span>
              <span><b className="block text-sm font-black text-mm-text">{t}</b><span className="mt-1 block text-xs leading-6 text-mm-muted">{d}</span></span>
            </li>
          ))}
        </ol>

        <div className="mt-6"><nav aria-label="راهکارهای خرید سازمانی" className="flex flex-wrap gap-2">
            {B2B_LINKS.map(([label, href]) => (
              <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-full bg-white px-4 text-[13px] font-bold text-mm-navy ring-1 ring-warm-beige hover:ring-petrol/40">{label}</Link>
            ))}
          </nav></div>

        <div id="bulk-form" className="scroll-mt-32">
          <Suspense fallback={<p className="py-8 text-sm text-mm-muted">در حال آماده‌سازی فرم…</p>}><BulkOrder /></Suspense>
        </div>
      </div>
    </div>
  );
}

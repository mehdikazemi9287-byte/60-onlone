import type { Metadata } from "next";
import Link from "next/link";
import { ORG_SUPPORT_PHONE_FA, ORG_SUPPORT_PHONE_TEL } from "@/components/guides/StepGuide";
import {
  ArrowLeft, BadgeCheck, Building2, CircleHelp, ClipboardList, CreditCard, FileCheck2, FileText, Info, LogIn,
  MapPinned, PackageCheck, Scale, ShieldCheck, Store,
} from "lucide-react";

// /business/guide — Stitch 178 (desktop) / 179 (mobile) «جزئیات و راهنمای خرید سازمانی», wave-1 warm palette.
// Static, server-rendered guide. Deliberately NOT taken from the design (not real or not public):
// the «۸٪ / ۱۲٪ / ۱۸٪» discount table, «پیش‌فاکتور کمتر از ۲۴ ساعت», «۲ ساعت اداری», the support phone,
// «حداقل ۲۰ عدد / ۵۰ میلیون», Excel upload of staff addresses and payroll deduction (still «به‌زودی» in the site),
// and the inline consultation form. 2026-12-13 guides-accuracy: «پاسخ تا پایان روز کاری بعد» → [تعیین مالک];
// owner decisions applied (admin-only org onboarding, agreed delivery time, support phone) (registration lives at /business/register).
// Organization prices are never shown on public pages (D-2026-11-29-2); only how they work is explained.
export const metadata: Metadata = {
  title: { absolute: "راهنمای خرید سازمانی و عمده | شصت‌آنلاین" },
  description: "راهنمای خرید سازمانی در ۶۰آنلاین (ایرانیان کارنامه آزما نوین): ثبت سازمان، استعلام و پیش‌فاکتور رسمی، قیمت پلکانی و قراردادی برای اعضای مجاز، اعتبار سازمانی و تحویل چندمقصدی.",
  alternates: { canonical: "/business/guide" },
};

const TILES: [typeof FileText, string, string, string][] = [
  [FileText, "پیش‌فاکتور رسمی", "با شناسه‌ی ملی و کد اقتصادی سازمان، پیش از پرداخت", "bg-warm-sage text-petrol"],
  [CreditCard, "پرداخت اعتباری", "اعتبار سازمانی و صورت‌حساب دوره‌ای پس از قرارداد", "bg-warm-peach text-cta"],
  [PackageCheck, "پک آماده‌ی پرسنل", "پک‌های معیشتی و مناسبتی به تعداد، با برند دلخواه", "bg-sun-soft text-[#8A6414]"],
  [MapPinned, "تحویل چندمقصدی", "تقسیم یک سفارش بین چند نشانی و پیگیری هر مقصد", "bg-warm-rose text-mm-navy"],
];

const STEPS: [string, string][] = [
  ["درخواست ثبت سازمان", `فرم درخواست را با مشخصات حقوقی و رابط خرید بفرستید یا با ${ORG_SUPPORT_PHONE_FA} تماس بگیرید؛ فرم حساب نمی‌سازد.`],
  ["بررسی، قرارداد و ثبت", "کارشناس ما مدارک را می‌گیرد؛ پس از قرارداد، مدیر شصت‌آنلاین سازمان را در پنل مدیریت ثبت و مدیر سازمان را با موبایل دعوت می‌کند (دعوت ۱۴ روز اعتبار دارد)."],
  ["ورود و انتخاب اقلام", "عضو دعوت‌شده با همان موبایل وارد می‌شود و دعوت را می‌پذیرد؛ سپس در پنل سازمان کالا را انتخاب، فهرست را با فایل اکسل ثبت یا کالای خارج از فهرست را استعلام می‌کند."],
  ["پیش‌فاکتور و تأیید", "اقلام قیمت‌دار همان لحظه حساب می‌شوند؛ پیش‌فاکتور رسمی ۷۲ ساعت اعتبار دارد. زمان پاسخ استعلام اقلام بی‌قیمت: [تعیین مالک]."],
  ["پرداخت، تأمین و تحویل", "پرداخت نقدی یا با اعتبار قراردادی؛ سپس تأمین از فروشنده‌ی طرف قرارداد. زمان تحویل توافقی است و هر مقصد جداگانه پیگیری می‌شود."],
];

const PRICE_KINDS: [string, string, string][] = [
  ["قیمت‌دار", "پیشنهاد تأییدشده‌ی فروشنده وجود دارد؛ قیمت و جمع همان لحظه دیده می‌شود.", "bg-warm-sage text-petrol"],
  ["پلکانی یا قراردادی", "فروشنده برای تعداد بالاتر پله تعریف کرده یا سازمان قرارداد دارد؛ قیمت همان تعداد حساب می‌شود.", "bg-warm-peach text-cta"],
  ["استعلامی", "قیمت روز نداریم، تعداد از سقف پله بیشتر است یا کالا هنوز در فهرست نیست؛ پس از استعلام اعلام می‌شود.", "bg-sun-soft text-[#8A6414]"],
];

const DOCS = [
  "شناسه‌ی ملی سازمان و کد اقتصادی",
  "تصویر آخرین آگهی تغییرات در روزنامه‌ی رسمی",
  "گواهی ثبت‌نام در نظام مالیات بر ارزش افزوده (در صورت وجود)",
  "معرفی‌نامه‌ی رابط خرید با مهر و امضای مجاز",
];

const FAQ: [string, string][] = [
  ["حداقل تعداد برای خرید سازمانی چقدر است؟", "حداقل اجباری نداریم. قیمت پلکانی هر کالا از پله‌ای که فروشنده تعریف کرده فعال می‌شود و برای تعدادهای بالاتر یا کالای بدون قیمت، استعلام می‌گیریم."],
  ["آیا قیمت سازمانی را بدون ورود می‌توان دید؟", "خیر. قیمت قراردادی و سازمانی فقط برای مدیر، کارپرداز و مالی همان سازمان پس از ورود نمایش داده می‌شود؛ پرسنل فقط مزایای خود را می‌بینند."],
  ["آیا ارسال به چند نشانی ممکن است؟", "بله؛ در درخواست خرید سازمانی چند مقصد تعریف می‌کنید و تحویل و رسید هر مقصد جداگانه پیگیری می‌شود. بارگذاری فایل نشانی تک‌تک پرسنل هنوز فعال نیست."],
  ["تسویه‌ی اعتباری و کسر از حقوق چگونه است؟", "پس از قرارداد، سقف اعتبار سازمان در پنل دیده می‌شود و صورت‌حساب دوره‌ای صادر می‌شود. کسر از حقوق پرسنل هنوز فعال نیست و به‌زودی اضافه می‌شود."],
  ["افراد عادی هم می‌توانند عمده بخرند؟", "بله؛ برای ولیمه، عروسی، نذری یا هیئت بدون حساب سازمانی از «سفارش عمده و مراسم» استفاده کنید."],
];

export default function BusinessGuidePage() {
  return (
    <div dir="rtl" className="bg-warm-cream">
      {/* Hero */}
      <section className="border-b border-warm-beige bg-warm-beige">
        <div className="mx-auto grid w-full max-w-[1200px] gap-8 px-4 py-8 md:px-8 md:py-14 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sun bg-sun-soft px-3 py-1 text-xs font-bold text-[#8A6414]">
              <ShieldCheck className="h-4 w-4" aria-hidden />ویژه‌ی شرکت‌ها، اداره‌ها، مدارس و نهادها
            </span>
            <h1 className="mt-4 text-2xl font-black leading-[1.6] text-mm-navy md:text-[34px]">راهنمای خرید سازمانی و عمده در شصت‌آنلاین</h1>
            <p className="mt-3 max-w-2xl text-sm leading-8 text-mm-muted md:text-base">
              از ثبت سازمان تا پیش‌فاکتور رسمی، اعتبار سازمانی و تحویل به چند نشانی؛ همه در پنل سازمان و بر اساس نقش هر عضو.
              خرید شخصی به هیچ‌کدام از این‌ها نیاز ندارد.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/business/register" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-cta px-6 text-[15px] font-bold text-white transition hover:bg-cta-hover">
                <BadgeCheck className="h-5 w-5" aria-hidden />ثبت‌نام سازمان
              </Link>
              <Link href="/business" className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-mm-navy/20 bg-white px-6 text-[15px] font-bold text-mm-navy transition hover:border-mm-navy">
                <LogIn className="h-5 w-5" aria-hidden />ورود سازمان‌ها
              </Link>
            </div>
          </div>
          <ul className="grid grid-cols-2 gap-3" aria-label="امکانات خرید سازمانی">
            {TILES.map(([Icon, t, d, tone]) => (
              <li key={t} className="flex flex-col gap-2 rounded-xl border border-white/70 bg-white p-4">
                <span className={`flex h-10 w-10 items-center justify-center rounded-lg ${tone}`}><Icon className="h-5 w-5" aria-hidden /></span>
                <b className="text-sm font-black text-mm-text md:text-base">{t}</b>
                <span className="text-xs leading-6 text-mm-muted">{d}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-10 px-4 py-8 md:px-8 md:py-12">
        {/* 5 steps */}
        <section aria-labelledby="guide-steps">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="guide-steps" className="text-lg font-black text-mm-navy md:text-[22px]">فرایند خرید سازمانی در ۵ گام</h2>
              <p className="mt-1 text-sm text-mm-muted">از ثبت درخواست تا تحویل، با شماره‌ی پیگیری برای هر پرونده</p>
            </div>
            <a href={ORG_SUPPORT_PHONE_TEL} className="rounded-full bg-warm-sage px-3 py-1 text-xs font-bold text-petrol">پشتیبانی سازمانی: <span dir="ltr">{ORG_SUPPORT_PHONE_FA}</span></a>
          </div>
          <ol className="mt-5 grid gap-3 md:grid-cols-5">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex gap-3 rounded-xl border border-warm-beige bg-white p-4 md:flex-col">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-black ${i === 0 ? "bg-cta text-white" : "bg-warm-sand text-mm-navy"}`}>{["۱", "۲", "۳", "۴", "۵"][i]}</span>
                <span><b className="block text-[15px] font-black text-mm-text">{t}</b><span className="mt-1 block text-xs leading-6 text-mm-muted">{d}</span></span>
              </li>
            ))}
          </ol>
        </section>

        {/* How prices work (instead of the design's public discount table) */}
        <section className="rounded-2xl border border-warm-beige bg-white p-5 md:p-7" aria-labelledby="guide-prices">
          <h2 id="guide-prices" className="flex items-center gap-2 text-lg font-black text-mm-navy"><Scale className="h-5 w-5 text-cta" aria-hidden />قیمت پلکانی و قراردادی چگونه کار می‌کند؟</h2>
          <p className="mt-1 text-sm leading-7 text-mm-muted">هر قلم یکی از این سه حالت را دارد و سرور آن را تشخیص می‌دهد. اگر حتی یک قلم استعلامی باشد، جمع کل ساختگی نشان داده نمی‌شود.</p>
          <ul className="mt-5 grid gap-3 md:grid-cols-3">
            {PRICE_KINDS.map(([t, d, tone]) => (
              <li key={t} className="rounded-xl border border-warm-beige bg-warm-cream p-4">
                <span className={`inline-block rounded-full px-3 py-1 text-xs font-black ${tone}`}>{t}</span>
                <p className="mt-2 text-sm leading-7 text-mm-text">{d}</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-sun-soft p-3 text-xs leading-6 text-mm-navy">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            جدول قیمت پلکانی و قراردادی هر کالا فقط به مدیر، کارپرداز و مالی سازمان پس از ورود نمایش داده می‌شود.
          </p>
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Documents */}
          <section className="rounded-2xl border border-warm-beige bg-white p-5 md:p-7" aria-labelledby="guide-docs">
            <h2 id="guide-docs" className="flex items-center gap-2 text-lg font-black text-mm-navy"><FileCheck2 className="h-5 w-5 text-petrol" aria-hidden />مدارک ثبت‌نام حقوقی</h2>
            <p className="mt-1 text-xs leading-6 text-mm-muted">فهرست زیر پیشنهادی است و فهرست نهایی مدارک: [تعیین مالک].</p>
            <ul className="mt-4 space-y-3">
              {DOCS.map((d) => (
                <li key={d} className="flex items-start gap-2 text-sm leading-7 text-mm-text"><BadgeCheck className="mt-1 h-4 w-4 shrink-0 text-petrol" aria-hidden />{d}</li>
              ))}
            </ul>
            <p className="mt-4 rounded-xl bg-warm-cream p-3 text-xs leading-6 text-mm-muted">
              بارگذاری آنلاین مدارک هنوز فعال نیست؛ پس از ثبت درخواست، کارشناس ما مدارک را از رابط شما دریافت می‌کند.
            </p>
          </section>

          {/* Next actions (instead of the design's inline form) */}
          <section className="flex flex-col gap-3 rounded-2xl bg-mm-deep p-5 text-white md:p-7" aria-labelledby="guide-next">
            <h2 id="guide-next" className="flex items-center gap-2 text-lg font-black"><ClipboardList className="h-5 w-5 text-sun" aria-hidden />از کجا شروع کنم؟</h2>
            {[
              ["/business/register", Building2, "سازمان هستم و حساب ندارم", "ثبت مشخصات حقوقی و درخواست استعلام"],
              ["/business", LogIn, "عضو سازمانم و دعوت شده‌ام", "ورود به پنل سازمان"],
              ["/bulk", PackageCheck, "برای مراسم یا مجموعه‌ی کوچک می‌خرم", "سفارش عمده و مراسم، بدون حساب سازمانی"],
            ].map(([href, Icon, t, d]) => {
              const I = Icon as typeof LogIn;
              return (
                <Link key={href as string} href={href as string} className="flex items-center justify-between gap-3 rounded-xl bg-white/10 p-4 transition hover:bg-white/15">
                  <span className="flex items-center gap-3"><I className="h-5 w-5 shrink-0 text-sun" aria-hidden /><span><b className="block text-sm">{t as string}</b><span className="text-xs text-white/75">{d as string}</span></span></span>
                  <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
                </Link>
              );
            })}
          </section>
        </div>

        {/* FAQ */}
        <section aria-labelledby="guide-faq">
          <h2 id="guide-faq" className="flex items-center gap-2 text-lg font-black text-mm-navy md:text-[22px]"><CircleHelp className="h-5 w-5 text-cta" aria-hidden />پرسش‌های متداول سازمانی</h2>
          <div className="mt-4 divide-y divide-warm-beige rounded-2xl border border-warm-beige bg-white">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group p-4 md:p-5">
                <summary className="cursor-pointer list-none text-[15px] font-black text-mm-text marker:hidden">{q}</summary>
                <p className="mt-2 text-sm leading-7 text-mm-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        <Link href="/" className="inline-flex items-center gap-2 self-start text-sm font-bold text-mm-muted hover:text-mm-navy"><Store className="h-4 w-4" aria-hidden />بازگشت به فروشگاه</Link>
      </div>
    </div>
  );
}

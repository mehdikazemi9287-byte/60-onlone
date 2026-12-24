import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft, BadgeCheck, BookOpenText, Boxes, ChevronLeft, ClipboardList, CreditCard, FileText, Gift, Landmark,
  MapPinned, PackageCheck, ShieldCheck, Store, Workflow,
} from "lucide-react";
import { ApplicationStatus } from "./ApplicationStatus";
import { ORG_SUPPORT_PHONE_FA, ORG_SUPPORT_PHONE_TEL, StepGuide } from "@/components/guides/StepGuide";

// /business — the site's single «ورود سازمان‌ها» destination (owner instruction 2026-11-30; header/footer link here).
// 2026-12-08 wave 2: laid out as Stitch 152 (desktop) / 153 (mobile) «ورود سازمان‌ها», warm palette of wave 1.
// Login card (client island) on the right, benefits on the left; registration moved to /business/register
// (Stitch 154/155) and the buying guide to /business/guide (Stitch 178/179).
// Not from the design (no data or not true yet): support hours (phone added 2026-12-13 from owner decision), «متصل به سامانه‌ی مودیان»,
// «احراز هویت در کمتر از ۵ دقیقه», the «شناسه‌ی ملی سازمان» login field. No organization price is shown here.
export const metadata: Metadata = {
  title: { absolute: "ورود سازمان‌ها و خرید سازمانی | شصت‌آنلاین" },
  description: "ورود اعضای سازمان به پنل خرید سازمانی ۶۰آنلاین (ایرانیان کارنامه آزما نوین) و ثبت‌نام سازمان جدید: سفارش عمده، پک آماده‌ی پرسنل، پیش‌فاکتور رسمی و اعتبار سازمانی.",
  alternates: { canonical: "/business" },
};

const BENEFITS: [typeof FileText, string, string, string][] = [
  [FileText, "پیش‌فاکتور و فاکتور رسمی", "با شناسه‌ی ملی و کد اقتصادی سازمان، پیش از پرداخت.", "bg-warm-sage text-petrol"],
  [CreditCard, "خرید اعتباری و مزایای پرسنل", "پس از قرارداد: اعتبار سازمانی، صورت‌حساب دوره‌ای و اعتبار خرید کارکنان.", "bg-warm-peach text-cta"],
  [PackageCheck, "قیمت عمده و تحویل برنامه‌ریزی‌شده", "قیمت پلکانی و قراردادی پس از ورود اعضای مجاز؛ تحویل یک‌جا یا چندمقصدی.", "bg-sun-soft text-[#8A6414]"],
];

const CAN: [typeof Boxes, string, string][] = [
  [Boxes, "پک آماده به تعداد", "پک‌های معیشتی، مناسبتی و هدیه‌ی پرسنل را به تعداد سفارش دهید و اقلام را با بودجه هماهنگ کنید."],
  [ClipboardList, "استعلام قیمت", "درخواست خرید با اقلام، تعداد، موعد و مقصدهای تحویل ثبت کنید و پیشنهاد قیمت بگیرید."],
  [FileText, "پیش‌فاکتور رسمی", "پیش از پرداخت، پیش‌فاکتور رسمی سفارش سازمانی را دریافت و پیگیری کنید."],
  [CreditCard, "اعتبار و تسویه‌ی سازمانی", "پس از قرارداد: خرید با اعتبار سازمان، صورت‌حساب دوره‌ای و سیاست پرداخت."],
  [Gift, "مزایای پرسنل", "طرح‌های رفاهی و اعتبار خرید کارکنان؛ هر عضو در حساب خودش از مزایا استفاده می‌کند."],
  [Workflow, "گردش تأیید خرید", "نقش‌های مدیر، کارپرداز و مالی، سیاست خرید و تأیید پیش از ثبت سفارش."],
  [MapPinned, "تحویل چندمقصدی", "تقسیم یک سفارش بین چند نشانی و پیگیری تحویل و مرجوعی هر مقصد."],
];


// Descriptive links to the organizational landing pages (seo-strong 2026-12-13).
const B2B_LINKS: [string, string][] = [
  ["تأمین کالای سازمانی", "/business/supply"],
  ["سبد کالای پرسنل و بن کارمندی", "/business/staff-basket"],
  ["هدایای مناسبتی سازمانی یلدا و نوروز", "/business/corporate-gifts"],
];

export default function BusinessPage() {
  return (
    <div dir="rtl" className="bg-warm-cream">
      <section className="relative overflow-hidden px-4 py-8 sm:px-6 md:py-14 lg:px-8">
        <div aria-hidden className="pointer-events-none absolute -top-16 right-1/4 h-72 w-72 rounded-full bg-warm-peach opacity-70 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-20 left-1/4 h-80 w-80 rounded-full bg-sun-soft opacity-70 blur-3xl" />
        <div className="relative mx-auto grid w-full max-w-[1280px] grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
          {/* Login card (Stitch 152 right column) */}
          <div className="flex flex-col justify-between rounded-2xl border border-warm-beige bg-white p-5 shadow-[0_10px_32px_rgba(17,45,70,0.07)] sm:p-8 lg:col-span-7 lg:p-10">
            <div>
              <div className="mb-5 flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-warm-sand">
                  <Image src="/brand/60online-app-icon.png" alt="" width={512} height={512} priority className="h-9 w-9" />
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-sun bg-sun-soft px-3 py-1 text-xs font-bold text-[#8A6414]">
                  <ShieldCheck className="h-4 w-4" aria-hidden />پنل اختصاصی شرکت‌ها، اداره‌ها و نهادها
                </span>
              </div>
              <h1 className="text-2xl font-black leading-[1.6] text-mm-navy md:text-[30px]">خرید سازمانی در شصت‌آنلاین</h1>
              <p className="mt-2 text-sm leading-7 text-mm-muted md:text-[15px]">
                برای ثبت سفارش عمده، دریافت پیش‌فاکتور رسمی یا مدیریت خرید و مزایای پرسنل، با حساب عضو سازمان وارد شوید.
              </p>
              {/* layout-review 2026-12-13: /org is the single sign-in entry for organization members; this page explains,
                  registers and tracks. OrgLoginCard.tsx is kept unchanged in the repo (not rendered here any more). */}
              <div className="mt-6 flex flex-col gap-3 rounded-xl border border-warm-beige bg-warm-cream p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-black text-mm-navy">عضو سازمان طرف قرارداد هستید؟</p>
                  <p className="mt-1 text-xs leading-6 text-mm-muted">ورود اعضا (مدیر، کارپرداز، مالی) از درگاه سازمانی انجام می‌شود.</p>
                </div>
                <Link href="/org" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-brand-navy px-5 text-sm font-bold text-white transition hover:bg-brand-navyLight">
                  ورود به درگاه سازمانی<ChevronLeft className="h-4 w-4" aria-hidden />
                </Link>
              </div>
            </div>
            <div className="mt-7 flex flex-col gap-3 border-t border-warm-beige pt-6 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-black text-mm-navy">سازمان شما هنوز ثبت‌نام نکرده است؟</p>
                <p className="mt-1 text-xs leading-6 text-mm-muted">درخواست ثبت سازمان را بفرستید؛ پس از بررسی و قرارداد، شصت‌آنلاین سازمان را ثبت و مدیر آن را با شماره‌ی موبایل دعوت می‌کند.</p>
              </div>
              <Link href="/business/register" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-cta/40 bg-white px-4 text-sm font-bold text-cta transition hover:bg-cta hover:text-white">
                ثبت‌نام سازمان جدید<ChevronLeft className="h-4 w-4" aria-hidden />
              </Link>
            </div>
          </div>

          {/* Benefits (Stitch 152 left column) */}
          <aside className="flex flex-col justify-between gap-6 rounded-2xl border border-warm-beige bg-warm-beige p-5 sm:p-8 lg:col-span-5" aria-labelledby="org-benefits">
            <div>
              <h2 id="org-benefits" className="text-lg font-black text-mm-navy">مزایای حساب سازمانی شصت‌آنلاین</h2>
              <p className="mt-1 text-sm leading-7 text-mm-muted">خریدهای شرکتی، رفاهی و مناسبتی در یک پنل، با نقش و دسترسی هر عضو.</p>
              <ul className="mt-5 space-y-3">
                {BENEFITS.map(([Icon, t, d, tone]) => (
                  <li key={t} className="flex items-start gap-3.5 rounded-xl border border-white/60 bg-white/90 p-4">
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${tone}`}><Icon className="h-5 w-5" aria-hidden /></span>
                    <span><b className="block text-[15px] font-black text-mm-text">{t}</b><span className="mt-1 block text-xs leading-6 text-mm-muted">{d}</span></span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex flex-col gap-2">
              <Link href="/business/guide" className="inline-flex min-h-11 items-center justify-between gap-2 rounded-xl bg-white px-4 text-sm font-bold text-mm-navy ring-1 ring-warm-beige transition hover:ring-petrol/40">
                <span className="flex items-center gap-2"><BookOpenText className="h-4 w-4 text-petrol" aria-hidden />راهنمای خرید سازمانی</span><ArrowLeft className="h-4 w-4" aria-hidden />
              </Link>
              <Link href="/bulk" className="inline-flex min-h-11 items-center justify-between gap-2 rounded-xl bg-white px-4 text-sm font-bold text-mm-navy ring-1 ring-warm-beige transition hover:ring-petrol/40">
                <span className="flex items-center gap-2"><PackageCheck className="h-4 w-4 text-cta" aria-hidden />سفارش عمده و مراسم (بدون نیاز به حساب سازمانی)</span><ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
              </Link>
              <Link href="/" className="inline-flex min-h-11 items-center gap-2 px-1 text-sm font-bold text-mm-muted hover:text-mm-navy">
                <Store className="h-4 w-4" aria-hidden />بازگشت به فروشگاه
              </Link>
            </div>
          </aside>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-8 px-4 pb-12 sm:px-6 lg:px-8">
        <section id="status" className="scroll-mt-40 rounded-2xl border border-warm-beige bg-white p-5 md:p-7" aria-labelledby="org-status">
          <h2 id="org-status" className="flex items-center gap-2 text-base font-black text-mm-navy"><BadgeCheck className="h-5 w-5 text-petrol" aria-hidden />پیگیری وضعیت درخواست ثبت سازمان</h2>
          <ApplicationStatus />
        </section>

        <StepGuide
          id="org-steps"
          title="راهنمای ورود سازمان‌ها، مرحله‌به‌مرحله"
          intro="سازمان‌ها ثبت‌نام خودکار ندارند: هر سازمان را مدیر شصت‌آنلاین پس از بررسی و قرارداد، یکی‌یکی در پنل مدیریت ثبت می‌کند."
          steps={[
            { t: "ارسال درخواست", d: `فرم درخواست ثبت سازمان را بدون نیاز به ورود پر کنید، یا با پشتیبانی سفارش عمده و سازمانی (${ORG_SUPPORT_PHONE_FA}) تماس بگیرید. این فرم حساب، قیمت یا تعهدی نمی‌سازد.`, href: "/business/register", cta: "فرم درخواست ثبت سازمان" },
            { t: "بررسی و قرارداد", d: "کارشناس شصت‌آنلاین با رابط معرفی‌شده تماس می‌گیرد و مدارک را برای قرارداد دریافت می‌کند (بارگذاری آنلاین مدارک فعال نیست). فهرست نهایی مدارک: [تعیین مالک]." },
            { t: "ثبت سازمان توسط شصت‌آنلاین", d: "پس از قرارداد، مدیر شصت‌آنلاین سازمان را با شناسه‌ی ملی در پنل مدیریت ثبت می‌کند، سقف اعتبار قراردادی (در صورت وجود) را وارد می‌کند و دست‌کم یک «مدیر سازمان» را با شماره‌ی موبایل دعوت می‌کند." },
            { t: "پذیرش دعوت‌نامه", d: "فرد دعوت‌شده با همان شماره‌ی موبایل (کد یکبارمصرف یا رمز) وارد می‌شود و دعوت را در «دعوت‌نامه‌های من» می‌پذیرد. هر دعوت ۱۴ روز اعتبار دارد.", href: "/account/invitations", cta: "دعوت‌نامه‌های من" },
            { t: "ورود به پنل", d: "مدیر، کارپرداز و مالی سازمان از همین صفحه وارد پنل سازمان می‌شوند؛ پرسنل فقط «مزایای پرسنل» را می‌بینند. وضعیت درخواست را هم پس از ورود با همان شماره در بخش پیگیری بالا ببینید." },
          ]}
          notes={["قیمت سازمانی و قراردادی هرگز در صفحه‌های عمومی نمایش داده نمی‌شود؛ فقط پس از ورود اعضای مجاز.", "زمان تحویل سفارش‌های سازمانی و عمده توافقی است."]}
        />
        <p className="-mt-4 text-sm text-mm-muted">پشتیبانی سفارش عمده و سازمانی: <a href={ORG_SUPPORT_PHONE_TEL} dir="ltr" className="font-bold text-mm-navy underline underline-offset-2">{ORG_SUPPORT_PHONE_FA}</a></p>

        <section aria-labelledby="org-can">
          <h2 id="org-can" className="text-lg font-black text-mm-text md:text-[22px]">سازمان‌ها در شصت‌آنلاین چه می‌کنند؟</h2>
          <p className="mt-1 text-sm text-mm-muted">همه‌ی این کارها پس از ورود، در پنل سازمان و بر اساس نقش هر عضو در دسترس است.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CAN.map(([Icon, t, d]) => (
              <article key={t} className="flex flex-col gap-2 rounded-xl border border-warm-beige bg-white p-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-warm-sand text-petrol"><Icon className="h-5 w-5" aria-hidden /></span>
                <h3 className="text-[15px] font-black text-mm-text">{t}</h3><p className="text-sm leading-6 text-mm-muted">{d}</p>
              </article>
            ))}
            <article className="flex flex-col gap-2 rounded-xl border border-dashed border-sun bg-sun-soft/60 p-4">
              <span className="flex items-center justify-between"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white text-mm-muted"><Landmark className="h-5 w-5" aria-hidden /></span><span className="rounded-full bg-sun px-2.5 py-0.5 text-xs font-bold text-mm-navy">به‌زودی</span></span>
              <h3 className="text-[15px] font-black text-mm-text">اسناد آماده‌ی سامانه‌ی ستاد</h3><p className="text-sm leading-6 text-mm-muted">ثبت شماره‌ی نیاز ستاد و پیش‌فاکتور مخصوص آن هنوز فعال نشده است.</p>
            </article>
          </div>
        </section>
        <nav aria-label="راهکارهای خرید سازمانی" className="flex flex-wrap gap-2">
          {B2B_LINKS.map(([label, href]) => (
            <Link key={href} href={href} className="inline-flex min-h-11 items-center rounded-full bg-white px-4 text-[13px] font-bold text-mm-navy ring-1 ring-warm-beige hover:ring-petrol/40">{label}</Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

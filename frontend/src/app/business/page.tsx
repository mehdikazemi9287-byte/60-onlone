import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Boxes, Building2, ClipboardList, CreditCard, FileText, Gift, Landmark, LogIn, MapPinned, ShieldCheck, Workflow } from "lucide-react";
import { BusinessApplication } from "./BusinessApplication";
import { ApplicationStatus } from "./ApplicationStatus";
import { BusinessMemberHint } from "./BusinessMemberHint";

// /business — the site's single «ورود سازمان‌ها» destination (owner instruction 2026-11-30, docs/design/journey/REPORT.md).
// Visual reference: Stitch screen 80 (org B2B / KYC / RFQ). Only capabilities that exist in the organization panel are
// listed; no invented numbers, logos, phone numbers or testimonials. Registration = the existing public application
// (POST /api/v1/b2b/applications) → review and contract by 60Online → account + member invitations by mobile number.
// Online document upload / automatic KYC does not exist yet and is stated as such.
export const metadata: Metadata = {
  title: "ورود سازمان‌ها | خرید سازمانی در شصت‌آنلاین",
  description: "سازمان‌ها در شصت‌آنلاین پک و کالا را به تعداد سفارش می‌دهند، استعلام قیمت و پیش‌فاکتور رسمی می‌گیرند و مزایای پرسنل را مدیریت می‌کنند. سازمان خود را ثبت کنید یا با حساب عضو سازمان وارد شوید.",
  alternates: { canonical: "/business" },
};

const CAN: [typeof Boxes, string, string][] = [
  [Boxes, "پک به تعداد", "پک‌های معیشتی، مناسبتی و هدیه‌ی پرسنل را به تعداد سفارش دهید و اقلام را متناسب با بودجه تغییر دهید."],
  [ClipboardList, "استعلام قیمت (RFQ)", "درخواست خرید با اقلام، تعداد، موعد و مقصدهای تحویل ثبت کنید و پیشنهاد قیمت بگیرید."],
  [FileText, "پیش‌فاکتور رسمی", "پیش از پرداخت، پیش‌فاکتور رسمی سفارش سازمانی را دریافت و پیگیری کنید."],
  [CreditCard, "اعتبار و تسویه‌ی سازمانی", "پس از قرارداد: خرید با اعتبار سازمان، صورت‌حساب دوره‌ای و سیاست پرداخت."],
  [Gift, "مزایای پرسنل", "طرح‌های رفاهی و اعتبار خرید کارکنان؛ هر عضو در حساب خودش از مزایا استفاده می‌کند."],
  [Workflow, "گردش تأیید خرید", "نقش‌های مدیر، کارپرداز و مالی، سیاست خرید و تأیید پیش از ثبت سفارش."],
  [MapPinned, "تحویل چندمقصدی", "تقسیم یک سفارش بین چند نشانی و پیگیری تحویل و مرجوعی هر مقصد."],
];
const STEPS: [string, string][] = [
  ["ثبت درخواست سازمان", "مشخصات سازمان و رابط را در همین صفحه ثبت کنید."],
  ["بررسی و قرارداد", "همکاران ما درخواست را بررسی می‌کنند و برای قرارداد تماس می‌گیرند."],
  ["فعال‌سازی و دعوت اعضا", "حساب سازمان باز می‌شود و اعضا با شماره‌ی موبایل دعوت می‌شوند."],
  ["ورود و خرید سازمانی", "اعضا وارد می‌شوند و خرید سازمانی را در پنل سازمان انجام می‌دهند."],
];

export default function BusinessPage() {
  return (
    <div dir="rtl" className="bg-mm-bg">
      <section className="bg-[#EEF4FB]">
        <div className="mx-auto grid w-full max-w-[1360px] gap-8 px-4 py-10 md:px-10 md:py-14 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1 text-[13px] font-bold text-mm-navy ring-1 ring-mm-blue/15"><Building2 className="h-4 w-4 text-mm-blue" />ورود سازمان‌ها</span>
            <h1 className="mt-4 text-[26px] font-black leading-[1.6] text-mm-navy md:text-[38px]">خرید سازمانی در شصت‌آنلاین</h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-8 text-mm-muted md:text-base">
              سازمان‌ها، شرکت‌ها و فروشگاه‌ها پس از ثبت و قرارداد، در پنل سازمان پک و کالا را به تعداد سفارش می‌دهند، استعلام قیمت و پیش‌فاکتور رسمی می‌گیرند و مزایای پرسنل را مدیریت می‌کنند. خرید شخصی به هیچ‌کدام از این‌ها نیاز ندارد.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#register" className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-honey px-6 text-[15px] font-bold text-mm-deep transition hover:bg-honey-hover"><BadgeCheck className="h-5 w-5" />ثبت سازمان</a>
              <Link href="/login?next=/org" className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-mm-navy/25 bg-white px-6 text-[15px] font-bold text-mm-navy transition hover:border-mm-navy"><LogIn className="h-5 w-5" />ورود اعضای سازمان</Link>
            </div>
            <BusinessMemberHint />
          </div>
          <ol className="grid gap-3 rounded-xl bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.05)] md:p-6" aria-label="مراحل باز شدن حساب سازمانی">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex items-start gap-3">
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black ${i === 0 ? "bg-mm-navy text-white" : "bg-[#EEF2F6] text-mm-navy"}`}>{["۱", "۲", "۳", "۴"][i]}</span>
                <span><b className="block text-[15px] font-black text-mm-text">{t}</b><span className="text-sm leading-6 text-mm-muted">{d}</span></span>
              </li>))}
          </ol>
        </div>
      </section>

      <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-8 px-4 py-8 md:px-10 md:py-12">
        <section aria-labelledby="org-can">
          <h2 id="org-can" className="text-lg font-black text-mm-text md:text-[22px]">سازمان‌ها در شصت‌آنلاین چه می‌کنند؟</h2>
          <p className="mt-1 text-sm text-mm-muted">همه‌ی این کارها پس از ورود، در پنل سازمان و بر اساس نقش هر عضو در دسترس است.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4">
            {CAN.map(([Icon, t, d]) => (
              <article key={t} className="flex flex-col gap-2 rounded-lg bg-white p-4 shadow-[0_1px_6px_rgba(17,24,39,0.05)]">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EEF2F6] text-mm-blue"><Icon className="h-5 w-5" /></span>
                <b className="text-[15px] font-black text-mm-text">{t}</b><span className="text-sm leading-6 text-mm-muted">{d}</span>
              </article>))}
            <article className="flex flex-col gap-2 rounded-lg border border-dashed border-mm-navy/25 bg-white/60 p-4">
              <span className="flex items-center justify-between"><span className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#EEF2F6] text-mm-muted"><Landmark className="h-5 w-5" /></span><span className="rounded-full bg-honey-tint px-2.5 py-0.5 text-xs font-bold text-mm-navy">به‌زودی</span></span>
              <b className="text-[15px] font-black text-mm-text">اسناد آماده‌ی سامانه‌ی ستاد</b><span className="text-sm leading-6 text-mm-muted">ثبت شماره‌ی نیاز ستاد و پیش‌فاکتور مخصوص آن هنوز فعال نشده است.</span>
            </article>
          </div>
        </section>

        <section id="register" className="scroll-mt-40 grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" aria-labelledby="org-register">
          <div className="rounded-xl bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.05)] md:p-8">
            <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-lg bg-mm-navy text-honey"><Building2 className="h-5 w-5" /></span>
              <div><h2 id="org-register" className="text-lg font-black text-mm-navy md:text-xl">ثبت سازمان</h2><p className="text-sm text-mm-muted">مرحله‌ی ۱ از ۴ — مشخصات سازمان و رابط</p></div></div>
            <BusinessApplication />
          </div>
          <aside className="flex flex-col gap-4">
            <div className="rounded-xl bg-mm-deep p-5 text-white md:p-6">
              <h2 className="text-lg font-black">ورود اعضای سازمان</h2>
              <p className="mt-2 text-sm leading-7 text-white/80">سازمان شما حساب دارد؟ با همان شماره‌ای که به آن دعوت شده‌اید وارد شوید. مدیر، کارپرداز و مالی به پنل سازمان می‌روند؛ پرسنل مزایای خود را می‌بینند.</p>
              <Link href="/login?next=/org" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-honey px-5 text-sm font-bold text-mm-deep hover:bg-honey-hover"><LogIn className="h-4 w-4" />ورود اعضای سازمان</Link>
              <p className="mt-3 text-xs leading-6 text-white/65">دعوت‌نامه دارید؟ پس از ورود، آن را در <Link href="/account/invitations" className="font-bold text-white underline underline-offset-2">دعوت‌نامه‌ها</Link> بپذیرید.</p>
            </div>
            <div id="status" className="scroll-mt-40 rounded-xl bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.05)] md:p-6">
              <h2 className="text-base font-black text-mm-navy">پیگیری وضعیت درخواست</h2>
              <ApplicationStatus />
            </div>
            <div className="rounded-xl bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.05)] md:p-6">
              <h2 className="flex items-center gap-2 text-base font-black text-mm-navy"><ShieldCheck className="h-5 w-5 text-mm-blue" />احراز هویت سازمان</h2>
              <p className="mt-2 text-sm leading-7 text-mm-muted">بارگذاری آنلاین مدارک (مانند روزنامه‌ی رسمی و معرفی‌نامه‌ی نماینده) و احراز هویت خودکار هنوز در سامانه فعال نشده است. حساب سازمانی فقط پس از بررسی درخواست و عقد قرارداد باز می‌شود.</p>
            </div>
          </aside>
        </section>
      </div>
    </div>
  );
}

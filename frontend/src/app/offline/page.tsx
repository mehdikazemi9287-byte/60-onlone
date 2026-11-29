import type { Metadata } from "next";
import { Ban, Download, HardDrive, Laptop, MoreVertical, RefreshCw, Share, ShieldCheck, Smartphone, SquarePlus, WifiOff } from "lucide-react";
import { ConnectionStatus } from "@/components/stitch/club-help/OfflineParts";

export const metadata: Metadata = { title: "اتصال برقرار نیست | شصت‌آنلاین", robots: { index: false, follow: false } };
export const dynamic = "force-static";

// Stitch 88 (PWA install & offline guide). Precached by /sw.js and shown when a navigation fails, so it
// stays static and readable without JS. Facts about offline behaviour mirror public/sw.js exactly
// (offline fallback + static assets only; API responses and pages are never cached).
const CARD = "rounded-2xl bg-white shadow-[0_1px_6px_rgba(17,24,39,0.06)] ring-1 ring-[#E3E8EE]";

const FACTS: [typeof WifiOff, string, string][] = [
  [WifiOff, "صفحهٔ راهنمای آفلاین", "همین صفحه روی دستگاه ذخیره می‌شود تا هنگام قطعی اینترنت نمایش داده شود."],
  [HardDrive, "فایل‌های ثابت سایت", "آیکون‌ها، فونت‌ها و فایل‌های ظاهری سایت پس از اولین بازدید روی دستگاه نگه داشته می‌شوند."],
  [Ban, "بدون ذخیرهٔ اطلاعات حساب", "قیمت‌ها، سبد، سفارش‌ها و اطلاعات حساب روی دستگاه ذخیره نمی‌شوند؛ این اطلاعات روی سرور محفوظ است و پس از اتصال دوباره دریافت می‌شود."],
  [ShieldCheck, "ثبت سفارش فقط آنلاین", "ثبت سفارش و پرداخت فقط با اتصال اینترنت انجام می‌شود."],
];

const GUIDES: { icon: typeof Smartphone; title: string; steps: [typeof Share, string, string][] }[] = [
  { icon: Smartphone, title: "آیفون و آیپد (Safari)", steps: [
    [Share, "دکمهٔ اشتراک‌گذاری", "در Safari روی دکمهٔ مربع با فلش رو به بالا (Share) بزنید."],
    [SquarePlus, "Add to Home Screen", "در منوی بازشده گزینهٔ «افزودن به صفحه اصلی» را انتخاب کنید."],
    [Download, "تأیید با Add", "دکمهٔ Add را بزنید تا آیکون شصت‌آنلاین روی صفحهٔ اصلی قرار بگیرد."],
  ] },
  { icon: Smartphone, title: "اندروید (Chrome)", steps: [
    [Download, "بنر نصب", "اگر Chrome پیشنهاد نصب را نشان داد، آن را تأیید کنید."],
    [MoreVertical, "منوی سه‌نقطه", "در غیر این صورت از منوی سه‌نقطهٔ بالای Chrome گزینهٔ Install app یا «افزودن به صفحه اصلی» را بزنید."],
    [SquarePlus, "تأیید نصب", "نصب را تأیید کنید؛ شصت‌آنلاین مثل یک برنامه از صفحهٔ اصلی باز می‌شود."],
  ] },
  { icon: Laptop, title: "ویندوز و مک (Chrome / Edge)", steps: [
    [Download, "آیکون نصب در نوار نشانی", "در سمت راست نوار نشانی مرورگر، آیکون نصب را بزنید."],
    [MoreVertical, "یا از منوی مرورگر", "از منوی مرورگر گزینهٔ Install شصت‌آنلاین را انتخاب کنید."],
    [SquarePlus, "اجرا از میزکار", "پس از نصب، برنامه را از منوی Start یا Launchpad باز کنید."],
  ] },
];

export default function OfflinePage() {
  return (
    <div className="internal-page bg-mm-bg" dir="rtl">
      <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-6 px-4 py-6 md:gap-8 md:px-10 md:py-10">
        {/* Hero — Stitch: text column + visual column */}
        <section className={CARD + " grid overflow-hidden lg:grid-cols-[1.3fr_1fr]"}>
          <div className="flex flex-col justify-center p-6 md:p-10">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-honey-tint px-3 py-1 text-xs font-bold text-[#8A6516]"><WifiOff className="h-3.5 w-3.5" aria-hidden />حالت آفلاین</span>
            <h1 className="mt-4 text-2xl font-black leading-[1.5] text-mm-deep md:text-[34px]">اتصال اینترنت برقرار نیست</h1>
            <p className="mt-3 text-[15px] leading-8 text-mm-muted">به اینترنت وصل شو و دوباره امتحان کن. سبد خرید و سفارش‌هایت محفوظ است.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {/* Plain link: a full navigation retries the network. */}
              <a href="/" className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-honey px-5 text-sm font-bold text-mm-deep hover:bg-honey-hover"><RefreshCw className="h-4 w-4" aria-hidden />تلاش دوباره</a>
            </div>
          </div>
          <div className="flex flex-col justify-center gap-4 bg-gradient-to-br from-[#EAF1F9] to-[#F7F9FB] p-6 md:p-10">
            <div className="rounded-xl bg-white p-5 ring-1 ring-[#E3E8EE]"><ConnectionStatus /></div>
            <p className="text-sm leading-7 text-mm-muted">اگر اینترنت وصل است ولی سایت باز نمی‌شود، چند لحظه بعد دوباره تلاش کنید.</p>
          </div>
        </section>

        {/* What works offline — Stitch «وضعیت ارتباط شبکه و پایگاه داده محلی», limited to what /sw.js really does */}
        <section aria-labelledby="offline-facts">
          <p className="text-xs font-bold text-mm-blue">حالت آفلاین</p>
          <h2 id="offline-facts" className="mt-1 text-xl font-black text-mm-text md:text-2xl">بدون اینترنت چه چیزی در دسترس است؟</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FACTS.map(([Icon, title, body]) => (
              <article key={title} className={CARD + " flex gap-3 p-4 lg:flex-col lg:p-5"}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2F6] text-mm-blue"><Icon className="h-5 w-5" aria-hidden /></span>
                <div><h3 className="text-base font-black text-mm-text lg:mt-1">{title}</h3>
                <p className="mt-1 text-sm leading-7 text-mm-muted">{body}</p></div>
              </article>
            ))}
          </div>
        </section>

        {/* Install guide — Stitch «راهنمای تصویری نصب»; all three platforms shown (no tabs) so it works without JS */}
        <section aria-labelledby="install-guide" className={CARD + " p-5 md:p-8"}>
          <div className="text-center">
            <p className="text-xs font-bold text-mm-blue">نصب وب‌اپلیکیشن</p>
            <h2 id="install-guide" className="mt-1 text-xl font-black text-mm-text md:text-2xl">راهنمای نصب شصت‌آنلاین روی دستگاه شما</h2>
            <p className="mx-auto mt-2 max-w-2xl text-sm leading-7 text-mm-muted">بدون نیاز به فروشگاه برنامه؛ با چند لمس، شصت‌آنلاین مثل یک برنامه روی صفحهٔ اصلی دستگاه قرار می‌گیرد. اگر مرورگر شما نصب را پشتیبانی کند، دکمهٔ «نصب اپ» هم در سایت نمایش داده می‌شود.</p>
          </div>
          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            {GUIDES.map((g) => (
              <article key={g.title} className="rounded-2xl bg-[#F3F6FA] p-4 md:p-5">
                <h3 className="flex items-center gap-2 text-base font-black text-mm-navy"><g.icon className="h-5 w-5 text-mm-blue" aria-hidden />{g.title}</h3>
                <ol className="mt-4 flex flex-col gap-3">
                  {g.steps.map(([Icon, title, body], i) => (
                    <li key={title} className="flex gap-3 rounded-xl bg-white p-4 ring-1 ring-[#E3E8EE]">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-mm-navy text-sm font-black text-white">{(i + 1).toLocaleString("fa-IR")}</span>
                      <div className="min-w-0 flex-1">
                        <p className="flex items-center gap-1.5 text-sm font-black text-mm-text">{title}<Icon className="h-4 w-4 text-mm-blue" aria-hidden /></p>
                        <p className="mt-1 text-sm leading-7 text-mm-muted">{body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </article>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}

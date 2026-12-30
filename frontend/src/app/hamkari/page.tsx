import type { Metadata } from "next";
import Link from "next/link";
import { Building2, ChevronLeft, Factory, MapPin } from "lucide-react";

// /hamkari — one page, three doors (docs/specs/B2B-CARD-REQUEST-BOOTH-2026-12-25-FA.md, 9-2). It only shows the way to the
// existing forms; no new buying or selling form, no organization price, no invented rate or number.
export const metadata: Metadata = {
  title: { absolute: "همکاری با ۶۰آنلاین: خریدار، نماینده، تأمین‌کننده" },
  description: "برای سازمان یا مراسم عمده می‌خرید، می‌خواهید نمایندهٔ شهرتان باشید یا تولیدکننده و فروشنده هستید؟ راه درست همکاری با ۶۰آنلاین را همین‌جا پیدا کنید.",
  alternates: { canonical: "/hamkari" },
};

type Way = { q: string; label: string; href: string };
const DOORS: { id: string; icon: typeof Building2; title: string; text: string; ways: Way[] }[] = [
  { id: "buyer", icon: Building2, title: "برای سازمان یا مراسم خرید می‌کنم",
    text: "قیمت سازمان فقط پس از ورود و برای همان سازمان دیده می‌شود.",
    ways: [
      { q: "سازمانم عضو است", label: "ورود به درگاه سازمانی", href: "/org" },
      { q: "سازمانم هنوز عضو نیست", label: "ثبت سازمان", href: "/business" },
      { q: "برای مراسم یا مجموعه می‌خرم", label: "سفارش عمده و مراسم", href: "/bulk" },
    ] },
  { id: "agent", icon: MapPin, title: "می‌خواهم در شهرم نماینده باشم",
    text: "فروشگاه تحویل‌دهندهٔ سفارش‌ها یا نمایندهٔ فروش سازمانی. شرایط در قرارداد مشخص می‌شود.",
    ways: [
      { q: "اول شرایط و شهرها را ببینم", label: "فرصت‌های نمایندگی", href: "/hamkari/forsat" },
      { q: "فروشگاه دارم و سفارش تحویل می‌دهم", label: "درخواست همکاری فروشگاه", href: "/careers#partner" },
      { q: "فروشنده‌ام و به سازمان‌ها می‌فروشم", label: "درخواست نمایندگی فروش", href: "/careers#jobs" },
    ] },
  { id: "supplier", icon: Factory, title: "تولیدکننده، واردکننده یا فروشگاه هستم",
    text: "کالای خود را چطور می‌فروشید؟",
    ways: [
      { q: "خودم در سایت می‌فروشم", label: "ساخت غرفه", href: "/sell" },
      { q: "به ۶۰آنلاین عمده می‌فروشم", label: "فرم همکاری تأمین‌کننده", href: "/careers#partner" },
    ] },
];
const STEPS: [string, string][] = [
  ["راه خود را انتخاب کنید", "یکی از سه گزینهٔ بالا را باز کنید و فرم همان بخش را پر کنید."],
  ["بررسی", "کارشناس ۶۰آنلاین درخواست را می‌بیند و در صورت نیاز تماس می‌گیرد."],
  ["شروع همکاری", "پس از توافق و قرارداد، دسترسی یا سفارش شما فعال می‌شود."],
];
const FAQ: [string, string][] = [
  ["غرفه‌دار با تأمین‌کننده چه فرقی دارد؟", "غرفه‌دار کالا را با نام خودش در سایت می‌فروشد. تأمین‌کننده کالا را عمده به ۶۰آنلاین می‌دهد و فروش و تحویل با ۶۰آنلاین است."],
  ["قیمت سازمانی را کجا می‌بینم؟", "پس از ورود به درگاه سازمانی، اگر سازمان شما عضو باشد و برای شما دسترسی خرید باز شده باشد. این قیمت‌ها عمومی نیستند."],
  ["پورسانت نماینده چقدر است؟", "عدد ثابتی اعلام نمی‌کنیم؛ پورسانت و محدودهٔ کار در قرارداد نوشته می‌شود."],
  ["با تأمین‌کننده مستقیم صحبت می‌کنم؟", "خیر. درخواست خرید به کارشناس ۶۰آنلاین می‌رسد و هماهنگی قیمت، تأمین و تحویل با ماست."],
];

export default function HamkariPage() {
  const jsonLd = { "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: FAQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };
  return (
    <div dir="rtl" className="bg-neutral-50">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <div className="mx-auto w-full max-w-[1200px] px-4 py-10 md:px-10 md:py-14">
        <h1 className="text-[26px] font-black leading-[1.6] text-neutral-900 md:text-[36px]">همکاری با ۶۰آنلاین</h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-8 text-neutral-600">می‌خرید، نمایندگی می‌خواهید یا کالا دارید؟ گزینهٔ خودتان را انتخاب کنید.</p>
        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {DOORS.map(({ id, icon: Icon, title, text, ways }) => (
            <section key={id} aria-labelledby={id} className="flex flex-col rounded-2xl border border-line bg-white p-5 md:p-6">
              <Icon className="h-8 w-8 text-mm-navy" aria-hidden />
              <h2 id={id} className="mt-3 text-lg font-black leading-8 text-neutral-900">{title}</h2>
              <p className="mt-1 text-sm leading-7 text-neutral-600">{text}</p>
              <ul className="mt-4 grid gap-2">
                {ways.map((w) => (
                  <li key={w.q}>
                    <Link href={w.href} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-line px-4 py-2 transition hover:border-mm-navy">
                      <span><span className="block text-xs text-neutral-500">{w.q}</span><b className="text-sm text-neutral-900">{w.label}</b></span>
                      <ChevronLeft className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden />
                    </Link>
                  </li>))}
              </ul>
            </section>))}
        </div>
        <section aria-labelledby="steps" className="mt-10">
          <h2 id="steps" className="text-lg font-black text-neutral-900">سه قدم تا شروع</h2>
          <ol className="mt-4 grid gap-4 md:grid-cols-3">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="rounded-2xl border border-line bg-white p-5"><b className="text-[15px] text-neutral-900">{["۱", "۲", "۳"][i]}. {t}</b><p className="mt-1 text-sm leading-7 text-neutral-600">{d}</p></li>))}
          </ol>
        </section>
        <section aria-labelledby="faq" className="mt-10">
          <h2 id="faq" className="text-lg font-black text-neutral-900">پرسش‌های متداول</h2>
          <div className="mt-4 divide-y divide-line rounded-2xl border border-line bg-white px-5">
            {FAQ.map(([q, a]) => (
              <details key={q} className="py-1"><summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-neutral-900">{q}</summary><p className="pb-4 text-sm leading-7 text-neutral-600">{a}</p></details>))}
          </div>
        </section>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Briefcase, Handshake, Megaphone, ShieldCheck } from "lucide-react";
import { CareersForm } from "@/components/careers/CareersForm";
import { JOB_CATEGORIES, PARTNER_CATEGORIES } from "@/lib/careers";

// /careers — «همکاری با ما / استخدام» (2026-12-04). Intro text is server-rendered; the form is a client island that posts
// to POST /api/v1/careers/applications (migration 0092). No invented openings, salaries, commission rates, counts or
// contact numbers: the page only says what the form does and that the team reviews each request.
export const metadata: Metadata = {
  title: { absolute: "همکاری با ما و استخدام | شصت‌آنلاین" },
  description: "فرصت‌های شغلی و همکاری تجاری با شصت‌آنلاین: بازاریاب پورسانتی، کارشناس فروش و پشتیبانی، و همکاری تأمین‌کنندگان، برندها، فروشگاه‌ها و شرکت‌های لجستیک.",
  alternates: { canonical: "/careers" },
};

const STEPS: [string, string][] = [
  ["ثبت درخواست", "فرم فرصت شغلی یا همکاری تجاری را در همین صفحه پر کنید."],
  ["بررسی", "همکاران ما درخواست را بررسی می‌کنند."],
  ["تماس", "در صورت تناسب، با شمارهٔ همراهی که ثبت کرده‌اید تماس می‌گیریم."],
];

export default function CareersPage() {
  return (
    <div dir="rtl" className="bg-neutral-50">
      <section className="border-b border-line bg-white">
        <div className="mx-auto grid w-full max-w-[1360px] gap-8 px-4 py-10 md:px-10 md:py-14 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-center">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-neutral-100 px-3 py-1 text-[13px] font-bold text-neutral-700"><Handshake className="h-4 w-4" aria-hidden />همکاری با ما</span>
            <h1 className="mt-4 text-[26px] font-black leading-[1.6] text-neutral-900 md:text-[38px]">همکاری با شصت‌آنلاین و فرصت‌های شغلی</h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-8 text-neutral-600 md:text-base">
              اگر می‌خواهید در تیم شصت‌آنلاین کار کنید، به‌عنوان بازاریاب پورسانتی بفروشید، یا به‌عنوان تأمین‌کننده، برند، فروشگاه یا شرکت لجستیک با ما همکاری کنید، درخواست خود را در این صفحه ثبت کنید.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href="#jobs" className="inline-flex min-h-12 items-center gap-2 rounded-lg bg-honey px-6 text-[15px] font-bold text-mm-deep transition hover:bg-honey-hover"><Briefcase className="h-5 w-5" aria-hidden />فرصت‌های شغلی</a>
              <a href="#partner" className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-line-strong bg-white px-6 text-[15px] font-bold text-neutral-800 transition hover:border-neutral-500"><Handshake className="h-5 w-5" aria-hidden />همکاری تجاری</a>
            </div>
          </div>
          <ol className="grid gap-3 rounded-xl border border-line bg-white p-5 md:p-6" aria-label="مراحل بررسی درخواست">
            {STEPS.map(([t, d], i) => (
              <li key={t} className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-neutral-100 text-sm font-black text-neutral-800">{["۱", "۲", "۳"][i]}</span>
                <span><b className="block text-[15px] font-black text-neutral-900">{t}</b><span className="text-sm leading-6 text-neutral-600">{d}</span></span>
              </li>))}
          </ol>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-[1360px] gap-4 px-4 py-8 md:grid-cols-2 md:px-10">
        <section id="jobs" aria-labelledby="jobs-title" className="scroll-mt-28 rounded-2xl border border-line bg-white p-5 md:p-6">
          <h2 id="jobs-title" className="flex items-center gap-2 text-lg font-black text-neutral-900"><Briefcase className="h-5 w-5" aria-hidden />فرصت‌های شغلی</h2>
          <div className="mt-3 flex items-start gap-3 rounded-xl bg-amber-50 p-4">
            <Megaphone className="mt-1 h-5 w-5 shrink-0 text-amber-700" aria-hidden />
            <p className="text-sm leading-7 text-neutral-700">
              <b className="text-neutral-900">بازاریاب پورسانتی:</b> معرفی و فروش کالاها و سبدهای آماده‌ی شصت‌آنلاین به مشتریان، فروشگاه‌ها و سازمان‌ها با درآمد پورسانتی بر پایهٔ فروش. شرایط و درصد پورسانت پس از گفت‌وگو و در قرارداد مشخص می‌شود.
            </p>
          </div>
          <p className="mt-3 text-sm leading-7 text-neutral-600">زمینه‌های دیگر: {JOB_CATEGORIES.filter(([c]) => c !== "marketer" && c !== "other").map(([, l]) => l).join("، ")}.</p>
        </section>
        <section id="partner" aria-labelledby="partner-title" className="scroll-mt-28 rounded-2xl border border-line bg-white p-5 md:p-6">
          <h2 id="partner-title" className="flex items-center gap-2 text-lg font-black text-neutral-900"><Handshake className="h-5 w-5" aria-hidden />همکاری تجاری</h2>
          <p className="mt-3 text-sm leading-7 text-neutral-600">
            {PARTNER_CATEGORIES.filter(([c]) => c !== "other").map(([, l]) => l).join("، ")} می‌توانند برای همکاری درخواست بدهند.
          </p>
          <p className="mt-2 text-sm leading-7 text-neutral-600">
            اگر می‌خواهید مستقیم غرفه بسازید و کالا بفروشید، از <Link href="/sell" className="font-bold text-neutral-900 underline underline-offset-4">ساخت غرفه در شصت‌آنلاین</Link> استفاده کنید؛ برای خرید سازمانی هم <Link href="/business" className="font-bold text-neutral-900 underline underline-offset-4">ثبت سازمان</Link> را ببینید.
          </p>
        </section>
      </div>

      <div className="mx-auto w-full max-w-[1360px] px-4 pb-12 md:px-10">
        <CareersForm />
        <p className="mt-4 flex items-center gap-1.5 text-xs leading-6 text-neutral-500"><ShieldCheck className="h-4 w-4" aria-hidden />
          اطلاعات تماس شما فقط برای بررسی و پیگیری همین درخواست استفاده می‌شود.</p>
      </div>
    </div>
  );
}

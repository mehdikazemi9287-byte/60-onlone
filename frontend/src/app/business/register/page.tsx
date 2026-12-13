import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BadgeCheck, ClipboardCheck, FileSignature, LogIn, MailOpen, Send, ShieldCheck, Store } from "lucide-react";
import { BusinessApplication } from "../BusinessApplication";
import { ApplicationStatus } from "../ApplicationStatus";
import { ORG_SUPPORT_PHONE_FA, ORG_SUPPORT_PHONE_TEL } from "@/components/guides/StepGuide";

// /business/register — Stitch 154 (desktop) / 155 (mobile) «ثبت‌نام و احراز هویت سازمان جدید», wave-1 warm palette.
// The form is the existing public application (POST /api/v1/b2b/applications) — moved here from /business unchanged
// in behaviour. The design's automatic national-id lookup, «متصل به سامانه‌ی مودیان», OTP verification of the
// representative inside the form, «فعال‌سازی در کمتر از ۵ دقیقه» and the support phone are NOT real yet, so the
// steps below describe the actual review: application → review and contract by 60Online → panel and invitations.
export const metadata: Metadata = {
  title: { absolute: "درخواست ثبت سازمان جدید | شصت‌آنلاین" },
  description: "ثبت سازمان، شرکت، اداره یا خیریه در شصت‌آنلاین: مشخصات حقوقی و رابط خرید را بفرستید؛ پس از بررسی و قرارداد، شصت‌آنلاین سازمان را ثبت و مدیر آن را دعوت می‌کند.",
  alternates: { canonical: "/business/register" },
};

const STEPS: [typeof Send, string, string][] = [
  [Send, "ثبت مشخصات حقوقی و رابط", "همین فرم؛ بدون نیاز به ورود"],
  [ClipboardCheck, "بررسی کارشناس و قرارداد", "تماس با رابط و دریافت مدارک"],
  [FileSignature, "ثبت سازمان و دعوت اعضا", "ثبت توسط شصت‌آنلاین؛ دعوت مدیر، کارپرداز و مالی با موبایل"],
];

export default function BusinessRegisterPage() {
  return (
    <div dir="rtl" className="bg-warm-cream">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
        <nav aria-label="مسیر" className="flex flex-wrap items-center gap-2 text-xs font-bold text-mm-muted">
          <Link href="/business" className="inline-flex items-center gap-1 hover:text-mm-navy"><LogIn className="h-4 w-4" aria-hidden />ورود سازمان‌ها</Link>
          <span aria-hidden>/</span><span className="text-mm-navy">ثبت‌نام سازمان جدید</span>
          <Link href="/" className="ms-auto inline-flex items-center gap-1 hover:text-mm-navy"><Store className="h-4 w-4" aria-hidden />فروشگاه</Link>
        </nav>

        <ol className="grid grid-cols-3 gap-2 rounded-2xl border border-warm-beige bg-white p-3 md:gap-4 md:p-4" aria-label="مراحل ثبت و فعال‌سازی">
          {STEPS.map(([Icon, t, d], i) => (
            <li key={t} className={`flex flex-col items-center gap-2 rounded-xl p-2 text-center md:flex-row md:p-3 md:text-right ${i === 0 ? "bg-warm-peach" : ""}`}>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-black ${i === 0 ? "bg-cta text-white" : "bg-warm-sand text-mm-muted"}`}>
                <Icon className="h-5 w-5" aria-hidden /><span className="sr-only">{["۱", "۲", "۳"][i]}</span>
              </span>
              <span>
                <b className={`block text-xs md:text-sm ${i === 0 ? "text-mm-navy" : "text-mm-muted"}`}>{["۱", "۲", "۳"][i]}. {t}</b>
                <span className="hidden text-xs text-mm-muted md:block">{d}</span>
              </span>
            </li>
          ))}
        </ol>

        <header className="flex flex-col gap-3 rounded-2xl border border-warm-beige bg-white p-5 md:flex-row md:items-center md:gap-5 md:p-7">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-warm-sand">
            <Image src="/brand/60online-app-icon.png" alt="" width={512} height={512} className="h-10 w-10" />
          </span>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warm-sage px-3 py-1 text-xs font-bold text-petrol"><ShieldCheck className="h-4 w-4" aria-hidden />بررسی و قرارداد توسط شصت‌آنلاین</span>
            <h1 className="mt-2 text-xl font-black leading-[1.6] text-mm-navy md:text-[28px]">درخواست ثبت سازمان جدید</h1>
            <p className="mt-1 text-sm leading-7 text-mm-muted">مشخصات حقوقی مجموعه و رابط خرید را وارد کنید. این فرم حساب، قیمت یا تعهدی نمی‌سازد؛ پس از بررسی با رابط شما تماس می‌گیریم. پشتیبانی سفارش عمده و سازمانی: <a href={ORG_SUPPORT_PHONE_TEL} dir="ltr" className="font-bold text-mm-navy underline underline-offset-2">{ORG_SUPPORT_PHONE_FA}</a></p>
          </div>
        </header>

        <h2 className="sr-only">فرم ثبت سازمان و درخواست استعلام</h2>
        <BusinessApplication aside={<>
          <div className="rounded-xl border border-warm-beige bg-white p-5 md:p-6">
            <h2 className="text-base font-black text-mm-navy">مراحل بررسی و ثبت سازمان</h2>
            <ol className="mt-4 space-y-4 text-sm">
              {[
                ["ثبت درخواست", "مشخصات ثبتی، رابط و اقلام مورد نیاز را ثبت می‌کنید."],
                ["بررسی مدارک و قرارداد", "کارشناس شصت‌آنلاین مدارک را از رابط می‌گیرد (فهرست نهایی مدارک: [تعیین مالک])؛ بارگذاری آنلاین مدارک فعال نیست."],
                ["ثبت سازمان و فعال‌سازی پنل", "پس از قرارداد، مدیر شصت‌آنلاین سازمان را یکی‌یکی در پنل مدیریت ثبت می‌کند و اعضا با شماره‌ی موبایل دعوت می‌شوند (اعتبار دعوت ۱۴ روز)."],
              ].map(([t, d], i) => (
                <li key={t} className="flex items-start gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-warm-sand text-xs font-black text-petrol">{["۱", "۲", "۳"][i]}</span>
                  <span><b className="block text-mm-text">{t}</b><span className="text-xs leading-6 text-mm-muted">{d}</span></span>
                </li>
              ))}
            </ol>
          </div>
          <div id="status" className="scroll-mt-40 rounded-xl border border-warm-beige bg-white p-5 md:p-6">
            <h2 className="flex items-center gap-2 text-base font-black text-mm-navy"><BadgeCheck className="h-5 w-5 text-petrol" aria-hidden />پیگیری وضعیت درخواست</h2>
            <ApplicationStatus />
          </div>
          <div className="rounded-xl bg-mm-deep p-5 text-white md:p-6">
            <h2 className="text-base font-black">قبلاً ثبت‌نام کرده‌اید؟</h2>
            <p className="mt-2 text-sm leading-7 text-white/80">با همان شماره‌ای که به آن دعوت شده‌اید وارد شوید؛ دعوت‌نامه را در حساب خود بپذیرید.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link href="/business" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cta px-5 text-sm font-bold text-white hover:bg-cta-hover"><LogIn className="h-4 w-4" aria-hidden />ورود به پنل</Link>
              <Link href="/account/invitations" className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-bold text-white underline-offset-2 hover:underline"><MailOpen className="h-4 w-4" aria-hidden />دعوت‌نامه‌ها</Link>
            </div>
          </div>
        </>} />
      </div>
    </div>
  );
}

"use client";

// Stitch _8 «ورود به درگاه سازمانی» — shown on /org only to signed-out visitors (procurement agents).
// UI only: sign-in uses the existing OtpForm/PasswordForm (same auth-context calls as /login); once the
// user is signed in, OrgGate renders the regular PanelShell (membership/role checks unchanged).
// Benefits list only capabilities that exist in the panel navigation (PanelShell.navigation).
// Not shown from the design (no real source): tax-authority claim, support phone number, org-ID login field.

import Link from "next/link";
import { useState } from "react";
import {
  ChevronLeft, ClipboardList, CreditCard, FileSpreadsheet, HeartHandshake, KeyRound, MessageSquareText, Receipt, ShieldCheck,
} from "lucide-react";
import { OtpForm, PasswordForm } from "@/components/stitch/auth/LoginForms";

const BENEFITS = [
  { icon: FileSpreadsheet, title: "سفارش عمده با فایل اکسل", text: "ثبت سفارش‌های پرتعداد یک‌جا با بارگذاری فایل، همراه با سفارش سازمانی هوشمند." },
  { icon: ClipboardList, title: "درخواست خرید و استعلام", text: "ثبت درخواست اقلام، مقصدها و موعد؛ پیگیری پرونده‌ی خرید و تأیید پیشنهاد." },
  { icon: HeartHandshake, title: "سبد و مزایای پرسنل", text: "تعریف مزایای کارکنان و طرح‌های رفاهی برای پرسنل سازمان." },
  { icon: CreditCard, title: "اعتبار سازمانی و صورت‌حساب", text: "خرید با اعتبار سازمان، صورت‌حساب هفتگی و ماهانه و مدیریت تعهدات مالی." },
  { icon: Receipt, title: "فاکتور سفارش‌ها", text: "دریافت فاکتور و پیگیری یا لغو سفارش‌های سازمانی از یک پنل." },
  { icon: ShieldCheck, title: "نقش‌ها و قواعد تأیید", text: "دسترسی جدا برای مدیر سازمان، مالی و کارپرداز؛ سیاست خرید و فروشندگان ترجیحی." },
] as const;

export default function OrgPortalLanding() {
  const [method, setMethod] = useState<"otp" | "password">("otp");
  // After a successful sign-in the auth context updates and OrgGate switches to the panel by itself.
  const done = () => {};
  const tab = (active: boolean) =>
    `inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[6px] py-1 text-xs font-medium leading-4 transition-colors duration-150 ${
      active ? "bg-[#0A2735] text-white" : "text-[#304A59] hover:text-[#0A2735]"
    }`;

  return (
    <div dir="rtl" className="bg-[#F6F4EF] font-[Vazirmatn,sans-serif] text-[#0A2735]">
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6 px-4 py-6 md:px-6 md:py-8">
        <nav aria-label="مسیر صفحه" className="flex items-center gap-2 text-xs leading-5 text-[#304A59]">
          <Link href="/" className="hover:text-[#0A2735]">صفحه اصلی</Link>
          <ChevronLeft className="h-4 w-4" aria-hidden />
          <span className="font-medium text-[#0A2735]">ورود به درگاه سازمانی</span>
        </nav>

        <section aria-label="درگاه سازمانی" className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-2 lg:gap-8">
          <div className="flex flex-col gap-4 rounded-[18px] border border-[#E4E2DD] bg-white p-5 md:p-8">
            <span className="w-fit rounded-full bg-[#F2C14E] px-4 py-1 text-xs font-medium leading-4 text-[#0A2735]">پنل اختصاصی شرکت‌ها و سازمان‌ها</span>
            <h1 className="text-2xl font-bold leading-[34px] text-[#0A2735]">ورود به درگاه سازمانی ۶۰آنلاین</h1>
            <p className="text-xs leading-5 text-[#304A59]">
              این درگاه برای مدیر، کارپرداز و مالی سازمان است. قیمت سازمانی فقط پس از ورود با حساب عضو سازمان نمایش داده می‌شود.
            </p>

            <div role="tablist" aria-label="روش ورود" className="grid grid-cols-2 gap-1 rounded-[10px] border border-[#E4E2DD] bg-[#F6F4EF] p-1">
              <button type="button" role="tab" aria-selected={method === "otp"} className={tab(method === "otp")} onClick={() => setMethod("otp")}>
                <MessageSquareText className="h-4 w-4" aria-hidden />کد پیامکی
              </button>
              <button type="button" role="tab" aria-selected={method === "password"} className={tab(method === "password")} onClick={() => setMethod("password")}>
                <KeyRound className="h-4 w-4" aria-hidden />رمز عبور
              </button>
            </div>

            <div role="tabpanel">{method === "otp" ? <OtpForm onDone={done} /> : <PasswordForm onDone={done} />}</div>

            <div className="mt-auto flex flex-col gap-2 border-t border-[#E4E2DD] pt-4 text-xs leading-6 text-[#304A59]">
              <p>
                سازمان شما هنوز حساب ندارد؟{" "}
                <Link href="/business/register" className="font-bold text-[#FF6D41] hover:underline">ثبت‌نام سازمان جدید</Link>
                {" · "}
                <Link href="/business#status" className="font-bold text-[#004E72] hover:underline">پیگیری درخواست ثبت</Link>
                {" · "}
                <Link href="/business" className="font-bold text-[#004E72] hover:underline">دربارهٔ خرید سازمانی</Link>
              </p>
              <p>
                پرسنل سازمان‌ها برای خرید شخصی به این درگاه نیاز ندارند؛{" "}
                <Link href="/" className="font-bold text-[#004E72] hover:underline">بازگشت به فروشگاه</Link>
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-6 rounded-[18px] bg-[#0A2735] p-5 text-white md:p-8">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-medium leading-4 text-[#F2C14E]">امکانات حساب سازمانی</span>
              <h2 className="text-2xl font-bold leading-[34px]">چرا خرید سازمانی از ۶۰آنلاین؟</h2>
              <p className="mt-1 text-sm">پشتیبانی خرید سازمانی: <a href="tel:+989120519135" className="font-bold underline" dir="ltr">۰۹۱۲۰۵۱۹۱۳۵</a></p>
            </div>
            <ul className="flex flex-col gap-4">
              {BENEFITS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex items-start gap-4 rounded-[14px] border border-white/10 bg-[#004E72] p-4">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#0A2735] text-[#F2C14E]"><Icon className="h-5 w-5" aria-hidden /></span>
                  <div className="flex flex-col gap-1">
                    <h3 className="text-[15px] font-semibold leading-6">{title}</h3>
                    <p className="text-xs leading-5 text-white/85">{text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-auto border-t border-white/15 pt-4 text-xs leading-6 text-white/80">
              حساب سازمانی پس از بررسی درخواست و عقد قرارداد فعال می‌شود.{" "}
              <Link href="/business/guide" className="font-bold text-[#F2C14E] hover:underline">راهنمای خرید سازمانی</Link>
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

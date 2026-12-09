"use client";

// Stitch 152/153 «ورود به پنل سازمان‌ها» — the login card of /business.
// Same login as /login (OTP first, fixed password as the other tab; components/stitch/auth/LoginForms).
// There is no separate organization credential: the org panel opens for the member's own account, and only for
// the purchasing roles the server grants (GET /me/shopping-access; D-2026-11-29-2, D-2026-11-30-1).
// The design's «شناسه‌ی ملی سازمان» field is not shown: the backend login does not take it.
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Building2, Gift, LogIn, MailOpen } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { useModeAccess } from "@/lib/shopping-mode";
import { OtpForm, PasswordForm } from "@/components/stitch/auth/LoginForms";

const tab = (on: boolean) =>
  `min-h-11 flex-1 rounded-lg px-4 text-sm font-bold transition ${on ? "bg-white text-mm-navy shadow-sm ring-1 ring-warm-beige" : "text-mm-muted hover:text-mm-navy"}`;

export function OrgLoginCard() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const access = useModeAccess();
  const [method, setMethod] = useState<"otp" | "password">("otp");

  if (loading) return <p role="status" className="py-10 text-center text-sm text-mm-muted">در حال بررسی ورود…</p>;

  if (user) {
    return (
      <div className="flex flex-col gap-4" aria-live="polite">
        <p className="rounded-xl bg-warm-sage p-4 text-sm leading-7 text-mm-navy">
          با حساب <b>{user.full_name}</b> وارد شده‌اید.
        </p>
        {access.loading ? (
          <p role="status" className="text-sm text-mm-muted">در حال بررسی دسترسی سازمانی…</p>
        ) : access.org ? (
          <Link href="/org" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-cta px-6 text-[15px] font-bold text-white transition hover:bg-cta-hover">
            <Building2 className="h-5 w-5" aria-hidden />رفتن به پنل سازمان{access.orgName ? ` ${access.orgName}` : ""}<ArrowLeft className="h-4 w-4" aria-hidden />
          </Link>
        ) : access.staff ? (
          <>
            <p className="text-sm leading-7 text-mm-muted">حساب شما عضو پرسنل{access.orgName ? ` ${access.orgName}` : " یک سازمان"} است؛ پنل سازمانی فقط برای مدیر، کارپرداز و مالی سازمان است.</p>
            <Link href="/benefits" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-cta px-6 text-[15px] font-bold text-white transition hover:bg-cta-hover">
              <Gift className="h-5 w-5" aria-hidden />مزایای پرسنل
            </Link>
          </>
        ) : (
          <>
            <p className="text-sm leading-7 text-mm-muted">این حساب هنوز به هیچ سازمانی دسترسی ندارد. اگر دعوت‌نامه گرفته‌اید آن را بپذیرید؛ وگرنه سازمانتان را ثبت کنید.</p>
            <div className="flex flex-wrap gap-2">
              <Link href="/account/invitations" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-cta px-5 text-sm font-bold text-white transition hover:bg-cta-hover">
                <MailOpen className="h-4 w-4" aria-hidden />دعوت‌نامه‌های من
              </Link>
              <Link href="/business/register" className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-cta/40 bg-white px-5 text-sm font-bold text-cta transition hover:bg-warm-peach">
                ثبت‌نام سازمان جدید
              </Link>
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label="روش ورود" className="flex gap-1 rounded-xl bg-warm-sand p-1">
        <button type="button" role="tab" aria-selected={method === "otp"} className={tab(method === "otp")} onClick={() => setMethod("otp")}>ورود با کد یکبارمصرف</button>
        <button type="button" role="tab" aria-selected={method === "password"} className={tab(method === "password")} onClick={() => setMethod("password")}>ورود با رمز عبور</button>
      </div>
      {method === "otp" ? <OtpForm onDone={() => router.push("/org")} /> : <PasswordForm onDone={() => router.push("/org")} />}
      <p className="flex items-start gap-2 text-xs leading-6 text-mm-muted">
        <LogIn className="mt-1 h-4 w-4 shrink-0 text-petrol" aria-hidden />
        با همان شماره‌ای وارد شوید که مدیر سازمان شما را با آن دعوت کرده است. پس از ورود، مدیر، کارپرداز و مالی به پنل سازمان می‌روند.
      </p>
    </div>
  );
}

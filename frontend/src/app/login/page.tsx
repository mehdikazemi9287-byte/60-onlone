"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, MessageSquareText } from "lucide-react";
import { AuthDivider, AuthShell, authSecondaryBtn } from "@/components/stitch/auth/AuthShell";
import { OtpForm, PasswordForm } from "@/components/stitch/auth/LoginForms";

// Stitch 73 (desktop) / 76 (mobile): one-time SMS code is the primary path; the fixed password
// stays available as "another method" (and via ?method=password). Passkey from the design is not
// shown because the backend has no WebAuthn endpoint.

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageInner />
    </Suspense>
  );
}

function LoginPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [method, setMethod] = useState<"otp" | "password">(
    searchParams.get("method") === "password" ? "password" : "otp",
  );

  const go = () => {
    const requested = searchParams.get("next") || "/";
    const destination =
      requested.startsWith("/") && !requested.startsWith("//") && !/[\\\u0000-\u001f]/.test(requested) ? requested : "/";
    router.push(destination);
  };

  return (
    <AuthShell
      title="ورود یا ثبت‌نام در شصت‌آنلاین"
      subtitle="خرید شخصی روزمره بدون نیاز به تأییدیه یا کد دعوت"
      showSwitch={false}
      footer={
        <>
          <p>
            ورود شما به‌معنای پذیرش{" "}
            <Link href="/help/terms" className="font-bold text-mm-blue underline underline-offset-2">شرایط و قوانین</Link>
            {" "}و{" "}
            <Link href="/help/privacy" className="font-bold text-mm-blue underline underline-offset-2">حریم خصوصی</Link>
            {" "}است.
          </p>
          <p>
            حساب با ایمیل می‌خواهید؟{" "}
            <Link href="/register" className="font-bold text-mm-blue hover:underline">ثبت‌نام با ایمیل</Link>
          </p>
        </>
      }
    >
      {method === "otp" ? <OtpForm onDone={go} /> : <PasswordForm onDone={go} />}

      <AuthDivider label="یا استفاده از روش‌های دیگر" />
      {method === "otp" ? (
        <button type="button" className={authSecondaryBtn} onClick={() => setMethod("password")}>
          <KeyRound className="h-5 w-5 text-mm-muted" strokeWidth={1.8} />
          ورود با رمز عبور ثابت
        </button>
      ) : (
        <button type="button" className={authSecondaryBtn} onClick={() => setMethod("otp")}>
          <MessageSquareText className="h-5 w-5 text-mm-blue" strokeWidth={1.8} />
          ورود با کد پیامکی
        </button>
      )}
    </AuthShell>
  );
}

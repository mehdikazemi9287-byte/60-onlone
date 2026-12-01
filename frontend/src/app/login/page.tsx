"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, MessageSquareText, Pencil, Smartphone, Timer } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ApiError, auth } from "@/lib/api";
import {
  AuthAlert,
  AuthDivider,
  AuthShell,
  authInput,
  authLabel,
  authPrimaryBtn,
  authSecondaryBtn,
} from "@/components/stitch/auth/AuthShell";
import { OtpCodeInput, toLatinDigits } from "@/components/stitch/auth/OtpCodeInput";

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
      orgNote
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

function PasswordForm({ onDone }: { onDone: () => void }) {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(email, password);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "ورود ناموفق بود");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && <AuthAlert>{error}</AuthAlert>}
      <div className="space-y-1.5">
        <label className={authLabel} htmlFor="login-email">ایمیل</label>
        <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
          placeholder="name@example.com" required autoComplete="email" className={authInput} dir="ltr" />
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className={authLabel} htmlFor="login-password">رمز عبور</label>
          <Link href="/forgot-password" className="text-xs font-bold text-mm-blue hover:underline">فراموشی رمز؟</Link>
        </div>
        <div className="relative">
          <input id="login-password" type={showPass ? "text" : "password"} value={password}
            onChange={(e) => setPassword(e.target.value)} placeholder="رمز عبور" required
            autoComplete="current-password" className={`${authInput} pl-11`} dir="ltr" />
          <button type="button" onClick={() => setShowPass(!showPass)}
            aria-label={showPass ? "پنهان کردن رمز" : "نمایش رمز"}
            className="absolute inset-y-0 left-3 flex items-center text-mm-muted hover:text-mm-text">
            {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>
      <button type="submit" disabled={loading} className={authPrimaryBtn}>
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        ورود به شصت‌آنلاین
        {!loading && <ArrowLeft className="h-4 w-4" />}
      </button>
    </form>
  );
}

const FA = (n: number) => n.toLocaleString("fa-IR");
const faClock = (s: number) =>
  `${FA(Math.floor(s / 60)).padStart(2, "۰")}:${FA(s % 60).padStart(2, "۰")}`;

function OtpForm({ onDone }: { onDone: () => void }) {
  const { loginWithOtp } = useAuth();
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [needName, setNeedName] = useState(false);
  const [terms, setTerms] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const send = async () => {
    setError(null);
    setBusy(true);
    try {
      const r = await auth.otpRequest(phone);
      setStep("code");
      setWait(r.resend_in_seconds);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "ارسال کد ناموفق بود");
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === "phone") return send();
    setError(null);
    setBusy(true);
    try {
      await loginWithOtp(phone, code, needName ? name : undefined, needName ? terms : undefined);
      onDone();
    } catch (err) {
      if (err instanceof ApiError && (err.code === "full_name_required" || err.code === "terms_required")) {
        setNeedName(true);
        setError("این شماره هنوز حساب ندارد؛ نامت را بنویس تا حساب ساخته شود.");
      } else setError(err instanceof ApiError ? err.message : "ورود ناموفق بود");
    } finally {
      setBusy(false);
    }
  };

  const editPhone = () => { setStep("phone"); setCode(""); setNeedName(false); };

  return (
    <form onSubmit={verify} className="space-y-4">
      {error && <AuthAlert>{error}</AuthAlert>}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className={authLabel} htmlFor="otp-phone">شماره موبایل</label>
          <span className="text-xs text-mm-muted">ارسال کد یکبارمصرف</span>
        </div>
        <div className="relative">
          <Smartphone className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-mm-muted" strokeWidth={1.8} />
          <input id="otp-phone" type="tel" inputMode="numeric" autoComplete="tel" value={phone} disabled={step === "code"}
            onChange={(e) => setPhone(toLatinDigits(e.target.value))} placeholder="09xxxxxxxxx" required
            className={`${authInput} pr-11 text-left text-lg font-bold tracking-wider`} dir="ltr" />
        </div>
      </div>

      {step === "code" && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className={authLabel} htmlFor="otp-code">کد تأیید ۶ رقمی</label>
            {wait > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-honey-tint px-2 py-0.5 text-xs font-black text-mm-navy" aria-live="polite">
                <Timer className="h-3.5 w-3.5 text-honey-hover" />
                {faClock(wait)}
              </span>
            )}
          </div>
          <OtpCodeInput id="otp-code" value={code} onChange={setCode} disabled={busy} />
          <p id="otp-code-hint" className="sr-only">کد ۶ رقمی پیامک‌شده به {phone} را وارد کنید.</p>
          <div className="flex items-center justify-between pt-0.5">
            <button type="button" className="inline-flex items-center gap-1 text-xs font-bold text-mm-blue hover:underline" onClick={editPhone}>
              <Pencil className="h-3.5 w-3.5" />
              ویرایش شماره موبایل
            </button>
            <button type="button" disabled={wait > 0 || busy} onClick={send} className="text-xs font-medium text-mm-muted hover:text-mm-text disabled:cursor-not-allowed disabled:opacity-60">
              {wait > 0 ? `ارسال دوباره تا ${FA(wait)} ثانیهٔ دیگر` : "ارسال دوبارهٔ کد"}
            </button>
          </div>
          {needName && (
            <div className="space-y-1.5 pt-2">
              <label className={authLabel} htmlFor="otp-name">نام و نام خانوادگی</label>
              <input id="otp-name" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120}
                autoComplete="name" className={authInput} />
              <label className="mt-2 flex items-start gap-2.5 text-xs leading-6 text-mm-muted">
                <input type="checkbox" required className="mt-1 h-4 w-4 accent-mm-blue" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
                <span>
                  <a href="/help/terms" target="_blank" className="font-bold text-mm-blue underline">شرایط استفاده</a> و{" "}
                  <a href="/help/privacy" target="_blank" className="font-bold text-mm-blue underline">حریم خصوصی</a> را می‌پذیرم.
                </span>
              </label>
            </div>
          )}
        </div>
      )}

      <button type="submit" disabled={busy} className={authPrimaryBtn}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {step === "phone" ? "دریافت کد تأیید" : needName ? "ساخت حساب و ورود" : "ورود به شصت‌آنلاین"}
        {!busy && <ArrowLeft className="h-4 w-4" />}
      </button>
    </form>
  );
}

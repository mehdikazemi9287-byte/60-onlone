"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api";
import { ArrowLeft, Loader2 } from "lucide-react";
import { AuthAlert, AuthShell, authInput, authLabel, authPrimaryBtn } from "@/components/stitch/auth/AuthShell";
import { toLatinDigits } from "@/components/stitch/auth/OtpCodeInput";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    phone: "",
    email: "",
    password: "",
    confirm_password: "",
  });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.password !== form.confirm_password) {
      setError("رمز عبور و تکرار آن یکسان نیستند");
      return;
    }
    if (!form.email.trim()) {
      setError("ایمیل الزامی است");
      return;
    }
    setLoading(true);
    try {
      await register(form.email.trim(), form.password, form.full_name.trim(), form.phone.trim() || undefined);
      router.push("/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "ثبت‌نام ناموفق بود");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="ثبت‌نام در شصت‌آنلاین"
      subtitle="ساخت حساب رایگان — بدون کارمزد اشتراک"
      orgNote
      footer={
        <>
          <p>
            حساب دارید؟{" "}
            <Link href="/login" className="font-bold text-mm-blue hover:underline">ورود</Link>
          </p>
          <p>
            سریع‌تر با موبایل:{" "}
            <Link href="/login" className="font-bold text-mm-blue hover:underline">ورود یا ثبت‌نام با کد پیامکی</Link>
          </p>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AuthAlert>{error}</AuthAlert>}
        <div className="space-y-1.5">
          <label className={authLabel} htmlFor="reg-name">نام کامل <span className="text-danger-500">*</span></label>
          <input id="reg-name" type="text" value={form.full_name} onChange={set("full_name")} placeholder="نام و نام خانوادگی" required autoComplete="name" className={authInput} />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className={authLabel} htmlFor="reg-phone">شماره موبایل <span className="text-danger-500">*</span></label>
            <input id="reg-phone" type="tel" inputMode="numeric" autoComplete="tel" value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: toLatinDigits(e.target.value) }))}
              placeholder="09xxxxxxxxx" required className={authInput} dir="ltr" />
          </div>
          <div className="space-y-1.5">
            <label className={authLabel} htmlFor="reg-email">ایمیل <span className="text-danger-500">*</span></label>
            <input id="reg-email" type="email" value={form.email} onChange={set("email")} placeholder="name@example.com" required autoComplete="email" className={authInput} dir="ltr" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className={authLabel} htmlFor="reg-pass">رمز عبور <span className="text-danger-500">*</span></label>
            <input id="reg-pass" type="password" value={form.password} onChange={set("password")} placeholder="حداقل ۸ کاراکتر" required minLength={8} autoComplete="new-password" className={authInput} dir="ltr" />
          </div>
          <div className="space-y-1.5">
            <label className={authLabel} htmlFor="reg-pass2">تکرار رمز <span className="text-danger-500">*</span></label>
            <input id="reg-pass2" type="password" value={form.confirm_password} onChange={set("confirm_password")} placeholder="تکرار رمز" required autoComplete="new-password" className={authInput} dir="ltr" />
          </div>
        </div>

        <p className="text-xs leading-6 text-mm-muted">
          با ثبت‌نام،{" "}
          <Link href="/help/terms" className="font-bold text-mm-blue hover:underline">شرایط استفاده</Link>
          {" "}و{" "}
          <Link href="/help/privacy" className="font-bold text-mm-blue hover:underline">حریم خصوصی</Link>
          {" "}را می‌پذیرید.
        </p>

        <button type="submit" disabled={loading} className={authPrimaryBtn}>
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          ثبت‌نام
          {!loading && <ArrowLeft className="h-4 w-4" />}
        </button>
      </form>
    </AuthShell>
  );
}

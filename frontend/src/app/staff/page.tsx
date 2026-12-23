"use client";
// Entrance for internal staff only: mobile (or e-mail) and password, then straight to the person's own desk.
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { AuthAlert, AuthShell, authInput, authLabel, authPrimaryBtn } from "@/components/stitch/auth/AuthShell";

function Entrance() {
  const router = useRouter(), q = useSearchParams(), { login, user, loading, adminAccess } = useAuth();
  const [who, setWho] = useState(""), [password, setPassword] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const asked = q.get("next") ?? "", next = /^\/admin(\/[a-z0-9/-]*)?$/i.test(asked) ? asked : "/admin";
  useEffect(() => { if (!loading && user && (user.role === "admin" || adminAccess?.is_staff)) router.replace(next); }, [loading, user, adminAccess, next, router]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try { await login(who, password); router.push(next); } catch (x) { setError(x instanceof ApiError ? (x.code === "invalid_credentials" ? "شماره یا رمز درست نیست." : x.message) : "ورود ناموفق بود"); setBusy(false); }
  };
  return <AuthShell title="ورود همکاران شصت‌آنلاین" subtitle="هر همکار مستقیم سر میز خودش می‌رود." showSwitch={false} footer={<span>رمز را فراموش کرده‌اید؟ از مدیر «لینک رمز تازه» بگیرید.</span>}>
    <form onSubmit={submit} className="space-y-4">
      {q.get("changed") && <AuthAlert tone="info">رمز شما عوض شد؛ با رمز تازه وارد شوید.</AuthAlert>}{error && <AuthAlert>{error}</AuthAlert>}
      <div className="space-y-1.5"><label className={authLabel} htmlFor="staff-who">شمارهٔ همراه یا ایمیل</label><input id="staff-who" required dir="ltr" autoComplete="username" className={authInput} value={who} onChange={(e) => setWho(e.target.value)} /></div>
      <div className="space-y-1.5"><label className={authLabel} htmlFor="staff-pass">رمز عبور</label><input id="staff-pass" required type="password" dir="ltr" autoComplete="current-password" className={authInput} value={password} onChange={(e) => setPassword(e.target.value)} /></div>
      <button type="submit" disabled={busy} className={authPrimaryBtn}>{busy ? "در حال ورود…" : "ورود به میز کار"}</button>
    </form></AuthShell>;
}
export default function Page() { return <Suspense fallback={null}><Entrance /></Suspense>; }

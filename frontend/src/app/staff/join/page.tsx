"use client";
// One-time link from the manager: the token sits after «#», so it is never sent to the server in an address or a log.
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { AuthAlert, AuthShell, authInput, authLabel, authPrimaryBtn } from "@/components/stitch/auth/AuthShell";

type Info = { full_name: string; phone_hint: string; is_reset: boolean; roles: string[] };
export default function Page() {
  const router = useRouter(), { login } = useAuth();
  const [token, setToken] = useState(""), [info, setInfo] = useState<Info | null>(null), [error, setError] = useState(""), [a, setA] = useState(""), [b, setB] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = window.location.hash.slice(1); setToken(t);
    apiRequest<Info>("/auth/staff-invite", { method: "POST", body: JSON.stringify({ token: t }) }).then(setInfo).catch((e: Error) => setError(e.message));
  }, []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (a !== b) { setError("رمز و تکرارش یکی نیست."); return; }
    setBusy(true); setError("");
    try { const r = await apiRequest<{ phone: string }>("/auth/staff-invite/accept", { method: "POST", body: JSON.stringify({ token, password: a }) }); await login(r.phone, a); router.replace("/admin"); }
    catch (x) { setError((x as Error).message); setBusy(false); }
  };
  return <AuthShell title={info ? `سلام ${info.full_name}` : "ساخت حساب همکار"} subtitle={info ? (info.is_reset ? "رمز تازهٔ خودتان را بسازید." : `نقش شما: ${info.roles.join("، ")}`) : undefined} showSwitch={false}>
    {error && <AuthAlert>{error}</AuthAlert>}
    {info ? <form onSubmit={submit} className="mt-4 space-y-4">
      <p className="text-center text-sm text-mm-muted">نام ورود شما شمارهٔ همراهتان است <span dir="ltr">({info.phone_hint})</span></p>
      <div className="space-y-1.5"><label className={authLabel} htmlFor="p1">رمز خودتان</label><input id="p1" required minLength={8} type="password" dir="ltr" autoComplete="new-password" className={authInput} value={a} onChange={(e) => setA(e.target.value)} /></div>
      <div className="space-y-1.5"><label className={authLabel} htmlFor="p2">تکرار رمز</label><input id="p2" required minLength={8} type="password" dir="ltr" autoComplete="new-password" className={authInput} value={b} onChange={(e) => setB(e.target.value)} /></div>
      <p className="text-xs text-mm-muted">حداقل ۸ نویسه و نه فقط عدد. این رمز را به کسی ندهید؛ مدیر هم آن را نمی‌بیند.</p>
      <button type="submit" disabled={busy} className={authPrimaryBtn}>{busy ? "در حال ساخت…" : "ساخت رمز و ورود"}</button></form> : !error && <p className="text-center text-sm text-mm-muted">در حال بررسی لینک…</p>}
  </AuthShell>;
}

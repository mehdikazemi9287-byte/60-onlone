"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { Alert, OpsButton, OpsHero } from "@/components/stitch/ops/OpsUi";

export default function ChangePassword() {
  const { token, logout } = useAuth(), router = useRouter();
  const [cur, setCur] = useState(""), [next, setNext] = useState(""), [again, setAgain] = useState(""), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== again) { setError("رمز تازه و تکرارش یکی نیست."); return; }
    setBusy(true); setError("");
    try { await apiRequest("/auth/password", { token: token!, method: "POST", body: JSON.stringify({ current_password: cur, new_password: next }) }); logout(); router.push("/staff?changed=1"); }
    catch (x) { setError((x as Error).message); setBusy(false); }
  };
  const field = "mt-1 h-11 w-full rounded-xl border border-line bg-white px-3";
  return <form onSubmit={submit} className="flex max-w-xl flex-col gap-4" dir="rtl">
    <OpsHero icon={KeyRound} title="تغییر رمز من" desc="بعد از تغییر، از همهٔ دستگاه‌ها خارج می‌شوید و با رمز تازه وارد می‌شوید." />
    {error && <Alert>{error}</Alert>}
    <label className="text-sm font-bold">رمز فعلی<input type="password" autoComplete="current-password" required dir="ltr" className={field} value={cur} onChange={(e) => setCur(e.target.value)} /></label>
    <label className="text-sm font-bold">رمز تازه<input type="password" autoComplete="new-password" required minLength={8} dir="ltr" className={field} value={next} onChange={(e) => setNext(e.target.value)} /></label>
    <label className="text-sm font-bold">تکرار رمز تازه<input type="password" autoComplete="new-password" required minLength={8} dir="ltr" className={field} value={again} onChange={(e) => setAgain(e.target.value)} /></label>
    <p className="text-xs text-neutral-500">حداقل ۸ نویسه و نه فقط عدد.</p>
    <div><OpsButton type="submit" primary disabled={busy}>ثبت رمز تازه</OpsButton></div>
  </form>;
}

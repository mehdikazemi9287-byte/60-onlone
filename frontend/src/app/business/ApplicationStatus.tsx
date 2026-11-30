"use client";

// KYC/application status tracking (Stitch 80, «وضعیت احراز هویت»). Data: GET /api/v1/me/b2b-applications —
// the caller's own applications, matched server-side by their OTP-verified phone; status only (no review notes).
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, XCircle } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { faDate } from "@/lib/utils";

type App = { id: number; buyer_kind: "organization" | "retailer"; legal_name: string; status: "new" | "approved" | "rejected"; created_at: string; reviewed_at: string | null };

const STEP = { new: 1, approved: 3, rejected: 3 } as const;
const LABEL = { new: "در انتظار بررسی", approved: "تأیید و حساب باز شد", rejected: "تأیید نشد" } as const;

export function ApplicationStatus() {
  const { token, user, loading } = useAuth();
  const [items, setItems] = useState<App[] | null>(null), [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!token) return;
    const c = new AbortController();
    apiRequest<{ items: App[] }>("/me/b2b-applications", { token, signal: c.signal })
      .then((r) => { if (!c.signal.aborted) setItems(r.items); })
      .catch((e) => { if (!c.signal.aborted) setErr(e instanceof Error ? e.message : "بارگذاری ناموفق بود"); });
    return () => c.abort();
  }, [token]);

  if (loading) return null;
  if (!user) return (
    <p className="mt-3 text-sm leading-7 text-mm-muted">
      درخواست داده‌اید؟ با همان شماره‌ی موبایلی که در فرم نوشتید <Link href="/login?next=/business%23status" className="font-bold text-mm-blue underline underline-offset-2">وارد شوید</Link> تا وضعیت بررسی را ببینید.
    </p>
  );
  if (err) return <p role="alert" className="mt-3 text-sm text-red-700">{err}</p>;
  if (!items) return <p role="status" className="mt-3 text-sm text-mm-muted">در حال دریافت وضعیت درخواست…</p>;
  if (!items.length) return <p className="mt-3 text-sm leading-7 text-mm-muted">درخواستی با شماره‌ی تأییدشده‌ی این حساب ثبت نشده است.</p>;
  return (
    <ul className="mt-3 flex flex-col gap-3">
      {items.map((a) => {
        const Icon = a.status === "approved" ? CheckCircle2 : a.status === "rejected" ? XCircle : Clock3;
        const tone = a.status === "approved" ? "text-success-700" : a.status === "rejected" ? "text-red-700" : "text-amber-800";
        return (
          <li key={a.id} className="rounded-lg border border-neutral-200 p-3">
            <div className="flex items-center justify-between gap-2">
              <b className="text-sm font-black text-mm-text">{a.legal_name}</b>
              <span className={`inline-flex items-center gap-1 text-xs font-bold ${tone}`}><Icon className="h-4 w-4" />{LABEL[a.status]}</span>
            </div>
            <ol className="mt-2 grid grid-cols-3 gap-1" aria-label="مراحل بررسی">
              {["ثبت درخواست", "بررسی کارشناس", a.status === "rejected" ? "رد درخواست" : "قرارداد و فعال‌سازی"].map((t, i) => (
                <li key={t} className="flex flex-col gap-1 text-[11px] text-mm-muted">
                  <span className={`h-1.5 rounded-full ${i < STEP[a.status] ? (a.status === "rejected" && i === 2 ? "bg-red-500" : "bg-mm-navy") : "bg-neutral-200"}`} />{t}
                </li>))}
            </ol>
            <p className="mt-2 text-xs text-mm-muted">ثبت: {faDate(a.created_at)}{a.reviewed_at ? ` · بررسی: ${faDate(a.reviewed_at)}` : ""}</p>
            {a.status === "approved" && <Link href="/account/invitations" className="mt-2 inline-block text-xs font-bold text-mm-blue underline underline-offset-2">دعوت‌نامه‌های من</Link>}
          </li>);
      })}
    </ul>
  );
}

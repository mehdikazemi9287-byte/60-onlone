"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2 } from "lucide-react";
import { apiRequest, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { AuthAlert, AuthShell, authPrimaryBtn, authSecondaryBtn } from "@/components/stitch/auth/AuthShell";

export default function JoinSellerPage({ params }: { params: Promise<{ code: string }> }) {
  const [code, setCode] = useState<string | null>(null);
  const [seller, setSeller] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "invalid" | "done" | "error">("loading");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const { token } = useAuth();
  useEffect(() => { params.then((p) => setCode(p.code)); }, [params]);
  useEffect(() => {
    if (!code) return;
    apiRequest<{ seller: string }>(`/direct-invites/${encodeURIComponent(code)}`)
      .then((r) => { setSeller(r.seller); setState("ready"); })
      .catch(() => setState("invalid"));
  }, [code]);
  const claim = async () => {
    setBusy(true);
    try { await apiRequest(`/me/direct-invites/${encodeURIComponent(code!)}/claim`, { token: token!, method: "POST", body: "{}" }); setState("done"); }
    catch (e) { setMsg(e instanceof ApiError ? e.message : "ناموفق بود"); setState("error"); }
    finally { setBusy(false); }
  };
  const loginHref = code ? `/login?next=${encodeURIComponent(`/join/${code}`)}` : "/login";

  const title =
    state === "ready" || state === "error"
      ? `${seller} شما را به خرید آنلاین دعوت کرده است`
      : state === "done"
        ? "دعوت پذیرفته شد"
        : state === "invalid"
          ? "دعوت نامعتبر"
          : "بررسی دعوت";

  return (
    <AuthShell title={title} showSwitch={false}>
      {state === "loading" && (
        <p className="flex items-center justify-center gap-2 text-sm text-mm-muted" role="status">
          <Loader2 className="h-4 w-4 animate-spin" />
          در حال بررسی دعوت…
        </p>
      )}
      {state === "invalid" && (
        <div className="space-y-4">
          <AuthAlert>این دعوت معتبر نیست یا قبلاً استفاده شده است.</AuthAlert>
          <Link href="/" className={authSecondaryBtn}>بازگشت به صفحهٔ اصلی</Link>
        </div>
      )}
      {(state === "ready" || state === "error") && (
        <div className="space-y-4 text-center">
          <p className="text-sm leading-7 text-mm-muted">با پذیرش، می‌توانید سفارش‌هایتان از این فروشنده را آنلاین ثبت کنید.</p>
          {token ? (
            <button className={authPrimaryBtn} onClick={claim} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              می‌پذیرم
              {!busy && <ArrowLeft className="h-4 w-4" />}
            </button>
          ) : (
            <Link className={authPrimaryBtn} href={loginHref}>
              ورود و پذیرش دعوت
              <ArrowLeft className="h-4 w-4" />
            </Link>
          )}
          {state === "error" && <AuthAlert>{msg}</AuthAlert>}
        </div>
      )}
      {state === "done" && (
        <div className="space-y-4 text-center">
          <AuthAlert tone="success">انجام شد. حالا از غرفه‌ها سفارش دهید.</AuthAlert>
          <Link className={authPrimaryBtn} href="/shops">
            رفتن به غرفه‌ها
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </div>
      )}
    </AuthShell>
  );
}

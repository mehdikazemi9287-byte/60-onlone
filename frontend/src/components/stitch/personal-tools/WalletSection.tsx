"use client";
// /me/addresses — Stitch 174/175 wallet block «کیف پول ۶۰آنلاین» (owner decision D-2026-12-08-2).
// Data: GET /me/wallet (balance derived server-side from the append-only wallet ledger), POST /me/wallet/topups.
// The balance only grows after the bank gateway VERIFIED the payment (callback → /me/addresses?topup=…).
// All amounts are IRR minor units from the server; the customer types Tomans (×10 here, checked again on the server).
import { useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, History, Plus, RefreshCw, Wallet } from "lucide-react";
import { ApiError, goToPaymentGateway, newIdempotencyKey, wallet as walletApi } from "@/lib/api";
import type { WalletSummary, WalletTransaction } from "@/lib/types";
import { cn, faDate, formatPrice, toPersianNum } from "@/lib/utils";
import { pBtnOutline, pCard } from "./PersonalShell";

const QUICK_TOMAN = [200_000, 500_000, 1_000_000];
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";

export function toAsciiDigits(v: string): string {
  return v.replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
}

const TOPUP_REASON: Record<string, string> = {
  payment_failed: "پرداخت در درگاه انجام نشد یا بانک آن را تأیید نکرد؛ موجودی تغییری نکرد.",
  payment_expired: "مهلت این پرداخت تمام شده بود؛ اگر مبلغی کسر شده باشد بانک آن را برمی‌گرداند.",
  payment_reused: "این رسید بانکی قبلاً استفاده شده است؛ موجودی تغییری نکرد.",
  verify_unavailable: "تأیید پرداخت از بانک ممکن نشد؛ اگر مبلغی کسر شده باشد بانک آن را برمی‌گرداند.",
  unknown_payment: "پرداخت شناسایی نشد؛ موجودی تغییری نکرد.",
};

function TxRow({ t }: { t: WalletTransaction }) {
  const credit = t.direction === "credit";
  return (
    <li className="flex items-center gap-3 py-3">
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", credit ? "bg-emerald-50 text-emerald-700" : "bg-warm-peach text-cta")} aria-hidden>
        {credit ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-ink">{t.title_fa}{t.order_number && <span className="font-normal text-mm-muted"> — سفارش <span dir="ltr">{t.order_number}</span></span>}</p>
        <p className="text-2xs text-mm-muted">{faDate(t.created_at)}</p>
      </div>
      <p className={cn("shrink-0 text-sm font-black tabular-nums", credit ? "text-emerald-700" : "text-ink")} dir="ltr">
        {credit ? "+" : "−"}{formatPrice(t.amount_minor)}
      </p>
    </li>
  );
}

export function WalletSection({ token, onChanged }: { token: string; onChanged?: (w: WalletSummary) => void }) {
  const [data, setData] = useState<WalletSummary | null>(null);
  const [amountToman, setAmountToman] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [topupKey, setTopupKey] = useState(() => newIdempotencyKey());

  const load = useCallback(() => {
    walletApi.get(token).then((w) => { setData(w); onChanged?.(w); })
      .catch((e) => setMsg({ ok: false, text: e instanceof ApiError ? e.message : "دریافت کیف پول ناموفق بود" }));
  }, [token, onChanged]);
  useEffect(() => { load(); }, [load]);

  // Return from the bank page: /me/addresses?topup=success|failed&reason=…&ref=…
  useEffect(() => {
    if (typeof window === "undefined") return;
    const q = new URLSearchParams(window.location.search);
    const outcome = q.get("topup");
    if (!outcome) return;
    if (outcome === "success") setMsg({ ok: true, text: "پرداخت توسط بانک تأیید شد و موجودی کیف پول افزایش یافت." });
    else setMsg({ ok: false, text: TOPUP_REASON[q.get("reason") || ""] ?? "افزایش موجودی انجام نشد؛ موجودی تغییری نکرد." });
  }, []);

  const startTopup = async () => {
    if (!data) return;
    const toman = parseInt(toAsciiDigits(amountToman).replace(/[^\d]/g, ""), 10);
    if (!toman) { setMsg({ ok: false, text: "مبلغ را به تومان وارد کنید." }); return; }
    const minor = toman * 10;
    if (minor < data.topup_min_minor || minor > data.topup_max_minor) {
      setMsg({ ok: false, text: `مبلغ باید بین ${formatPrice(data.topup_min_minor)} و ${formatPrice(data.topup_max_minor)} باشد.` });
      return;
    }
    setBusy(true); setMsg(null);
    try {
      const r = await walletApi.topup(token, topupKey, minor);
      if (r.payment_redirect) { setMsg({ ok: true, text: "در حال انتقال به درگاه بانک…" }); goToPaymentGateway(r.payment_redirect); return; }
      setMsg({ ok: r.topup.status === "paid", text: r.topup.status === "paid" ? "موجودی افزایش یافت." : "افزایش موجودی انجام نشد." });
      setAmountToman(""); setTopupKey(newIdempotencyKey()); load();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : "افزایش موجودی انجام نشد" });
      setTopupKey(newIdempotencyKey());
    } finally { setBusy(false); }
  };

  const gatewayOff = data?.card_payment_mode === "unavailable";
  return (
    <section aria-label="کیف پول ۶۰آنلاین" className={cn(pCard, "overflow-hidden")}>
      <div className="grid gap-0 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="bg-petrol p-4 text-white md:p-6">
          <p className="flex items-center gap-2 text-sm font-bold text-white/85"><Wallet className="h-5 w-5" aria-hidden />موجودی فعلی کیف پول ۶۰آنلاین</p>
          {data === null ? <div className="mt-3 h-9 w-40 animate-pulse rounded bg-white/20" /> : (
            <p className="mt-2 text-2xl font-black tabular-nums md:text-3xl" data-testid="wallet-balance">{formatPrice(data.balance_minor)}</p>
          )}
          {!!data?.pending_withdrawal_minor && (
            <p className="mt-1 text-xs text-white/75">در انتظار واریز به حساب بانکی: {formatPrice(data.pending_withdrawal_minor)}</p>
          )}
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="مبلغ‌های پیشنهادی">
            {QUICK_TOMAN.map((t) => (
              <button key={t} type="button" onClick={() => setAmountToman(String(t))}
                className={cn("min-h-9 rounded-full border px-3 text-xs font-bold", amountToman === String(t) ? "border-sun bg-sun text-ink" : "border-white/30 text-white")}>
                + {toPersianNum(t.toLocaleString("en-US"))} ت
              </button>
            ))}
          </div>
          <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); void startTopup(); }}>
            <label htmlFor="wallet-topup-amount" className="sr-only">مبلغ افزایش موجودی (تومان)</label>
            <input id="wallet-topup-amount" inputMode="numeric" dir="ltr" placeholder="مبلغ به تومان" value={amountToman}
              onChange={(e) => setAmountToman(e.target.value)} className="min-h-11 w-full min-w-0 rounded-xl border-0 px-3 text-sm text-ink" />
            <button type="submit" disabled={busy || !data || gatewayOff} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-cta px-4 text-sm font-bold text-white disabled:opacity-50">
              <Plus className="h-4 w-4" aria-hidden />{busy ? "در حال انتقال…" : "افزایش موجودی"}
            </button>
          </form>
          <p className="mt-2 text-2xs leading-5 text-white/75">
            {gatewayOff ? "درگاه بانکی هنوز به فروشگاه وصل نیست؛ افزایش موجودی فعلاً ممکن نیست و هیچ مبلغی کسر نمی‌شود."
              : data?.card_payment_mode === "test" ? "حالت آزمایشی: درگاه واقعی وصل نیست."
              : "پرداخت در درگاه شتاب بانک انجام می‌شود؛ موجودی فقط پس از تأیید بانک افزایش می‌یابد."}
          </p>
        </div>
        <div className="p-4 md:p-6">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-black text-ink"><History className="h-5 w-5 text-cta" aria-hidden />تراکنش‌های اخیر کیف پول</h2>
            <button type="button" onClick={load} className={pBtnOutline} aria-label="به‌روزرسانی"><RefreshCw className="h-3.5 w-3.5" aria-hidden /></button>
          </div>
          {msg && <p role={msg.ok ? "status" : "alert"} className={cn("my-2 rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>{msg.text}</p>}
          {data === null ? <div className="h-28 animate-pulse rounded-lg bg-black/5" /> : data.transactions.items.length === 0 ? (
            <p className="py-6 text-center text-sm text-mm-muted">هنوز تراکنشی در کیف پول ندارید.</p>
          ) : (
            <ul className="divide-y divide-warm-beige">{data.transactions.items.map((t) => <TxRow key={t.id} t={t} />)}</ul>
          )}
          <p className="mt-2 text-2xs leading-5 text-mm-muted">
            می‌توانید هنگام پرداخت سفارش، تمام یا بخشی از مبلغ را از کیف پول بپردازید. بازگشت وجه سفارش لغوشده‌ای که با کیف پول پرداخت شده، به همین کیف پول برمی‌گردد.
            این کیف پول شخصی است و با اعتبار سازمانی یا کیف پول رفاهی پرسنل ترکیب نمی‌شود.
          </p>
        </div>
      </div>
    </section>
  );
}

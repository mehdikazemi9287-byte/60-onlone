"use client";
// /me/addresses — Stitch 174/175 «کارت‌های بانکی و شماره شبا» + refund-to-bank requests (D-2026-12-08-2).
// Data: /me/bank-accounts (owner-scoped), /me/wallet/withdrawals.
// Privacy: a full card number is NEVER asked for or sent — only its last 4 digits. The Sheba is validated
// (IR + 24 digits, mod-97) on the server and always shown masked here. Nothing is verified with a bank, so no
// «تأییدشده» badge is shown (the Stitch mock had one). «حذف» archives the record on the server (never deleted).
// A withdrawal is a request for the finance team; no automatic bank transfer happens.
import { useCallback, useEffect, useState } from "react";
import { Banknote, CreditCard, Landmark, Plus, Star, Trash2 } from "lucide-react";
import { ApiError, bankAccounts as bankApi, newIdempotencyKey, wallet as walletApi } from "@/lib/api";
import type { BankAccount, BankAccountInput, WalletWithdrawal } from "@/lib/types";
import { cn, faDate, formatPrice, toPersianNum } from "@/lib/utils";
import { pBtnOutline, pBtnPrimary, pCard } from "./PersonalShell";
import { toAsciiDigits } from "./WalletSection";

const W_STATUS: Record<string, { label: string; cls: string }> = {
  pending_finance: { label: "در انتظار واریز واحد مالی", cls: "bg-sun-soft text-amber-800" },
  paid: { label: "واریز شد", cls: "bg-emerald-50 text-emerald-700" },
  rejected: { label: "رد شد (مبلغ به کیف پول برگشت)", cls: "bg-red-50 text-red-700" },
};

function AccountForm({ busy, errors, onSubmit, onCancel }: {
  busy: boolean; errors: Record<string, string>; onSubmit: (v: BankAccountInput) => void; onCancel: () => void;
}) {
  const [v, setV] = useState<BankAccountInput>({ bank_name: "", holder_name: "", card_last4: "", sheba: "" });
  const field = (k: keyof BankAccountInput, label: string, opts: { ltr?: boolean; hint?: string; maxLength?: number; placeholder?: string } = {}) => (
    <div>
      <label className="form-label" htmlFor={`bank-${k}`}>{label}</label>
      <input id={`bank-${k}`} value={String(v[k] ?? "")} dir={opts.ltr ? "ltr" : undefined} maxLength={opts.maxLength}
        placeholder={opts.placeholder} inputMode={opts.ltr ? "numeric" : undefined} autoComplete="off"
        onChange={(e) => setV({ ...v, [k]: e.target.value })} className="form-input mt-1" />
      {opts.hint && <p className="mt-1 text-2xs text-mm-muted">{opts.hint}</p>}
      {errors[k] && <p className="mt-1 text-2xs text-danger-600">{errors[k]}</p>}
    </div>
  );
  return (
    <form className={cn(pCard, "space-y-4 p-4 md:p-6")} aria-label="افزودن کارت یا شبا"
      onSubmit={(e) => { e.preventDefault(); onSubmit({ ...v, card_last4: toAsciiDigits(v.card_last4 || "").trim() || undefined, sheba: (v.sheba || "").trim() || undefined }); }}>
      <h3 className="text-base font-black text-ink">افزودن کارت بانکی یا شماره شبا</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {field("bank_name", "نام بانک", { placeholder: "مثلاً بانک ملت" })}
        {field("holder_name", "نام صاحب حساب")}
        {field("sheba", "شماره شبا", { ltr: true, placeholder: "IR..", maxLength: 34, hint: "برای واریز بازگشت وجه به حساب، شبا لازم است." })}
        {field("card_last4", "۴ رقم آخر کارت (اختیاری)", { ltr: true, maxLength: 4, hint: "شمارهٔ کامل کارت را وارد نکنید؛ ذخیره نمی‌شود." })}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={cn(pBtnPrimary, "px-6")}>{busy ? "در حال ذخیره…" : "ذخیره"}</button>
        <button type="button" disabled={busy} onClick={onCancel} className="inline-flex min-h-11 items-center rounded-xl border border-warm-beige bg-white px-5 text-sm font-bold text-ink">انصراف</button>
      </div>
    </form>
  );
}

export function BankAccountsSection({ token, balanceMinor, onWalletChanged }: {
  token: string; balanceMinor: number | null; onWalletChanged: () => void;
}) {
  const [items, setItems] = useState<BankAccount[] | null>(null);
  const [max, setMax] = useState(10);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [withdrawals, setWithdrawals] = useState<WalletWithdrawal[]>([]);
  const [wAmount, setWAmount] = useState("");
  const [wAccount, setWAccount] = useState<number | null>(null);
  const [wKey, setWKey] = useState(() => newIdempotencyKey());

  const load = useCallback(() => {
    bankApi.list(token).then((r) => { setItems(r.items); setMax(r.max); })
      .catch((e) => setMsg({ ok: false, text: e instanceof ApiError ? e.message : "دریافت حساب‌ها ناموفق بود" }));
    walletApi.withdrawals(token).then((r) => setWithdrawals(r.items)).catch(() => setWithdrawals([]));
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const fail = (e: unknown, fallback: string) => {
    if (e instanceof ApiError && e.details) setErrors(e.details as Record<string, string>);
    setMsg({ ok: false, text: e instanceof ApiError ? e.message : fallback });
  };
  const create = async (v: BankAccountInput) => {
    setBusy(true); setErrors({}); setMsg(null);
    try { await bankApi.create(token, v); setAdding(false); setMsg({ ok: true, text: "حساب بانکی ثبت شد." }); load(); }
    catch (e) { fail(e, "ثبت حساب ناموفق بود"); } finally { setBusy(false); }
  };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); load(); } catch (e) { fail(e, "انجام نشد"); } finally { setBusy(false); }
  };
  const withShebas = (items ?? []).filter((a) => a.has_sheba);
  const selected = wAccount ?? withShebas.find((a) => a.is_default_refund)?.id ?? withShebas[0]?.id ?? null;
  const requestWithdrawal = async () => {
    const toman = parseInt(toAsciiDigits(wAmount).replace(/[^\d]/g, ""), 10);
    if (!toman || !selected) { setMsg({ ok: false, text: "مبلغ (تومان) و حساب دارای شبا را انتخاب کنید." }); return; }
    setBusy(true); setMsg(null);
    try {
      await walletApi.requestWithdrawal(token, wKey, toman * 10, selected);
      setMsg({ ok: true, text: "درخواست واریز ثبت شد؛ مبلغ از کیف پول کنار گذاشته شد تا واحد مالی واریز کند." });
      setWAmount(""); setWKey(newIdempotencyKey()); load(); onWalletChanged();
    } catch (e) { fail(e, "ثبت درخواست ناموفق بود"); setWKey(newIdempotencyKey()); } finally { setBusy(false); }
  };

  return (
    <section aria-label="کارت‌های بانکی و شماره شبا">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-black text-ink">
          <CreditCard className="h-5 w-5 text-cta" aria-hidden />کارت‌های بانکی و شماره شبا
          {items && <span className="text-sm font-bold text-mm-muted">({toPersianNum(items.length)} حساب)</span>}
        </h2>
        {!adding && items && items.length < max && (
          <button type="button" onClick={() => { setAdding(true); setErrors({}); setMsg(null); }} className={pBtnOutline}>
            <Plus className="h-3.5 w-3.5" aria-hidden />افزودن کارت یا شبا
          </button>
        )}
      </div>
      <p className="mb-3 text-xs leading-6 text-mm-muted">برای بازگشت وجه به حساب بانکی. شمارهٔ کامل کارت را در هیچ پیام یا تیکتی برای ما نفرستید.</p>
      {msg && <p role={msg.ok ? "status" : "alert"} className={cn("mb-3 rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>{msg.text}</p>}
      {adding && <div className="mb-4"><AccountForm busy={busy} errors={errors} onSubmit={create} onCancel={() => { setAdding(false); setErrors({}); }} /></div>}

      {items === null ? <div className="h-28 animate-pulse rounded-lg bg-black/5" /> : items.length === 0 ? (
        <div className={cn(pCard, "px-6 py-10 text-center")}>
          <Landmark className="mx-auto mb-3 h-9 w-9 text-mm-muted/40" aria-hidden />
          <p className="text-sm font-bold text-mm-text">هنوز کارت یا شبایی ثبت نکرده‌اید.</p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {items.map((a) => (
            <li key={a.id} className={cn(pCard, "flex flex-col p-4 md:p-5", a.is_default_refund && "border-petrol ring-1 ring-petrol")}>
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-warm-sand text-petrol" aria-hidden><Landmark className="h-5 w-5" /></span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-black text-ink">
                    {a.bank_name}
                    {a.is_default_refund && <span className="rounded-full bg-warm-peach px-2 py-0.5 text-[11px] font-black text-cta">پیش‌فرض بازگشت وجه</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-mm-muted">به نام {a.holder_name} — ثبت‌شده توسط شما (بدون استعلام بانکی)</p>
                </div>
              </div>
              <dl className="mt-3 space-y-1 rounded-xl bg-warm-cream p-3 text-xs text-mm-muted">
                {a.card_masked && <div className="flex justify-between gap-2"><dt>کارت</dt><dd dir="ltr" className="font-bold text-ink">{toPersianNum(a.card_masked)}</dd></div>}
                {a.sheba_masked && <div className="flex justify-between gap-2"><dt>شبا</dt><dd dir="ltr" className="truncate font-bold text-ink">{a.sheba_masked}</dd></div>}
              </dl>
              <div className="mt-3 flex flex-wrap gap-2 border-t border-warm-beige pt-3">
                {!a.is_default_refund && <button type="button" disabled={busy} onClick={() => act(() => bankApi.setDefault(token, a.id), "حساب پیش‌فرض بازگشت وجه تغییر کرد.")} className={pBtnOutline}><Star className="h-3.5 w-3.5" aria-hidden />پیش‌فرض شود</button>}
                <button type="button" disabled={busy} onClick={() => { if (window.confirm("این کارت/شبا از فهرست شما برداشته شود؟")) void act(() => bankApi.archive(token, a.id), "حساب از فهرست برداشته شد."); }}
                  className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-red-700"><Trash2 className="h-3.5 w-3.5" aria-hidden />حذف کارت</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {withShebas.length > 0 && (
        <form className={cn(pCard, "mt-4 space-y-3 p-4 md:p-5")} aria-label="درخواست واریز موجودی به حساب بانکی"
          onSubmit={(e) => { e.preventDefault(); void requestWithdrawal(); }}>
          <h3 className="flex items-center gap-2 text-sm font-black text-ink"><Banknote className="h-4 w-4 text-cta" aria-hidden />درخواست واریز موجودی کیف پول به حساب</h3>
          <p className="text-2xs leading-5 text-mm-muted">
            موجودی قابل برداشت: {balanceMinor === null ? "…" : formatPrice(balanceMinor)}. مبلغ همین حالا از کیف پول کنار گذاشته می‌شود و واحد مالی آن را به شبای انتخابی واریز می‌کند؛ اگر درخواست رد شود، مبلغ به کیف پول برمی‌گردد.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <div>
              <label className="form-label" htmlFor="w-amount">مبلغ (تومان)</label>
              <input id="w-amount" inputMode="numeric" dir="ltr" value={wAmount} onChange={(e) => setWAmount(e.target.value)} className="form-input mt-1" />
              {errors.amount_minor && <p className="mt-1 text-2xs text-danger-600">{errors.amount_minor}</p>}
            </div>
            <div>
              <label className="form-label" htmlFor="w-account">واریز به</label>
              <select id="w-account" value={selected ?? ""} onChange={(e) => setWAccount(Number(e.target.value))} className="form-input mt-1">
                {withShebas.map((a) => <option key={a.id} value={a.id}>{a.bank_name} — شبا …{toPersianNum(a.sheba_last4 ?? "")}</option>)}
              </select>
            </div>
            <button type="submit" disabled={busy} className={cn(pBtnPrimary, "self-end")}>ثبت درخواست</button>
          </div>
        </form>
      )}

      {withdrawals.length > 0 && (
        <div className={cn(pCard, "mt-4 p-4 md:p-5")}>
          <h3 className="mb-2 text-sm font-black text-ink">درخواست‌های واریز</h3>
          <ul className="divide-y divide-warm-beige">
            {withdrawals.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="min-w-0"><span className="font-bold tabular-nums">{formatPrice(w.amount_minor)}</span>
                  <span className="block text-2xs text-mm-muted">{faDate(w.created_at)} — <span dir="ltr">{w.reference}</span>{w.bank_reference && <> — مرجع بانکی: <span dir="ltr">{w.bank_reference}</span></>}</span></span>
                <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-black", W_STATUS[w.status]?.cls)}>{W_STATUS[w.status]?.label ?? w.status}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

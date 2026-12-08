"use client";
// /me/addresses — Stitch 174/175 (2026-12-07) «نشانی‌ها، کیف پول و کارت‌های بانکی»; earlier Stitch 89 address tab.
// Wallet and bank-card sections are shown disabled with «به‌زودی»: the backend has no personal money wallet
// and no saved bank cards / IBAN (only /me/credit for staff allocations and /me/loyalty for 60Coin) — see the wave-1 report.
// Address book data: Data: /me/addresses (owner-scoped) — list / create / update / set default / delete.
// Same behaviour as the previous page: server validates the Iranian mobile and the 10-digit postal code and converts
// Persian/Arabic digits to ASCII; field errors come back in ApiError.details.
import { useCallback, useEffect, useState } from "react";
import { CreditCard, Home, MapPin, Pencil, Plus, Star, Trash2, Phone, Mail, Wallet } from "lucide-react";
import { addresses as addressesApi, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useWishlist } from "@/lib/wishlist";
import { cn, toPersianNum } from "@/lib/utils";
import type { SavedAddress, SavedAddressInput } from "@/lib/types";
import { WishlistAddressFrame } from "./WishlistAddressFrame";
import { LoginPrompt, SoonBadge, pBtnOutline, pBtnPrimary, pCard } from "./PersonalShell";

/** Stitch 174 wallet + bank-card blocks. No backend yet → honest disabled placeholders, no sample balances or cards. */
function SoonSection({ icon, title, body, action }: { icon: React.ReactNode; title: string; body: string; action: string }) {
  return (
    <section aria-label={title} className={cn(pCard, "flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between md:p-5")}>
      <div className="flex min-w-0 items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warm-sand text-petrol" aria-hidden>{icon}</span>
        <div className="min-w-0">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-black text-ink">{title}<SoonBadge /></h2>
          <p className="mt-1 text-xs leading-6 text-mm-muted">{body}</p>
        </div>
      </div>
      <button type="button" disabled aria-disabled className={cn(pBtnOutline, "cursor-not-allowed self-start opacity-60 md:self-center")}>{action}</button>
    </section>
  );
}

const EMPTY: SavedAddressInput = { title: "", recipient: "", phone: "", province: "", city: "", postal_code: "", line1: "" };
const FIELDS: [keyof SavedAddressInput, string, { ltr?: boolean; wide?: boolean; numeric?: boolean }][] = [
  ["title", "عنوان (مثلاً خانه یا محل کار)", {}],
  ["recipient", "نام گیرنده", {}],
  ["phone", "موبایل گیرنده", { ltr: true, numeric: true }],
  ["postal_code", "کد پستی ۱۰ رقمی", { ltr: true, numeric: true }],
  ["province", "استان", {}],
  ["city", "شهر", {}],
  ["line1", "نشانی کامل", { wide: true }],
];

function AddressForm({ initial, busy, errors, isNew, onSubmit, onCancel }: {
  initial: SavedAddressInput; busy: boolean; errors: Record<string, string>; isNew: boolean;
  onSubmit: (v: SavedAddressInput) => void; onCancel: () => void;
}) {
  const [v, setV] = useState<SavedAddressInput>(initial);
  return (
    <form className={cn(pCard, "space-y-4 p-4 md:p-6")} onSubmit={(e) => { e.preventDefault(); onSubmit(v); }} aria-label={isNew ? "افزودن نشانی" : "ویرایش نشانی"}>
      <h2 className="text-base font-black text-ink">{isNew ? "افزودن نشانی تازه" : "ویرایش نشانی"}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {FIELDS.map(([k, label, o]) => (
          <div key={k} className={o.wide ? "sm:col-span-2" : undefined}>
            <label className="form-label" htmlFor={`addr-${k}`}>{label}</label>
            {o.wide
              ? <textarea id={`addr-${k}`} rows={3} value={String(v[k] ?? "")} onChange={(e) => setV({ ...v, [k]: e.target.value })} className="form-input mt-1" />
              : <input id={`addr-${k}`} value={String(v[k] ?? "")} dir={o.ltr ? "ltr" : undefined} inputMode={o.numeric ? "numeric" : undefined}
                  onChange={(e) => setV({ ...v, [k]: e.target.value })} className="form-input mt-1" />}
            {errors[k] && <p className="mt-1 text-2xs text-danger-600">{errors[k]}</p>}
          </div>
        ))}
      </div>
      <label className="flex items-center gap-2 text-sm text-mm-text">
        <input type="checkbox" checked={!!v.is_default} onChange={(e) => setV({ ...v, is_default: e.target.checked })} />
        نشانی پیش‌فرض باشد
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={cn(pBtnPrimary, "px-6")}>{busy ? "در حال ذخیره…" : "ذخیره"}</button>
        <button type="button" disabled={busy} onClick={onCancel} className="inline-flex min-h-11 items-center rounded-xl border border-warm-beige bg-white px-5 text-sm font-bold text-ink">انصراف</button>
      </div>
    </form>
  );
}

export function AddressBookView() {
  const { token, loading } = useAuth();
  const wishlist = useWishlist();
  const [items, setItems] = useState<SavedAddress[] | null>(null);
  const [max, setMax] = useState(20);
  const [editing, setEditing] = useState<SavedAddress | "new" | null>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    addressesApi.list(token).then((r) => { setItems(r.items); setMax(r.max); })
      .catch((e) => setMsg({ ok: false, text: e instanceof ApiError ? e.message : "دریافت نشانی‌ها ناموفق بود" }));
  }, [token]);
  useEffect(() => { load(); }, [load]);

  const fail = (e: unknown, fallback: string) => {
    if (e instanceof ApiError && e.details) setErrors(e.details);
    setMsg({ ok: false, text: e instanceof ApiError ? e.message : fallback });
  };

  const save = async (v: SavedAddressInput) => {
    if (!token || !editing) return;
    setBusy(true); setErrors({}); setMsg(null);
    try {
      if (editing === "new") await addressesApi.create(token, v);
      else await addressesApi.update(token, editing.id, v);
      setEditing(null); setMsg({ ok: true, text: "نشانی ذخیره شد." }); load();
    } catch (e) { fail(e, "ذخیرهٔ نشانی ناموفق بود"); } finally { setBusy(false); }
  };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); load(); } catch (e) { fail(e, "انجام نشد"); } finally { setBusy(false); }
  };

  if (!loading && !token) return <LoginPrompt title="برای مدیریت نشانی‌ها وارد شوید" next="/me/addresses" />;

  const canAdd = editing === null && !!items && items.length < max;
  return (
    <WishlistAddressFrame
      active="addresses"
      wishlistCount={wishlist.slugs.length}
      addressCount={items ? items.length : null}
      toolbar={canAdd ? (
        <button type="button" onClick={() => { setEditing("new"); setErrors({}); setMsg(null); }} className={pBtnPrimary}>
          <Plus className="h-4 w-4" aria-hidden />افزودن نشانی
        </button>
      ) : undefined}
    >
      <div className="mb-5">
        <SoonSection icon={<Wallet className="h-5 w-5" />} title="کیف پول ۶۰آنلاین"
          body="شارژ کیف پول، پرداخت بخشی از سفارش از موجودی و واریز بازگشت وجه به کیف پول هنوز راه‌اندازی نشده است. بازگشت وجه فعلاً از همان مسیر پرداخت انجام می‌شود."
          action="افزایش موجودی" />
      </div>
      <h2 className="mb-2 flex items-center gap-2 text-base font-black text-ink"><MapPin className="h-5 w-5 text-cta" aria-hidden />نشانی‌های تحویل ذخیره‌شده{items && <span className="text-sm font-bold text-mm-muted">({toPersianNum(items.length)} نشانی)</span>}</h2>
      <p className="mb-4 text-sm text-mm-muted">نشانی پیش‌فرض هنگام پرداخت خودکار انتخاب می‌شود. تغییر یا حذف نشانی، سفارش‌های ثبت‌شده را تغییر نمی‌دهد.{items && <> سقف نشانی‌ها: {toPersianNum(max)}.</>}</p>
      {msg && <p role={msg.ok ? "status" : "alert"} className={cn("mb-4 rounded-lg px-3 py-2 text-sm", msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-800")}>{msg.text}</p>}

      {editing !== null && (
        <div className="mb-4">
          <AddressForm key={editing === "new" ? "new" : editing.id} busy={busy} errors={errors} isNew={editing === "new"}
            initial={editing === "new" ? { ...EMPTY, is_default: !items?.length } : { ...editing }}
            onSubmit={save} onCancel={() => { setEditing(null); setErrors({}); }} />
        </div>
      )}

      {items === null ? <div className="h-40 animate-pulse rounded-lg bg-black/5" /> : items.length === 0 ? (
        <div className={cn(pCard, "px-6 py-14 text-center")}>
          <MapPin className="mx-auto mb-3 h-10 w-10 text-mm-muted/40" aria-hidden />
          <p className="font-bold text-mm-text">هنوز نشانی ذخیره نکرده‌اید.</p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((a) => (
            <li key={a.id} className={cn(pCard, "flex flex-col p-4 md:p-5", a.is_default && "border-petrol ring-1 ring-petrol")}>
              <div className="flex items-start gap-3">
                <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", a.is_default ? "bg-petrol text-white" : "bg-warm-sand text-petrol")} aria-hidden>
                  {a.is_default ? <Home className="h-5 w-5" /> : <MapPin className="h-5 w-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-black text-ink">
                    {a.title}
                    {a.is_default && <span className="rounded-full bg-warm-peach px-2 py-0.5 text-[11px] font-black text-cta">نشانی پیش‌فرض</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-mm-muted">{a.province}، {a.city}</p>
                </div>
              </div>
              <p className="mt-3 flex-1 text-sm leading-7 text-mm-text/85">{a.line1}</p>
              <dl className="mt-3 space-y-1 rounded-xl bg-warm-cream p-3 text-xs text-mm-muted">
                <div className="flex items-center gap-2"><dt className="sr-only">گیرنده و موبایل</dt><Phone className="h-3.5 w-3.5" aria-hidden /><dd>{a.recipient} — <span dir="ltr">{toPersianNum(a.phone)}</span></dd></div>
                <div className="flex items-center gap-2"><dt className="sr-only">کد پستی</dt><Mail className="h-3.5 w-3.5" aria-hidden /><dd>کد پستی: <span dir="ltr">{toPersianNum(a.postal_code)}</span></dd></div>
              </dl>
              <div className="mt-3 flex flex-wrap gap-2 border-t border-warm-beige pt-3">
                {!a.is_default && <button type="button" disabled={busy} onClick={() => token && act(() => addressesApi.setDefault(token, a.id), "نشانی پیش‌فرض تغییر کرد.")} className={pBtnOutline}><Star className="h-3.5 w-3.5" aria-hidden />پیش‌فرض شود</button>}
                <button type="button" disabled={busy} onClick={() => { setEditing(a); setErrors({}); setMsg(null); }} className={pBtnOutline}><Pencil className="h-3.5 w-3.5" aria-hidden />ویرایش</button>
                <button type="button" disabled={busy} onClick={() => { if (token && window.confirm("این نشانی حذف شود؟")) void act(() => addressesApi.remove(token, a.id), "نشانی حذف شد."); }} className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-red-200 bg-white px-3 text-xs font-bold text-red-700"><Trash2 className="h-3.5 w-3.5" aria-hidden />حذف</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6">
        <SoonSection icon={<CreditCard className="h-5 w-5" />} title="کارت‌های بانکی و شماره شبا"
          body="ثبت کارت یا شبا برای بازگشت وجه به‌زودی فعال می‌شود. شمارهٔ کارت را در هیچ پیام یا تیکتی برای ما نفرستید."
          action="افزودن کارت" />
      </div>
    </WishlistAddressFrame>
  );
}

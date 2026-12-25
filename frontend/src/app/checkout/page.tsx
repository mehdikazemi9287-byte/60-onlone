"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { addresses as addressesApi, cart as cartApi, checkout as checkoutApi, newIdempotencyKey, ApiError, apiRequest, goToPaymentGateway } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { MODES, useShoppingMode } from "@/lib/shopping-mode";
import type { Address, Cart, CheckoutQuote, PaymentMethod, SavedAddress } from "@/lib/types";
import { ArrowLeft, ArrowRight, Building2, CheckCircle2, ChevronLeft, CreditCard, FileText, Loader2, MapPin, Package, ReceiptText, Repeat, ShieldCheck, Truck, Coins } from "lucide-react";
import { CheckoutStepper, Chip, ItemThumb, OptionCard, SectionCard, StickyActions, TotalsRow, primaryBtn, secondaryBtn } from "@/components/stitch/cart-checkout/ui";
import { StaffAllocationCard } from "@/components/stitch/cart-checkout/StaffAllocationCard";

// ── Step indicator: Stitch 24/29 stepper (components/stitch/cart-checkout/ui.tsx). Internal steps are unchanged:
//    0 = address, 1 = payment, 2 = confirm; «سبد خرید» is drawn as the completed first stage. ─────────────
const STEPS = ["نشانی و ارسال", "پرداخت", "تأیید نهایی"];

// ── Address step — saved addresses from the address book (/me/addresses) or a typed address, which can be
//    saved too. A saved address is sent by id and resolved by the server; the order keeps its own copy. ──

const EMPTY_ADDRESS: Address = {
  recipient_name: "", recipient_phone: "", province: "", city: "", line1: "", postal_code: "",
};

const fromSaved = (a: SavedAddress): Address => ({
  recipient_name: a.recipient, recipient_phone: a.phone, province: a.province, city: a.city, line1: a.line1,
  postal_code: a.postal_code ?? "",
});

function AddressStep({
  address, onChange, onNext, fieldErrors, token, savedId, onSavedId, extra, mobileTotal,
}: {
  address: Address;
  onChange: (a: Address) => void;
  onNext: () => void;
  fieldErrors: Record<string, string>;
  token: string;
  savedId: number | null;
  onSavedId: (id: number | null) => void;
  /** Presentation-only block rendered between the address card and the action row. */
  extra?: React.ReactNode;
  /** Server total shown in the mobile sticky bar. */
  mobileTotal?: string;
}) {
  const [saved, setSaved] = useState<SavedAddress[] | null>(null);
  const [save, setSave] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => {
    addressesApi.list(token).then((r) => {
      setSaved(r.items);
      const def = r.items.find((a) => a.is_default);
      if (def && savedId === null && !address.recipient_name) { onSavedId(def.id); onChange(fromSaved(def)); }
    }).catch(() => setSaved([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);
  const set = (k: keyof Address) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    onChange({ ...address, [k]: e.target.value });
  const allErrors = { ...fieldErrors, ...errors };

  const valid = savedId !== null || (address.recipient_name.trim() && address.recipient_phone.trim() &&
    address.province.trim() && address.city.trim() && address.line1.trim());

  const next = async () => {
    if (savedId === null && save) {
      setBusy(true); setErrors({}); setSaveError(null);
      try {
        const r = await addressesApi.create(token, { title: title.trim() || "نشانی من", recipient: address.recipient_name,
          phone: address.recipient_phone, province: address.province, city: address.city, line1: address.line1,
          postal_code: address.postal_code });
        onSavedId(r.address.id); onChange(fromSaved(r.address));
      } catch (e) {
        if (e instanceof ApiError && e.details) {
          const map: Record<string, keyof Address> = { recipient: "recipient_name", phone: "recipient_phone" };
          setErrors(Object.fromEntries(Object.entries(e.details).map(([k, v]) => [map[k] ?? k, v])));
        }
        setSaveError(e instanceof ApiError ? e.message : "ذخیرهٔ نشانی ناموفق بود");
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    onNext();
  };

  return (
    <div className="space-y-5">
      <SectionCard
        icon={<MapPin />}
        title="نشانی تحویل‌گیرنده"
        action={saved && saved.length > 0 ? (
          <Link href="/me/addresses" className="text-xs font-semibold text-petrol hover:underline">مدیریت دفترچهٔ نشانی</Link>
        ) : undefined}
      >
      {saved && saved.length > 0 && (
        <fieldset className="space-y-2.5">
          <legend className="mb-2 text-sm font-semibold text-neutral-700">نشانی‌های ذخیره‌شده</legend>
          {saved.map((a) => (
            <OptionCard key={a.id} selected={savedId === a.id}>
              <input type="radio" name="saved-address" className="mt-1 h-4 w-4 accent-[#0A2735]" checked={savedId === a.id} onChange={() => { onSavedId(a.id); onChange(fromSaved(a)); }} />
              <span className="min-w-0 flex-1 leading-7">
                <span className="flex flex-wrap items-center gap-2">
                  <b className="text-mm-text">{a.title}</b>{a.is_default && <Chip tone="blue">پیش‌فرض</Chip>}
                </span>
                <span className="block text-neutral-700">{a.province}، {a.city}، {a.line1}</span>
                <span className="block text-xs text-neutral-500">{a.recipient} — <span dir="ltr">{a.phone}</span> · کد پستی <span dir="ltr">{a.postal_code}</span></span>
              </span>
            </OptionCard>
          ))}
          <OptionCard selected={savedId === null}>
            <input type="radio" name="saved-address" className="mt-1 h-4 w-4 accent-[#0A2735]" checked={savedId === null} onChange={() => { onSavedId(null); onChange(EMPTY_ADDRESS); }} />
            <span className="font-semibold text-mm-text">+ ارسال به نشانی جدید</span>
          </OptionCard>
        </fieldset>
      )}
      {savedId === null && (<>
      <div className={cn("grid grid-cols-1 sm:grid-cols-2 gap-4", saved && saved.length > 0 && "mt-4")}>
        <div>
          <label className="form-label">نام تحویل‌گیرنده</label>
          <input value={address.recipient_name} onChange={set("recipient_name")} className="form-input mt-1" />
          {allErrors.recipient_name && <p className="text-2xs text-danger-600 mt-1">{allErrors.recipient_name}</p>}
        </div>
        <div>
          <label className="form-label">شماره تماس</label>
          <input value={address.recipient_phone} onChange={set("recipient_phone")} dir="ltr" className="form-input mt-1" />
          {allErrors.recipient_phone && <p className="text-2xs text-danger-600 mt-1">{allErrors.recipient_phone}</p>}
        </div>
        <div>
          <label className="form-label">استان</label>
          <input value={address.province} onChange={set("province")} className="form-input mt-1" />
          {allErrors.province && <p className="text-2xs text-danger-600 mt-1">{allErrors.province}</p>}
        </div>
        <div>
          <label className="form-label">شهر</label>
          <input value={address.city} onChange={set("city")} className="form-input mt-1" />
          {allErrors.city && <p className="text-2xs text-danger-600 mt-1">{allErrors.city}</p>}
        </div>
        <div className="sm:col-span-2">
          <label className="form-label">نشانی کامل</label>
          <textarea value={address.line1} onChange={set("line1")} rows={3} className="form-input mt-1" />
          {allErrors.line1 && <p className="text-2xs text-danger-600 mt-1">{allErrors.line1}</p>}
        </div>
        <div>
          <label className="form-label">{save ? "کد پستی (۱۰ رقم)" : "کد پستی (اختیاری، ۱۰ رقم)"}</label>
          <input value={address.postal_code} onChange={set("postal_code")} dir="ltr" inputMode="numeric" className="form-input mt-1" />
          {allErrors.postal_code && <p className="text-2xs text-danger-600 mt-1">{allErrors.postal_code}</p>}
        </div>
      </div>
      <label className="mt-4 flex items-center gap-2 text-sm text-neutral-700">
        <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
        این نشانی در دفترچهٔ نشانی ذخیره شود (موبایل و کد پستی ۱۰ رقمی لازم است)
      </label>
      {save && (
        <div className="mt-3">
          <label className="form-label">عنوان نشانی</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={50} placeholder="مثلاً خانه" className="form-input mt-1" />
        </div>
      )}
      {saveError && <p role="alert" className="mt-3 text-sm text-danger-600">{saveError}</p>}
      </>)}
      </SectionCard>

      {extra}

      <StickyActions summaryLabel="جمع کل سفارش" summaryValue={mobileTotal}>
        <button
          onClick={next}
          disabled={!valid || busy}
          className={cn(primaryBtn, "w-full")}
        >
          ادامه <ArrowLeft className="h-4 w-4" aria-hidden />
        </button>
      </StickyActions>
    </div>
  );
}

// ── Payment step — options shown are only those the server's own quote says
//    are real for this customer (has_organization_credit). Never offers a
//    fake credit balance to a customer with none. ─────────────────────────

// ── 60Coin redemption — balance from /me/loyalty; the amount is applied by
//    re-quoting with ?redeem_coins= (the server validates balance and cap). ──

// Mirrors loyalty_service: 1 coin = 10,000 Rials, at most 50% of the merchandise subtotal.
const COIN_MINOR = 10_000;
const COIN_MAX_SHARE = 0.5;

function CoinRedeem({
  token, quote, onApplied,
}: {
  token: string;
  quote: CheckoutQuote;
  onApplied: (coins: number, q: CheckoutQuote) => void;
}) {
  const [balance, setBalance] = useState<number | null>(null);
  const [value, setValue] = useState(quote.redeem_coins ? String(quote.redeem_coins) : "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    apiRequest<{ balance_coins: number }>("/me/loyalty", { token })
      .then((r) => setBalance(r.balance_coins))
      .catch(() => setBalance(null));
  }, [token]);
  if (!balance || balance <= 0) return null;
  const gross = quote.cart.gross_subtotal_minor ?? quote.cart.subtotal_minor;
  const max = Math.max(0, Math.min(balance, Math.floor((gross * COIN_MAX_SHARE) / COIN_MINOR)));
  const apply = async (coins: number) => {
    setBusy(true);
    setMessage("");
    try {
      const q = await checkoutApi.quote(token, coins);
      onApplied(coins, q);
      setValue(coins ? String(coins) : "");
      setMessage(coins ? `${toPersianNum(coins)} کوین اعمال شد.` : "استفاده از کوین لغو شد.");
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "اعمال کوین ممکن نشد؛ دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  };
  const n = Number(value);
  const valid = value !== "" && Number.isSafeInteger(n) && n >= 0 && n <= max;
  return (
    <SectionCard icon={<Coins />} title="استفاده از ۶۰کوین">
      <div className="space-y-2 text-sm">
      <p className="text-neutral-600 leading-7">
        موجودی شما: {toPersianNum(balance)} کوین · حداکثر قابل استفاده در این سفارش: {toPersianNum(max)} کوین
        (هر کوین {formatPrice(COIN_MINOR)})
      </p>
      {max > 0 ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex-1 min-w-[8rem]">
            <span className="block text-xs text-neutral-500">تعداد کوین</span>
            <input type="number" inputMode="numeric" min={0} max={max} step={1} value={value}
              onChange={(e) => setValue(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-warm-beige bg-warm-cream p-2.5" />
          </label>
          <button type="button" disabled={busy || !valid} onClick={() => apply(n)}
            className="rounded-xl bg-ink px-5 py-2.5 font-bold text-white disabled:opacity-60">اعمال</button>
          <button type="button" disabled={busy} onClick={() => apply(max)}
            className="rounded-xl border border-neutral-200 bg-white px-3 py-2.5">حداکثر</button>
          {!!quote.redeem_coins && (
            <button type="button" disabled={busy} onClick={() => apply(0)}
              className="rounded-xl border border-neutral-200 bg-white px-3 py-2.5">حذف</button>
          )}
        </div>
      ) : (
        <p className="text-neutral-500">برای این سبد امکان استفاده از کوین نیست.</p>
      )}
      {!!quote.redeem_discount_minor && (
        <p className="text-success-600">تخفیف ۶۰کوین: −{formatPrice(quote.redeem_discount_minor)}</p>
      )}
      {message && <p role="status" className="text-neutral-700">{message}</p>}
      </div>
    </SectionCard>
  );
}

// ── Discount code «کد تخفیف» — rendered only when the server's quote says the feature is on (personal cart).
//    The client sends only the code; the discount always comes from the re-fetched server quote. ──
function DiscountCodeField({
  token, quote, onApplied,
}: {
  token: string;
  quote: CheckoutQuote;
  onApplied: (coins: number, q: CheckoutQuote) => void;
}) {
  const [value, setValue] = useState(quote.discount_code?.code ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  if (!quote.discount_codes_enabled) return null;
  const applied = quote.discount_code;
  const run = async (remove: boolean) => {
    setBusy(true);
    setMessage("");
    try {
      if (remove) await checkoutApi.removeDiscountCode(token);
      else await checkoutApi.applyDiscountCode(token, value.trim());
      const q = await checkoutApi.quote(token, quote.redeem_coins ?? 0);
      onApplied(quote.redeem_coins ?? 0, q);
      if (remove) setValue("");
      setMessage(remove ? "کد تخفیف حذف شد." : "کد تخفیف اعمال شد.");
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "اعمال کد ممکن نشد؛ دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <SectionCard icon={<ReceiptText />} title="کد تخفیف">
      <div className="space-y-2 text-sm">
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex-1 min-w-[10rem]">
            <span className="block text-xs text-neutral-500">کد تخفیف</span>
            <input type="text" dir="ltr" autoComplete="off" maxLength={32} value={value}
              onChange={(e) => setValue(e.target.value)}
              className="mt-1 block w-full rounded-xl border border-warm-beige bg-warm-cream p-2.5" />
          </label>
          <button type="button" disabled={busy || value.trim().length < 3} onClick={() => run(false)}
            className="rounded-xl bg-ink px-5 py-2.5 font-bold text-white disabled:opacity-60">اعمال</button>
          {applied && (
            <button type="button" disabled={busy} onClick={() => run(true)}
              className="rounded-xl border border-neutral-200 bg-white px-3 py-2.5">حذف</button>
          )}
        </div>
        {applied && !applied.issue && !!quote.code_discount_minor && (
          <p className="text-success-600">تخفیف کد {applied.code}: −{formatPrice(quote.code_discount_minor)} (پیش از مالیات)</p>
        )}
        {applied?.issue && (
          <p role="alert" className="text-red-600">{applied.issue_message ?? "این کد دیگر معتبر نیست"}؛ برای ادامه آن را حذف کنید.</p>
        )}
        {message && <p role="status" className="text-neutral-700">{message}</p>}
      </div>
    </SectionCard>
  );
}

function PaymentStep({
  quote, method, onMethod, onNext, onBack, token, onCoins, staffMode, cart,
}: {
  quote: CheckoutQuote;
  method: PaymentMethod;
  onMethod: (m: PaymentMethod) => void;
  onNext: () => void;
  onBack: () => void;
  token: string;
  onCoins: (coins: number, q: CheckoutQuote) => void;
  /** «پرسنل سازمان» mode: shows the Stitch-83 allocation block when the quote reports organization credit. */
  staffMode: boolean;
  /** Staff cart lines for the Stitch-83 «اقلام تخصیص‌یافته» list (same /cart response the page already holds). */
  cart?: Cart;
}) {
  const options = [
    {
      id: "card" as const,
      title: "پرداخت آنلاین با کارت",
      desc: "پرداخت کامل از طریق درگاه بانکی",
      icon: <CreditCard className="w-5 h-5" />,
    },
    ...(quote.has_organization_credit
      ? [
          {
            id: "credit" as const,
            title: "اعتبار سازمانی",
            desc: `موجودی قابل استفاده: ${formatPrice(quote.eligible_credit_minor)}`,
            icon: <Building2 className="w-5 h-5" />,
                },
          {
            id: "split" as const,
            title: "ترکیبی (اعتبار + کارت)",
            desc: "ابتدا از اعتبار سازمانی، مابقی با کارت",
            icon: <Repeat className="w-5 h-5" />,
                },
        ]
      : []),
  ];

  return (
    <div className="space-y-5">
      {staffMode && <StaffAllocationCard quote={quote} method={method} cart={cart} token={token} />}

      <SectionCard icon={<CreditCard />} title="شیوهٔ پرداخت">
      <div className="space-y-3">
        {options.map((opt) => (
          <OptionCard key={opt.id} selected={method === opt.id} className="items-center">
            <input type="radio" name="payment" checked={method === opt.id} onChange={() => onMethod(opt.id)} className="h-4 w-4 accent-[#0A2735]" />
            <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0",
              method === opt.id ? "bg-brand-navy text-white" : "bg-white text-neutral-500 border border-warm-beige")}>
              {opt.icon}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black text-mm-text">{opt.title}</p>
              <p className="text-xs leading-6 text-neutral-500">{opt.desc}</p>
            </div>
          </OptionCard>
        ))}
      </div>

      {/* Real, server-computed breakdown for the currently selected method */}
      <div className={cn("mt-4 rounded-xl bg-warm-cream p-4 space-y-2 text-sm", method === "card" && "hidden")}>
        <p className="font-bold text-mm-text mb-1">تفکیک پرداخت</p>
        <TotalsRow label="اعتبار سازمانی" value={`−${formatPrice(quote.credit_to_use_minor)}`} tone="success" />
        <TotalsRow label="پرداخت آنلاین" value={formatPrice(quote.cash_due_minor)} />
        <div className="border-t border-neutral-200 pt-2">
          <TotalsRow label="جمع کل" value={formatPrice(quote.final_payable_minor)} strong />
        </div>
      </div>
      </SectionCard>

      <CoinRedeem token={token} quote={quote} onApplied={onCoins} />
      <DiscountCodeField token={token} quote={quote} onApplied={onCoins} />

      <StickyActions summaryLabel="جمع کل سفارش" summaryValue={formatPrice(quote.final_payable_minor)}>
        <button onClick={onBack} className={cn(secondaryBtn, "flex-1")}>
          <ArrowRight className="h-4 w-4" aria-hidden /> بازگشت
        </button>
        <button onClick={onNext} className={cn(primaryBtn, "flex-[2]")}>
          ادامه و تأیید <ArrowLeft className="h-4 w-4" aria-hidden />
        </button>
      </StickyActions>
    </div>
  );
}

// ── Confirm step — the only step that actually calls the server to place
//    a real order. Idempotency key is generated once per checkout attempt
//    and only regenerated after a definitively-failed (not network-error)
//    attempt, so a retry after a timeout replays the same request instead
//    of risking a double order. ──────────────────────────────────────────

function ConfirmStep({
  cart, quote, address, addressId, method, onBack, token, redeemCoins,
}: {
  cart: Cart;
  quote: CheckoutQuote;
  address: Address;
  addressId: number | null;
  method: PaymentMethod;
  onBack: () => void;
  token: string;
  redeemCoins: number;
}) {
  const [placing, setPlacing] = useState(false);
  const [placedOrderNumber, setPlacedOrderNumber] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [boundary, setBoundary] = useState(false);
  // Buyer terms + statutory withdrawal notice, accepted before paying (recorded as evidence).
  const [terms, setTerms] = useState<{ version: string; url: string } | null>(null);
  const [acceptTerms, setAcceptTerms] = useState(false);
  // Employee welfare wallet (کیف پول رفاهی): opt-in; the server decides the exact share.
  const [welfare, setWelfare] = useState<{ available: boolean; allowed_minor: number } | null>(null);
  const [useWelfare, setUseWelfare] = useState(false);
  useEffect(() => { checkoutApi.welfare(token).then(setWelfare).catch(() => setWelfare(null)); }, [token]);
  // Personal wallet (کیف پول ۶۰آنلاین, D-2026-12-08-2): opt-in; personal mode only; never with welfare or VandaPay.
  // The server takes min(balance, card share) and recomputes everything; this is only the preview.
  const [walletInfo, setWalletInfo] = useState<{ available: boolean; balance_minor: number } | null>(null);
  const [useWallet, setUseWallet] = useState(false);
  useEffect(() => { checkoutApi.wallet(token).then(setWalletInfo).catch(() => setWalletInfo(null)); }, [token]);
  // Card gateway or an external credit provider (Tara pattern: the lender funds, we only accept).
  const [payOptions, setPayOptions] = useState<PayOption[]>([]);
  const [provider, setProvider] = useState<string | null>(null);
  // Card gateway state reported by the server: live (real bank), test (automated test harness), unavailable.
  const [cardMode, setCardMode] = useState<"live" | "test" | "unavailable" | null>(null);
  // Exclusive funding (owner decision 2026-11-18): VandaPay carries the whole order, so the internal
  // welfare wallet cannot be combined with it — the server refuses use_welfare=true with VandaPay (422).
  const vandapaySelected = payOptions.some((o) => o.provider === provider && o.kind === "vandapay");
  const welfareApplied = useWelfare && !vandapaySelected;
  const walletApplied = useWallet && !vandapaySelected && !welfareApplied && !!walletInfo?.available;
  useEffect(() => { if (vandapaySelected) { setUseWelfare(false); setUseWallet(false); } }, [vandapaySelected]);
  // Some providers (Injast, Vamipay) are offered for one shopping mode only; the server enforces it too.
  const [shopMode] = useShoppingMode();
  useEffect(() => {
    // Token sent so the server can show the owner's VandaPay test gateway to allowlisted users only.
    apiRequest<{ options: (PayOption & { modes?: string[] })[]; card_payment_mode?: "live" | "test" | "unavailable" }>("/checkout/payment-options", { token })
      .then((r) => {
        setPayOptions(r.options.filter((o) => !o.modes || o.modes.includes(shopMode)));
        setCardMode(r.card_payment_mode ?? null);
      }).catch(() => {});
  }, [token, shopMode]);
  useEffect(() => {
    apiRequest<{ documents: { doc_key: string; version: string; url: string }[] }>("/legal/terms")
      .then((r) => { const d = r.documents.find((x) => x.doc_key === "buyer_terms"); if (d) setTerms(d); })
      .catch(() => {});
  }, []);
  const [redirecting, setRedirecting] = useState(false);
  const [requestKey] = useState(() => newIdempotencyKey());
  const [idempotencyKey, setIdempotencyKey] = useState(() => newIdempotencyKey());
  const router = useRouter();

  // Payment boundary: no online gateway is connected, so no payment is attempted or simulated.
  // The same cart can be submitted as a tracked purchase request instead.
  const submitRequest = async () => {
    setPlacing(true);
    setError(null);
    try {
      const lines = (cart.items as unknown as { slug: string; quantity: number }[]).map((i) => ({ slug: i.slug, quantity: i.quantity }));
      const a = address as unknown as Record<string, string>;
      const r = await apiRequest<{ request: { id: number } }>("/requests", {
        token, method: "POST", headers: { "Idempotency-Key": requestKey },
        body: JSON.stringify({ kind: "procurement", subject: "درخواست خرید از سبد", items: lines,
          message: `تحویل: ${a.province ?? ""}، ${a.city ?? ""}، ${a.line1 ?? ""} — گیرنده: ${a.recipient_name ?? ""} (${a.recipient_phone ?? ""})` }),
      });
      router.push(`/requests/${r.request.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "ثبت درخواست ناموفق بود");
    } finally {
      setPlacing(false);
    }
  };

  const handlePlace = async () => {
    setPlacing(true);
    setError(null);
    try {
      const external = payOptions.find((o) => o.provider === provider && o.kind !== "card");
      let proforma: string | undefined;
      try { proforma = new URLSearchParams(window.location.search).get("proforma") ?? undefined; } catch {}
      const placed = await checkoutApi.place(token, idempotencyKey, address, method, terms?.version, external?.provider, welfareApplied, proforma, redeemCoins, addressId ?? undefined, walletApplied);
      if (placed.payment_redirect) {
        // Pay on the bank page; the bank sends the customer back to the order or here with the result.
        setRedirecting(true);
        goToPaymentGateway(placed.payment_redirect);
        return;
      }
      setPlacedOrderNumber(placed.order.order_number);
    } catch (err) {
      if (err instanceof ApiError && err.code === "payment_gateway_unavailable") {
        setBoundary(true);
      } else if (err instanceof ApiError) {
        setError(err.message);
        // A genuine rejection (validation, stock, PSP decline) means the
        // next attempt is a real new request, not a retry of this one.
        if (err.status !== 0) setIdempotencyKey(newIdempotencyKey());
      } else {
        setError("ثبت سفارش ناموفق بود");
      }
    } finally {
      setPlacing(false);
    }
  };

  if (placedOrderNumber) {
    return (
      <div className="rounded-2xl border border-warm-beige bg-white px-4 py-10 text-center space-y-4">
        <div className="w-20 h-20 rounded-full bg-success-100 text-success-600 flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-10 h-10" aria-hidden />
        </div>
        <div>
          <h2 className="text-xl font-black text-neutral-900">سفارش ثبت شد!</h2>
          <p className="text-sm text-neutral-500 mt-1">شماره سفارش: {placedOrderNumber}</p>
        </div>
        <p className="text-sm text-neutral-600 max-w-sm mx-auto">
          سفارش شما ثبت شد. وضعیت پرداخت را در صفحه سفارش مشاهده کنید.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <button
            onClick={() => router.push(`/orders/${placedOrderNumber}`)}
            className="px-5 py-2.5 rounded-full bg-cta text-white font-semibold text-sm hover:bg-cta-hover transition-colors"
          >
            مشاهده سفارش
          </button>
          <Link href="/" className="px-5 py-2.5 rounded-xl border border-neutral-200 text-neutral-600 font-medium text-sm hover:bg-neutral-50 transition-colors">
            بازگشت به خانه
          </Link>
        </div>
      </div>
    );
  }

  const afterWelfare = welfareApplied && welfare ? Math.max(0, quote.cash_due_minor - welfare.allowed_minor) : quote.cash_due_minor;
  const walletShare = walletApplied && walletInfo ? Math.min(walletInfo.balance_minor, afterWelfare) : 0;
  const payable = afterWelfare - walletShare;

  return (
    <div className="space-y-5">
      {error && <p role="alert" className="text-sm text-center text-danger-600 bg-danger-50 rounded-xl p-3">{error}</p>}
      {redirecting && (
        <p role="status" className="text-sm text-center text-primary-700 bg-primary-50 rounded-xl p-3">
          در حال انتقال به درگاه بانک…
        </p>
      )}
      {cardMode === "test" && (
        <div role="note" className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm leading-7 text-sky-900">
          <b>پرداخت آزمایشی</b> — درگاه بانکی واقعی وصل نیست و هیچ مبلغی از کارت شما کسر نمی‌شود.
        </div>
      )}
      {cardMode === "unavailable" && !boundary && (
        <div role="note" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm leading-7 text-amber-900">
          <b>پرداخت آنلاین با کارت هنوز فعال نیست.</b> اگر روش دیگری فعال نباشد، می‌توانید همین سبد را به‌صورت «درخواست خرید» ثبت کنید.
        </div>
      )}
      {boundary && (
        <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-7 text-amber-900">
          <b className="block">پرداخت آنلاین هنوز فعال نیست</b>
          درگاه پرداخت به فروشگاه متصل نشده است؛ هیچ مبلغی دریافت یا ثبت نشد. می‌توانید همین سبد را به‌صورت «درخواست خرید» ثبت کنید تا کارشناسان
          قیمت نهایی، موجودی و روش پرداخت را هماهنگ کنند و وضعیت را در «درخواست‌های من» پیگیری کنید.
          <button type="button" onClick={submitRequest} disabled={placing} className="mt-3 block w-full rounded-xl bg-brand-navy py-2.5 font-bold text-white disabled:opacity-60">
            {placing ? "در حال ثبت…" : "ثبت درخواست خرید با همین سبد"}</button>
        </div>
      )}

      <SectionCard icon={<Package />} title="تأیید نهایی سفارش" action={<Chip>{toPersianNum(cart.item_count)} کالا</Chip>}>
        <div className="divide-y divide-neutral-100">
          {cart.items.map((item) => (
            <div key={item.product_id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <ItemThumb src={item.image_url} alt={item.title_fa} emoji={item.image_emoji} size="sm" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-neutral-900 line-clamp-1">{item.title_fa}</p>
                <p className="text-xs text-neutral-400">× {toPersianNum(item.quantity)}</p>
              </div>
              <p className="text-sm font-bold tabular-nums">{formatPrice(item.line_total_minor)}</p>
            </div>
          ))}
        </div>
      </SectionCard>

      <SectionCard icon={<MapPin />} title="آدرس تحویل">
        <div className="rounded-xl bg-warm-cream p-3">
          <p className="text-sm font-bold text-neutral-900">{address.recipient_name} — <span dir="ltr">{address.recipient_phone}</span></p>
          <p className="text-xs leading-6 text-neutral-500 mt-0.5">{address.province}، {address.city}، {address.line1}</p>
        </div>
      </SectionCard>

      <SectionCard icon={<ReceiptText />} title="صورت‌حساب پرداخت">
      <div className="space-y-2.5 text-sm">
        <TotalsRow label="جمع کالاها" value={formatPrice(quote.cart.subtotal_minor)} />
        <TotalsRow
          label="ارسال"
          value={quote.cart.shipping_fee_minor === 0 ? "رایگان" : formatPrice(quote.cart.shipping_fee_minor)}
          tone={quote.cart.shipping_fee_minor === 0 ? "success" : "default"}
        />
        <TotalsRow label={`مالیات (٪${toPersianNum((quote.tax_rate_bps / 100).toFixed(0))})`} value={formatPrice(quote.tax_minor)} />
        {!!quote.redeem_discount_minor && (
          <TotalsRow tone="success"
            label={`تخفیف ۶۰کوین (${toPersianNum(quote.redeem_coins ?? 0)} کوین، اعمال‌شده در جمع کالاها)`}
            value={`−${formatPrice(quote.redeem_discount_minor)}`} />
        )}
        {!!quote.code_discount_minor && (
          <TotalsRow tone="success" label={quote.group_discount ? `تخفیف خرید گروهی ${toPersianNum(quote.group_discount.percent_bps / 100)}٪ (اعمال‌شده در جمع کالاها)` : `کد تخفیف ${quote.discount_code?.code ?? ""} (اعمال‌شده در جمع کالاها)`}
            value={`−${formatPrice(quote.code_discount_minor)}`} />
        )}
        {!!quote.recurring_discount_minor && (
          <TotalsRow tone="success" label="تخفیف خرید دوره‌ای (اعمال‌شده در جمع کالاها)" value={`−${formatPrice(quote.recurring_discount_minor)}`} />
        )}
        {welfare?.available && (
          <label className={`flex items-start gap-2 rounded-lg p-2 ${vandapaySelected ? "bg-neutral-50 text-neutral-500" : "bg-success-50 text-success-700"}`}>
            <input type="checkbox" className="mt-1" checked={welfareApplied} disabled={vandapaySelected}
              aria-describedby={vandapaySelected ? "welfare-vandapay-note" : undefined}
              onChange={(e) => setUseWelfare(e.target.checked)} />
            <span>
              پرداخت با کیف پول رفاهی (تا {formatPrice(welfare.allowed_minor)} از این سبد). سهم رفاهی را سازمان می‌پردازد و از کارت کم می‌شود.
              {vandapaySelected && (
                <span id="welfare-vandapay-note" className="block text-xs">
                  با پرداخت از طریق ونداپی، کیف پول رفاهی قابل استفاده نیست؛ کل مبلغ در صفحهٔ ونداپی پرداخت می‌شود.
                </span>
              )}
            </span>
          </label>
        )}
        {walletInfo?.available && (
          <label className={`flex items-start gap-2 rounded-lg p-2 ${vandapaySelected || welfareApplied ? "bg-neutral-50 text-neutral-500" : "bg-warm-cream text-mm-text"}`}>
            <input type="checkbox" className="mt-1" checked={walletApplied} disabled={vandapaySelected || welfareApplied}
              onChange={(e) => setUseWallet(e.target.checked)} data-testid="use-wallet" />
            <span>
              پرداخت از کیف پول ۶۰آنلاین (موجودی {formatPrice(walletInfo.balance_minor)}). هر مقدار که موجودی کافی نباشد، با کارت پرداخت می‌شود.
              {(vandapaySelected || welfareApplied) && (
                <span className="block text-xs">کیف پول شخصی با ونداپی یا کیف پول رفاهی در یک سفارش ترکیب نمی‌شود.</span>
              )}
            </span>
          </label>
        )}
        {walletShare > 0 && <TotalsRow tone="success" label="از کیف پول ۶۰آنلاین" value={`−${formatPrice(walletShare)}`} />}
        {method !== "card" && quote.credit_to_use_minor > 0 && (
          <TotalsRow tone="success" label="اعتبار سازمانی" value={`−${formatPrice(quote.credit_to_use_minor)}`} />
        )}
        <div className="border-t border-neutral-100 pt-2.5 flex justify-between items-baseline font-black text-mm-text">
          <span>پرداختی نهایی</span>
          <span className="text-lg tabular-nums">{formatPrice(payable)}</span>
        </div>
        {welfareApplied && <p className="text-2xs text-neutral-500">مبلغ نهایی کارت پس از اعمال کیف پول رفاهی توسط سرور قطعی می‌شود.</p>}
        <p className="text-2xs text-neutral-400 text-left">
          روش پرداخت: {method === "card" ? "کارت بانکی" : method === "credit" ? "اعتبار سازمانی" : "ترکیبی"}
        </p>
      </div>

      {method === "card" && payOptions.length > 1 && (
        <fieldset className="mt-4 space-y-2 text-sm">
          <legend className="mb-2 font-bold text-neutral-800">پرداخت با</legend>
          {payOptions.map((o) => (
            <OptionCard key={o.provider} selected={(provider ?? payOptions[0].provider) === o.provider}>
              <input type="radio" name="pay-provider" className="mt-1 h-4 w-4 accent-[#0A2735]" checked={(provider ?? payOptions[0].provider) === o.provider}
                onChange={() => setProvider(o.provider)} />
              <span className="font-semibold text-mm-text">
                {o.mode === "test" ? o.label.replace(TEST_LABEL_SUFFIX, "") : o.label}
                {o.mode === "test" && (
                  <span className="ms-2 inline-block rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-bold text-sky-900">آزمایشی</span>
                )}
                {o.note && <span className="block text-xs font-normal text-neutral-500">{o.note}</span>}
              </span>
            </OptionCard>
          ))}
        </fieldset>
      )}
      {terms && (
        <label className="mt-4 flex items-start gap-2 text-sm leading-7 text-neutral-700">
          <input type="checkbox" className="mt-1.5" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} />
          <span>
            <a href={terms.url} target="_blank" rel="noopener" className="underline">شرایط خرید</a> را می‌پذیرم. می‌دانم تا ۷ روز کاری بعد از تحویل، بدون ذکر دلیل حق انصراف دارم (به‌جز کالاهای استثنا).
          </span>
        </label>
      )}
      </SectionCard>

      <StickyActions summaryLabel="پرداختی نهایی" summaryValue={formatPrice(payable)}>
        <button onClick={onBack} disabled={placing} className={cn(secondaryBtn, "flex-1")}>
          <ArrowRight className="h-4 w-4" aria-hidden /> بازگشت
        </button>
        <button
          onClick={handlePlace}
          disabled={placing || boundary || (!!terms && !acceptTerms)}
          className={cn(primaryBtn, "flex-[2]")}
        >
          {placing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
              در حال ثبت سفارش…
            </>
          ) : (
            <>
              <ShieldCheck className="w-4 h-4" aria-hidden />
              ثبت سفارش
            </>
          )}
        </button>
      </StickyActions>
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

type PayOption = { provider: string; kind: string; label: string; note?: string; mode?: "live" | "test" };
const TEST_LABEL_SUFFIX = " (آزمایشی)";
const REFUND_NOTE = "اگر مبلغی از حسابتان کسر شده باشد، به‌صورت خودکار به حسابتان برمی‌گردد.";
const PAYMENT_FAILURE_MESSAGES: Record<string, string> = {
  payment_failed: `پرداخت انجام نشد یا لغو شد. ${REFUND_NOTE}`,
  payment_expired: `مهلت پرداخت تمام شده بود و سفارش ثبت نشد. ${REFUND_NOTE}`,
  verify_unavailable: `تأیید پرداخت از بانک ممکن نشد و سفارش ثبت نشد. ${REFUND_NOTE}`,
  order_failed: `پرداخت انجام شد ولی ثبت سفارش ممکن نشد؛ مبلغ برگشت داده می‌شود. ${REFUND_NOTE}`,
  unknown_payment: `این پرداخت شناخته نشد. ${REFUND_NOTE}`,
  unknown_gateway: "درگاه پرداخت شناخته نشد.",
  test_payment_ok: "پرداخت آزمایشی ونداپی موفق بود؛ مبلغ آزمایشی برگشت داده شد و سفارش واقعی ساخته نشد.",
};

export default function CheckoutPage() {
  const { token, loading: authLoading } = useAuth();
  const [step, setStep] = useState(0);
  const [address, setAddress] = useState<Address>(EMPTY_ADDRESS);
  const [addressId, setAddressId] = useState<number | null>(null);
  // Checkout pays only the active shopping mode's cart; switching the mode reloads it and restarts the steps.
  const [mode] = useShoppingMode();
  const modeLabel = MODES.find((m) => m.key === mode)?.label ?? "شخصی";
  const [method, setMethod] = useState<PaymentMethod>("card");
  const [cart, setCart] = useState<Cart | null>(null);
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [redeemCoins, setRedeemCoins] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [paymentResult, setPaymentResult] = useState<string | null>(null);

  // The bank returns here with ?payment=failed&reason=… when no order could be created.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("payment") !== "failed") return;
    setPaymentResult(PAYMENT_FAILURE_MESSAGES[params.get("reason") ?? ""] ?? PAYMENT_FAILURE_MESSAGES.payment_failed);
  }, []);

  useEffect(() => {
    if (authLoading || !token) return;
    let off = false;
    setCart(null); setQuote(null); setLoadError(null); setStep(0); setRedeemCoins(0);
    Promise.all([cartApi.get(token), checkoutApi.quote(token)])
      .then(([c, q]) => {
        if (off) return;
        setCart(c);
        setQuote(q);
      })
      .catch((e) => { if (!off) setLoadError(e instanceof ApiError ? e.message : "خطا در دریافت اطلاعات تسویه‌حساب"); });
    return () => { off = true; };
  }, [token, authLoading, mode]);

  if (!authLoading && !token) {
    return (
      <div className="internal-page container-page py-24 text-center">
        <h2 className="text-lg font-bold text-neutral-900 mb-2">برای تسویه‌حساب وارد شوید</h2>
        <Link href="/login?next=/checkout" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-coral text-white font-semibold text-sm hover:brightness-95 transition-[filter] mt-2">
          ورود به حساب کاربری
        </Link>
      </div>
    );
  }

  if (loadError) {
    return <div className="internal-page container-page py-24 text-center text-danger-600">{loadError}</div>;
  }

  if (!cart || !quote) {
    return (
      <div className="internal-page container-page py-6 md:py-8 max-w-5xl">
        <div className="card p-6 h-96 animate-pulse bg-neutral-100" />
      </div>
    );
  }

  if (cart.items.length === 0) {
    return (
      <div className="internal-page container-page py-24 text-center">
        <h2 className="text-lg font-bold text-neutral-900 mb-2">سبد خرید شما خالی است</h2>
        <Link href="/search" className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-brand-coral text-white font-semibold text-sm hover:brightness-95 transition-[filter] mt-2">
          مشاهده محصولات
        </Link>
      </div>
    );
  }

  const shippingFree = quote.cart.shipping_fee_minor === 0;

  return (
    <div className="internal-page container-page py-6 md:py-8 max-w-6xl">
      <nav className="flex items-center gap-1.5 text-xs text-ink-muted mb-5" aria-label="مسیر صفحه">
        <Link href="/" className="hover:text-brand-navy">صفحه اصلی</Link>
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
        <Link href="/cart" className="hover:text-brand-navy">سبد خرید</Link>
        <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
        <span className="font-bold text-brand-navy" aria-current="page">تسویه‌حساب</span>
      </nav>

      <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-xl font-black text-brand-navy md:text-3xl">تکمیل خرید و تسویه‌حساب</h1>
        <p className="text-xs text-neutral-600 md:text-sm">حالت خرید: <b>{modeLabel}</b> — فقط سبد همین حالت پرداخت می‌شود.</p>
      </div>
      {paymentResult && (
        <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-danger-50 p-4 text-sm leading-7 text-danger-700">
          {paymentResult}
        </div>
      )}
      <CheckoutStepper step={step} steps={STEPS} />

      <div className="grid grid-cols-1 items-start lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          {step === 0 && (
            <AddressStep address={address} onChange={setAddress} onNext={() => setStep(1)} fieldErrors={{}}
              token={token!} savedId={addressId} onSavedId={setAddressId}
              mobileTotal={formatPrice(quote.final_payable_minor)}
              extra={
                <SectionCard icon={<Truck />} title="شیوه و هزینهٔ ارسال" action={<Chip>زمان تحویل: توافقی، پس از ثبت سفارش هماهنگ می‌شود</Chip>}>
                  <OptionCard as="div" selected className="cursor-default items-center">
                    <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl bg-warm-peach text-cta"><Truck className="h-5 w-5" aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <b className="block text-mm-text">ارسال سفارش به نشانی انتخاب‌شده</b>
                      <span className="block text-xs leading-6 text-neutral-500">هزینهٔ ارسال را سرور برای همین سبد محاسبه کرده است.</span>
                    </span>
                    <span className={cn("whitespace-nowrap text-sm font-black tabular-nums", shippingFree ? "text-success-700" : "text-mm-text")}>
                      {shippingFree ? "رایگان" : formatPrice(quote.cart.shipping_fee_minor)}
                    </span>
                  </OptionCard>
                </SectionCard>
              } />
          )}
          {step === 1 && (
            <PaymentStep quote={quote} method={method} onMethod={setMethod} onNext={() => setStep(2)} onBack={() => setStep(0)}
              token={token!} onCoins={(coins, q) => { setRedeemCoins(coins); setQuote(q); }} staffMode={mode === "staff"} cart={cart} />
          )}
          {step === 2 && (
            <ConfirmStep cart={cart} quote={quote} address={address} addressId={addressId} method={method} onBack={() => setStep(1)} token={token!} redeemCoins={redeemCoins} />
          )}
        </div>

        {/* Order summary sidebar (Stitch 24) — server-sourced totals from the same /checkout/quote the
            steps use; nothing is recomputed here. */}
        <aside className="space-y-4 lg:sticky lg:top-24">
          <SectionCard icon={<ReceiptText />} title="خلاصه سفارش" action={<Chip tone="yellow">{toPersianNum(cart.item_count)} کالا</Chip>}>
            <div className="max-h-72 space-y-3 overflow-y-auto">
              {cart.items.map((item) => (
                <div key={item.product_id} className="flex items-center gap-3">
                  <ItemThumb src={item.image_url} alt={item.title_fa} emoji={item.image_emoji} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-1 text-sm text-neutral-800">{item.title_fa}</p>
                    <p className="text-xs text-neutral-500">تعداد: {toPersianNum(item.quantity)}</p>
                  </div>
                  <span className="flex-shrink-0 text-sm font-bold tabular-nums">{formatPrice(item.line_total_minor)}</span>
                </div>
              ))}
            </div>
            <div className="mt-4 space-y-2.5 border-t border-neutral-100 pt-4 text-sm">
              <TotalsRow label="جمع کالاها" value={formatPrice(quote.cart.subtotal_minor)} />
              {!!quote.redeem_discount_minor && (
                <TotalsRow tone="success" label="تخفیف ۶۰کوین (در جمع کالاها)" value={`−${formatPrice(quote.redeem_discount_minor)}`} />
              )}
              {!!quote.recurring_discount_minor && (
                <TotalsRow tone="success" label="تخفیف خرید دوره‌ای (در جمع کالاها)" value={`−${formatPrice(quote.recurring_discount_minor)}`} />
              )}
              <TotalsRow label="هزینهٔ ارسال" value={shippingFree ? "رایگان" : formatPrice(quote.cart.shipping_fee_minor)} tone={shippingFree ? "success" : "default"} />
              <TotalsRow label={`مالیات بر ارزش افزوده (٪${toPersianNum((quote.tax_rate_bps / 100).toFixed(0))})`} value={formatPrice(quote.tax_minor)} />
            </div>
            <div className="mt-3 flex items-baseline justify-between rounded-xl bg-warm-cream px-3 py-3 font-black text-brand-navy">
              <span>مبلغ قابل پرداخت</span>
              <span className="text-lg tabular-nums">{formatPrice(quote.final_payable_minor)}</span>
            </div>
            <p className="mt-3 flex items-start gap-1.5 text-2xs leading-5 text-neutral-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 flex-shrink-0 text-petrol" aria-hidden />
              هنگام ثبت سفارش، همهٔ مبالغ دوباره در سرور محاسبه می‌شود؛ سهم اعتبار، کوین و کیف پول رفاهی در مرحلهٔ تأیید نمایش داده می‌شود.
            </p>
          </SectionCard>

          <Link href="/cart" className="flex items-center gap-3 rounded-2xl border border-sun/60 bg-sun-soft p-4 text-sm transition-colors hover:border-sun">
            <FileText className="h-5 w-5 flex-shrink-0 text-petrol" aria-hidden />
            <span className="min-w-0 flex-1">
              <b className="block text-mm-text">پیش‌فاکتور لازم دارید؟</b>
              <span className="block text-xs text-neutral-500">از صفحهٔ سبد خرید، پیش‌فاکتور همین سبد را دریافت کنید.</span>
            </span>
            <ArrowLeft className="h-4 w-4 text-neutral-400" aria-hidden />
          </Link>
        </aside>
      </div>
    </div>
  );
}

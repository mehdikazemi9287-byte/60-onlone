"use client";
// /wallet — Stitch screen 70 (mobile) with a derived desktop layout.
// There is NO personal top-up wallet in the backend. This page shows only real balances:
//   • organizational / staff credit: GET /me/credit (+ /me/credit/transactions)  — customer role only
//   • 60Coin loyalty balance:       GET /me/loyalty (+ /me/loyalty/transactions) — any signed-in user
// A personal wallet (top-up / withdraw) is labelled «به‌زودی» pending the owner's decision.
// Stitch blocks with no API (VandaPay BNPL instalments, Shaparak auto-refund alert, coin cash value) are not rendered.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft, ArrowUpRight, BadgeCheck, Building2, Coins, CreditCard, History, Info, Lock, RefreshCw, Wallet, ArrowLeft,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { OrgInvitations } from "@/components/account/OrgInvitations";
import { cn, faDate, formatPrice, toPersianNum } from "@/lib/utils";
import { Crumbs, LoginPrompt, PersonalPage, SoonBadge, pBtnSoft, pCard } from "./PersonalShell";

type Allocation = {
  id: number; reference?: string; status: string; organization_name?: string | null;
  available?: string; available_minor: number; allocated_minor?: number; consumed_minor?: number; reserved_minor?: number;
  expires_at?: string | null; valid_from?: string | null;
};
type Credit = {
  has_organization?: boolean;
  total_available: string; total_available_minor?: number; total_reserved: string; total_reserved_minor?: number;
  currency: string; allocations: Allocation[];
};
type Loyalty = { balance_coins: number; tier: { name_fa: string } | null };
type CreditTx = { id: number; reference: string; entry_type: string; amount_minor: number; order_number: string | null; note: string | null; created_at: string; allocation_reference?: string };
type CoinTx = { id: number; reference: string; entry_type: string; amount_coins: number; source: string | null; note: string | null; created_at: string };
type Row = { key: string; kind: "credit" | "coin"; title: string; sub: string; amount: string; sign: 1 | -1 | 0; ts: number; ref: string; link?: string };

const ALLOC_STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: "فعال", cls: "bg-emerald-50 text-emerald-700" },
  expired: { label: "منقضی", cls: "bg-neutral-100 text-neutral-600" },
  revoked: { label: "لغوشده", cls: "bg-red-50 text-red-700" },
};
const CREDIT_ENTRY: Record<string, { label: string; sign: 1 | -1 | 0 }> = {
  allocation: { label: "تخصیص اعتبار سازمانی", sign: 1 },
  reservation: { label: "رزرو اعتبار برای سفارش", sign: 0 },
  release: { label: "آزادسازی رزرو", sign: 0 },
  capture: { label: "مصرف اعتبار در سفارش", sign: -1 },
  adjustment: { label: "اصلاح اعتبار توسط سازمان", sign: 0 },
};
const COIN_ENTRY: Record<string, string> = { earn: "دریافت ۶۰کوین", redeem: "استفادهٔ ۶۰کوین", expire: "انقضای ۶۰کوین", adjustment: "اصلاح ۶۰کوین" };

const ts = (v: string) => { const d = new Date(v.includes("T") ? v : v.replace(" ", "T") + "Z"); return Number.isNaN(d.getTime()) ? 0 : d.getTime(); };

export function StaffWallet() {
  const { user, token, loading } = useAuth();
  const isCustomer = user?.role === "customer";
  const [credit, setCredit] = useState<Credit | null>(null);
  const [loyalty, setLoyalty] = useState<Loyalty | null>(null);
  const [creditTx, setCreditTx] = useState<CreditTx[]>([]);
  const [creditPage, setCreditPage] = useState(1);
  const [creditPages, setCreditPages] = useState(1);
  const [coinTx, setCoinTx] = useState<CoinTx[]>([]);
  const [filter, setFilter] = useState<"all" | "credit" | "coin">("all");
  const [error, setError] = useState("");
  const [txLoaded, setTxLoaded] = useState(false);

  useEffect(() => {
    if (!token) return;
    setError("");
    const jobs: Promise<unknown>[] = [];
    if (isCustomer) {
      jobs.push(apiRequest<Credit>("/me/credit", { token }).then(setCredit).catch((e) => setError(e.message)));
      jobs.push(apiRequest<{ items: CreditTx[]; total_pages: number }>("/me/credit/transactions?page=1", { token })
        .then((r) => { setCreditTx(r.items); setCreditPages(r.total_pages || 1); setCreditPage(1); }).catch(() => setCreditTx([])));
    }
    jobs.push(apiRequest<Loyalty>("/me/loyalty", { token }).then(setLoyalty).catch(() => setLoyalty(null)));
    jobs.push(apiRequest<{ items: CoinTx[] }>("/me/loyalty/transactions?page=1", { token }).then((r) => setCoinTx(r.items)).catch(() => setCoinTx([])));
    Promise.allSettled(jobs).then(() => setTxLoaded(true));
  }, [token, isCustomer]);

  const moreCredit = useCallback(() => {
    if (!token) return;
    const next = creditPage + 1;
    apiRequest<{ items: CreditTx[]; total_pages: number }>(`/me/credit/transactions?page=${next}`, { token })
      .then((r) => { setCreditTx((p) => [...p, ...r.items]); setCreditPage(next); setCreditPages(r.total_pages || next); })
      .catch((e) => setError(e.message));
  }, [token, creditPage]);

  const rows: Row[] = useMemo(() => {
    const a: Row[] = creditTx.map((t) => {
      const m = CREDIT_ENTRY[t.entry_type] ?? { label: t.entry_type, sign: 0 as const };
      const sign = t.entry_type === "adjustment" ? (t.amount_minor > 0 ? 1 : t.amount_minor < 0 ? -1 : 0) : m.sign;
      return {
        key: `c${t.id}`, kind: "credit", title: m.label, ts: ts(t.created_at), ref: t.reference, sign,
        sub: [faDate(t.created_at), t.order_number ? `سفارش ${t.order_number}` : null, t.note].filter(Boolean).join(" • "),
        amount: formatPrice(Math.abs(t.amount_minor)),
        link: t.order_number ? `/orders/${t.order_number}` : undefined,
      };
    });
    const b: Row[] = coinTx.map((t) => ({
      key: `k${t.id}`, kind: "coin", title: COIN_ENTRY[t.entry_type] ?? t.entry_type, ts: ts(t.created_at), ref: t.reference,
      sign: t.amount_coins > 0 ? 1 : t.amount_coins < 0 ? -1 : 0,
      sub: [faDate(t.created_at), t.note].filter(Boolean).join(" • "),
      amount: `${Math.abs(t.amount_coins).toLocaleString("fa-IR")} کوین`,
    }));
    return [...a, ...b].filter((r) => filter === "all" || r.kind === filter).sort((x, y) => y.ts - x.ts);
  }, [creditTx, coinTx, filter]);

  if (loading) return <PersonalPage><div className="h-40 animate-pulse rounded-lg bg-black/5" /></PersonalPage>;
  if (!user) return <LoginPrompt title="برای مشاهدهٔ اعتبار و کیف پول وارد شوید" next="/wallet" />;

  const allocations = credit?.allocations ?? [];
  const availableMinor = credit?.total_available_minor ?? allocations.filter((a) => a.status === "active").reduce((s, a) => s + a.available_minor, 0);
  const reservedMinor = credit?.total_reserved_minor ?? allocations.filter((a) => a.status === "active").reduce((s, a) => s + (a.reserved_minor ?? 0), 0);

  return (
    <PersonalPage>
      <Crumbs items={[{ href: "/", label: "خانه" }, { href: "/account", label: "حساب کاربری" }, { label: "مرکز مالی" }]} />
      {token && <div className="mb-4"><OrgInvitations token={token} /></div>}

      <div className="mb-4 flex flex-col gap-3 md:mb-5 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-mm-navy text-white" aria-hidden><Wallet className="h-6 w-6" /></span>
          <div>
            <h1 className="text-lg font-black text-mm-text md:text-[26px] md:leading-[1.4]">مرکز مالی و اعتبار</h1>
            <p className="text-xs text-mm-muted md:text-sm">اعتبار سازمانی پرسنل و ۶۰کوین شما — فقط مانده‌های ثبت‌شده در سرور</p>
          </div>
        </div>
        {/* Segmented switch from Stitch: staff credit is live; the personal wallet does not exist yet. */}
        <div className={cn(pCard, "grid grid-cols-2 gap-1 p-1 md:inline-grid")} role="group" aria-label="نوع کیف پول">
          <span aria-current="page" className="inline-flex min-h-10 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-mm-navy px-2 text-xs font-bold text-white md:text-sm">
            <Building2 className="h-4 w-4" aria-hidden />اعتبار رفاهی پرسنلی
          </span>
          <span aria-disabled="true" className="inline-flex min-h-10 cursor-not-allowed items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-xs font-bold text-mm-muted md:text-sm">
            <Lock className="h-3.5 w-3.5" aria-hidden />کیف پول شخصی<SoonBadge className="px-1.5" />
          </span>
        </div>
      </div>

      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="space-y-4 lg:col-span-5">
          {/* Hero balance card */}
          <section className="overflow-hidden rounded-lg bg-gradient-to-br from-mm-navy to-mm-deep p-4 text-white md:p-6" aria-label="مانده‌ها">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15" aria-hidden><CreditCard className="h-5 w-5" /></span>
                <div>
                  <p className="text-xs text-white/70">اعتبار سازمانی قابل استفاده</p>
                  <p className="text-sm font-bold">کیف اعتبار ۶۰آنلاین</p>
                </div>
              </div>
              {isCustomer && credit && (
                <span className={cn("rounded-full px-3 py-1 text-[11px] font-bold", credit.has_organization ? "bg-white/15" : "bg-white/10 text-white/70")}>
                  {credit.has_organization ? "عضو سازمان" : "بدون عضویت سازمانی"}
                </span>
              )}
            </div>
            <div className="mt-5">
              {!isCustomer ? (
                <p className="text-sm text-white/80">اعتبار کارکنان برای حساب مشتری قابل مشاهده است.</p>
              ) : credit ? (
                <>
                  <p className="text-[28px] font-black tabular-nums leading-tight md:text-[34px]">{formatPrice(availableMinor)}</p>
                  <p className="mt-1 text-xs text-white/70">رزروشده برای سفارش‌های در جریان: <span className="tabular-nums">{formatPrice(reservedMinor)}</span></p>
                </>
              ) : !error ? (
                <div className="h-10 w-48 animate-pulse rounded-lg bg-white/15" role="status" aria-label="در حال دریافت اعتبار" />
              ) : null}
            </div>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <Link href="/60coin" className="rounded-lg bg-white/10 p-3 transition hover:bg-white/15">
                <span className="flex items-center gap-1 text-xs font-bold text-honey"><Coins className="h-4 w-4" aria-hidden />باشگاه ۶۰کوین</span>
                <span className="mt-1 block text-base font-black tabular-nums">{loyalty ? `${loyalty.balance_coins.toLocaleString("fa-IR")} کوین` : "—"}</span>
                <span className="mt-0.5 block text-[11px] text-white/70">{loyalty?.tier?.name_fa ? `سطح: ${loyalty.tier.name_fa}` : "سطحی ثبت نشده"}</span>
              </Link>
              <div className="rounded-lg bg-white/10 p-3">
                <span className="flex items-center gap-1 text-xs font-bold text-white/85"><Building2 className="h-4 w-4" aria-hidden />تخصیص‌های فعال</span>
                <span className="mt-1 block text-base font-black tabular-nums">{isCustomer && credit ? toPersianNum(allocations.filter((a) => a.status === "active").length) : "—"}</span>
                <span className="mt-0.5 block text-[11px] text-white/70">از {isCustomer && credit ? toPersianNum(allocations.length) : "—"} تخصیص ثبت‌شده</span>
              </div>
            </div>
          </section>

          {/* Top-up / withdraw: not available — no personal wallet in the backend */}
          <div className="grid grid-cols-2 gap-2">
            <button type="button" disabled className={cn(pBtnSoft, "cursor-not-allowed gap-1.5 whitespace-nowrap px-2 text-xs md:text-sm")} aria-describedby="wallet-soon-note"><ArrowDownLeft className="h-4 w-4" aria-hidden />شارژ آنلاین<SoonBadge /></button>
            <button type="button" disabled className={cn(pBtnSoft, "cursor-not-allowed gap-1.5 whitespace-nowrap px-2 text-xs md:text-sm")} aria-describedby="wallet-soon-note"><ArrowUpRight className="h-4 w-4" aria-hidden />برداشت<SoonBadge /></button>
          </div>
          <p id="wallet-soon-note" className="flex items-start gap-2 rounded-lg bg-honey-tint p-3 text-xs leading-6 text-[#6B4F12]">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            کیف پول شخصی (شارژ و برداشت) هنوز راه‌اندازی نشده و در انتظار تصمیم نهایی است. مبالغ این صفحه فقط اعتبار تخصیص‌یافتهٔ سازمان شما و ۶۰کوین است.
          </p>

          {/* Staff welfare allocations */}
          {isCustomer && credit && (
            <section className={cn(pCard, "p-4 md:p-5")} aria-label="تخصیص‌های اعتبار سازمانی">
              <h2 className="mb-1 flex items-center gap-2 text-sm font-black text-mm-navy"><BadgeCheck className="h-4 w-4" aria-hidden />کارت اعتبار رفاهی پرسنل</h2>
              <p className="mb-3 text-xs text-mm-muted">استفاده از اعتبار تابع شرایط تخصیص و تأیید سبد است.</p>
              {!allocations.length ? (
                <p className="rounded-lg bg-[#F5F7FA] p-4 text-center text-sm text-mm-muted">تخصیص اعتباری ثبت نشده است.</p>
              ) : (
                <ul className="space-y-3">
                  {allocations.map((a) => {
                    const st = ALLOC_STATUS[a.status] ?? { label: a.status, cls: "bg-neutral-100 text-neutral-600" };
                    return (
                      <li key={a.id} className="rounded-lg border border-[#E3E8EE] p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-mm-text">{a.organization_name ?? "سازمان"}</p>
                            <p className="text-[11px] text-mm-muted" dir="ltr">{a.reference ?? `#${a.id}`}</p>
                          </div>
                          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold", st.cls)}>{st.label}</span>
                        </div>
                        <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                          <div className="rounded-lg bg-[#F5F7FA] p-2"><dt className="text-mm-muted">ماندهٔ قابل استفاده</dt><dd className="mt-0.5 font-black tabular-nums text-mm-navy">{formatPrice(a.available_minor)}</dd></div>
                          {a.allocated_minor != null && <div className="rounded-lg bg-[#F5F7FA] p-2"><dt className="text-mm-muted">کل تخصیص</dt><dd className="mt-0.5 font-bold tabular-nums text-mm-text">{formatPrice(a.allocated_minor)}</dd></div>}
                          {a.consumed_minor != null && <div className="rounded-lg bg-[#F5F7FA] p-2"><dt className="text-mm-muted">مصرف‌شده</dt><dd className="mt-0.5 font-bold tabular-nums text-mm-text">{formatPrice(a.consumed_minor)}</dd></div>}
                          {a.expires_at && <div className="rounded-lg bg-[#F5F7FA] p-2"><dt className="text-mm-muted">اعتبار تا</dt><dd className="mt-0.5 font-bold text-mm-text">{faDate(a.expires_at)}</dd></div>}
                        </dl>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
        </div>

        {/* Transactions */}
        <section className={cn(pCard, "p-4 md:p-5 lg:col-span-7")} aria-label="گردش اعتبار و ۶۰کوین">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-black text-mm-navy md:text-base"><History className="h-4 w-4" aria-hidden />گردش اعتبار و تراکنش‌ها</h2>
            <Link href="/60coin" className="text-xs font-bold text-mm-blue">جزئیات ۶۰کوین</Link>
          </div>
          <div className="-mx-1 mb-4 flex gap-2 overflow-x-auto px-1">
            {([["all", "همه"], ...(isCustomer ? [["credit", "اعتبار سازمانی"]] : []), ["coin", "۶۰کوین"]] as [typeof filter, string][]).map(([id, label]) => (
              <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}
                className={cn("min-h-9 shrink-0 rounded-full px-4 text-xs font-bold transition", filter === id ? "bg-mm-navy text-white" : "bg-[#EEF2F6] text-mm-navy hover:bg-[#E3E9F0]")}>{label}</button>
            ))}
          </div>
          {!txLoaded ? <div className="h-40 animate-pulse rounded-lg bg-black/5" /> : !rows.length ? (
            <p className="rounded-lg bg-[#F5F7FA] p-6 text-center text-sm text-mm-muted">گردشی ثبت نشده است.</p>
          ) : (
            <ul className="space-y-3">
              {rows.map((r) => (
                <li key={r.key} className="rounded-lg border border-[#E3E8EE] p-3">
                  <div className="flex items-start gap-3">
                    <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
                      r.sign > 0 ? "bg-emerald-50 text-emerald-700" : r.sign < 0 ? "bg-honey-tint text-[#8A6516]" : "bg-[#EEF2F6] text-mm-navy")} aria-hidden>
                      {r.kind === "coin" ? <Coins className="h-5 w-5" /> : r.sign > 0 ? <ArrowDownLeft className="h-5 w-5" /> : r.sign < 0 ? <ArrowUpRight className="h-5 w-5" /> : <RefreshCw className="h-5 w-5" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-mm-text">{r.title}</p>
                        <p className={cn("flex shrink-0 items-center gap-0.5 text-sm font-black tabular-nums", r.sign > 0 ? "text-emerald-700" : r.sign < 0 ? "text-[#8A6516]" : "text-mm-navy")}>
                          {r.sign !== 0 && <span aria-hidden>{r.sign > 0 ? "+" : "−"}</span>}
                          {r.sign !== 0 && <span className="sr-only">{r.sign > 0 ? "افزایش" : "کاهش"}</span>}
                          <span>{r.amount}</span>
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs leading-5 text-mm-muted">{r.sub}</p>
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-full bg-[#EEF2F6] px-2 py-0.5 text-[11px] text-mm-navy">{r.kind === "coin" ? "۶۰کوین" : "اعتبار سازمانی"} · <span dir="ltr">{r.ref}</span></span>
                        {r.link && <Link href={r.link} className="inline-flex items-center gap-1 text-xs font-bold text-mm-blue">مشاهدهٔ سفارش<ArrowLeft className="h-3.5 w-3.5" aria-hidden /></Link>}
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {isCustomer && filter !== "coin" && creditPage < creditPages && (
            <button type="button" onClick={moreCredit} className={cn(pBtnSoft, "mt-4 w-full")}>نمایش گردش‌های قدیمی‌تر اعتبار</button>
          )}
        </section>
      </div>
    </PersonalPage>
  );
}

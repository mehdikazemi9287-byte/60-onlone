"use client";
// 2026-12-08 wave 1: palette aligned to the Stitch 12-07 harmonized customer screens (warm-* / petrol / cta tokens).
// /60club (Stitch 95, desktop) and /60coin (Stitch 96, mobile) — replaces the 60club/60coin branches of
// AccountPanel (which still serves /account and /wallet). Same auth gate, endpoints, errors and paging.
import Link from "next/link";
import { ArrowLeftRight, History, Receipt } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { OrgInvitations } from "@/components/account/OrgInvitations";
import { cn } from "@/lib/utils";
import { PAGE_SIZE, fa, useLoyalty } from "./useLoyalty";
import { BalanceCard, CARD, EntryLedger, GuestGate, HowCoinsWork, MoreLink, PRIMARY, SECONDARY, SectionTitle, SpinSoon, TierLadder, TierProgress } from "./LoyaltyParts";

type Section = "60club" | "60coin";
const TITLES: Record<string, string> = { account: "حساب من", wallet: "اعتبار سازمانی", "60coin": "60Coin", "60club": "60Club" };
const WRAP = "mx-auto flex w-full max-w-[1360px] flex-col gap-6 px-4 py-6 md:gap-8 md:px-10 md:py-8";

export default function LoyaltyPage({ section }: { section: Section }) {
  const { user } = useAuth();
  // Re-mount on account switch so one user's coins never flash for another (same as AccountPanel).
  return <LoyaltyBody key={user?.id ?? "guest"} section={section} />;
}

function AccountNav({ section, role }: { section: Section; role?: string }) {
  const link = "shrink-0 rounded-full px-3.5 py-2 text-sm font-bold transition";
  return (
    <nav aria-label="بخش‌های حساب کاربری" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
      {Object.entries(TITLES).map(([path, title]) => (
        <Link key={path} href={"/" + path} aria-current={path === section ? "page" : undefined}
          className={cn(link, path === section ? "bg-petrol text-white" : "bg-white text-mm-navy ring-1 ring-[#E3E8EE] hover:ring-petrol")}>{title}</Link>
      ))}
      {[["/requests", "درخواست‌ها"], ["/orders", "سفارش‌ها"], ["/me/addresses", "دفترچهٔ نشانی"], ["/notifications", "اعلان‌ها"], ["/benefits", "مزایای کارکنان"], ["/pack-builder", "سبدت رو خودت بچین"], ["/org", "سازمان"]].map(([href, label]) => (
        <Link key={href} href={href} className={cn(link, "bg-white text-mm-muted ring-1 ring-[#E3E8EE] hover:text-mm-navy")}>{label}</Link>
      ))}
      {role === "supplier" && <Link href="/supplier" className={cn(link, "bg-white text-mm-muted ring-1 ring-[#E3E8EE]")}>پنل تأمین‌کننده</Link>}
      {role === "admin" && <>
        <Link href="/admin" className={cn(link, "bg-white text-mm-muted ring-1 ring-[#E3E8EE]")}>مدیریت کالا</Link>
        <Link href="/crm" className={cn(link, "bg-white text-mm-muted ring-1 ring-[#E3E8EE]")}>پیگیری مشتریان</Link>
      </>}
    </nav>
  );
}

function LoyaltyBody({ section }: { section: Section }) {
  const { user, token, loading } = useAuth();
  const { loyalty, tiers, entries, page, setPage, total, error } = useLoyalty(token, section === "60coin");

  if (loading) return <p className="p-8" role="status">در حال بررسی ورود…</p>;
  if (!user) return <GuestGate section={section} title={section === "60club" ? "باشگاه مشتریان ۶۰کلاب" : "۶۰کوین"} />;

  const initials = (user.full_name || "").trim().slice(0, 1) || "۶۰";
  const header = (
    <>
      <AccountNav section={section} role={user.role} />
      {token && <OrgInvitations token={token} />}
      {error && <p role="alert" className="rounded-xl border border-[#F4C7C3] bg-[#FDECEF] p-4 text-sm text-[#B42318]">{error}</p>}
    </>
  );

  if (section === "60club") {
    return (
      <div className="bg-warm-cream" dir="rtl">
        <main className={WRAP}>
          {header}
          {/* Hero band — Stitch 95: member card + balance card */}
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <section aria-labelledby="club-title" className={cn(CARD, "flex flex-col gap-5 p-5 md:p-6")}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-petrol text-2xl font-black text-honey" aria-hidden>{initials}</span>
                  <div>
                    <h1 id="club-title" className="text-xl font-black text-mm-text md:text-2xl">{user.full_name}</h1>
                    <p className="mt-1 text-sm text-mm-muted">به باشگاه وفاداری ۶۰کلاب خوش آمدید</p>
                  </div>
                </div>
                <div className="flex items-center gap-3 rounded-xl bg-warm-cream px-4 py-3">
                  <span className="text-xs text-mm-muted">سطح کنونی</span>
                  <b className="text-base font-black text-mm-navy">{loyalty ? (loyalty.tier?.name_fa ?? "سطحی تخصیص داده نشده است") : "…"}</b>
                </div>
              </div>
              {loyalty ? <TierProgress loyalty={loyalty} tiers={tiers} /> : !error && <p role="status" className="text-sm text-mm-muted">در حال دریافت اطلاعات باشگاه…</p>}
            </section>
            {loyalty && (
              <BalanceCard loyalty={loyalty}>
                <Link href="/60coin" className={cn(PRIMARY, "min-w-[140px] flex-1 whitespace-nowrap")}><History className="h-4 w-4" aria-hidden />گردش حساب سکه</Link>
                <Link href="/cart" className="inline-flex min-h-11 min-w-[140px] flex-1 items-center whitespace-nowrap justify-center gap-1.5 rounded-xl bg-white/10 px-4 text-sm font-bold text-white hover:bg-white/20"><ArrowLeftRight className="h-4 w-4" aria-hidden />استفاده در خرید</Link>
              </BalanceCard>
            )}
          </div>

          {/* Row 2 — Stitch: wheel + missions. Wheel has no API (به‌زودی); missions replaced by the real rules. */}
          <div className="grid gap-5 lg:grid-cols-[1fr_1.6fr]">
            <SpinSoon />
            <div className={cn(CARD, "p-5 md:p-6")}><HowCoinsWork /></div>
          </div>

          <TierLadder tiers={tiers} currentId={loyalty?.tier?.id} />

          {loyalty && (
            <section aria-labelledby="club-ledger">
              <SectionTitle icon={Receipt} id="club-ledger" title="دفترچهٔ گردش سکه‌ها" sub="آخرین دریافت‌ها، استفاده‌ها و انقضای سکه‌های شما" action={<MoreLink href="/60coin">مشاهدهٔ همهٔ تراکنش‌ها</MoreLink>} />
              <div className={cn(CARD, "overflow-hidden")}><EntryLedger entries={loyalty.recent_entries} /></div>
            </section>
          )}
        </main>
      </div>
    );
  }

  // 60coin — Stitch 96 (mobile); desktop derives a two-column layout in the same language.
  return (
    <div className="bg-warm-cream" dir="rtl">
      <main className={WRAP}>
        {header}
        <h1 className="sr-only">60Coin</h1>
        <div className="grid items-start gap-5 lg:grid-cols-[1fr_1.5fr]">
          <div className="flex flex-col gap-5">
            {loyalty ? (
              <BalanceCard loyalty={loyalty}>
                <div className="w-full">
                  <p className="mb-2 text-sm text-white/75">سطح فعلی: <b className="text-white">{loyalty.tier?.name_fa ?? "سطحی تخصیص داده نشده است"}</b></p>
                  <TierProgress loyalty={loyalty} tiers={tiers} dark />
                </div>
                <Link href="/cart" className={cn(PRIMARY, "min-w-[140px] flex-1 whitespace-nowrap")}><ArrowLeftRight className="h-4 w-4" aria-hidden />استفاده در خرید</Link>
                <Link href="/60club" className="inline-flex min-h-11 min-w-[140px] flex-1 items-center whitespace-nowrap justify-center rounded-xl bg-white/10 px-4 text-sm font-bold text-white hover:bg-white/20">مزایای سطح‌ها</Link>
              </BalanceCard>
            ) : !error && <p role="status" className={cn(CARD, "p-5 text-sm text-mm-muted")}>در حال دریافت موجودی…</p>}
            <SpinSoon />
          </div>
          <section aria-labelledby="coin-history">
            <SectionTitle icon={Receipt} id="coin-history" title="گردش امتیازات" sub={total ? `${fa(total)} تراکنش ثبت‌شده` : undefined} />
            <div className={cn(CARD, "overflow-hidden")}>
              {entries === null ? <p role="status" className="p-6 text-center text-sm text-mm-muted">در حال دریافت گردش کوین…</p> : <EntryLedger entries={entries} />}
              <nav aria-label="صفحه‌بندی گردش کوین" className="flex items-center justify-between gap-3 border-t border-warm-beige px-4 py-3">
                <button type="button" className={cn(SECONDARY, "disabled:cursor-not-allowed disabled:opacity-40")} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</button>
                <span className="text-sm tabular-nums text-mm-muted">صفحهٔ {fa(page)}</span>
                <button type="button" className={cn(SECONDARY, "disabled:cursor-not-allowed disabled:opacity-40")} disabled={page * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>بعدی</button>
              </nav>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

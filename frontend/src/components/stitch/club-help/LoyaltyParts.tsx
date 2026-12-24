"use client";
// 2026-12-08 wave 1: palette aligned to the Stitch 12-07 harmonized customer screens (warm-* / petrol / cta tokens).
// Shared building blocks for /60club (Stitch 95) and /60coin (Stitch 96). Every number comes from
// /me/loyalty, /loyalty/tiers or /me/loyalty/transactions; elements of the Stitch screens with no
// backing API (spin wheel, missions, rewards catalog, cash value, Excel export) are «به‌زودی» or hidden.
import Link from "next/link";
import { Award, ChevronLeft, Coins, Dices, History, LogIn, Medal, ShoppingBag, Sparkles, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import { ENTRY_LABEL, SOURCE_LABEL, fa, signedText, type CoinEntry, type Loyalty, type Tier } from "./useLoyalty";

export const CARD = "rounded-2xl bg-white shadow-[0_1px_6px_rgba(17,24,39,0.06)] ring-1 ring-[#E3E8EE]";
export const BTN = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold transition";
export const PRIMARY = `${BTN} bg-honey text-mm-deep hover:bg-honey-hover`;
export const SECONDARY = `${BTN} border border-petrol/20 bg-white text-mm-navy hover:border-petrol`;

export function SectionTitle({ icon: Icon, title, sub, id, action }: { icon: typeof Coins; title: string; sub?: string; id?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warm-sand text-petrol"><Icon className="h-5 w-5" aria-hidden /></span>
        <div>
          <h2 id={id} className="text-lg font-black text-mm-text md:text-xl">{title}</h2>
          {sub && <p className="mt-0.5 text-sm text-mm-muted">{sub}</p>}
        </div>
      </div>
      {action}
    </div>
  );
}

/** Navy balance card — Stitch «موجودی اندوخته سکه». */
export function BalanceCard({ loyalty, compact = false, children }: { loyalty: Loyalty; compact?: boolean; children?: React.ReactNode }) {
  return (
    <section aria-labelledby="coin-balance" className={cn("relative overflow-hidden rounded-2xl bg-mm-deep p-5 text-white md:p-6", compact && "p-5")}>
      <Coins className="pointer-events-none absolute -left-6 -bottom-8 h-40 w-40 text-white/[0.06]" aria-hidden />
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-honey text-mm-deep"><Coins className="h-5 w-5" aria-hidden /></span>
        <h2 id="coin-balance" className="text-sm font-bold text-white/85">موجودی سکه‌های فعال ۶۰کوین</h2>
      </div>
      <p className="mt-4 flex items-baseline gap-2">
        <b className="text-4xl font-black tabular-nums text-honey md:text-5xl">{fa(loyalty.balance_coins)}</b>
        <span className="text-sm font-bold text-white/80">سکه</span>
      </p>
      {children && <div className="relative mt-5 flex flex-wrap gap-2">{children}</div>}
    </section>
  );
}

/** Tier + progress to the next tier, from tier.lifetime_coins / next_tier / coins_to_next_tier. */
export function TierProgress({ loyalty, tiers, dark = false }: { loyalty: Loyalty; tiers: Tier[] | null; dark?: boolean }) {
  const t = loyalty.tier;
  const muted = dark ? "text-white/70" : "text-mm-muted";
  if (!t) {
    const first = tiers && tiers.length ? tiers[0] : null;
    return (
      <div className={cn("rounded-xl p-4", dark ? "bg-white/10" : "bg-warm-cream")}>
        <p className={cn("text-sm font-bold", dark ? "text-white" : "text-mm-text")}>هنوز سطحی برای حساب شما ثبت نشده است.</p>
        {first && (
          <p className={cn("mt-1 text-sm leading-7", muted)}>
            اولین سطح ۶۰کلاب «{first.name_fa}» است و با {fa(first.min_lifetime_coins)} سکهٔ کسب‌شده فعال می‌شود.
          </p>
        )}
      </div>
    );
  }
  const next = t.next_tier;
  const lifetime = t.lifetime_coins;
  const pct = next && lifetime != null && next.min_lifetime_coins > t.min_lifetime_coins
    ? Math.max(0, Math.min(100, Math.round(((lifetime - t.min_lifetime_coins) / (next.min_lifetime_coins - t.min_lifetime_coins)) * 100)))
    : 100;
  return (
    <div className={cn("rounded-xl p-4", dark ? "bg-white/10" : "bg-warm-cream")}>
      {next ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className={cn("font-bold", dark ? "text-white" : "text-mm-text")}>فاصله تا سطح «{next.name_fa}»</span>
            <span className={cn("tabular-nums", muted)}>٪{fa(pct)} تکمیل شده</span>
          </div>
          <div className={cn("mt-3 h-2.5 overflow-hidden rounded-full", dark ? "bg-white/15" : "bg-warm-sand")}
            role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`پیشرفت تا سطح ${next.name_fa}`}>
            <div className={cn("h-full rounded-full", dark ? "bg-honey" : "bg-petrol")} style={{ width: `${pct}%` }} />
          </div>
          <div className={cn("mt-2 flex flex-wrap justify-between gap-2 text-xs", muted)}>
            <span>{t.name_fa} ({fa(t.min_lifetime_coins)} سکه)</span>
            {t.coins_to_next_tier != null && <b className={dark ? "text-honey" : "text-mm-navy"}>{fa(t.coins_to_next_tier)} سکهٔ دیگر تا سطح بعد</b>}
            <span>{next.name_fa} ({fa(next.min_lifetime_coins)} سکه)</span>
          </div>
        </>
      ) : (
        <p className={cn("text-sm font-bold", dark ? "text-white" : "text-mm-text")}>شما در بالاترین سطح فعال ۶۰کلاب هستید.</p>
      )}
    </div>
  );
}

/** Stitch «گردونه» card. No spin/reward API exists, so it is an honest «به‌زودی» placeholder. */
export function SpinSoon({ className }: { className?: string }) {
  return (
    <section aria-labelledby="spin-soon" className={cn(CARD, "flex flex-col items-center p-5 text-center md:p-6", className)}>
      <div className="flex w-full items-center justify-between gap-2">
        <h2 id="spin-soon" className="flex items-center gap-2 text-lg font-black text-mm-text"><Dices className="h-5 w-5 text-petrol" aria-hidden />گردونهٔ شانس روزانه</h2>
        <span className="rounded-full bg-sun-soft px-3 py-1 text-xs font-bold text-[#8A6516]">به‌زودی</span>
      </div>
      <div className="my-6 flex h-36 w-36 items-center justify-center rounded-full border-[10px] border-dashed border-warm-beige bg-warm-cream" aria-hidden>
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white text-lg font-black text-mm-navy shadow">۶۰</span>
      </div>
      <p className="text-sm leading-7 text-mm-muted">گردونهٔ پاداش هنوز راه‌اندازی نشده است. پس از فعال‌شدن، از همین‌جا در دسترس خواهد بود.</p>
      <button type="button" disabled className={cn(BTN, "mt-4 w-full cursor-not-allowed bg-warm-sand text-mm-muted")}>به‌زودی</button>
    </section>
  );
}

/** Tier ladder from /loyalty/tiers (replaces the Stitch rewards catalog, which has no API). */
export function TierLadder({ tiers, currentId }: { tiers: Tier[] | null; currentId?: number | null }) {
  return (
    <section aria-labelledby="club-tiers">
      <SectionTitle icon={Trophy} id="club-tiers" title="سطوح باشگاه ۶۰کلاب" sub="سطح هر عضو بر اساس مجموع سکه‌های کسب‌شده تعیین می‌شود" />
      {tiers === null ? (
        <p role="status" className="text-sm text-mm-muted">در حال دریافت سطوح…</p>
      ) : tiers.length === 0 ? (
        <p className={cn(CARD, "p-5 text-sm text-mm-muted")}>سطح فعالی تعریف نشده است.</p>
      ) : (
        <div className={cn("grid gap-3 sm:grid-cols-2 md:gap-4", tiers.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
          {tiers.map((t, i) => {
            const current = t.id === currentId;
            return (
              <article key={t.id} className={cn(CARD, "flex flex-col p-4 md:p-5", current && "ring-2 ring-honey")} aria-current={current ? "true" : undefined}>
                <div className="flex items-center justify-between gap-2">
                  <span className={cn("flex h-11 w-11 items-center justify-center rounded-xl", current ? "bg-honey text-mm-deep" : "bg-warm-sand text-mm-navy")}>
                    {i === 0 ? <Medal className="h-5 w-5" aria-hidden /> : <Award className="h-5 w-5" aria-hidden />}
                  </span>
                  {current && <span className="rounded-full bg-petrol px-3 py-1 text-xs font-bold text-white">سطح شما</span>}
                </div>
                <h3 className="mt-3 text-base font-black text-mm-text md:mt-4">{t.name_fa}</h3>
                <p className="mt-1 text-sm text-mm-muted">حداقل سکهٔ کسب‌شده: <b className="tabular-nums text-mm-navy">{fa(t.min_lifetime_coins)}</b></p>
                {t.benefit_note_fa && <p className="mt-3 border-t border-warm-beige pt-3 text-sm leading-7 text-mm-text">{t.benefit_note_fa}</p>}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function entryTitle(e: CoinEntry) {
  return (e.source && SOURCE_LABEL[e.source]) || ENTRY_LABEL[e.entry_type]?.label || e.entry_type;
}
const dateText = (s: string) => new Date(s.replace(" ", "T") + (s.includes("Z") || s.includes("+") ? "" : "Z")).toLocaleString("fa-IR", { dateStyle: "short", timeStyle: "short" });

/** Desktop ledger table + mobile list (Stitch 95 «دفترچه گردش سکه‌ها» / 96 «گردش امتیازات اخیر»). */
export function EntryLedger({ entries }: { entries: CoinEntry[] }) {
  if (!entries.length) return <p className="p-6 text-center text-sm text-mm-muted">گردش کوین ثبت نشده است.</p>;
  return (
    <>
      <table className="hidden w-full text-right text-sm md:table">
        <thead className="bg-warm-cream text-xs text-mm-muted">
          <tr><th className="px-5 py-3 font-bold">عنوان و شرح</th><th className="px-5 py-3 font-bold">شناسهٔ مرجع</th><th className="px-5 py-3 font-bold">تاریخ و ساعت</th><th className="px-5 py-3 font-bold">نوع عملیات</th><th className="px-5 py-3 font-bold">تغییر موجودی</th></tr>
        </thead>
        <tbody className="divide-y divide-[#E3E8EE]">
          {entries.map((e) => {
            const kind = ENTRY_LABEL[e.entry_type];
            return (
              <tr key={e.id}>
                <td className="px-5 py-4">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warm-sand text-petrol">{e.entry_type === "earn" ? <ShoppingBag className="h-4 w-4" aria-hidden /> : <History className="h-4 w-4" aria-hidden />}</span>
                    <div><b className="text-mm-text">{entryTitle(e)}</b>{e.note && <p className="mt-0.5 text-xs text-mm-muted">{e.note}</p>}</div>
                  </div>
                </td>
                <td className="px-5 py-4 text-xs text-mm-muted" dir="ltr">{e.reference ?? "—"}{e.order_id ? ` · #${e.order_id}` : ""}</td>
                <td className="px-5 py-4 text-xs tabular-nums text-mm-muted">{dateText(e.created_at)}</td>
                <td className="px-5 py-4"><span className={cn("rounded-full px-2.5 py-1 text-xs font-bold", kind?.tone ?? "bg-warm-sand text-mm-muted")}>{kind?.label ?? e.entry_type}</span></td>
                <td className={cn("px-5 py-4 font-black tabular-nums", e.amount_coins < 0 ? "text-[#B42318]" : "text-mm-navy")} ><span dir="ltr">{signedText(e.amount_coins)}</span> <span className="text-xs font-bold">سکه</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="divide-y divide-[#E3E8EE] md:hidden">
        {entries.map((e) => (
          <li key={e.id} className="flex items-center gap-3 px-4 py-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-warm-sand text-petrol">{e.entry_type === "earn" ? <ShoppingBag className="h-4 w-4" aria-hidden /> : <History className="h-4 w-4" aria-hidden />}</span>
            <div className="min-w-0 flex-1">
              <b className="block truncate text-sm text-mm-text">{entryTitle(e)}</b>
              <p className="text-xs text-mm-muted">{dateText(e.created_at)}</p>
              {e.note && <p className="mt-0.5 text-xs text-mm-muted">{e.note}</p>}
            </div>
            <b className={cn("shrink-0 font-black tabular-nums", e.amount_coins < 0 ? "text-[#B42318]" : "text-mm-navy")} dir="ltr">{signedText(e.amount_coins)}</b>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Static explanation (no numbers) of how coins work — mirrors the loyalty API's rules. */
export function HowCoinsWork() {
  const items: [typeof Coins, string, string][] = [
    [ShoppingBag, "کسب سکه با خرید", "پس از تکمیل سفارش، سکه‌ی ۶۰کوین از سوی سامانه به حساب شما اضافه می‌شود. سفارش لغوشده سکه‌ای ندارد."],
    [Sparkles, "کمپین‌ها و فعالیت‌ها", "سکه فقط از سوی شصت‌آنلاین و طبق کمپین‌ها یا فعالیت‌های اعلام‌شده ثبت می‌شود."],
    [Coins, "استفاده در خرید", "در مرحلهٔ تسویه‌حساب می‌توانید از موجودی سکهٔ خود برای تخفیف در جمع کالاها استفاده کنید؛ سقف و اعتبار آن را سامانه بررسی می‌کند."],
    [Trophy, "سطوح ۶۰کلاب", "سطح هر عضو بر اساس مجموع سکه‌های کسب‌شده تعیین می‌شود، نه موجودی فعلی."],
  ];
  return (
    <section aria-labelledby="how-coins">
      <SectionTitle icon={Sparkles} id="how-coins" title="۶۰کوین چگونه کار می‌کند؟" sub="قواعد کلی باشگاه مشتریان شصت‌آنلاین" />
      <div className="grid gap-3 sm:grid-cols-2">
        {items.map(([Icon, title, body]) => (
          <article key={title} className="flex gap-3 rounded-xl bg-warm-cream p-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-petrol"><Icon className="h-5 w-5" aria-hidden /></span>
            <div><h3 className="text-sm font-black text-mm-text">{title}</h3><p className="mt-1 text-sm leading-7 text-mm-muted">{body}</p></div>
          </article>
        ))}
      </div>
    </section>
  );
}

/** Public guest landing for /60club and /60coin (Stitch 95 adapted for visitors, 2026-11-30): what the club is, how it
 * works and how to join. No balances, tiers, rates or member counts — /loyalty/tiers and /me/* need a session, so
 * nothing numeric is shown to guests. */
export function GuestGate({ section, title }: { section: "60club" | "60coin"; title: string }) {
  const next = encodeURIComponent("/" + section);
  const steps: [typeof Coins, string, string][] = [
    [LogIn, "ورود یا ثبت‌نام", "با شمارهٔ موبایل وارد شوید؛ عضویت در ۶۰کلاب جداگانه نیست و با حساب کاربری فعال می‌شود."],
    [ShoppingBag, "خرید از شصت‌آنلاین", "سفارش خود را ثبت و پرداخت کنید."],
    [Coins, "دریافت ۶۰کوین", "پس از تکمیل سفارش، سکه‌ها از سوی سامانه به حساب شما اضافه می‌شود."],
    [Award, "استفاده در خرید بعدی", "در مرحلهٔ تسویه‌حساب، از موجودی سکه برای تخفیف استفاده کنید."],
  ];
  const benefits: [typeof Coins, string, string][] = [
    [Coins, "سکه با هر خرید", "خریدهای تکمیل‌شده سکهٔ ۶۰کوین به حساب شما اضافه می‌کنند."],
    [Medal, "سطح‌های عضویت", "با جمع‌شدن سکه‌های کسب‌شده، سطح شما در ۶۰کلاب بالاتر می‌رود."],
    [History, "گردش شفاف", "هر سکهٔ دریافتی یا مصرف‌شده با تاریخ و شرح در دفترچهٔ شما ثبت می‌شود."],
  ];
  return (
    <div className="bg-warm-cream" dir="rtl">
      <main className="mx-auto flex w-full max-w-[1360px] flex-col gap-5 px-4 py-5 md:gap-8 md:px-10 md:py-10">
        <section className="relative grid gap-6 overflow-hidden rounded-2xl bg-mm-deep p-6 text-white md:grid-cols-[1.3fr_1fr] md:items-center md:p-10">
          <div className="pointer-events-none absolute -left-16 -top-16 h-64 w-64 rounded-full bg-mm-blue/40 blur-2xl" aria-hidden />
          <div className="relative">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-honey"><Trophy className="h-4 w-4" aria-hidden />باشگاه مشتریان شصت‌آنلاین</p>
            <h1 className="mt-3 text-2xl font-black leading-[1.5] md:text-4xl">{title}</h1>
            <p className="mt-3 max-w-xl text-[15px] leading-8 text-white/80">با هر خرید از شصت‌آنلاین سکهٔ ۶۰کوین جمع کنید، سطح عضویت خود را بالا ببرید و در خریدهای بعدی از سکه‌ها برای تخفیف استفاده کنید.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link className={cn(PRIMARY, "min-w-[180px]")} href={"/login?next=" + next}><LogIn className="h-4 w-4" aria-hidden />ورود و عضویت</Link>
              <Link className={cn(BTN, "min-w-[140px] bg-white/10 text-white hover:bg-white/20")} href="/register">ثبت‌نام</Link>
            </div>
          </div>
          {/* Member-card preview: structure only, no numbers — values appear after sign-in. */}
          <div className="relative rounded-2xl bg-gradient-to-br from-mm-blue to-mm-navy p-5 ring-1 ring-white/15" aria-label="نمونهٔ کارت عضویت">
            <div className="flex items-center justify-between"><b className="text-lg font-black">۶۰کلاب</b><Coins className="h-7 w-7 text-honey" aria-hidden /></div>
            <div className="mt-6 grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-white/10 p-3"><span className="block text-white/65">موجودی سکه</span><b className="mt-1 block text-white/90">پس از ورود</b></div>
              <div className="rounded-xl bg-white/10 p-3"><span className="block text-white/65">سطح عضویت</span><b className="mt-1 block text-white/90">پس از ورود</b></div>
            </div>
            <p className="mt-4 text-xs leading-6 text-white/60">موجودی، سطح و گردش سکه‌های شما پس از ورود در همین صفحه نمایش داده می‌شود.</p>
          </div>
        </section>

        <section aria-labelledby="club-benefits">
          <SectionTitle icon={Award} id="club-benefits" title="مزایای عضویت در ۶۰کلاب" sub="آنچه باشگاه مشتریان امروز ارائه می‌دهد" />
          <div className="grid gap-3 md:grid-cols-3 md:gap-4">
            {benefits.map(([Icon, t, d]) => (
              <article key={t} className={cn(CARD, "flex gap-3 p-5")}>
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sun-soft text-mm-navy"><Icon className="h-6 w-6" aria-hidden /></span>
                <div><h3 className="text-base font-black text-mm-text">{t}</h3><p className="mt-1 text-sm leading-7 text-mm-muted">{d}</p></div>
              </article>))}
          </div>
        </section>

        <section aria-labelledby="club-steps" className={cn(CARD, "p-5 md:p-6")}>
          <SectionTitle icon={Sparkles} id="club-steps" title="چطور عضو شوم و سکه بگیرم؟" />
          <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(([Icon, t, d], i) => (
              <li key={t} className="relative rounded-xl bg-warm-cream p-4">
                <span className="absolute left-3 top-3 text-xs font-black text-mm-muted">{fa(i + 1)}</span>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-petrol"><Icon className="h-5 w-5" aria-hidden /></span>
                <h3 className="mt-3 text-sm font-black text-mm-text">{t}</h3><p className="mt-1 text-sm leading-7 text-mm-muted">{d}</p>
              </li>))}
          </ol>
        </section>

        <div className="grid gap-5 lg:grid-cols-[1fr_1.6fr]">
          <SpinSoon />
          <div className={cn(CARD, "p-5 md:p-6")}><HowCoinsWork /></div>
        </div>

        <section className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-sun-soft p-5 ring-1 ring-honey/40 md:flex-row md:items-center md:p-6">
          <div><h2 className="text-lg font-black text-mm-text">همین حالا عضو ۶۰کلاب شوید</h2><p className="mt-1 text-sm leading-7 text-mm-muted">با ورود به حساب کاربری، عضویت شما فعال است و از خرید بعدی سکه می‌گیرید.</p></div>
          <div className="flex flex-wrap gap-2">
            <Link className={cn(BTN, "bg-petrol text-white hover:bg-mm-deep")} href={"/login?next=" + next}><LogIn className="h-4 w-4" aria-hidden />ورود و عضویت</Link>
            <Link className={SECONDARY} href="/help/faq">پرسش‌های متداول</Link>
          </div>
        </section>
      </main>
    </div>
  );
}

export function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="inline-flex items-center gap-1 text-sm font-bold text-petrol hover:underline">{children}<ChevronLeft className="h-4 w-4" aria-hidden /></Link>;
}

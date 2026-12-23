"use client";

// Staff benefits page (/benefits) — Stitch screens 81 (quota desktop), 82 (allowed packs mobile),
// 84 (pack select desktop). One responsive page. Every value comes from the real backend:
//   GET  /me/benefits                      → programs (packs, my selection, credit rows)
//   POST /me/benefits/:id/select           → choose a pack (unchanged logic from procurement/Benefits.tsx)
//   GET  /me/credit                        → organization memberships + credit quota (allocated/consumed/available)
//   GET  /storefront/packs/:slug           → items of the pack being reviewed
// Stitch elements with no backend (staff code, payroll instalments, loyalty tile, receipt history,
// delivery method, internal phone) are hidden or shown as «به‌زودی» — see docs/design/stitch/impl/staff-benefits/REPORT.md.

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, Banknote, Building2, CalendarClock, Check, CheckCircle2, ClipboardList, Eye, Gift, Headphones,
  Info, Lock, Megaphone, Package, Receipt, Repeat, ShoppingBag, Truck, Wallet, X,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { storefront, type PackDetail, type PackSummary } from "@/lib/storefront";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { MyPayroll } from "@/components/commerce/OrgMoney";
import { useAccountContexts } from "@/lib/account-contexts";
import { OrgInvitations } from "@/components/account/OrgInvitations";

type Program = {
  id: number; title: string; mode: "fixed_pack" | "pack_choice" | "credit"; status: "draft" | "open" | "closed"; note: string | null;
  closes_at: string | null; packs: PackSummary[]; selections: { total: number; by_pack: { pack_id: number; count: number }[] };
  my_selection?: { pack_id: number; status: string } | null; purchase_request_id: number | null;
  credit?: { id: number; allocated_minor: number; expires_at: string | null; category_slugs_json: string | null; per_transaction_limit_minor?: number | null }[];
};
type Allocation = {
  id: number; organization_name: string | null; status: string; allocated_minor: number; available_minor: number; reserved_minor: number;
  consumed_minor: number; expires_at: string | null; category_slugs: string[] | null; per_transaction_limit_minor: number | null;
};
type Credit = {
  has_organization: boolean;
  organizations: { id: number; display_name: string; role: string; membership_status: string }[];
  allocations: Allocation[]; total_available_minor: number; total_reserved_minor: number;
};

const MODE: Record<Program["mode"], string> = { fixed_pack: "پک آماده‌ی ثابت", pack_choice: "انتخاب بین پک‌های آماده", credit: "اعتبار کارمند" };
const STATUS: Record<Program["status"], [string, string]> = {
  draft: ["پیش‌نویس", "bg-neutral-100 text-mm-muted"],
  open: ["باز برای انتخاب", "bg-[#EDF3EE] text-[#2F6B4F]"],
  closed: ["مهلت بسته شده", "bg-neutral-100 text-mm-muted"],
};
const ROLE_FA: Record<string, string> = { organization_admin: "مدیر حساب", organization_finance: "مالی", procurement_agent: "کارپرداز", employee: "کارمند" };

const faDate = (iso: string) => new Date(iso).toLocaleDateString("fa-IR");
const daysLeft = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
const isMine = (p: Program, pk: PackSummary) => p.my_selection?.pack_id === pk.id && p.my_selection.status === "selected";

const card = "rounded-xl border border-line bg-white";
const btnPrimary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-mm-navy px-4 text-sm font-bold text-white transition hover:bg-mm-deep disabled:cursor-not-allowed disabled:opacity-60";
const btnSoft = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-mm-blue/[0.07] px-4 text-sm font-bold text-mm-blue transition hover:bg-mm-blue/[0.12] disabled:cursor-not-allowed disabled:opacity-60";
const soon = <span className="rounded-full bg-honey-tint px-2 py-0.5 text-[11px] font-bold text-[#8A6414]">به‌زودی</span>;

export function StaffBenefits() {
  const { token, user, loading } = useAuth();
  const contexts = useAccountContexts();
  const [items, setItems] = useState<Program[] | null>(null);
  const [credit, setCredit] = useState<Credit | null | undefined>(undefined); // undefined = loading, null = unavailable
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [focus, setFocus] = useState<{ program: number; slug: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!token) return;
    apiRequest<{ items: Program[] }>("/me/benefits", { token }).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [token]);
  useEffect(load, [load]);
  useEffect(() => {
    if (token) apiRequest<Credit>("/me/credit", { token }).then(setCredit).catch(() => setCredit(null));
  }, [token]);

  const choose = async (p: Program, slug: string) => {
    setBusy(true);
    try {
      await apiRequest(`/me/benefits/${p.id}/select`, { token: token!, method: "POST", body: JSON.stringify({ pack_slug: slug }) });
      setMsg({ tone: "ok", text: "انتخاب شما ثبت شد." });
      load();
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : "ناموفق" });
    } finally { setBusy(false); }
  };

  if (loading) return <Skeleton />;
  if (!user) return (
    <Gate icon={<Lock className="h-6 w-6" />} title="برای دیدن سهمیه و پک‌های آماده‌ی مجاز وارد شوید"
      text="این صفحه مخصوص کارکنان سازمان‌های عضو شصت‌آنلاین است. پس از ورود، برنامه‌های رفاهی سازمان شما اینجا نمایش داده می‌شود.">
      <Link className={btnPrimary} href="/login?next=/benefits">ورود به حساب</Link>
    </Gate>
  );
  if (items === null || credit === undefined) return <Skeleton />;

  const member = !!credit?.has_organization || items.length > 0;
  if (!member) return (
    <div className="space-y-4">
      {token && <OrgInvitations token={token} />}
      <Gate icon={<Building2 className="h-6 w-6" />} title="شما هنوز عضو سازمانی نیستید"
        text="سهمیهٔ رفاهی، پک‌های آماده‌ی مجاز و اعتبار کارمندی را سازمان شما تعریف می‌کند. اگر سازمانتان شما را دعوت کرده باشد، دعوت بالای همین صفحه نمایش داده می‌شود؛ وگرنه از واحد منابع انسانی یا رفاه سازمان بخواهید شما را با همین شمارهٔ موبایل اضافه کند.">
        <Link className={btnPrimary} href="/business/register">ثبت سازمان در شصت‌آنلاین</Link>
        <Link className={btnSoft} href="/search">ادامهٔ خرید شخصی</Link>
      </Gate>
    </div>
  );

  return (
    <div className="space-y-5 md:space-y-6">
      {token && <OrgInvitations token={token} />}
      <ProfileHeader name={user.full_name} credit={credit} programs={items} />
      <QuickActions />
      <SummaryCards credit={credit} programs={items} />
      {/* Stitch 85 entry point (wave 3, migration 0089): group order with colleagues of the same organization */}
      <Link href="/benefits/group" className={`${card} flex items-center gap-3 p-4 transition hover:border-mm-navy`}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-mm-blue/[0.07] text-mm-blue"><ShoppingBag className="h-5 w-5" /></span>
        <span className="min-w-0 flex-1">
          <b className="block text-sm text-mm-text">سفارش گروهی با همکاران</b>
          <span className="block text-xs leading-6 text-mm-muted">با همکاران همین سازمان یک سبد مشترک بسازید؛ هر نفر سهم خودش را از سهمیهٔ خودش پرداخت می‌کند.</span>
        </span>
      </Link>
      {msg && (
        <div role="status" className={`flex items-center gap-2 rounded-lg px-4 py-3 text-sm font-bold ${msg.tone === "ok" ? "bg-[#EDF3EE] text-[#2F6B4F]" : "bg-danger-50 text-danger-700"}`}>
          {msg.tone === "ok" ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}{msg.text}
          <button className="ms-auto" aria-label="بستن پیام" onClick={() => setMsg(null)}><X className="h-4 w-4" /></button>
        </div>
      )}
      <div id="packs" className="scroll-mt-28 space-y-5 md:space-y-6">
        {!items.length ? (
          <section className={`${card} flex flex-col items-center gap-2 px-6 py-10 text-center`}>
            <Gift className="h-8 w-8 text-mm-muted" />
            <h2 className="text-base font-black text-mm-text">برنامهٔ مزایای فعالی برای شما نیست</h2>
            <p className="max-w-md text-sm leading-6 text-mm-muted">برنامه‌ها را سازمان شما تعریف و باز می‌کند؛ با باز شدن برنامهٔ تازه، پک‌های آماده‌ی مجاز همین‌جا نمایش داده می‌شود.</p>
          </section>
        ) : [...items].sort((a, b) => Number(a.mode === "credit") - Number(b.mode === "credit")).map((p) => (
          <ProgramSection key={p.id} p={p} credit={credit} busy={busy}
            focusSlug={focus?.program === p.id ? focus.slug : null}
            onFocus={(slug) => setFocus(slug ? { program: p.id, slug } : null)}
            onChoose={(slug) => choose(p, slug)} />
        ))}
      </div>
      {token && contexts.data?.staff.map((o) => <MyPayroll key={o.org_id} token={token} orgId={o.org_id} orgName={o.name} />)}
      <SupportBanner />
    </div>
  );
}

/* ───────────────────────────── header (81 top / 82 profile) ───────────────────────────── */
function ProfileHeader({ name, credit, programs }: { name: string; credit: Credit | null; programs: Program[] }) {
  const deadline = programs.filter((p) => p.status === "open" && p.closes_at && daysLeft(p.closes_at) >= 0)
    .sort((a, b) => a.closes_at!.localeCompare(b.closes_at!))[0];
  const openCount = programs.filter((p) => p.status === "open").length;
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-line bg-gradient-to-l from-mm-blue/[0.06] to-white p-4 md:flex-row md:items-center md:justify-between md:p-6">
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-mm-navy text-xl font-black text-white md:h-20 md:w-20 md:text-3xl" aria-hidden>
          {name.trim().charAt(0) || "؟"}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold text-mm-muted">پیشخوان پرسنل</div>
          <h1 className="truncate text-lg font-black text-mm-text md:text-2xl">{name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mm-muted">
            {credit?.organizations.map((o) => (
              <span key={o.id} className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-1 font-bold text-mm-blue ring-1 ring-mm-blue/15">
                <Building2 className="h-3.5 w-3.5" />{o.display_name}{ROLE_FA[o.role] ? ` · ${ROLE_FA[o.role]}` : ""}
              </span>
            ))}
            {openCount > 0 && <span className="rounded-full bg-honey px-2 py-1 font-bold text-mm-deep">{toPersianNum(openCount)} برنامهٔ باز</span>}
          </div>
        </div>
      </div>
      {deadline && (
        <div className="flex items-center justify-between gap-4 rounded-xl bg-white p-3 shadow-sm ring-1 ring-line md:min-w-[340px] md:p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-honey-tint text-[#8A6414]"><CalendarClock className="h-5 w-5" /></span>
            <div>
              <div className="text-xs text-mm-muted">مهلت انتخاب «{deadline.title}»</div>
              <div className="text-sm font-black text-mm-text">
                {daysLeft(deadline.closes_at!) === 0 ? "امروز آخرین روز" : `${toPersianNum(daysLeft(deadline.closes_at!))} روز مانده`}
                <span className="ms-2 text-xs font-normal text-mm-muted">تا {faDate(deadline.closes_at!)}</span>
              </div>
            </div>
          </div>
          <a href="#packs" className={`${btnPrimary} hidden md:inline-flex`}>مشاهدهٔ بسته‌ها</a>
        </div>
      )}
    </section>
  );
}

/* Mobile shortcut tiles (Stitch 82). Instalment slips have no backend → «به‌زودی». */
function QuickActions() {
  const tile = "flex flex-col items-center justify-center gap-2 rounded-xl p-3 text-center text-sm font-bold";
  return (
    <nav aria-label="میان‌برهای پرسنل" className="grid grid-cols-3 gap-2 md:hidden">
      <a href="#packs" className={`${tile} bg-mm-navy text-white`}><Package className="h-6 w-6" />انتخاب پک آماده‌ی سهمیه</a>
      <a href="#payroll" className={`${tile} bg-white text-mm-text ring-1 ring-line`}><Receipt className="h-6 w-6" />کسر از حقوق</a>
      <Link href="/orders" className={`${tile} bg-white text-mm-text ring-1 ring-line`}><Truck className="h-6 w-6" />رهگیری تحویل</Link>
    </nav>
  );
}

/* ───────────────────────────── summary tiles (81 row / 82 welfare card) ───────────────────────────── */
function SummaryCards({ credit, programs }: { credit: Credit | null; programs: Program[] }) {
  const active = credit?.allocations.filter((a) => a.status === "active") ?? [];
  const allocated = active.reduce((s, a) => s + a.allocated_minor, 0);
  const consumed = active.reduce((s, a) => s + a.consumed_minor, 0);
  const available = credit?.total_available_minor ?? 0;
  const expiry = active.map((a) => a.expires_at).filter(Boolean).sort()[0] as string | undefined;
  const usedPct = allocated > 0 ? Math.min(100, Math.round((consumed / allocated) * 100)) : 0;
  const packPrograms = programs.filter((p) => p.mode !== "credit");
  const openPack = packPrograms.filter((p) => p.status === "open");
  const chosen = packPrograms.filter((p) => p.my_selection?.status === "selected").length;
  const label = "text-xs font-bold text-mm-muted";
  const icon = "flex h-10 w-10 items-center justify-center rounded-lg bg-mm-blue/[0.07] text-mm-blue";

  return (
    <>
      {/* Mobile: navy welfare card (Stitch 82) */}
      <section className="rounded-xl bg-gradient-to-l from-mm-blue to-mm-navy p-4 text-white md:hidden" aria-label="کارت رفاه پرسنلی">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-base font-black"><Wallet className="h-5 w-5 text-honey" />کارت رفاه پرسنلی</h2>
          {expiry && <span className="rounded-full bg-white/15 px-2 py-1 text-[11px]">اعتبار تا {faDate(expiry)}</span>}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-lg bg-white/10 p-3">
            <div className="text-xs text-white/75">اعتبار سازمانی در دسترس</div>
            <div className="mt-1 text-lg font-black tabular-nums">{credit ? formatPrice(available) : "—"}</div>
            {allocated > 0 && <div className="text-[11px] text-white/75">مصرف‌شده: {toPersianNum(usedPct)}٪</div>}
          </div>
          <div className="rounded-lg bg-white/10 p-3">
            <div className="text-xs text-white/75">پک‌های آماده‌ی فصلی</div>
            <div className="mt-1 text-lg font-black">{toPersianNum(openPack.length)} برنامهٔ باز</div>
            <div className="text-[11px] text-white/75">{toPersianNum(chosen)} انتخاب ثبت‌شده</div>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-white/75">
          <span>کسر از حقوق و اقساط</span><span className="rounded-full bg-honey px-2 py-0.5 font-bold text-mm-deep">به‌زودی</span>
        </div>
      </section>

      {/* Desktop: stat tiles (Stitch 81) */}
      <section className="hidden gap-4 md:grid md:grid-cols-2 xl:grid-cols-4" aria-label="خلاصهٔ سهمیه">
        <div className={`${card} flex flex-col gap-3 p-4`}>
          <div className="flex items-start justify-between">
            <div><div className={label}>اعتبار رفاهی سازمانی</div>
              <div className="mt-1 text-2xl font-black tabular-nums text-mm-text">{credit ? formatPrice(available) : "—"}</div></div>
            <span className={icon}><Wallet className="h-5 w-5" /></span>
          </div>
          {!credit ? <p className="text-xs text-mm-muted">اطلاعات اعتبار در دسترس نیست.</p>
            : allocated === 0 ? <p className="text-xs text-mm-muted">اعتباری به شما تخصیص داده نشده است.</p> : (<>
              <div className="flex justify-between text-xs text-mm-muted"><span>مصرف‌شده: {formatPrice(consumed)}</span><span>{toPersianNum(usedPct)}٪</span></div>
              <div className="h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-mm-blue" style={{ width: `${usedPct}%` }} /></div>
            </>)}
          <div className="mt-auto flex items-center justify-between border-t border-line pt-3 text-xs text-mm-muted">
            <span>{expiry ? `انقضای اعتبار: ${faDate(expiry)}` : "بدون تاریخ انقضا"}</span>
            <Link href="/wallet" className="font-bold text-mm-blue">کیف پول</Link>
          </div>
        </div>
        <div className={`${card} flex flex-col gap-3 p-4`}>
          <div className="flex items-start justify-between">
            <div><div className={label}>پک‌های آماده‌ی فصلی سازمان</div>
              <div className="mt-1 text-2xl font-black text-mm-text">{toPersianNum(openPack.length)} <span className="text-sm font-bold">برنامهٔ باز</span></div></div>
            <span className={icon}><Package className="h-5 w-5" /></span>
          </div>
          <p className="text-xs text-mm-muted">{toPersianNum(chosen)} انتخاب از {toPersianNum(packPrograms.length)} برنامهٔ پک آماده ثبت شده است.</p>
          <div className="mt-auto border-t border-line pt-3 text-xs">
            {openPack.some((p) => !p.my_selection) ? <a href="#packs" className="font-bold text-[#8A6414]">اقدام لازم: انتخاب پک آماده</a>
              : <span className="text-mm-muted">اقدامی در انتظار شما نیست.</span>}
          </div>
        </div>
        <div className={`${card} flex flex-col gap-3 p-4`}>
          <div className="flex items-start justify-between">
            <div><div className={label}>تسهیلات کسر از حقوق</div>
              <div className="mt-2">{soon}</div></div>
            <span className={icon}><Banknote className="h-5 w-5" /></span>
          </div>
          <p className="text-xs leading-5 text-mm-muted">تسویهٔ مابه‌التفاوت با کسر اقساطی از حقوق هنوز در شصت‌آنلاین فعال نشده است.</p>
        </div>
        <ClubTile />
      </section>
    </>
  );
}

/* Stitch 81 fourth tile «امتیاز باشگاه رفاه پرسنل» — the member's own 60Club wallet (GET /me/loyalty). */
type Loyalty = { balance_coins: number; tier: { name_fa: string; lifetime_coins: number; coins_to_next_tier: number | null; next_tier: { name_fa: string; min_lifetime_coins: number } | null } | null };
function ClubTile() {
  const { token } = useAuth();
  const [l, setL] = useState<Loyalty | null | undefined>(undefined);
  useEffect(() => {
    if (!token) return;
    const ac = new AbortController();
    apiRequest<Loyalty>("/me/loyalty", { token, signal: ac.signal }).then((r) => { if (!ac.signal.aborted) setL(r); }).catch(() => { if (!ac.signal.aborted) setL(null); });
    return () => ac.abort();
  }, [token]);
  const t = l?.tier;
  const pct = t?.next_tier && t.next_tier.min_lifetime_coins > 0 ? Math.min(100, Math.round((t.lifetime_coins * 100) / t.next_tier.min_lifetime_coins)) : 100;
  return (
    <div className={`${card} flex flex-col gap-3 p-4`}>
      <div className="flex items-start justify-between">
        <div><div className="text-xs font-bold text-mm-muted">امتیاز باشگاه ۶۰کلاب</div>
          <div className="mt-1 text-2xl font-black tabular-nums text-mm-text">{l ? toPersianNum(l.balance_coins) : "—"} <span className="text-sm font-bold">سکه ۶۰</span></div></div>
        <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-honey-tint text-[#8A6414]"><Gift className="h-5 w-5" /></span>
      </div>
      {l === null ? <p className="text-xs text-mm-muted">اطلاعات باشگاه در دسترس نیست.</p> : t && (<>
        <div className="flex justify-between text-xs text-mm-muted"><span>سطح: <b className="text-[#8A6414]">{t.name_fa}</b></span>{t.next_tier && <span>تا {t.next_tier.name_fa}: {toPersianNum(t.coins_to_next_tier ?? 0)}</span>}</div>
        <div className="h-2 overflow-hidden rounded-full bg-neutral-100"><div className="h-full rounded-full bg-honey" style={{ width: `${Math.max(pct, 2)}%` }} /></div>
      </>)}
      <div className="mt-auto border-t border-line pt-3 text-xs"><Link href="/60club" className="font-bold text-mm-blue">باشگاه ۶۰کلاب</Link></div>
    </div>
  );
}

/* ───────────────────────────── program: notice + allowed packs (81/82) + review panel (84) ───────────────────────────── */
function ProgramSection({ p, credit, busy, focusSlug, onFocus, onChoose }: {
  p: Program; credit: Credit | null; busy: boolean; focusSlug: string | null;
  onFocus: (slug: string | null) => void; onChoose: (slug: string) => void;
}) {
  const kinds = useMemo(() => Array.from(new Set(p.packs.map((x) => x.kind_fa))).filter(Boolean), [p.packs]);
  const [kind, setKind] = useState<string>("");
  const packs = kind ? p.packs.filter((x) => x.kind_fa === kind) : p.packs;
  const focused = p.packs.find((x) => x.slug === focusSlug) ?? null;
  const [st, stCls] = STATUS[p.status];

  return (
    <section className="space-y-4" aria-labelledby={`prog-${p.id}`}>
      {/* Notice card (Stitch 81 «بخشنامه») */}
      <div className={`${card} p-4 md:p-6`}>
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-mm-navy text-honey"><Megaphone className="h-5 w-5" /></span>
            <div>
              <h2 id={`prog-${p.id}`} className="text-lg font-black text-mm-text md:text-[22px]">{p.title}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mm-muted">
                <span className={`rounded-full px-2 py-0.5 font-bold ${stCls}`}>{st}</span>
                <span>{MODE[p.mode]}</span>
                {p.closes_at && <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" />مهلت تا {faDate(p.closes_at)}</span>}
              </div>
            </div>
          </div>
          {p.mode !== "credit" && kinds.length > 1 && (
            <div role="tablist" aria-label="دسته‌بندی پک‌های آماده" className="flex flex-wrap gap-1 rounded-lg bg-neutral-50 p-1">
              {["", ...kinds].map((k) => (
                <button key={k || "all"} role="tab" aria-selected={kind === k} onClick={() => setKind(k)}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold ${kind === k ? "bg-white text-mm-blue shadow-sm" : "text-mm-muted"}`}>
                  {k || "همهٔ گزینه‌ها"}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="mt-4 flex items-start gap-3 rounded-lg bg-mm-blue/[0.05] p-3 text-sm leading-7 text-mm-text">
          <Info className="mt-1 h-4 w-4 shrink-0 text-mm-blue" />
          <p>{p.note || (p.mode === "credit"
            ? "در این برنامه با اعتبار تخصیص‌یافتهٔ سازمان از کالاهای مجاز خرید می‌کنید."
            : p.mode === "fixed_pack"
              ? "سازمان شما یک پک آماده‌ی ثابت برای کارکنان تعیین کرده است؛ دریافت آن را تأیید کنید."
              : "یکی از پک‌های آماده‌ی مجاز زیر را انتخاب کنید. پس از بسته شدن مهلت، سازمان همهٔ انتخاب‌ها را در یک درخواست خرید تجمیع می‌کند.")}</p>
        </div>
      </div>

      {p.mode === "credit" ? <CreditProgram p={p} credit={credit} /> : (<>
        <div className="flex items-end justify-between">
          <div>
            <h3 className="flex items-center gap-2 text-base font-black text-mm-text md:text-lg"><Package className="h-5 w-5 text-mm-blue" />پک‌های آماده‌ی مجاز برای انتخاب شما</h3>
            <p className="mt-0.5 text-xs text-mm-muted">{toPersianNum(p.packs.length)} پک آماده‌ی منتشرشده در این برنامه</p>
          </div>
        </div>
        {!packs.length ? (
          <p className={`${card} p-6 text-center text-sm text-mm-muted`}>پک آماده‌ی منتشرشده‌ای در این برنامه نیست.</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2 md:gap-4 xl:grid-cols-3">
            {packs.map((pk) => <PackCard key={pk.slug} p={p} pk={pk} busy={busy} reviewing={focusSlug === pk.slug}
              onReview={() => onFocus(focusSlug === pk.slug ? null : pk.slug)} onChoose={() => onChoose(pk.slug)} />)}
          </div>
        )}
        {focused && <PackReview p={p} pk={focused} busy={busy} onClose={() => onFocus(null)} onChoose={() => onChoose(focused.slug)} />}
      </>)}
    </section>
  );
}

function PackCard({ p, pk, busy, reviewing, onReview, onChoose }: {
  p: Program; pk: PackSummary; busy: boolean; reviewing: boolean; onReview: () => void; onChoose: () => void;
}) {
  const mine = isMine(p, pk);
  const meta = [`${toPersianNum(pk.item_count)} قلم`, `${toPersianNum(pk.unit_count)} عدد`,
    pk.food_weight_g ? `${toPersianNum((pk.food_weight_g / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 }))} کیلوگرم` : null].filter(Boolean);
  return (
    <article className={`${card} flex gap-3 overflow-hidden p-3 md:flex-col md:p-0 ${mine ? "ring-2 ring-mm-blue" : ""} ${reviewing ? "ring-2 ring-honey" : ""}`}>
      <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-neutral-50 md:h-44 md:w-full md:rounded-none">
        {pk.image_url
          ? <img src={pk.image_url} alt={pk.title_fa} className="h-full w-full object-cover" loading="lazy" />
          : <div className="flex h-full w-full items-center justify-center text-mm-muted/50"><Package className="h-8 w-8 md:h-12 md:w-12" /></div>}
        {mine && <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-mm-navy px-2 py-0.5 text-[11px] font-bold text-white"><Check className="h-3 w-3" />انتخاب شما</span>}
        {pk.kind_fa && <span className="absolute bottom-2 right-2 hidden rounded-full bg-white/90 px-2 py-0.5 text-[11px] font-bold text-mm-blue md:inline">{pk.kind_fa}</span>}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-2 md:p-4">
        <div className="text-[11px] text-mm-muted md:flex md:justify-between"><span>{meta.join(" · ")}</span>{pk.tier_fa && <span className="hidden md:inline">{pk.tier_fa}</span>}</div>
        <h4 className="line-clamp-1 text-sm font-black text-mm-text md:text-base"><Link href={`/packs/${pk.slug}`} className="hover:text-mm-blue">{pk.title_fa}</Link></h4>
        {pk.purpose_fa && <p className="line-clamp-2 text-xs leading-5 text-mm-muted">{pk.purpose_fa}</p>}
        <div className="flex items-center justify-between rounded-lg bg-neutral-50 px-3 py-2 text-xs">
          <span className="text-mm-muted">ارزش کالاهای پک آماده</span>
          <b className="tabular-nums text-mm-text">{pk.price_minor != null ? formatPrice(pk.price_minor) : "قیمت با استعلام"}</b>
        </div>
        <div className="mt-auto flex gap-2">
          {p.status === "open"
            ? <button className={`${mine ? btnSoft : btnPrimary} flex-1`} disabled={mine || busy} onClick={onChoose}>
                {mine ? <><CheckCircle2 className="h-4 w-4" />انتخاب شما</> : <><ShoppingBag className="h-4 w-4" />{p.mode === "fixed_pack" ? "تأیید دریافت این پک آماده" : "انتخاب این پک آماده"}</>}
              </button>
            : <span className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-neutral-50 text-xs font-bold text-mm-muted">{mine ? "انتخاب شما" : "مهلت انتخاب بسته شده"}</span>}
          <button className={`${btnSoft} w-11 px-0`} onClick={onReview} aria-expanded={reviewing} aria-label={`مشاهدهٔ اقلام ${pk.title_fa}`} title="مشاهدهٔ اقلام">
            <Eye className="h-4 w-4" />
          </button>
        </div>
      </div>
    </article>
  );
}

/* Stitch 84: items of the pack + selection summary / settlement. Items come from the published pack. */
function PackReview({ p, pk, busy, onClose, onChoose }: { p: Program; pk: PackSummary; busy: boolean; onClose: () => void; onChoose: () => void }) {
  const [detail, setDetail] = useState<PackDetail | null | "error">(null);
  useEffect(() => {
    setDetail(null);
    storefront.pack(pk.slug).then((r) => setDetail(r.pack)).catch(() => setDetail("error"));
  }, [pk.slug]);
  const mine = isMine(p, pk);
  return (
    <div className="grid gap-4 lg:grid-cols-12" aria-label={`بررسی ${pk.title_fa}`}>
      <section className={`${card} p-4 md:p-6 lg:col-span-8`}>
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-line pb-3">
          <h3 className="flex items-center gap-2 text-base font-black text-mm-text"><ClipboardList className="h-5 w-5 text-mm-blue" />اقلام «{pk.title_fa}»</h3>
          <button onClick={onClose} className="rounded-lg p-2 text-mm-muted hover:bg-neutral-50" aria-label="بستن"><X className="h-4 w-4" /></button>
        </div>
        {detail === null ? <div className="h-40 animate-pulse rounded-lg bg-black/5" />
          : detail === "error" ? <p className="text-sm text-mm-muted">اقلام این پک آماده بارگذاری نشد. <Link className="font-bold text-mm-blue" href={`/packs/${pk.slug}`}>صفحهٔ پک آماده</Link></p>
          : (
            <ul className="divide-y divide-line">
              {detail.items.map((it) => (
                <li key={`${it.master_product_id}-${it.sku_id ?? ""}`} className="flex items-center gap-3 py-3">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-neutral-50">
                    {it.image_url ? <img src={it.image_url} alt={it.title_fa} className="h-full w-full object-cover" loading="lazy" />
                      : <div className="flex h-full w-full items-center justify-center text-mm-muted/50"><Package className="h-5 w-5" /></div>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-mm-text">{it.title_fa}</span>
                      {!!it.alternatives?.length && <span className="inline-flex items-center gap-1 rounded-full bg-mm-blue/[0.07] px-2 py-0.5 text-[11px] font-bold text-mm-blue"><Repeat className="h-3 w-3" />امکان تعویض</span>}
                      {!it.available && <span className="rounded-full bg-danger-50 px-2 py-0.5 text-[11px] font-bold text-danger-700">ناموجود</span>}
                    </div>
                    <div className="text-xs text-mm-muted">{[it.brand_fa, it.variant_label].filter(Boolean).join(" · ")}</div>
                  </div>
                  <div className="text-left text-xs">
                    <div className="font-black text-mm-text">{toPersianNum(it.quantity)} عدد</div>
                    {it.line_total_minor != null && <div className="text-mm-muted tabular-nums">{formatPrice(it.line_total_minor)}</div>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        {pk.customizable && <p className="mt-3 rounded-lg bg-neutral-50 p-3 text-xs text-mm-muted">این پک آماده قابل شخصی‌سازی است؛ جایگزینی اقلام طبق سیاست جایگزینی پک آماده انجام می‌شود.</p>}
      </section>

      <aside className="space-y-4 lg:col-span-4">
        <section className={`${card} p-4 md:p-6`}>
          <h3 className="mb-3 flex items-center gap-2 text-base font-black text-mm-text"><Receipt className="h-5 w-5 text-mm-blue" />خلاصهٔ انتخاب</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-mm-muted">پک آماده</dt><dd className="font-bold text-mm-text">{pk.title_fa}</dd></div>
            <div className="flex justify-between"><dt className="text-mm-muted">تعداد اقلام</dt><dd className="font-bold">{toPersianNum(pk.item_count)} قلم · {toPersianNum(pk.unit_count)} عدد</dd></div>
            <div className="flex justify-between"><dt className="text-mm-muted">ارزش کالاها</dt><dd className="font-bold tabular-nums">{pk.price_minor != null ? formatPrice(pk.price_minor) : "قیمت با استعلام"}</dd></div>
            <div className="flex justify-between"><dt className="text-mm-muted">وضعیت</dt><dd className="font-bold">{mine ? "انتخاب شما ثبت شده" : "انتخاب نشده"}</dd></div>
          </dl>
          <div className="mt-4 border-t border-line pt-4">
            <div className="mb-2 text-xs font-bold text-mm-muted">روش تأمین</div>
            <label className="flex items-start gap-2 rounded-lg bg-mm-blue/[0.05] p-3 text-sm">
              <input type="radio" checked readOnly className="mt-1 accent-[#034EA2]" />
              <span><b className="text-mm-text">خرید تجمیعی توسط سازمان</b><span className="block text-xs leading-5 text-mm-muted">پس از بسته شدن مهلت، سازمان انتخاب‌ها را در یک درخواست خرید ثبت می‌کند؛ سهم هر طرف طبق سیاست سازمان شماست.</span></span>
            </label>
            <label className="mt-2 flex items-center gap-2 rounded-lg bg-neutral-50 p-3 text-sm text-mm-muted">
              <input type="radio" disabled className="accent-[#034EA2]" />کسر مابه‌التفاوت از حقوق <span className="ms-auto">{soon}</span>
            </label>
          </div>
          {p.status === "open" && (
            <button className={`${btnPrimary} mt-4 w-full`} disabled={mine || busy} onClick={onChoose}>
              <CheckCircle2 className="h-4 w-4" />{mine ? "انتخاب شما ثبت شده" : "تأیید و ثبت انتخاب"}
            </button>
          )}
        </section>
      </aside>
    </div>
  );
}

function CreditProgram({ p, credit }: { p: Program; credit: Credit | null }) {
  const rows = p.credit ?? [];
  if (!rows.length) return <p className={`${card} p-6 text-center text-sm text-mm-muted`}>اعتبار فعالی برای شما در این برنامه تخصیص داده نشده است.</p>;
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {rows.map((c) => {
        const full = credit?.allocations.find((a) => a.id === c.id);
        return (
          <div key={c.id} className={`${card} space-y-2 p-4`}>
            <div className="flex items-center justify-between"><span className="text-xs font-bold text-mm-muted">اعتبار تخصیص‌یافته</span><Wallet className="h-5 w-5 text-mm-blue" /></div>
            <div className="text-2xl font-black tabular-nums text-mm-text">{formatPrice(c.allocated_minor)}</div>
            {full && <div className="text-xs text-mm-muted">در دسترس: <b className="text-mm-text">{formatPrice(full.available_minor)}</b> · مصرف‌شده: {formatPrice(full.consumed_minor)}</div>}
            <div className="flex flex-wrap gap-2 text-[11px] text-mm-muted">
              {c.expires_at && <span className="rounded-full bg-neutral-50 px-2 py-0.5">تا {faDate(c.expires_at)}</span>}
              {c.category_slugs_json && <span className="rounded-full bg-neutral-50 px-2 py-0.5">محدود به دسته‌های مشخص</span>}
              {c.per_transaction_limit_minor ? <span className="rounded-full bg-neutral-50 px-2 py-0.5">سقف هر خرید {formatPrice(c.per_transaction_limit_minor)}</span> : null}
            </div>
            <Link className={`${btnPrimary} w-full`} href="/search"><ShoppingBag className="h-4 w-4" />خرید با اعتبار</Link>
          </div>
        );
      })}
    </div>
  );
}

function SupportBanner() {
  return (
    <section className="flex flex-col gap-3 rounded-xl bg-gradient-to-l from-mm-blue to-mm-navy p-4 text-white md:flex-row md:items-center md:justify-between md:p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/15"><Headphones className="h-5 w-5" /></span>
        <div>
          <h2 className="text-base font-black">پرسشی دربارهٔ سهمیه یا پک‌های آماده دارید؟</h2>
          <p className="text-sm text-white/75">برای قوانین برنامه با واحد رفاه سازمانتان، و برای سفارش و ارسال با پشتیبانی شصت‌آنلاین در تماس باشید.</p>
        </div>
      </div>
      <div className="flex gap-2">
        <Link href="/contact" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-white px-4 text-sm font-bold text-mm-blue">تماس با پشتیبانی</Link>
        <Link href="/help/faq" className="inline-flex min-h-11 items-center justify-center rounded-lg bg-white/15 px-4 text-sm font-bold text-white">پرسش‌های متداول</Link>
      </div>
    </section>
  );
}

function Gate({ icon, title, text, children }: { icon: React.ReactNode; title: string; text: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-xl border border-line bg-gradient-to-l from-mm-blue/[0.06] to-white px-6 py-10 text-center md:py-14">
      <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-mm-navy text-honey">{icon}</span>
      <div className="text-xs font-bold text-mm-muted">مزایای کارکنان</div>
      <h1 className="text-lg font-black text-mm-text md:text-2xl">{title}</h1>
      <p className="max-w-xl text-sm leading-7 text-mm-muted">{text}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div>
    </section>
  );
}

function Skeleton() {
  return (
    <div className="space-y-4" aria-busy>
      <div className="h-28 animate-pulse rounded-xl bg-black/5" />
      <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-36 animate-pulse rounded-xl bg-black/5" />)}</div>
      <div className="h-64 animate-pulse rounded-xl bg-black/5" />
    </div>
  );
}

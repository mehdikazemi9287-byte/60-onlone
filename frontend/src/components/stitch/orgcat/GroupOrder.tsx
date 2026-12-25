"use client";

// Staff group order with colleagues (/benefits/group) — Stitch 85 «سفارش مشارکتی و خرید گروهی همکاران».
// Every value comes from the real backend (backend/app/api/v1/orgcat.py, migration 0089):
//   GET  /me/group-orders                 → my groups + whether I may start one
//   POST /me/group-orders                 → start a group inside MY organization
//   POST /me/group-orders/join            → join with an invite code (same organization only)
//   GET  /me/group-orders/:id             → members, my share, merged basket, allowed packs
//   PUT  /me/group-orders/:id/items       → set a pack quantity in MY share
//   POST /me/group-orders/:id/lock|cancel → organiser only
//   POST /me/group-orders/:id/move-to-cart→ my share → my «پرسنل سازمان» cart → normal staff checkout
// Stitch elements without an API are hidden (tiered group discount, savings counters, personnel code, department,
// per-member payment method, Bale/Eitaa/e-mail invitations) or shown as «به‌زودی» (payroll deduction).

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2, CalendarClock, Check, ClipboardCopy, CreditCard, HandCoins, Info, Lock, Minus, Package, Plus, Receipt,
  Share2, ShoppingBag, Users, Wallet, X,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { setShoppingMode } from "@/lib/shopping-mode";
import { GROUP_STATUS_FA, groupOrders, type GroupOrder as Group, type GroupRow } from "@/lib/orgcat";
import { newIdempotencyKey } from "@/lib/api";
import { errText } from "@/lib/commerce";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsSection, Soon } from "@/components/stitch/ops/OpsUi";

const daysLeft = (iso: string) => Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("‌.");
const price = (v: number | null) => (v === null ? "قیمت پس از استعلام" : formatPrice(v));

export function GroupOrderPage() {
  return <Suspense fallback={<p className="p-6 text-sm text-neutral-500">در حال بارگذاری…</p>}><GroupOrderInner /></Suspense>;
}

function GroupOrderInner() {
  const { token, loading } = useAuth();
  const params = useSearchParams();
  const router = useRouter();
  const id = Number(params.get("id")) || null;
  const code = params.get("code");
  const [joinError, setJoinError] = useState<string | null>(null);

  // Invite link (/benefits/group?code=…): join, then open the group. The server refuses other organizations.
  useEffect(() => {
    if (!token || !code || id) return;
    groupOrders.join(token, code)
      .then((r) => router.replace(`/benefits/group?id=${r.group.id}`))
      .catch((e) => setJoinError(errText(e, "پیوستن به سفارش گروهی ممکن نشد")));
  }, [token, code, id, router]);

  if (loading) return <p className="p-6 text-sm text-neutral-500">در حال بررسی حساب…</p>;
  if (!token) return null; // the /benefits layout already shows the sign-in link
  if (code && !id && !joinError) return <p className="p-6 text-sm text-neutral-500">در حال پیوستن به سفارش گروهی…</p>;
  return id ? <GroupDetail token={token} id={id} /> : <GroupHome token={token} joinError={joinError} />;
}

// ── list / start / join ──

function GroupHome({ token, joinError }: { token: string; joinError: string | null }) {
  const router = useRouter();
  const [data, setData] = useState<Awaited<ReturnType<typeof groupOrders.list>> | null>(null);
  const [error, setError] = useState<string | null>(joinError);
  const [title, setTitle] = useState("");
  const [days, setDays] = useState("7");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { groupOrders.list(token).then(setData).catch((e) => setError(errText(e))); }, [token]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const d = Number(days);
      const closes_at = d > 0 ? new Date(Date.now() + d * 86_400_000).toISOString() : undefined;
      const r = await groupOrders.create(token, { title, closes_at });
      router.push(`/benefits/group?id=${r.group.id}`);
    } catch (err) { setError(errText(err, "ساخت سفارش گروهی ممکن نشد")); } finally { setBusy(false); }
  }
  async function join(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try { const r = await groupOrders.join(token, code); router.push(`/benefits/group?id=${r.group.id}`); }
    catch (err) { setError(errText(err, "کد دعوت معتبر نیست")); } finally { setBusy(false); }
  }

  return (
    <div className="container-page space-y-5 pb-10">
      <Hero title="سفارش مشارکتی و خرید گروهی همکاران"
        desc="با همکاران همان سازمان یک سبد مشترک بسازید: هر نفر پک‌های آماده‌ی مجاز مزایای خودش را به سهم خود اضافه می‌کند، سرگروه سبد را نهایی می‌کند و هر نفر سهم خودش را از سهمیه و کیف پول رفاهی خودش در سبد پرسنلی پرداخت می‌کند." />
      {error && <Alert>{error}</Alert>}
      {data && !data.staff_allowed && <Alert>{data.reason ?? "خرید پرسنلی برای حساب شما فعال نیست"}</Alert>}
      <div className="grid gap-5 lg:grid-cols-2">
        <OpsSection icon={Users} title="شروع سفارش گروهی تازه" desc="فقط همکاران عضو فعال سازمان خودتان می‌توانند بپیوندند.">
          {data?.can_create ? (
            <form onSubmit={create} className="space-y-3">
              <label className="block text-sm font-bold text-neutral-700">عنوان سبد
                <input required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)}
                  placeholder="مثلاً خرید یلدای واحد مالی" className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-sm font-normal" />
              </label>
              <label className="block text-sm font-bold text-neutral-700">مهلت تکمیل
                <select value={days} onChange={(e) => setDays(e.target.value)} className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-sm font-normal">
                  {["3", "7", "14"].map((d) => <option key={d} value={d}>{toPersianNum(d)} روز</option>)}
                  <option value="0">بدون مهلت (تا نهایی‌شدن توسط سرگروه)</option>
                </select>
              </label>
              <OpsButton primary type="submit" disabled={busy}><Plus className="h-4 w-4" aria-hidden />ساخت سبد گروهی</OpsButton>
            </form>
          ) : data ? (
            <EmptyState>سازمان شما فعلاً برنامهٔ مزایای بازی ندارد؛ وقتی مدیر منابع انسانی برنامه‌ای را باز کند، اینجا می‌توانید سبد گروهی بسازید.</EmptyState>
          ) : <EmptyState>در حال بارگذاری…</EmptyState>}
        </OpsSection>
        <OpsSection icon={Share2} title="پیوستن با کد دعوت" desc="کد یا پیوندی را که سرگروه فرستاده وارد کنید.">
          <form onSubmit={join} className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-bold text-neutral-700">کد دعوت
              <input required dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD2345EF"
                className="mt-1 w-full rounded-xl border border-line px-3 py-2.5 text-left font-mono text-sm font-normal uppercase" />
            </label>
            <OpsButton type="submit" disabled={busy || !code.trim()}>پیوستن</OpsButton>
          </form>
        </OpsSection>
      </div>
      <OpsSection icon={ShoppingBag} title="سبدهای گروهی من">
        {!data ? <EmptyState>در حال بارگذاری…</EmptyState> : data.items.length === 0 ? <EmptyState>هنوز در هیچ سفارش گروهی عضو نیستید.</EmptyState> : (
          <ul className="divide-y divide-line">
            {data.items.map((g: GroupRow) => (
              <li key={g.id}>
                <Link href={`/benefits/group?id=${g.id}`} className="flex flex-wrap items-center gap-3 py-3 hover:text-mm-blue">
                  <span className="min-w-0 flex-1 font-bold">{g.title}</span>
                  <span className="text-xs text-neutral-500">{g.organization_name}</span>
                  <Chip tone={g.status === "open" ? "mint" : g.status === "locked" ? "navy" : "danger"}>{GROUP_STATUS_FA[g.status]}</Chip>
                  <span className="text-xs text-neutral-500">{toPersianNum(g.member_count)} نفر · {toPersianNum(g.units)} بسته</span>
                  {g.is_organizer && <Chip tone="honey">سرگروه</Chip>}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </OpsSection>
    </div>
  );
}

function Hero({ title, desc, chips, actions }: { title: string; desc: string; chips?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-gradient-to-bl from-[#EAF1F9] to-white p-5 ring-1 ring-mm-blue/10 md:p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2"><Chip><Users className="h-3.5 w-3.5" aria-hidden />خرید تجمیعی همکاران</Chip>{chips}</div>
          <h2 className="text-lg font-black leading-8 text-neutral-900 md:text-xl">{title}</h2>
          <p className="mt-1 max-w-3xl text-sm leading-7 text-neutral-600">{desc}</p>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
      </div>
    </section>
  );
}

// ── one group ──

function GroupDetail({ token, id }: { token: string; id: number }) {
  const router = useRouter();
  const [g, setG] = useState<Group | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [invite, setInvite] = useState(false);
  const [moveKey] = useState(() => newIdempotencyKey());

  const load = useCallback(() => groupOrders.get(token, id).then((r) => setG(r.group)).catch((e) => setError(errText(e))), [token, id]);
  useEffect(() => { load(); }, [load]);

  const mine = useMemo(() => new Map((g?.me?.items ?? []).map((i) => [i.slug, i.quantity])), [g]);
  const packs = useMemo(() => {
    if (!g) return [];
    // open: every allowed pack; locked/cancelled: only what is in my share
    return g.status === "open" ? g.allowed_packs : (g.me?.items ?? []);
  }, [g]);

  async function act(label: string, run: () => Promise<{ group: Group }>, ok?: string) {
    setBusy(label); setError(null); setNotice(null);
    try { const r = await run(); setG(r.group); if (ok) setNotice(ok); }
    catch (e) { setError(errText(e)); } finally { setBusy(null); }
  }
  async function moveToCart() {
    setBusy("move"); setError(null);
    try {
      await groupOrders.moveToCart(token, id, moveKey);
      setShoppingMode("staff");
      router.push("/checkout");
    } catch (e) { setError(errText(e, "انتقال سهم به سبد پرسنلی ممکن نشد")); await load(); } finally { setBusy(null); }
  }

  if (error && !g) return <div className="container-page py-6"><Alert>{error}</Alert><p className="mt-3"><Link className="text-mm-blue underline" href="/benefits/group">بازگشت به سبدهای گروهی</Link></p></div>;
  if (!g) return <p className="container-page py-6 text-sm text-neutral-500">در حال بارگذاری…</p>;

  const open = g.status === "open" && !g.expired;
  const link = typeof window !== "undefined" && g.invite_code ? `${window.location.origin}/benefits/group?code=${g.invite_code}` : "";
  const left = g.closes_at ? daysLeft(g.closes_at) : null;

  return (
    <div className="container-page space-y-5 pb-10">
      <Hero title={g.title}
        desc={`سبد گروهی همکاران ${g.organization?.display_name ?? ""}. هر نفر سهم خودش را از پک‌های آماده‌ی مجاز مزایای سازمان انتخاب می‌کند؛ پس از نهایی‌شدن، هر نفر سهم خودش را در سبد پرسنلی خودش پرداخت می‌کند.`}
        chips={<>
          {g.invite_code && <Chip tone="navy">کد سبد: <span dir="ltr" className="font-mono">{g.invite_code}</span></Chip>}
          <Chip tone={g.status === "open" ? "mint" : g.status === "locked" ? "navy" : "danger"}>{GROUP_STATUS_FA[g.status]}</Chip>
          {g.status === "open" && left !== null && <Chip tone="honey"><CalendarClock className="h-3.5 w-3.5" aria-hidden />{left > 0 ? `مهلت: ${toPersianNum(left)} روز مانده` : "مهلت تمام شده"}</Chip>}
        </>}
        actions={<>
          {open && <OpsButton onClick={() => setInvite(true)}><Share2 className="h-4 w-4" aria-hidden />اشتراک‌گذاری با همکاران</OpsButton>}
          <OpsButton href="/benefits/group"><ShoppingBag className="h-4 w-4" aria-hidden />سبدهای من</OpsButton>
        </>} />

      {error && <Alert>{error}</Alert>}
      {notice && <Alert ok>{notice}</Alert>}

      {/* real counters instead of Stitch's tiered-discount bar (no group-discount API) */}
      <section className="grid gap-3 sm:grid-cols-3">
        <Stat icon={Users} label="همکاران حاضر در این گروه" value={`${toPersianNum(g.merged.member_count)} نفر`} />
        <Stat icon={Package} label="تعداد بسته‌های سبد گروهی" value={`${toPersianNum(g.merged.units)} بسته`} />
        <Stat icon={Receipt} label="ارزش سبد گروهی (قیمت عمومی پک‌های آماده)" value={g.merged.units ? price(g.merged.total_minor) : "—"} />
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        {/* members (Stitch right column) */}
        <div className="space-y-5">
          <OpsSection icon={Users} title="همکاران حاضر در این گروه" action={<Chip>{toPersianNum(g.members.length)} نفر</Chip>}>
            <ul className="space-y-2">
              {g.members.map((m) => (
                <li key={m.id} className={cn("rounded-xl border p-3", m.is_me ? "border-mm-blue/30 bg-[#F3F7FC]" : "border-line")}>
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mm-navy text-xs font-bold text-white" aria-hidden>{initials(m.display_name)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-neutral-900">{m.display_name}
                        {m.is_me && <Chip>شما</Chip>}{m.is_organizer && <Chip tone="honey">سرگروه</Chip>}</p>
                      <p className="text-xs text-neutral-500">{m.items.length ? m.items.map((i) => `${toPersianNum(i.quantity)} ${i.title_fa}`).join(" • ") : "هنوز چیزی اضافه نکرده"}</p>
                    </div>
                    {m.share_status === "moved_to_cart" && <Chip tone="mint"><Check className="h-3 w-3" aria-hidden />در سبد پرسنلی</Chip>}
                  </div>
                </li>
              ))}
            </ul>
            {open && (
              <div className="mt-4 rounded-xl bg-[#F3F7FC] p-3">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-bold text-neutral-800"><Share2 className="h-4 w-4" aria-hidden />دعوت همکاران</p>
                <OpsButton onClick={() => setInvite(true)}>نمایش پیوند و کد دعوت</OpsButton>
              </div>
            )}
          </OpsSection>
          <OpsSection icon={Info} title="قوانین نهایی‌سازی">
            <ul className="list-disc space-y-1.5 pr-5 text-xs leading-6 text-neutral-600">
              <li>فقط همکاران عضو فعال همین سازمان می‌توانند به سبد بپیوندند.</li>
              <li>پس از نهایی‌شدن توسط سرگروه، سهم‌ها دیگر تغییر نمی‌کند.</li>
              <li>هر نفر سهم خودش را در «سبد پرسنلی» خودش و با سهمیه، کیف پول رفاهی یا کارت خودش پرداخت می‌کند؛ کسی هزینهٔ دیگری را نمی‌پردازد.</li>
              <li>قیمت نهایی و سهم اعتبار سازمان در صفحهٔ پرداخت توسط سرور محاسبه می‌شود.</li>
            </ul>
          </OpsSection>
          {g.is_organizer && g.status === "open" && (
            <OpsSection icon={Lock} title="نهایی‌سازی سبد گروهی" desc="پس از نهایی‌شدن، به همهٔ اعضا اعلان می‌رود تا سهم خود را پرداخت کنند.">
              <div className="flex flex-wrap gap-2">
                <OpsButton primary disabled={!!busy || !g.merged.units} onClick={() => act("lock", () => groupOrders.lock(token, id), "سبد گروهی نهایی شد.")}>
                  <Lock className="h-4 w-4" aria-hidden />نهایی‌سازی و قفل سبد
                </OpsButton>
                <OpsButton disabled={!!busy} onClick={() => { if (confirm("سفارش گروهی لغو شود؟")) act("cancel", () => groupOrders.cancel(token, id), "سفارش گروهی لغو شد."); }}>
                  <X className="h-4 w-4" aria-hidden />لغو سفارش گروهی
                </OpsButton>
              </div>
            </OpsSection>
          )}
        </div>

        {/* my share + settlement (Stitch left column) */}
        <div className="space-y-5">
          <OpsSection icon={Plus} title={open ? "افزودن اقلام به سهم من در این سبد" : "سهم من در این سبد"}
            desc="پک‌های آماده‌ی مجاز برنامه‌های مزایای سازمان شما؛ قیمت‌ها همان قیمت عمومی پک آماده است و قیمت نهایی در پرداخت مشخص می‌شود."
            action={<Chip tone="honey">مزایای پرسنل</Chip>}>
            {packs.length === 0 ? <EmptyState>{open ? "پک آماده‌ی مجازی برای سازمان شما منتشر نشده است." : "سهم شما در این سبد خالی است."}</EmptyState> : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {packs.map((p) => {
                  const q = mine.get(p.slug) ?? 0;
                  return (
                    <li key={p.slug} className="flex flex-col rounded-xl border border-line p-3">
                      <div className="flex gap-3">
                        {p.image_url
                          ? <img src={p.image_url} alt={p.title_fa} className="h-16 w-16 shrink-0 rounded-lg bg-neutral-50 object-contain" loading="lazy" />
                          : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-neutral-50 text-neutral-400"><Package className="h-6 w-6" aria-hidden /></span>}
                        <div className="min-w-0">
                          <Link href={`/packs/${p.slug}`} className="line-clamp-2 text-sm font-bold text-neutral-900 hover:text-mm-blue">{p.title_fa}</Link>
                          <p className="text-xs text-neutral-500">{toPersianNum(p.item_count)} قلم{p.purpose_fa ? ` · ${p.purpose_fa}` : ""}</p>
                          <p className="mt-1 text-sm font-black tabular-nums text-mm-blue">{price(p.price_minor)}</p>
                        </div>
                      </div>
                      <div className="mt-3 flex items-center justify-between rounded-lg bg-neutral-50 px-2 py-1.5 text-xs">
                        <span className="text-neutral-600">تعداد در سهم من:</span>
                        {open ? (
                          <span className="flex items-center gap-2">
                            <button type="button" aria-label="افزودن یکی" disabled={!!busy || q >= 50}
                              onClick={() => act("q" + p.slug, () => groupOrders.setItem(token, id, p.slug, q + 1))}
                              className="flex h-7 w-7 items-center justify-center rounded-md bg-mm-navy text-white disabled:opacity-40"><Plus className="h-3.5 w-3.5" /></button>
                            <b className="w-6 text-center tabular-nums">{toPersianNum(q)}</b>
                            <button type="button" aria-label="کم کردن یکی" disabled={!!busy || q <= 0}
                              onClick={() => act("q" + p.slug, () => groupOrders.setItem(token, id, p.slug, q - 1))}
                              className="flex h-7 w-7 items-center justify-center rounded-md bg-white text-neutral-700 ring-1 ring-line disabled:opacity-40"><Minus className="h-3.5 w-3.5" /></button>
                          </span>
                        ) : <b className="tabular-nums">{toPersianNum(q)}</b>}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </OpsSection>

          <OpsSection icon={Receipt} title="خلاصهٔ مالی و تسویهٔ سهم من" desc={g.organization?.display_name}>
            <div className="grid gap-4 md:grid-cols-2">
              <dl className="space-y-2 rounded-xl bg-[#F3F7FC] p-4 text-sm">
                <Row label={`ارزش سبد گروه (${toPersianNum(g.merged.units)} بسته)`} value={g.merged.units ? price(g.merged.total_minor) : "—"} />
                {!!g.discount?.percent_bps && <Row label="تخفیف خرید گروهی" value={`${toPersianNum(g.discount.percent_bps / 100)}٪ در پرداخت`} strong />}
                {!!g.discount?.tiers.length && <p className="text-xs leading-6 text-neutral-500">{g.discount.tiers.map((t) => `از ${toPersianNum(t.min_units)} پک: ${toPersianNum(t.percent_bps / 100)}٪`).join("، ")}</p>}
                <Row label={`ارزش سهم من (${toPersianNum(g.me?.units ?? 0)} بسته)`} value={g.me?.units ? price(g.me.total_minor) : "—"} strong />
                <p className="border-t border-line pt-2 text-[11px] leading-6 text-neutral-500">
                  سهم اعتبار سازمان، کیف پول رفاهی و هزینهٔ ارسال در صفحهٔ پرداخت سبد پرسنلی شما محاسبه می‌شود.
                </p>
              </dl>
              <div className="space-y-2">
                <p className="text-sm font-black text-neutral-800">شیوهٔ تسویهٔ سهم من</p>
                <Method icon={Wallet} title="سهمیهٔ سازمانی و کیف پول رفاهی" desc="در صفحهٔ پرداخت سبد پرسنلی، طبق سهمیهٔ خود شما" />
                <Method icon={CreditCard} title="پرداخت اینترنتی با کارت" desc="ماندهٔ سهم، از درگاه بانکی" />
                <Soon icon={HandCoins} title="کسر از حقوق" text="این روش هنوز در سامانه فعال نیست." />
                {g.status === "locked" && g.me && (
                  g.me.share_status === "moved_to_cart"
                    ? <OpsButton primary onClick={() => { setShoppingMode("staff"); router.push("/checkout"); }}><Check className="h-4 w-4" aria-hidden />سهم شما در سبد پرسنلی است — ادامهٔ پرداخت</OpsButton>
                    : <OpsButton primary disabled={!!busy || !g.me.units} onClick={moveToCart}><Lock className="h-4 w-4" aria-hidden />انتقال سهم من به سبد پرسنلی و پرداخت</OpsButton>
                )}
                {g.status === "open" && <p className="text-xs leading-6 text-neutral-500">پس از نهایی‌شدن سبد توسط سرگروه، دکمهٔ پرداخت سهم شما فعال می‌شود.</p>}
              </div>
            </div>
          </OpsSection>

          <OpsSection icon={Building2} title="سبد تجمیعی گروه" desc="جمع سهم همهٔ همکاران">
            {g.merged.items.length === 0 ? <EmptyState>سبد گروهی هنوز خالی است.</EmptyState> : (
              <ul className="divide-y divide-line text-sm">
                {g.merged.items.map((i) => (
                  <li key={i.slug} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate">{i.title_fa}</span>
                    <span className="text-xs text-neutral-500">{toPersianNum(i.quantity)} بسته</span>
                    <span className="whitespace-nowrap font-bold tabular-nums">{i.line_total_minor === null ? "استعلام" : formatPrice(i.line_total_minor)}</span>
                  </li>
                ))}
              </ul>
            )}
          </OpsSection>
        </div>
      </div>

      {invite && g.invite_code && <InviteDialog link={link} code={g.invite_code} org={g.organization?.display_name ?? ""} onClose={() => setInvite(false)} />}
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-white p-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF1F9] text-mm-blue"><Icon className="h-5 w-5" aria-hidden /></span>
      <div className="min-w-0"><p className="text-xs text-neutral-500">{label}</p><p className="text-base font-black tabular-nums text-neutral-900">{value}</p></div>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return <div className="flex items-center justify-between gap-2"><dt className="text-neutral-600">{label}</dt><dd className={cn("tabular-nums", strong ? "font-black text-mm-blue" : "font-bold")}>{value}</dd></div>;
}

function Method({ icon: Icon, title, desc }: { icon: typeof Users; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-line p-3">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-mm-blue" aria-hidden />
      <div><p className="text-sm font-bold text-neutral-800">{title}</p><p className="text-xs leading-6 text-neutral-500">{desc}</p></div>
    </div>
  );
}

function InviteDialog({ link, code, org, onClose }: { link: string; code: string; org: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-labelledby="invite-title" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 id="invite-title" className="flex items-center gap-2 text-base font-black"><Share2 className="h-5 w-5 text-mm-blue" aria-hidden />دعوت همکاران به سبد گروهی</h3>
          <button type="button" onClick={onClose} aria-label="بستن" className="rounded-lg p-1 hover:bg-neutral-100"><X className="h-5 w-5" /></button>
        </div>
        <p className="text-sm leading-7 text-neutral-600">این پیوند را برای همکاران {org} بفرستید. فقط اعضای فعال همین سازمان می‌توانند بپیوندند.</p>
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-neutral-50 p-2">
          <input readOnly dir="ltr" value={link} className="min-w-0 flex-1 bg-transparent px-1 text-left font-mono text-xs" aria-label="پیوند دعوت" />
          <button type="button" className="inline-flex items-center gap-1 rounded-lg bg-mm-navy px-3 py-2 text-xs font-bold text-white"
            onClick={() => { navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => setCopied(false)); }}>
            <ClipboardCopy className="h-3.5 w-3.5" aria-hidden />{copied ? "کپی شد" : "کپی"}
          </button>
        </div>
        <p className="mt-2 text-xs text-neutral-500">کد دعوت: <b dir="ltr" className="font-mono">{code}</b></p>
      </div>
    </div>
  );
}

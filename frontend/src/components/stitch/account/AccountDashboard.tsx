"use client";
// 2026-12-13 Stitch placement: /account customer dashboard, layout of Stitch screens _15 (desktop) and _13 (mobile).
// Replaces the wiring of CustomerDashboard.tsx (kept untouched as the previous version). UI only:
// every value comes from the existing APIs — GET /me/loyalty, GET /me/credit, GET /orders (personal),
// GET /me/addresses, GET /me/notifications, GET /me/pack-drafts (personal drafts), GET /me/org-invitations
// (OrgInvitations) and /me/contexts via useModeAccess. Stitch sample names/numbers/images are NOT used;
// a section whose data is missing is hidden or shows an honest empty/error state.
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award, Bell, Boxes, Building2, CheckCircle2, ChevronLeft, ClipboardList, Coins, Gift, Heart, LifeBuoy,
  LogOut, MapPin, Package, Plus, Settings2, ShoppingBasket, Store, Truck, Undo2, UserRound, Users, Wallet,
  type LucideIcon,
} from "lucide-react";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { apiRequest, orders as ordersApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useModeAccess } from "@/lib/shopping-mode";
import { OrgInvitations } from "@/components/account/OrgInvitations";
import type { SavedAddress } from "@/lib/types";
import { PanelCard } from "./OrderBits";
import { LiveOrder, OrderRow, type ListOrder } from "./OrdersList";
import { ACTIVE_STATUSES, DONE_STATUSES, STOPPED_STATUSES, faDateTime } from "./orderStatus";

type Tier = { id: number; name_fa: string; min_lifetime_coins: number; lifetime_coins?: number; coins_to_next_tier?: number;
  next_tier?: { name_fa: string; min_lifetime_coins: number } | null };
type Loyalty = { balance_coins: number; tier: Tier | null };
type Credit = { total_available_minor?: number; total_available: string; allocations: unknown[] };
type Notification = { id: number; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null };
type PackDraft = { id: number; title: string; status: string; draft: { items: unknown[]; count: number } };

const ORDER_SAMPLE = 50; // backend MAX_PAGE_SIZE for GET /orders
const fa = (n: number) => toPersianNum(n.toLocaleString("en-US"));

export default function AccountDashboard() {
  const { user } = useAuth();
  return <DashboardBody key={user?.id ?? "guest"} />;
}

function DashboardBody() {
  const { user, token, loading, logout, adminAccess } = useAuth();
  const access = useModeAccess(); // org entry only when the server grants an org buyer role
  const [loyalty, setLoyalty] = useState<Loyalty | null>(null);
  const [credit, setCredit] = useState<Credit | null>(null);
  const [orders, setOrders] = useState<{ items: ListOrder[]; total: number } | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [notes, setNotes] = useState<{ items: Notification[]; unread: number } | null>(null);
  const [packs, setPacks] = useState<{ items: PackDraft[]; total: number } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!token) return;
    const fail = (k: string) => (e: unknown) => setErrors((p) => ({ ...p, [k]: e instanceof Error ? e.message : "دریافت نشد" }));
    apiRequest<Loyalty>("/me/loyalty", { token }).then(setLoyalty).catch(fail("loyalty"));
    if (user?.role === "customer") {
      apiRequest<Credit>("/me/credit", { token }).then(setCredit).catch(fail("credit"));
      ordersApi.list(token, 1, ORDER_SAMPLE, "personal").then((r) => setOrders({ items: r.items as ListOrder[], total: r.total })).catch(fail("orders"));
    }
    apiRequest<{ items: SavedAddress[] }>("/me/addresses", { token }).then((r) => setAddresses(r.items)).catch(fail("addresses"));
    apiRequest<{ items: Notification[]; unread: number }>("/me/notifications", { token }).then(setNotes).catch(fail("notes"));
    apiRequest<{ items: PackDraft[]; total: number }>("/me/pack-drafts?page=1&status=draft", { token }).then(setPacks).catch(fail("packs"));
  }, [token, user?.role]);

  if (loading) return <p className="container-page p-8" role="status">در حال بررسی ورود…</p>;
  if (!user)
    return (
      <main className="container-page py-12" dir="rtl">
        <h1 className="text-2xl font-bold text-[#0A2735]">حساب من</h1>
        <Link className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[#0A2735] px-6 text-sm font-bold text-white" href={"/login?next=" + encodeURIComponent("/account")}>
          ورود به حساب
        </Link>
      </main>
    );

  const tier = loyalty?.tier ?? null;
  const next = tier?.next_tier ?? null;
  const lifetime = tier?.lifetime_coins ?? null;
  const progress = next && lifetime !== null && next.min_lifetime_coins > 0 ? Math.min(1, lifetime / next.min_lifetime_coins) : null;
  const initials = user.full_name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("‌");
  const live = orders?.items.find((o) => ACTIVE_STATUSES.includes(o.status) && o.status !== "pending") ?? null;
  const count = (list: string[]) => orders?.items.filter((o) => list.includes(o.status)).length ?? 0;
  const partial = !!orders && orders.total > orders.items.length;
  const defaultAddr = addresses?.find((a) => a.is_default) ?? addresses?.[0] ?? null;
  const isCustomer = user.role === "customer";

  // Mobile account menu (Stitch _13); every subtitle is either real data or a static description of the page.
  const menu: { href: string; label: string; sub?: string; icon: LucideIcon; show?: boolean }[] = [
    { href: "/me/addresses", label: "نشانی‌های من", icon: MapPin,
      sub: defaultAddr ? `${defaultAddr.province}، ${defaultAddr.city}، ${defaultAddr.line1}` : addresses ? "هنوز نشانی‌ای ذخیره نشده" : undefined },
    { href: "/wishlist", label: "علاقه‌مندی‌ها", icon: Heart, sub: "کالاهای ذخیره‌شده" },
    { href: "/account/packs", label: "پک‌های ذخیره‌شده", icon: ShoppingBasket, sub: packs ? `${fa(packs.total)} پک ذخیره‌شده` : undefined },
    { href: "/wallet", label: "کیف پول و اعتبار", icon: Wallet, show: isCustomer },
    { href: "/60coin", label: "۶۰کوین و ۶۰کلاب", icon: Coins },
    { href: "/notifications", label: "پیام‌ها و اعلان‌ها", icon: Bell, sub: notes && notes.unread > 0 ? `${fa(notes.unread)} اعلان خوانده‌نشده` : undefined },
    { href: "/requests", label: "درخواست‌های خرید", icon: ClipboardList },
    { href: "/support", label: "پشتیبانی و تیکت", icon: LifeBuoy },
    { href: "/benefits", label: "مزایای کارکنان", icon: Gift, show: access.staff },
  ];

  return (
    <main className="internal-page container-page py-6 md:py-8" dir="rtl">
      {token && <OrgInvitations token={token} />}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-5">
          {/* ── Profile card (Stitch _15/_13: navy card, name + phone + «حساب فعال») ── */}
          <section aria-label="اطلاعات کاربری" className="rounded-[18px] bg-[#0A2735] p-5 text-white md:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex min-w-0 items-center gap-4">
                <span aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg font-bold md:h-16 md:w-16">
                  {initials || <UserRound className="h-7 w-7" />}
                </span>
                <div className="min-w-0">
                  <h1 className="truncate text-xl font-bold md:text-2xl"><span className="sr-only">حساب کاربری: </span>{user.full_name}</h1>
                  <p className="mt-1 truncate text-sm text-white/70" dir="ltr">{user.phone ? toPersianNum(user.phone) : user.email}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/60club" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-white/10 px-4 text-xs font-bold hover:bg-white/15">
                  <Award className="h-4 w-4 text-[#F2C14E]" aria-hidden="true" />
                  {errors.loyalty ? "۶۰کلاب" : !loyalty ? "در حال دریافت…" : tier ? <>۶۰کلاب: {tier.name_fa}</> : "عضویت در ۶۰کلاب"}
                </Link>
              </div>
            </div>
            {progress !== null && next && lifetime !== null && (
              <div className="mt-5">
                <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs">
                  <span className="font-bold">پیشرفت تا سطح «{next.name_fa}»</span>
                  <span className="tabular-nums text-white/70">{fa(lifetime)} از {fa(next.min_lifetime_coins)} کوین</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuemin={0} aria-valuemax={next.min_lifetime_coins} aria-valuenow={lifetime} aria-label="پیشرفت سطح باشگاه">
                  <div className="h-full rounded-full bg-[#F2C14E]" style={{ width: `${progress * 100}%` }} />
                </div>
              </div>
            )}
          </section>

          {/* ── My orders (Stitch _15 orders-section: 3 counters + active order + tracking) ── */}
          {isCustomer && (
            <PanelCard aria-labelledby="dash-orders" className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 id="dash-orders" className="text-lg font-bold text-[#0A2735]">سفارش‌های من</h2>
                  <p className="text-xs text-[#304A59]">پیگیری وضعیت و ارسال سفارش‌ها</p>
                </div>
                <Link href="/orders" className="inline-flex min-h-10 items-center gap-1 rounded-[14px] px-3 text-sm font-bold text-petrol hover:bg-warm-peach">
                  <span className="hidden sm:inline">همهٔ سفارش‌ها و رهگیری</span><span className="sm:hidden">همه</span><ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
              {errors.orders ? (
                <p role="alert" className="rounded-[14px] bg-danger-50 p-3 text-sm text-danger-700">{errors.orders}</p>
              ) : !orders ? (
                <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="h-20 animate-pulse rounded-[18px] bg-neutral-100" />)}</div>
              ) : orders.items.length === 0 ? (
                <div className="py-8 text-center">
                  <Package className="mx-auto h-8 w-8 text-ink-faint" aria-hidden="true" />
                  <p className="mt-3 text-sm text-[#304A59]">هنوز سفارشی ثبت نکرده‌اید.</p>
                  <Link href="/search" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#FF6D41] px-6 text-sm font-bold text-white hover:brightness-95">مشاهده محصولات</Link>
                </div>
              ) : (
                <>
                  <ul className="grid grid-cols-3 gap-2 md:gap-3" aria-label="خلاصهٔ وضعیت سفارش‌ها">
                    {[
                      { label: "جاری", n: count(ACTIVE_STATUSES), icon: Truck, tone: "bg-[#004E72]/10 text-[#004E72]" },
                      { label: "تحویل‌شده", n: count(DONE_STATUSES), icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700" },
                      { label: "لغو یا بازپرداخت", n: count(STOPPED_STATUSES), icon: Undo2, tone: "bg-[#FF6D41]/10 text-[#C8501E]" },
                    ].map((s) => (
                      <li key={s.label} className="flex flex-col items-center gap-1 rounded-[14px] bg-[#F6F4EF] p-3 text-center md:flex-row md:gap-3 md:text-right">
                        <span className={cn("flex h-9 w-9 items-center justify-center rounded-full", s.tone)}><s.icon className="h-4 w-4" aria-hidden="true" /></span>
                        <span>
                          <span className="block text-lg font-bold tabular-nums text-[#0A2735]">{fa(s.n)}</span>
                          <span className="block text-[11px] text-[#304A59] md:text-xs">{s.label}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {partial && <p className="text-[11px] text-[#304A59]">شمارش بر پایهٔ {fa(orders.items.length)} سفارش اخیر از {fa(orders.total)} سفارش.</p>}
                  {live && token && <LiveOrder token={token} order={live} />}
                  <ul className="space-y-3">
                    {orders.items.filter((o) => o !== live).slice(0, 3).map((o) => <OrderRow key={o.order_number} order={o} />)}
                  </ul>
                </>
              )}
            </PanelCard>
          )}

          {/* ── Saved packs (Stitch _15 packs-section; real /me/pack-drafts, hidden on error) ── */}
          {!errors.packs && (
            <PanelCard aria-labelledby="dash-packs">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 id="dash-packs" className="flex items-center gap-2 text-base font-bold text-[#0A2735]"><ShoppingBasket className="h-5 w-5 text-petrol" aria-hidden="true" />پک‌های ذخیره‌شده</h2>
                <Link href="/pack-builder" className="inline-flex min-h-10 items-center gap-1 text-sm font-bold text-petrol">ساخت پک جدید<ChevronLeft className="h-4 w-4" aria-hidden="true" /></Link>
              </div>
              {!packs ? <div className="h-16 animate-pulse rounded-[14px] bg-neutral-100" />
                : packs.items.length === 0 ? <p className="text-sm text-[#304A59]">هنوز پکی ذخیره نکرده‌اید.</p>
                : (
                  <ul className="grid gap-2 md:grid-cols-2">
                    {packs.items.slice(0, 4).map((p) => (
                      <li key={p.id}>
                        <Link href="/account/packs" className="flex min-h-14 items-center justify-between gap-3 rounded-[14px] bg-[#F6F4EF] p-3 hover:bg-warm-peach">
                          <span className="flex min-w-0 items-center gap-3">
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-white text-petrol"><Boxes className="h-5 w-5" aria-hidden="true" /></span>
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-bold text-[#0A2735]">{p.title || "پک بی‌نام"}</span>
                              <span className="block text-xs text-[#304A59]">{fa(p.draft?.items?.length ?? 0)} قلم کالا{p.draft?.count ? ` • ${fa(p.draft.count)} عدد` : ""}</span>
                            </span>
                          </span>
                          <ChevronLeft className="h-4 w-4 shrink-0 text-[#304A59]" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              {packs && packs.total > 4 && <Link href="/account/packs" className="mt-3 inline-block text-xs font-bold text-petrol">مشاهدهٔ همهٔ {fa(packs.total)} پک</Link>}
            </PanelCard>
          )}

          {/* ── Mobile account menu (Stitch _13); on desktop the account sidebar holds these links ── */}
          <nav aria-label="گزینه‌های حساب کاربری" className="overflow-hidden rounded-[18px] border border-[#E4E2DD] bg-white lg:hidden">
            <ul className="divide-y divide-line">
              {menu.filter((m) => m.show !== false).map((m) => (
                <li key={m.href}>
                  <Link href={m.href} className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 hover:bg-[#F6F4EF]">
                    <span className="flex min-w-0 items-center gap-3">
                      <m.icon className="h-5 w-5 shrink-0 text-petrol" aria-hidden="true" />
                      <span className="min-w-0">
                        <span className="block text-sm font-bold text-[#0A2735]">{m.label}</span>
                        {m.sub && <span className="block truncate text-xs text-[#304A59]">{m.sub}</span>}
                      </span>
                    </span>
                    <ChevronLeft className="h-4 w-4 shrink-0 text-[#304A59]" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        {/* ── Side column ── */}
        <aside className="space-y-5 md:grid md:grid-cols-2 md:gap-5 md:space-y-0 xl:block xl:space-y-5" aria-label="خلاصهٔ حساب">
          {/* Organizational portal: only for users the server grants an org role */}
          {access.org && (
            <Link href="/org" className="flex items-center justify-between gap-3 rounded-[18px] border-2 border-[#004E72]/20 bg-white p-4 hover:border-[#004E72]/50 md:col-span-2">
              <span className="flex items-center gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-[14px] bg-[#004E72] text-white"><Building2 className="h-5 w-5" aria-hidden="true" /></span>
                <span>
                  <span className="block text-sm font-bold text-[#0A2735]">ورود به درگاه سازمانی</span>
                  <span className="block text-xs text-[#304A59]">خرید و درخواست‌های سازمان در پنل جداگانه</span>
                </span>
              </span>
              <ChevronLeft className="h-4 w-4 text-[#304A59]" aria-hidden="true" />
            </Link>
          )}

          {/* Wallet / 60coin */}
          <section aria-labelledby="dash-assets" className="rounded-[18px] bg-[#0A2735] p-5 text-white">
            <h2 id="dash-assets" className="flex items-center gap-2 text-base font-bold"><Wallet className="h-5 w-5 text-[#F2C14E]" aria-hidden="true" />کیف پول و ۶۰کوین</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {isCustomer && (
                <Link href="/wallet" className="rounded-[14px] bg-white/10 p-3 hover:bg-white/15">
                  <span className="block text-xs text-white/70">اعتبار قابل استفاده</span>
                  <span className="mt-1 block text-base font-bold tabular-nums">
                    {errors.credit ? "—" : !credit ? "…" : typeof credit.total_available_minor === "number" ? formatPrice(credit.total_available_minor) : `${credit.total_available} ریال`}
                  </span>
                </Link>
              )}
              <Link href="/60coin" className={cn("rounded-[14px] bg-white/10 p-3 hover:bg-white/15", !isCustomer && "col-span-2")}>
                <span className="block text-xs text-white/70">موجودی ۶۰کوین</span>
                <span className="mt-1 block text-base font-bold tabular-nums">
                  {errors.loyalty ? "—" : !loyalty ? "…" : <>{fa(loyalty.balance_coins)} <span className="text-xs font-bold text-white/70">کوین</span></>}
                </span>
              </Link>
            </div>
            {credit && credit.allocations.length === 0 && <p className="mt-3 text-xs leading-6 text-white/70">تخصیص اعتباری برای این حساب ثبت نشده است.</p>}
          </section>

          {/* Addresses (Stitch _15 addresses-section) */}
          <PanelCard aria-labelledby="dash-addr">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="dash-addr" className="flex items-center gap-2 text-base font-bold text-[#0A2735]"><MapPin className="h-4 w-4 text-petrol" aria-hidden="true" />نشانی‌های من</h2>
              <Link href="/me/addresses" className="inline-flex min-h-9 items-center gap-1 rounded-full border border-[#E4E2DD] px-3 text-xs font-bold text-petrol hover:bg-[#F6F4EF]"><Plus className="h-3.5 w-3.5" aria-hidden="true" />افزودن نشانی</Link>
            </div>
            {errors.addresses ? <p className="text-sm text-danger-700">{errors.addresses}</p>
              : !addresses ? <div className="h-16 animate-pulse rounded-[14px] bg-neutral-100" />
              : addresses.length === 0 ? <p className="text-sm text-[#304A59]">هنوز نشانی‌ای ذخیره نکرده‌اید.</p>
              : (
                <ul className="space-y-2">
                  {addresses.slice(0, 2).map((a) => (
                    <li key={a.id} className={cn("rounded-[14px] border bg-[#F6F4EF] p-3", a.is_default ? "border-[#0A2735]" : "border-transparent")}>
                      <p className="flex items-center gap-2 text-sm font-bold text-[#0A2735]">
                        {a.title}{a.is_default && <span className="rounded-full bg-[#0A2735] px-2 py-0.5 text-[10px] font-bold text-white">پیش‌فرض</span>}
                      </p>
                      <p className="mt-1 text-xs leading-6 text-[#304A59]">{a.province}، {a.city}، {a.line1}</p>
                      <p className="text-xs text-[#304A59]">گیرنده: {a.recipient}</p>
                    </li>
                  ))}
                </ul>
              )}
          </PanelCard>

          {/* Notifications */}
          <PanelCard aria-labelledby="dash-notes">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="dash-notes" className="flex items-center gap-2 text-base font-bold text-[#0A2735]">
                <Bell className="h-4 w-4 text-petrol" aria-hidden="true" />پیام‌ها و اعلان‌ها
                {notes && notes.unread > 0 && <span className="rounded-full bg-[#FF6D41] px-2 py-0.5 text-[11px] font-bold text-white">{fa(notes.unread)}</span>}
              </h2>
              <Link href="/notifications" className="text-xs font-bold text-petrol">همه</Link>
            </div>
            {errors.notes ? <p className="text-sm text-danger-700">{errors.notes}</p>
              : !notes ? <div className="h-16 animate-pulse rounded-[14px] bg-neutral-100" />
              : notes.items.length === 0 ? <p className="text-sm text-[#304A59]">اعلانی ندارید.</p>
              : (
                <ul className="space-y-2">
                  {notes.items.slice(0, 3).map((n) => (
                    <li key={n.id} className="rounded-[14px] bg-[#F6F4EF] p-3">
                      <p className={cn("text-sm text-[#0A2735]", !n.read_at && "font-bold")}>{n.title}</p>
                      {n.body && <p className="mt-1 line-clamp-2 text-xs leading-6 text-[#304A59]">{n.body}</p>}
                      <p className="mt-1 text-[11px] text-ink-faint">{faDateTime(n.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
          </PanelCard>

          {(user.role === "supplier" || user.role === "admin") && (
            <PanelCard aria-label="پنل‌های کاری" className="space-y-2">
              {user.role === "supplier" && (
                <Link href="/supplier" className="flex min-h-11 items-center gap-2 rounded-[14px] bg-[#F6F4EF] px-3 text-sm font-bold text-[#0A2735]"><Store className="h-4 w-4 text-petrol" aria-hidden="true" />پنل تأمین‌کننده</Link>
              )}
              {user.role !== "admin" && adminAccess?.is_staff && <Link href="/admin" className="flex min-h-11 items-center gap-2 rounded-xl bg-warm-cream px-3 text-sm font-bold text-mm-text">میز کار همکاران</Link>}
              {user.role === "admin" && (
                <>
                  <Link href="/admin" className="flex min-h-11 items-center gap-2 rounded-[14px] bg-[#F6F4EF] px-3 text-sm font-bold text-[#0A2735]"><Settings2 className="h-4 w-4 text-petrol" aria-hidden="true" />مدیریت کالا</Link>
                  <Link href="/crm" className="flex min-h-11 items-center gap-2 rounded-[14px] bg-[#F6F4EF] px-3 text-sm font-bold text-[#0A2735]"><Users className="h-4 w-4 text-petrol" aria-hidden="true" />پیگیری مشتریان</Link>
                </>
              )}
            </PanelCard>
          )}

          <button type="button" onClick={logout} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-[18px] border border-[#E4E2DD] bg-white text-sm font-bold text-danger-700 hover:bg-danger-50 md:col-span-2">
            <LogOut className="h-4 w-4" aria-hidden="true" />خروج از حساب کاربری
          </button>
        </aside>
      </div>
    </main>
  );
}

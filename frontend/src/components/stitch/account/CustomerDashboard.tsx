"use client";
// 2026-12-08 wave 1: colours aligned to the Stitch 12-07 harmonized account/receipt screens (170/171, 168/169).
// /account — personal customer dashboard (Stitch 79). Used ONLY by /account; the shared AccountPanel
// shell (wallet/60coin/60club) is untouched. Every number comes from the real API:
//   GET /me/loyalty, GET /me/credit (customers), GET /orders, GET /me/addresses, GET /me/notifications,
//   GET /me/org-invitations (OrgInvitations). Personal and organizational panels stay separate:
//   organizational features are reached through a single «پنل سازمانی» entry.
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Award, Bell, Building2, ChevronLeft, Coins, Heart, LogOut, MapPin, Package, Plus,
  ShoppingBag, Wallet, ClipboardList, Gift, Boxes, Store, Settings2, Users, LifeBuoy,
} from "lucide-react";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";
import { apiRequest, orders as ordersApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useModeAccess } from "@/lib/shopping-mode";
import { OrgInvitations } from "@/components/account/OrgInvitations";
import type { SavedAddress } from "@/lib/types";
import { PanelCard } from "./OrderBits";
import { LiveOrder, OrderRow, type ListOrder } from "./OrdersList";
import { ACTIVE_STATUSES, faDateTime } from "./orderStatus";

type Tier = { id: number; name_fa: string; min_lifetime_coins: number; lifetime_coins?: number; coins_to_next_tier?: number;
  next_tier?: { name_fa: string; min_lifetime_coins: number } | null };
type Loyalty = { balance_coins: number; tier: Tier | null };
type Credit = { total_available_minor?: number; total_available: string; allocations: unknown[] };
type Notification = { id: number; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null };

export default function CustomerDashboard() {
  const { user } = useAuth();
  return <DashboardBody key={user?.id ?? "guest"} />;
}

function DashboardBody() {
  const { user, token, loading, logout, adminAccess } = useAuth();
  // D-2026-11-29-2: organizational entries only for what the server grants (benefits = member, org panel = buyer role).
  const access = useModeAccess();
  const [loyalty, setLoyalty] = useState<Loyalty | null>(null);
  const [credit, setCredit] = useState<Credit | null>(null);
  const [orders, setOrders] = useState<{ items: ListOrder[]; total: number } | null>(null);
  const [addresses, setAddresses] = useState<SavedAddress[] | null>(null);
  const [notes, setNotes] = useState<{ items: Notification[]; unread: number } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!token) return;
    const fail = (k: string) => (e: unknown) => setErrors((p) => ({ ...p, [k]: e instanceof Error ? e.message : "دریافت نشد" }));
    apiRequest<Loyalty>("/me/loyalty", { token }).then(setLoyalty).catch(fail("loyalty"));
    if (user?.role === "customer") {
      apiRequest<Credit>("/me/credit", { token }).then(setCredit).catch(fail("credit"));
      ordersApi.list(token, 1, 5, "personal").then((r) => setOrders({ items: r.items as ListOrder[], total: r.total })).catch(fail("orders"));
    }
    apiRequest<{ items: SavedAddress[] }>("/me/addresses", { token }).then((r) => setAddresses(r.items)).catch(fail("addresses"));
    apiRequest<{ items: Notification[]; unread: number }>("/me/notifications", { token }).then(setNotes).catch(fail("notes"));
  }, [token, user?.role]);

  if (loading) return <p className="container-page p-8" role="status">در حال بررسی ورود…</p>;
  if (!user)
    return (
      <main className="container-page py-12" dir="rtl">
        <h1 className="text-2xl font-black text-mm-navy">حساب من</h1>
        <Link className="mt-5 inline-flex min-h-11 items-center rounded-full bg-mm-deep px-6 text-sm font-bold text-white" href={"/login?next=" + encodeURIComponent("/account")}>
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

  return (
    <main className="internal-page container-page py-6 md:py-8" dir="rtl">
      <h1 className="sr-only">حساب من</h1>
      {token && <OrgInvitations token={token} />}

      {/* Inside the account shell (sidebar + content) the side column stacks under the main one until 1600px. */}
      <div className="grid gap-5 min-[1600px]:grid-cols-[minmax(0,1fr)_340px]">
        {/* ── Main column ─────────────────────────────────────────── */}
        <div className="min-w-0 space-y-5">
          {/* Profile + club (Stitch 79 hero card) */}
          <PanelCard aria-label="مشخصات حساب" className="md:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-4">
                <span aria-hidden="true" className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-mm-blue/10 text-xl font-black text-mm-navy">{initials}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xl font-black text-mm-navy md:text-2xl">{user.full_name}</p>
                  </div>
                  <p className="mt-1 truncate text-sm text-mm-muted" dir="ltr">{user.email}</p>
                </div>
              </div>
              <Link href="/60club" className="flex items-center gap-3 rounded-2xl border border-warm-beige bg-warm-cream px-4 py-3 hover:border-sun">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-sun-soft text-mm-deep"><Award className="h-5 w-5" aria-hidden="true" /></span>
                <span>
                  <span className="block text-sm font-black text-mm-text">باشگاه مشتریان ۶۰کلاب</span>
                  <span className="block text-xs text-mm-muted">
                    {errors.loyalty ? "اطلاعات باشگاه دریافت نشد" : !loyalty ? "در حال دریافت…" : tier ? <>سطح فعلی: <b className="text-mm-navy">{tier.name_fa}</b></> : "هنوز سطحی تخصیص داده نشده است"}
                  </span>
                </span>
              </Link>
            </div>
            {progress !== null && next && lifetime !== null && (
              <div className="mt-5">
                <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs">
                  <span className="font-bold text-mm-text">پیشرفت تا سطح «{next.name_fa}»</span>
                  <span className="tabular-nums text-mm-muted">{toPersianNum(lifetime.toLocaleString("en-US"))} از {toPersianNum(next.min_lifetime_coins.toLocaleString("en-US"))} کوین</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuemin={0} aria-valuemax={next.min_lifetime_coins} aria-valuenow={lifetime} aria-label="پیشرفت سطح باشگاه">
                  <div className="h-full rounded-full bg-mm-navy" style={{ width: `${progress * 100}%` }} />
                </div>
              </div>
            )}
          </PanelCard>

          {/* Orders (Stitch 79 order inbox) */}
          {user.role === "customer" && (
            <section aria-labelledby="dash-orders" className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 id="dash-orders" className="whitespace-nowrap text-lg font-black text-mm-navy">
                  پیشخوان سفارش‌ها{orders ? <span className="mr-1 text-sm font-bold text-mm-muted">({toPersianNum(orders.total)})</span> : null}
                </h2>
                <Link href="/orders" className="inline-flex min-h-10 items-center gap-1 rounded-xl px-3 text-sm font-bold text-petrol hover:bg-warm-peach">
                  <span className="hidden sm:inline">همهٔ سفارش‌ها و رهگیری</span><span className="sm:hidden">همه</span><ChevronLeft className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
              {errors.orders ? (
                <p role="alert" className="rounded-xl bg-danger-50 p-3 text-sm text-danger-700">{errors.orders}</p>
              ) : !orders ? (
                <div className="space-y-3">{[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-neutral-100" />)}</div>
              ) : orders.items.length === 0 ? (
                <PanelCard className="py-12 text-center">
                  <Package className="mx-auto h-8 w-8 text-ink-faint" aria-hidden="true" />
                  <p className="mt-3 text-sm text-mm-muted">هنوز سفارشی ثبت نکرده‌اید.</p>
                  <Link href="/search" className="mt-4 inline-flex min-h-11 items-center rounded-full bg-cta px-6 text-sm font-black text-white hover:bg-cta-hover">مشاهده محصولات</Link>
                </PanelCard>
              ) : (
                <>
                  {live && token && <LiveOrder token={token} order={live} />}
                  <ul className="space-y-3">
                    {orders.items.filter((o) => o !== live).slice(0, 3).map((o) => <OrderRow key={o.order_number} order={o} />)}
                  </ul>
                </>
              )}
            </section>
          )}

          {/* Quick links — personal features only */}
          {/* The account sidebar holds the same links on desktop; quick links stay for mobile/tablet only. */}
          <PanelCard aria-labelledby="dash-links" className="lg:hidden">
            <h2 id="dash-links" className="mb-3 text-base font-black text-mm-navy">دسترسی سریع</h2>
            <nav aria-label="بخش‌های حساب کاربری" className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
              {[
                { href: "/orders", label: "سفارش‌ها", icon: ShoppingBag },
                { href: "/wishlist", label: "علاقه‌مندی‌ها", icon: Heart },
                { href: "/me/addresses", label: "دفترچهٔ نشانی", icon: MapPin },
                { href: "/notifications", label: "اعلان‌ها", icon: Bell },
                { href: "/wallet", label: "کیف پول و اعتبار", icon: Wallet },
                { href: "/60coin", label: "۶۰کوین", icon: Coins },
                { href: "/60club", label: "۶۰کلاب", icon: Award },
                { href: "/requests", label: "درخواست‌ها", icon: ClipboardList },
                { href: "/support", label: "پشتیبانی و تیکت", icon: LifeBuoy },
                { href: "/benefits", label: "مزایای کارکنان", icon: Gift },
                { href: "/pack-builder", label: "پکت رو خودت بچین", icon: Boxes },
              ].filter((l) => l.href !== "/benefits" || access.staff).map((l) => (
                <Link key={l.href} href={l.href} className="flex min-h-12 items-center gap-2 rounded-xl bg-warm-cream px-3 text-sm font-bold text-mm-text hover:bg-warm-peach hover:text-petrol">
                  <l.icon className="h-4 w-4 shrink-0 text-petrol" aria-hidden="true" />{l.label}
                </Link>
              ))}
            </nav>
          </PanelCard>
        </div>

        {/* ── Side column ─────────────────────────────────────────── */}
        <aside className="space-y-5 md:grid md:grid-cols-2 md:gap-5 md:space-y-0 min-[1600px]:block min-[1600px]:space-y-5" aria-label="خلاصهٔ حساب">
          {/* Assets (Stitch 79 navy card) */}
          <section aria-labelledby="dash-assets" className="rounded-2xl bg-ink p-5 text-white">
            <h2 id="dash-assets" className="flex items-center gap-2 text-base font-black"><Wallet className="h-5 w-5 text-honey" aria-hidden="true" />دارایی‌های شما</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {user.role === "customer" && (
                <Link href="/wallet" className="rounded-xl bg-white/10 p-3 hover:bg-white/15">
                  <span className="block text-xs text-white/70">اعتبار قابل استفاده</span>
                  <span className="mt-1 block text-base font-black tabular-nums">
                    {errors.credit ? "—" : !credit ? "…" : typeof credit.total_available_minor === "number" ? formatPrice(credit.total_available_minor) : `${credit.total_available} ریال`}
                  </span>
                </Link>
              )}
              <Link href="/60coin" className={cn("rounded-xl bg-white/10 p-3 hover:bg-white/15", user.role !== "customer" && "col-span-2")}>
                <span className="block text-xs text-white/70">موجودی ۶۰کوین</span>
                <span className="mt-1 block text-base font-black tabular-nums">
                  {errors.loyalty ? "—" : !loyalty ? "…" : <>{toPersianNum(loyalty.balance_coins.toLocaleString("en-US"))} <span className="text-xs font-bold text-white/70">کوین</span></>}
                </span>
              </Link>
            </div>
            {credit && credit.allocations.length === 0 && (
              <p className="mt-3 text-xs leading-6 text-white/70">تخصیص اعتباری برای این حساب ثبت نشده است.</p>
            )}
          </section>

          {/* Addresses */}
          <PanelCard aria-labelledby="dash-addr">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="dash-addr" className="flex items-center gap-2 text-base font-black text-mm-navy"><MapPin className="h-4 w-4 text-petrol" aria-hidden="true" />نشانی‌های تحویل</h2>
              <Link href="/me/addresses" className="inline-flex items-center gap-1 text-xs font-bold text-petrol"><Plus className="h-3.5 w-3.5" aria-hidden="true" />مدیریت</Link>
            </div>
            {errors.addresses ? <p className="text-sm text-danger-700">{errors.addresses}</p>
              : !addresses ? <div className="h-16 animate-pulse rounded-xl bg-neutral-100" />
              : addresses.length === 0 ? <p className="text-sm text-mm-muted">هنوز نشانی‌ای ذخیره نکرده‌اید.</p>
              : (
                <ul className="space-y-2">
                  {addresses.slice(0, 2).map((a) => (
                    <li key={a.id} className={cn("rounded-xl bg-warm-cream p-3", a.is_default && "border-r-4 border-mm-navy")}>
                      <p className="flex items-center gap-2 text-sm font-black text-mm-text">
                        {a.title}{a.is_default && <span className="rounded-full bg-mm-blue/10 px-2 py-0.5 text-[10px] font-bold text-petrol">پیش‌فرض</span>}
                      </p>
                      <p className="mt-1 text-xs leading-6 text-mm-muted">{a.province}، {a.city}، {a.line1}</p>
                      <p className="text-xs text-mm-muted">گیرنده: {a.recipient}</p>
                    </li>
                  ))}
                </ul>
              )}
          </PanelCard>

          {/* Notifications (in place of Stitch's "expert messages": real /me/notifications) */}
          <PanelCard aria-labelledby="dash-notes">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="dash-notes" className="flex items-center gap-2 text-base font-black text-mm-navy">
                <Bell className="h-4 w-4 text-petrol" aria-hidden="true" />اعلان‌های تازه
                {notes && notes.unread > 0 && <span className="rounded-full bg-cta px-2 py-0.5 text-[11px] font-black text-white">{toPersianNum(notes.unread)}</span>}
              </h2>
              <Link href="/notifications" className="text-xs font-bold text-petrol">همه</Link>
            </div>
            {errors.notes ? <p className="text-sm text-danger-700">{errors.notes}</p>
              : !notes ? <div className="h-16 animate-pulse rounded-xl bg-neutral-100" />
              : notes.items.length === 0 ? <p className="text-sm text-mm-muted">اعلانی ندارید.</p>
              : (
                <ul className="space-y-2">
                  {notes.items.slice(0, 3).map((n) => (
                    <li key={n.id} className="rounded-xl bg-warm-cream p-3">
                      <p className={cn("text-sm text-mm-text", !n.read_at && "font-black")}>{n.title}</p>
                      {n.body && <p className="mt-1 line-clamp-2 text-xs leading-6 text-mm-muted">{n.body}</p>}
                      <p className="mt-1 text-[11px] text-ink-faint">{faDateTime(n.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
          </PanelCard>

          {/* Organizational panel: ONE compact entry (owner decision: personal and org panels are separate) */}
          {access.org && <Link href="/org" className="flex items-center justify-between gap-3 rounded-2xl border border-warm-beige bg-white p-4 hover:border-mm-blue/40">
            <span className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-warm-cream text-mm-navy"><Building2 className="h-5 w-5" aria-hidden="true" /></span>
              <span>
                <span className="block text-sm font-black text-mm-text">پنل سازمانی</span>
                <span className="block text-xs text-mm-muted">خرید و درخواست‌های سازمان در پنل جداگانه</span>
              </span>
            </span>
            <ChevronLeft className="h-4 w-4 text-mm-muted" aria-hidden="true" />
          </Link>}

          {(user.role === "supplier" || user.role === "admin") && (
            <PanelCard aria-label="پنل‌های کاری" className="space-y-2">
              {user.role === "supplier" && (
                <Link href="/supplier" className="flex min-h-11 items-center gap-2 rounded-xl bg-warm-cream px-3 text-sm font-bold text-mm-text"><Store className="h-4 w-4 text-petrol" aria-hidden="true" />پنل تأمین‌کننده</Link>
              )}
              {user.role !== "admin" && adminAccess?.is_staff && <Link href="/admin" className="flex min-h-11 items-center gap-2 rounded-xl bg-warm-cream px-3 text-sm font-bold text-mm-text">میز کار همکاران</Link>}
              {user.role === "admin" && (
                <>
                  <Link href="/admin" className="flex min-h-11 items-center gap-2 rounded-xl bg-warm-cream px-3 text-sm font-bold text-mm-text"><Settings2 className="h-4 w-4 text-petrol" aria-hidden="true" />مدیریت کالا</Link>
                  <Link href="/crm" className="flex min-h-11 items-center gap-2 rounded-xl bg-warm-cream px-3 text-sm font-bold text-mm-text"><Users className="h-4 w-4 text-petrol" aria-hidden="true" />پیگیری مشتریان</Link>
                </>
              )}
            </PanelCard>
          )}

          <button type="button" onClick={logout} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-warm-beige bg-white text-sm font-bold text-danger-700 hover:bg-danger-50">
            <LogOut className="h-4 w-4" aria-hidden="true" />خروج از حساب
          </button>
        </aside>
      </div>
    </main>
  );
}

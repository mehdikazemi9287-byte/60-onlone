"use client";
// Notifications center — Stitch screen 92 (desktop) with a derived mobile layout.
// Data: GET /me/notifications ({items, unread}, newest 100) and POST /me/notifications/read ({} = all, {id} = one).
// Tabs filter the real items by `kind`; counts are computed from the fetched list — nothing is invented.
// Stitch sidebar blocks without backend (channel preferences, SMS history, dedicated B2B support phone) are not rendered as data:
// optional groups can be switched off (Stitch 145, migration 0109); the support card links to /contact without a phone number.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell, BellRing, CheckCheck, Check, Clock, Inbox, Package, Undo2, FileText, Gift, Boxes, Megaphone, SlidersHorizontal, Headset, ArrowLeft,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn, toPersianNum } from "@/lib/utils";
import { Crumbs, LoginPrompt, PageHeader, PersonalPage, pBtnOutline, pBtnPrimary, pBtnSoft, pCard } from "./PersonalShell";

type N = { id: number; kind: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null };
type Data = { items: N[]; unread: number };

// Labels for the kinds the backend actually emits (commerce_ops_service.notify / admin_console).
const KIND: Record<string, { label: string; icon: typeof Bell; group: string }> = {
  order_status: { label: "وضعیت سفارش", icon: Package, group: "orders" },
  return_status: { label: "مرجوعی", icon: Undo2, group: "orders" },
  request_quote: { label: "استعلام قیمت", icon: FileText, group: "requests" },
  procurement: { label: "تدارکات سازمانی", icon: FileText, group: "requests" },
  benefit_open: { label: "مزایای کارکنان", icon: Gift, group: "benefits" },
  stock_available: { label: "موجود شد", icon: Boxes, group: "stock" },
  admin_message: { label: "پیام ۶۰آنلاین", icon: Megaphone, group: "messages" },
};
const GROUPS: { id: string; label: string; icon: typeof Bell }[] = [
  { id: "all", label: "همهٔ اعلان‌ها", icon: Inbox },
  { id: "orders", label: "سفارش‌ها و مرجوعی", icon: Package },
  { id: "requests", label: "استعلام و تدارکات", icon: FileText },
  { id: "benefits", label: "مزایای کارکنان", icon: Gift },
  { id: "stock", label: "موجودی کالا", icon: Boxes },
  { id: "messages", label: "پیام‌ها", icon: Megaphone },
];
const meta = (kind: string) => KIND[kind] ?? { label: "اعلان", icon: Bell, group: "messages" };

function when(iso: string) {
  const d = new Date(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("fa-IR", { dateStyle: "medium", timeStyle: "short" });
}

export function NotificationsCenter() {
  const { token, user, loading } = useAuth();
  const [d, setD] = useState<Data | null>(null);
  const [tab, setTab] = useState("all");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (token) apiRequest<Data>("/me/notifications", { token }).then(setD).catch(() => setD({ items: [], unread: 0 }));
  }, [token]);

  const markRead = async (id?: number) => {
    if (!token) return;
    setBusy(true); setErr(null);
    try { setD(await apiRequest<Data>("/me/notifications/read", { token, method: "POST", body: JSON.stringify(id ? { id } : {}) })); }
    catch { setErr("ثبت وضعیت خوانده‌شده ناموفق بود؛ دوباره تلاش کنید."); }
    finally { setBusy(false); }
  };

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: d?.items.length ?? 0 };
    d?.items.forEach((n) => { const g = meta(n.kind).group; c[g] = (c[g] ?? 0) + 1; });
    return c;
  }, [d]);
  const tabs = GROUPS.filter((g) => g.id === "all" || (counts[g.id] ?? 0) > 0);
  const shown = (d?.items ?? []).filter((n) => tab === "all" || meta(n.kind).group === tab);

  if (loading) return <PersonalPage><div className="h-40 animate-pulse rounded-lg bg-black/5" /></PersonalPage>;
  if (!user) return <LoginPrompt title="برای مشاهدهٔ اعلان‌ها وارد شوید" next="/notifications" />;

  return (
    <PersonalPage>
      <Crumbs items={[{ href: "/", label: "خانه" }, { href: "/account", label: "حساب کاربری" }, { label: "مرکز اعلان‌ها" }]} />
      <PageHeader
        icon={<BellRing className="h-6 w-6" />}
        title="صندوق پیام‌ها و رویدادها"
        subtitle="تغییر وضعیت سفارش‌ها، مرجوعی‌ها، استعلام‌ها، مزایای کارکنان و پیام‌های ۶۰آنلاین برای حساب شما."
        actions={
          <button type="button" onClick={() => markRead()} disabled={busy || !d?.unread} className={pBtnSoft}>
            <CheckCheck className="h-4 w-4" aria-hidden />خواندن همهٔ رویدادها
          </button>
        }
      />

      {/* Category tabs — horizontal scroll on mobile */}
      <div role="tablist" aria-label="دسته‌بندی اعلان‌ها" className={cn(pCard, "-mx-1 mb-4 flex gap-2 overflow-x-auto p-2 md:mx-0 md:mb-5")}>
        {tabs.map((g) => {
          const active = tab === g.id;
          return (
            <button key={g.id} type="button" role="tab" aria-selected={active} onClick={() => setTab(g.id)}
              className={cn("inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-bold transition",
                active ? "bg-mm-navy text-white" : "text-mm-muted hover:bg-[#EEF2F6] hover:text-mm-navy")}>
              <g.icon className="h-4 w-4" aria-hidden />{g.label}
              <span className={cn("rounded-full px-2 text-[11px] tabular-nums", active ? "bg-white/20" : "bg-[#EEF2F6] text-mm-navy")}>{toPersianNum(counts[g.id] ?? 0)}</span>
            </button>
          );
        })}
      </div>

      {err && <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{err}</p>}

      <div className="grid gap-4 lg:grid-cols-12 lg:gap-5">
        {/* Feed */}
        <section className="space-y-3 lg:col-span-8" aria-label="فهرست اعلان‌ها">
          {!d ? (
            <div className="h-40 animate-pulse rounded-lg bg-black/5" />
          ) : !shown.length ? (
            <div className={cn(pCard, "px-6 py-14 text-center")}>
              <Bell className="mx-auto mb-3 h-10 w-10 text-mm-muted/40" aria-hidden />
              <p className="font-bold text-mm-text">اعلانی ندارید.</p>
              <p className="mt-1 text-sm text-mm-muted">رویدادهای سفارش، استعلام و مزایا پس از رخ دادن اینجا نمایش داده می‌شوند.</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {shown.map((n) => {
                const m = meta(n.kind);
                const unread = !n.read_at;
                return (
                  <li key={n.id} className={cn(pCard, "relative overflow-hidden p-4 md:p-5", unread && "border-r-4 border-r-mm-navy")}>
                    <div className="flex items-start gap-3">
                      <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg md:h-11 md:w-11", unread ? "bg-[#E6EEF8] text-mm-blue" : "bg-[#F1F3F5] text-mm-muted")} aria-hidden>
                        <m.icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-sm font-black text-mm-text md:text-base">{n.title}</h2>
                          <span className="rounded-full bg-[#EEF2F6] px-2 py-0.5 text-[11px] font-bold text-mm-navy">{m.label}</span>
                          {unread && <span className="rounded-full bg-honey px-2 py-0.5 text-[11px] font-black text-mm-deep">تازه</span>}
                        </div>
                        {n.body && <p className="mt-1.5 text-sm leading-7 text-mm-text/85">{n.body}</p>}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                          <span className="flex items-center gap-1 text-xs text-mm-muted"><Clock className="h-3.5 w-3.5" aria-hidden />{when(n.created_at)}</span>
                          <div className="flex flex-wrap gap-2">
                            {unread && (
                              <button type="button" disabled={busy} onClick={() => markRead(n.id)} className={pBtnOutline}>
                                <Check className="h-3.5 w-3.5" aria-hidden />خوانده شد
                              </button>
                            )}
                            {n.link && (
                              <Link href={n.link} className={cn(pBtnPrimary, "min-h-9 px-3 text-xs")}>
                                مشاهده<ArrowLeft className="h-3.5 w-3.5" aria-hidden />
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Sidebar */}
        <aside className="space-y-4 lg:col-span-4">
          <section className={cn(pCard, "p-4 md:p-5")}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-black text-mm-navy"><Inbox className="h-4 w-4" aria-hidden />خلاصهٔ صندوق</h2>
            <dl className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-[#EEF2F6] p-3"><dt className="text-[11px] text-mm-muted">خوانده‌نشده</dt><dd className="mt-1 text-xl font-black tabular-nums text-mm-navy">{toPersianNum(d?.unread ?? 0)}</dd></div>
              <div className="rounded-lg bg-[#EEF2F6] p-3"><dt className="text-[11px] text-mm-muted">کل اعلان‌ها</dt><dd className="mt-1 text-xl font-black tabular-nums text-mm-navy">{toPersianNum(d?.items.length ?? 0)}</dd></div>
            </dl>
            <p className="mt-3 text-[11px] leading-5 text-mm-muted">آخرین ۱۰۰ اعلان حساب شما نمایش داده می‌شود.</p>
          </section>

          {token && <Preferences token={token} />}

          <section className="rounded-lg bg-mm-navy p-4 text-white md:p-5">
            <h2 className="flex items-center gap-2 text-sm font-black"><Headset className="h-4 w-4 text-honey" aria-hidden />پشتیبانی سفارش‌ها</h2>
            <p className="mt-2 text-xs leading-6 text-white/75">اگر وضعیت یک سفارش یا استعلام با انتظار شما هم‌خوان نیست، از راه‌های ارتباطی رسمی با پشتیبانی در تماس باشید.</p>
            <Link href="/contact" className="mt-3 inline-flex min-h-10 items-center gap-1 rounded-lg bg-white/15 px-3 text-xs font-bold hover:bg-white/25">راه‌های تماس<ArrowLeft className="h-3.5 w-3.5" aria-hidden /></Link>
          </section>
        </aside>
      </div>
    </PersonalPage>
  );
}

const OPTIONAL: [string, string, string][] = [
  ["requests", "استعلام قیمت", "پاسخ تازه به درخواست قیمت شما"],
  ["benefits", "مزایای کارکنان", "باز شدن برنامه‌های سازمان و خرید گروهی"],
  ["stock", "موجود شدن کالا", "خبر موجود شدن کالایی که دنبال کرده‌اید"],
];

function Preferences({ token }: { token: string }) {
  const [groups, setGroups] = useState<Record<string, boolean> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  useEffect(() => { apiRequest<{ groups: Record<string, boolean> }>("/me/notification-settings", { token }).then((r) => setGroups(r.groups)).catch(() => setErr(true)); }, [token]);
  const toggle = async (group: string, enabled: boolean) => {
    setBusy(true); setErr(false);
    try { setGroups((await apiRequest<{ groups: Record<string, boolean> }>("/me/notification-settings", { token, method: "PUT", body: JSON.stringify({ group, enabled }) })).groups); }
    catch { setErr(true); } finally { setBusy(false); }
  };
  return (
    <section className={cn(pCard, "p-4 md:p-5")} aria-labelledby="notif-prefs">
      <h2 id="notif-prefs" className="mb-2 flex items-center gap-2 text-sm font-black text-mm-navy"><SlidersHorizontal className="h-4 w-4" aria-hidden />کدام پیام‌ها بیاید؟</h2>
      {err && <p role="alert" className="mb-2 text-xs text-danger-700">تنظیم پیام‌ها انجام نشد؛ دوباره تلاش کنید.</p>}
      {groups && OPTIONAL.map(([id, label, hint]) => (
        <label key={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-3 border-b border-line py-2 last:border-0">
          <span><span className="block text-sm font-bold text-mm-text">{label}</span><span className="text-[11px] text-mm-muted">{hint}</span></span>
          <input type="checkbox" checked={!!groups[id]} disabled={busy} onChange={(e) => void toggle(id, e.target.checked)} className="h-5 w-5 shrink-0 accent-petrol" />
        </label>
      ))}
      <p className="mt-2 text-[11px] leading-5 text-mm-muted">پیام سفارش، مرجوعی، پول و پشتیبانی همیشه می‌آید.</p>
    </section>
  );
}

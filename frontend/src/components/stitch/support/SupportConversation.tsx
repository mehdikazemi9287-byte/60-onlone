"use client";
// 2026-12-08 wave 1: palette aligned to the Stitch 12-07 harmonized customer screens (warm-* / petrol / cta tokens).
// /support/[id] — Stitch 87 chat panel for one ticket. Data: GET /support/tickets/:id (owner-scoped; another
// user's ticket is a 404), POST …/messages, POST …/close. Polls every 15 s while the tab is visible.
// Not shown (no backend): agent name/photo and online status, typing indicator, AI suggestions, attachments.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, FileText, Headset, Lock, Package, ShoppingBag, Undo2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { faTime, newIdempotencyKey, support, type TicketDetail } from "@/lib/support";
import { Alert, EmptyState } from "@/components/stitch/ops/OpsUi";
import { statusInfo } from "@/components/stitch/account/orderStatus";
import { ChatThread, Composer, PriorityChip, StatusChip, errorText, usePolling } from "./SupportBits";

export default function SupportConversation({ id }: { id: number }) {
  const { token } = useAuth();
  const [data, setData] = useState<TicketDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const pending = useRef<{ body: string; key: string } | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    support.get(token, id).then((d) => { setData(d); setMissing(false); }).catch((e) => {
      if ((e as { status?: number }).status === 404) setMissing(true); else setErr(errorText(e, "دریافت گفتگو ناموفق بود"));
    });
  }, [token, id]);
  useEffect(load, [load]);
  usePolling(load, 15000, !!token && !!data && data.ticket.status !== "closed");

  const send = async (body: string) => {
    if (!token) return false;
    if (!pending.current || pending.current.body !== body) pending.current = { body, key: newIdempotencyKey() };
    try {
      setData(await support.reply(token, id, body, pending.current.key));
      pending.current = null; setErr(null);
      return true;
    } catch (e) { setErr(errorText(e, "ارسال پیام ناموفق بود؛ دوباره بفرستید.")); return false; }
  };
  const close = async () => {
    if (!token || !window.confirm("این تیکت بسته شود؟ پس از بستن، برای موضوع تازه باید تیکت جدید ثبت کنید.")) return;
    setClosing(true);
    try { setData(await support.close(token, id)); } catch (e) { setErr(errorText(e, "بستن تیکت ناموفق بود")); } finally { setClosing(false); }
  };

  if (missing) return (
    <main className="container-page pb-12" dir="rtl">
      <h1 className="text-xl font-black">تیکت یافت نشد</h1>
      <p className="mt-2 text-sm text-neutral-600">این تیکت وجود ندارد یا متعلق به حساب شما نیست.</p>
      <Link href="/support" className="mt-4 inline-flex text-sm font-bold text-petrol">بازگشت به پشتیبانی</Link>
    </main>
  );
  if (!data) return <main className="container-page pb-12" dir="rtl">{err ? <Alert>{err}</Alert> : <EmptyState>در حال بارگذاری گفتگو…</EmptyState>}</main>;

  const t = data.ticket;
  const closed = t.status === "closed";
  return (
    <main className="container-page flex flex-col gap-4 pb-12" dir="rtl">
      <Link href="/support" className="inline-flex items-center gap-1 self-start text-sm font-bold text-petrol"><ArrowRight className="h-4 w-4" aria-hidden />همهٔ تیکت‌ها</Link>
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        {/* Chat panel (Stitch 87) */}
        <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-warm-beige bg-white shadow-[0_1px_6px_rgba(17,24,39,0.05)]" aria-labelledby="ticket-title">
          <header className="flex items-center justify-between gap-3 bg-petrol px-4 py-3 text-white md:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10"><Headset className="h-5 w-5 text-honey" aria-hidden /></span>
              <div className="min-w-0">
                <h1 id="ticket-title" className="truncate text-base font-black">{t.subject}</h1>
                <p className="text-[11px] text-white/70">پشتیبانی ۶۰ آنلاین · <bdi>{t.number}</bdi></p>
              </div>
            </div>
            <StatusChip status={t.status} label={t.status_label} />
          </header>
          <nav aria-label="میان‌برها" className="flex gap-2 overflow-x-auto border-b border-warm-beige bg-warm-cream px-4 py-2">
            {[["/orders", "پیگیری سفارش", ShoppingBag], ["/me/proformas", "پیش‌فاکتورها", FileText], ["/help/returns", "لغو یا مرجوعی", Undo2]].map(([href, label, Icon]) => {
              const I = Icon as typeof Package;
              return <Link key={href as string} href={href as string} className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-[11px] font-bold text-brand-navy ring-1 ring-line hover:ring-petrol"><I className="h-3.5 w-3.5" aria-hidden />{label as string}</Link>;
            })}
          </nav>
          <div className="max-h-[60vh] min-h-[320px] flex-1 overflow-y-auto bg-warm-cream p-4 md:p-5">
            <ChatThread messages={data.messages} mine="customer" />
          </div>
          <div className="border-t border-warm-beige p-3 md:p-4">
            {err && <div className="mb-2"><Alert>{err}</Alert></div>}
            {closed ? (
              <p className="flex items-center gap-2 rounded-xl bg-neutral-50 p-3 text-sm text-neutral-600"><Lock className="h-4 w-4" aria-hidden />این تیکت بسته شده است. برای موضوع تازه <Link href="/support#new-ticket" className="font-bold text-petrol">تیکت جدید ثبت کنید</Link>.</p>
            ) : <Composer onSend={send} max={4000} />}
          </div>
        </section>

        {/* Ticket details */}
        <aside className="flex flex-col gap-4">
          <section className="rounded-2xl border border-warm-beige bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.05)]" aria-labelledby="ticket-info">
            <h2 id="ticket-info" className="mb-3 text-base font-black text-neutral-900">مشخصات تیکت</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 text-sm">
              <dt className="text-neutral-500">شناسه</dt><dd className="font-bold text-petrol"><bdi>{t.number}</bdi></dd>
              <dt className="text-neutral-500">دپارتمان</dt><dd>{t.category_label}</dd>
              <dt className="text-neutral-500">اولویت</dt><dd><PriorityChip priority={t.priority} label={t.priority_label} /></dd>
              <dt className="text-neutral-500">وضعیت</dt><dd><StatusChip status={t.status} label={t.status_label} /></dd>
              <dt className="text-neutral-500">ثبت</dt><dd className="text-xs">{faTime(t.created_at)}</dd>
              <dt className="text-neutral-500">آخرین پیام</dt><dd className="text-xs">{faTime(t.last_message_at)}</dd>
              {t.order && <>
                <dt className="text-neutral-500">سفارش</dt>
                <dd>{t.order.channel === "personal"
                  ? <Link href={`/orders/${encodeURIComponent(t.order.order_number)}`} className="text-xs font-bold text-petrol hover:underline"><bdi>{t.order.order_number}</bdi></Link>
                  : <bdi className="text-xs font-bold">{t.order.order_number}</bdi>}
                  <span className="mr-1 text-[11px] text-neutral-500">({statusInfo(t.order.status).label})</span></dd>
              </>}
            </dl>
            {!closed && <button type="button" onClick={close} disabled={closing}
              className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-line-strong text-sm font-bold text-brand-navy hover:border-petrol disabled:opacity-50">
              {closing ? "در حال بستن…" : "مشکل حل شد؛ بستن تیکت"}</button>}
          </section>
          <p className="rounded-2xl bg-warm-cream p-4 text-xs leading-6 text-neutral-600">صفحه هر چند ثانیه به‌روز می‌شود. پاسخ تازهٔ کارشناس در «اعلان‌ها» هم نمایش داده می‌شود. گفتگوی همزمان با کارشناس آنلاین به‌زودی.</p>
        </aside>
      </div>
    </main>
  );
}

"use client";
// 2026-12-08 wave 1: palette aligned to the Stitch 12-07 harmonized customer screens (warm-* / petrol / cta tokens).
// /support — Stitch 87 (support ticketing): help-desk header, new-ticket form, my-tickets history and
// help links. Data: GET /support/meta, GET /support/tickets, POST /support/tickets (lib/support.ts).
// Hidden / «به‌زودی» (no backend): live agent presence and named agents, average response time, SLA badge,
// quality/satisfaction score, AI assistant, file attachments, SMS tracking code, article counts.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BookOpen, ChevronLeft, CircleHelp, ClipboardList, FileText, Hash, Headset, LifeBuoy, MessageSquareText,
  Paperclip, Send, ShoppingBag, Truck, Undo2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { asciiDigits, faTime, newIdempotencyKey, support, type SupportMeta, type Ticket } from "@/lib/support";
import { Alert, EmptyState, OpsSection, Soon, T } from "@/components/stitch/ops/OpsUi";
import { PriorityChip, StatusChip, errorText } from "./SupportBits";

type Filter = "all" | "active" | "closed";

export default function SupportHome() {
  const { token } = useAuth();
  const [meta, setMeta] = useState<SupportMeta | null>(null);
  const [items, setItems] = useState<Ticket[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(() => {
    if (!token) return;
    support.list(token).then((r) => setItems(r.items)).catch((e) => setErr(errorText(e, "دریافت تیکت‌ها ناموفق بود")));
  }, [token]);
  useEffect(() => {
    if (!token) return;
    support.meta(token).then(setMeta).catch((e) => setErr(errorText(e, "دریافت اطلاعات فرم ناموفق بود")));
    load();
  }, [token, load]);

  const shown = (items ?? []).filter((t) => filter === "all" || (filter === "closed" ? t.status === "closed" : t.status !== "closed"));
  const active = (items ?? []).filter((t) => t.status !== "closed");

  return (
    <main className="container-page flex flex-col gap-6 pb-12" dir="rtl">
      {/* Help-desk header (Stitch 87 top band) */}
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <section className="rounded-2xl border border-warm-beige bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.05)] md:p-6" aria-labelledby="support-title">
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-petrol text-white"><LifeBuoy className="h-6 w-6" aria-hidden /></span>
            <div className="min-w-0">
              <h1 id="support-title" className="text-xl font-black leading-[1.6] text-neutral-900 md:text-2xl">میز امداد و پشتیبانی ۶۰ آنلاین</h1>
              <p className="mt-1 text-sm leading-7 text-neutral-600">برای پیگیری سفارش، پرداخت، ارسال، مرجوعی یا هر پرسش دیگر تیکت ثبت کنید؛ پاسخ کارشناس در همین صفحه و در «اعلان‌ها» به شما می‌رسد.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            <Stat icon={MessageSquareText} label="تیکت‌های باز شما" value={items === null ? null : active.length} />
            <Stat icon={Headset} label="در انتظار پاسخ پشتیبانی" value={items === null ? null : active.filter((t) => t.status !== "waiting_customer").length} />
            <Stat icon={Send} label="پاسخ داده‌شده (منتظر شما)" value={items === null ? null : active.filter((t) => t.status === "waiting_customer").length} />
          </div>
        </section>
        <aside className="flex flex-col gap-4 rounded-2xl bg-gradient-to-bl from-mm-navy to-mm-deep p-5 text-white md:p-6">
          <p className="text-base font-black">راه‌های دیگر</p>
          <p className="text-sm leading-7 text-white/80">پاسخ بسیاری از پرسش‌ها در راهنمای خرید و پرسش‌های متداول آمده است. شماره‌ها و نشانی رسمی در صفحهٔ «تماس با ما» منتشر می‌شود.</p>
          <div className="grid grid-cols-2 gap-2">
            <Link href="/help/faq" className="flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-3 text-sm font-bold hover:bg-white/15"><CircleHelp className="h-4 w-4 text-honey" aria-hidden />پرسش‌های متداول</Link>
            <Link href="/contact" className="flex min-h-11 items-center gap-2 rounded-xl bg-white/10 px-3 text-sm font-bold hover:bg-white/15"><Headset className="h-4 w-4 text-honey" aria-hidden />تماس با ما</Link>
          </div>
          <p className="rounded-xl bg-white/10 p-3 text-[11px] leading-6 text-white/70">گفتگوی زنده با کارشناس آنلاین، زمان پاسخ‌گویی و شاخص رضایت هنوز راه‌اندازی نشده‌اند (به‌زودی).</p>
        </aside>
      </div>

      {err && <Alert>{err}</Alert>}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <NewTicketForm meta={meta} onCreated={load} />
        {/* Stitch's chat column: here the list of open conversations, each opening its chat view */}
        <OpsSection icon={MessageSquareText} title="گفتگوهای باز" desc="روی هر تیکت بزنید تا گفتگو را ببینید و پاسخ دهید.">
          {items === null ? <EmptyState>در حال بارگذاری…</EmptyState> : active.length === 0 ? <EmptyState>تیکت بازی ندارید.</EmptyState> : (
            <ul className="flex flex-col gap-2">
              {active.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <Link href={`/support/${t.id}`} className="flex items-center justify-between gap-3 rounded-xl border border-warm-beige bg-warm-cream p-3 hover:border-petrol">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold text-neutral-900">{t.subject}</span>
                      <span className="mt-0.5 block text-[11px] text-neutral-500"><bdi>{t.number}</bdi> · {faTime(t.last_message_at)}</span>
                    </span>
                    <StatusChip status={t.status} label={t.status_label} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </OpsSection>
      </div>

      {/* History table (Stitch 87 «تاریخچهٔ تیکت‌ها») */}
      <OpsSection icon={ClipboardList} title="تاریخچهٔ تیکت‌های من" id="history"
        action={<div className="flex gap-1.5" role="group" aria-label="صافی وضعیت">
          {([["all", "همه موارد"], ["active", "در حال بررسی"], ["closed", "بسته شده"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setFilter(k)} aria-pressed={filter === k}
              className={cn("min-h-9 rounded-full px-3 text-xs font-bold", filter === k ? "bg-petrol text-white" : "bg-warm-peach text-brand-navy")}>{l}</button>
          ))}
        </div>}>
        {items === null ? <EmptyState>در حال بارگذاری…</EmptyState> : shown.length === 0 ? <EmptyState>تیکتی در این دسته نیست.</EmptyState> : (
          <>
            <div className={cn(T.wrap, "hidden md:block")}>
              <table className={T.table}>
                <thead className={T.thead}><tr>
                  {["شناسهٔ تیکت", "موضوع و دپارتمان", "شمارهٔ سفارش", "اولویت", "آخرین به‌روزرسانی", "وضعیت", "عملیات"].map((h) => <th key={h} className={T.th} scope="col">{h}</th>)}
                </tr></thead>
                <tbody>{shown.map((t) => (
                  <tr key={t.id} className={T.tr}>
                    <td className={cn(T.td, "font-bold text-petrol")}><bdi>{t.number}</bdi></td>
                    <td className={T.td}><p className="font-bold text-neutral-900">{t.subject}</p><p className="text-[11px] text-neutral-500">{t.category_label}</p></td>
                    <td className={cn(T.td, "text-xs")}>{t.order ? <bdi>{t.order.order_number}</bdi> : "—"}</td>
                    <td className={T.td}><PriorityChip priority={t.priority} label={t.priority_label} /></td>
                    <td className={cn(T.td, "text-xs text-neutral-600")}>{faTime(t.last_message_at)}</td>
                    <td className={T.td}><StatusChip status={t.status} label={t.status_label} /></td>
                    <td className={T.td}><Link href={`/support/${t.id}`} className="text-xs font-bold text-petrol hover:underline">{t.status === "closed" ? "بایگانی گفتگو" : t.status === "waiting_customer" ? "مشاهدهٔ پاسخ" : "جزئیات گفتگو"}</Link></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <ul className="flex flex-col gap-2 md:hidden">{shown.map((t) => (
              <li key={t.id}><Link href={`/support/${t.id}`} className="block rounded-xl border border-warm-beige p-3">
                <div className="flex items-center justify-between gap-2"><bdi className="text-xs font-bold text-petrol">{t.number}</bdi><StatusChip status={t.status} label={t.status_label} /></div>
                <p className="mt-1 text-sm font-bold text-neutral-900">{t.subject}</p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">{t.category_label}<PriorityChip priority={t.priority} label={t.priority_label} />{faTime(t.last_message_at)}</p>
              </Link></li>
            ))}</ul>
          </>
        )}
      </OpsSection>

      {/* Knowledge base → the real, CMS-published help pages (no article counts: none exist) */}
      <section aria-labelledby="kb-title">
        <div className="mb-3 flex items-end justify-between gap-3">
          <div><h2 id="kb-title" className="text-lg font-black text-neutral-900">راهنما و پرسش‌های متداول</h2>
            <p className="text-xs text-neutral-500">متن رسمی هر بخش را شصت‌آنلاین منتشر می‌کند.</p></div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <KbCard icon={ShoppingBag} title="راهنمای خرید" text="مراحل خرید، پرداخت و پیگیری سفارش." href="/help/buying" />
          <KbCard icon={Undo2} title="بازگشت کالا" text="روند ثبت و پیگیری درخواست مرجوعی." href="/help/returns" />
          <KbCard icon={BookOpen} title="پرسش‌های متداول" text="پاسخ پرسش‌های رایج مشتریان." href="/help/faq" />
        </div>
      </section>
    </main>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Hash; label: string; value: number | null }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-warm-cream p-3">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-petrol"><Icon className="h-5 w-5" aria-hidden /></span>
      <span><span className="block text-[11px] text-neutral-500">{label}</span><strong className="text-lg font-black tabular-nums text-neutral-900">{value === null ? "…" : value.toLocaleString("fa-IR")}</strong></span>
    </div>
  );
}

function KbCard({ icon: Icon, title, text, href }: { icon: typeof Hash; title: string; text: string; href: string }) {
  return (
    <Link href={href} className="flex flex-col rounded-2xl border border-warm-beige bg-white p-5 shadow-[0_1px_6px_rgba(17,24,39,0.05)] hover:border-petrol">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-warm-peach text-petrol"><Icon className="h-5 w-5" aria-hidden /></span>
      <span className="mt-3 text-base font-black text-neutral-900">{title}</span>
      <span className="mt-1 text-xs leading-6 text-neutral-500">{text}</span>
      <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-petrol">مطالعه<ChevronLeft className="h-3.5 w-3.5" aria-hidden /></span>
    </Link>
  );
}

const FIELD = "min-h-11 w-full rounded-xl border border-warm-beige bg-warm-cream px-3 text-sm outline-none focus:border-petrol focus:bg-white";

function NewTicketForm({ meta, onCreated }: { meta: SupportMeta | null; onCreated: () => void }) {
  const { token } = useAuth();
  const router = useRouter();
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("normal");
  const [order, setOrder] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Same submission → same Idempotency-Key, so a retry after a network error never opens a second ticket.
  const attempt = useRef<{ sig: string; key: string } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || busy) return;
    const payload = { category, priority, subject: subject.trim(), body: body.trim(),
      ...(order.trim() ? { order_number: asciiDigits(order.trim()) } : {}) };
    const sig = JSON.stringify(payload);
    if (!attempt.current || attempt.current.sig !== sig) attempt.current = { sig, key: newIdempotencyKey() };
    setBusy(true); setMsg(null);
    try {
      const r = await support.create(token, payload, attempt.current.key);
      attempt.current = null;
      onCreated();
      router.push(`/support/${r.ticket.id}`);
    } catch (err) {
      setMsg(errorText(err, "ثبت تیکت ناموفق بود؛ دوباره تلاش کنید."));
    } finally { setBusy(false); }
  };

  const max = meta?.limits;
  return (
    <OpsSection icon={FileText} title="ثبت تیکت پشتیبانی" desc="هر تیکت شمارهٔ پیگیری یکتا می‌گیرد و پاسخ‌ها در همین‌جا ثبت می‌شود." id="new-ticket">
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate={false}>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs font-bold text-neutral-700">دپارتمان / موضوع کلی <span className="sr-only">(لازم)</span>
            <select required value={category} onChange={(e) => setCategory(e.target.value)} className={FIELD} disabled={!meta}>
              <option value="">انتخاب کنید…</option>
              {meta?.categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-xs font-bold text-neutral-700">میزان اولویت</legend>
            <div className="grid grid-cols-3 gap-2">
              {(meta?.priorities ?? [{ value: "normal", label: "عادی" }]).map((p) => (
                <label key={p.value} className={cn("flex min-h-11 cursor-pointer items-center justify-center rounded-xl text-sm font-bold ring-1",
                  priority === p.value ? "bg-warm-peach text-petrol ring-mm-blue" : "bg-warm-cream text-neutral-700 ring-line")}>
                  <input type="radio" name="priority" value={p.value} checked={priority === p.value} onChange={() => setPriority(p.value)} className="sr-only" />{p.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex flex-col gap-1.5 text-xs font-bold text-neutral-700">شمارهٔ سفارش (اختیاری)
            <input list="support-orders" value={order} onChange={(e) => setOrder(e.target.value)} maxLength={64} dir="ltr"
              placeholder="ORD-…" className={cn(FIELD, "text-left")} inputMode="text" autoComplete="off" />
            <datalist id="support-orders">{meta?.orders.map((o) => <option key={o.order_number} value={o.order_number}>{faTime(o.placed_at)}</option>)}</datalist>
            <span className="text-[11px] font-normal text-neutral-500">فقط سفارش‌های خودتان پذیرفته می‌شود.</span>
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-bold text-neutral-700">عنوان تیکت
            <input required value={subject} onChange={(e) => setSubject(e.target.value)} minLength={3} maxLength={max?.subject_max ?? 150}
              placeholder="خلاصه‌ای روشن از درخواست" className={FIELD} />
          </label>
        </div>
        <label className="flex flex-col gap-1.5 text-xs font-bold text-neutral-700">شرح درخواست
          <textarea required value={body} onChange={(e) => setBody(e.target.value)} minLength={2} maxLength={max?.body_max ?? 4000} rows={5}
            placeholder="جزئیات درخواست و هر توضیح تکمیلی…" className={cn(FIELD, "py-3 leading-7")} />
          <span className="text-[11px] font-normal tabular-nums text-neutral-500">{body.length.toLocaleString("fa-IR")} / {(max?.body_max ?? 4000).toLocaleString("fa-IR")}</span>
        </label>
        <Soon icon={Paperclip} title="بارگذاری فایل و مدارک" text="پیوست فایل به تیکت هنوز فعال نیست؛ در صورت نیاز کارشناس پشتیبانی راه ارسال مدارک را اعلام می‌کند." />
        {msg && <Alert>{msg}</Alert>}
        <div className="flex flex-col-reverse items-stretch gap-3 md:flex-row md:items-center md:justify-between">
          <p className="flex items-center gap-1.5 text-[11px] text-neutral-500"><Truck className="h-3.5 w-3.5" aria-hidden />پاسخ‌ها در «اعلان‌ها» هم نمایش داده می‌شود (پیامک ارسال نمی‌شود).</p>
          <button type="submit" disabled={busy || !meta || !category || subject.trim().length < 3 || body.trim().length < 2}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-petrol px-6 text-sm font-bold text-white hover:bg-mm-deep disabled:opacity-50">
            <Send className="h-4 w-4 -scale-x-100" aria-hidden />{busy ? "در حال ثبت…" : "ثبت نهایی تیکت"}
          </button>
        </div>
      </form>
    </OpsSection>
  );
}

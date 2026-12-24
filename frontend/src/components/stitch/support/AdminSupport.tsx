"use client";
// /admin/support — staff queue for Stitch 87 tickets (super-admin or "support" staff role; backend enforces it).
// Data: GET /admin/support/tickets (filters + real counts), GET /admin/support/agents, GET/POST
// /admin/support/tickets/:id[/messages|assign|priority|close|reopen]. Every write is audited server-side.
// Polls the open ticket every 15 s. No SLA timers, satisfaction score or agent presence: no backend for them.
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CircleCheck, Headset, Inbox, LifeBuoy, MessageSquareText, RotateCcw, Search, UserCheck, UserX } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import {
  asciiDigits, faTime, newIdempotencyKey, support, supportAdmin, type QueueResult, type SupportMeta, type TicketDetail,
} from "@/lib/support";
import { Alert, EmptyState, Kpi, OpsButton, OpsHero, OpsSection, T } from "@/components/stitch/ops/OpsUi";
import { statusInfo } from "@/components/stitch/account/orderStatus";
import { ChatThread, Composer, PriorityChip, StatusChip, errorText, usePolling } from "./SupportBits";

const SELECT = "min-h-10 rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-mm-navy";

export function AdminSupport() {
  return <Suspense fallback={<EmptyState>در حال بارگذاری…</EmptyState>}><Queue /></Suspense>;
}

function Queue() {
  const { token } = useAuth();
  const router = useRouter(), path = usePathname(), params = useSearchParams();
  const selected = Number(params.get("ticket")) || null;
  const [meta, setMeta] = useState<SupportMeta | null>(null);
  const [agents, setAgents] = useState<{ items: { id: number; full_name: string }[]; me: number } | null>(null);
  const [f, setF] = useState({ status: "active", priority: "", category: "", assigned: "", q: "", page: "1" });
  const [qInput, setQInput] = useState("");
  const [data, setData] = useState<QueueResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    supportAdmin.queue(token, f).then((r) => { setData(r); setErr(null); }).catch((e) => setErr(errorText(e, "دریافت صف ناموفق بود")));
  }, [token, f]);
  useEffect(load, [load]);
  useEffect(() => {
    if (!token) return;
    support.meta(token).then(setMeta).catch(() => setMeta(null));
    supportAdmin.agents(token).then(setAgents).catch(() => setAgents(null));
  }, [token]);
  usePolling(load, 30000, !!token);

  const select = (id: number | null) => router.replace(id ? `${path}?ticket=${id}` : path, { scroll: false });
  const set = (k: keyof typeof f, v: string) => setF((o) => ({ ...o, [k]: v, page: k === "page" ? v : "1" }));
  const c = data?.counts;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1;

  return (
    <div className="flex flex-col gap-5" dir="rtl">
      <OpsHero icon={LifeBuoy} eyebrow="پشتیبانی مشتریان" title="صف تیکت‌های پشتیبانی"
        desc="تیکت‌های مشتریان با اولویت و آخرین پیام. پاسخ، واگذاری، تغییر اولویت و بستن هر تیکت در تاریخچهٔ تغییرات ثبت می‌شود و مشتری اعلان درون‌برنامه‌ای می‌گیرد (پیامک ارسال نمی‌شود)." />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi icon={Inbox} label="تازه (بدون پاسخ)" value={c ? c.open.toLocaleString("fa-IR") : null} busy={!data} feature />
        <Kpi icon={MessageSquareText} label="در انتظار پاسخ پشتیبانی" value={c ? c.waiting_support.toLocaleString("fa-IR") : null} busy={!data} tone="honey" />
        <Kpi icon={Headset} label="منتظر مشتری" value={c ? c.waiting_customer.toLocaleString("fa-IR") : null} busy={!data} />
        <Kpi icon={UserCheck} label="باز و سپرده به من" value={c ? c.mine_active.toLocaleString("fa-IR") : null} busy={!data} tone="mint" />
        <Kpi icon={UserX} label="باز و بدون کارشناس" value={c ? c.unassigned_active.toLocaleString("fa-IR") : null} busy={!data} tone="danger" />
      </div>

      {err && <Alert>{err}</Alert>}

      <OpsSection icon={Search} title="صافی‌ها">
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6" onSubmit={(e) => { e.preventDefault(); set("q", asciiDigits(qInput.trim())); }}>
          <label className="flex flex-col gap-1 text-[11px] font-bold text-neutral-600">وضعیت
            <select className={SELECT} value={f.status} onChange={(e) => set("status", e.target.value)}>
              <option value="active">همهٔ باز</option><option value="all">همه</option>
              {meta?.statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select></label>
          <label className="flex flex-col gap-1 text-[11px] font-bold text-neutral-600">اولویت
            <select className={SELECT} value={f.priority} onChange={(e) => set("priority", e.target.value)}>
              <option value="">همه</option>{meta?.priorities.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select></label>
          <label className="flex flex-col gap-1 text-[11px] font-bold text-neutral-600">دپارتمان
            <select className={SELECT} value={f.category} onChange={(e) => set("category", e.target.value)}>
              <option value="">همه</option>{meta?.categories.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select></label>
          <label className="flex flex-col gap-1 text-[11px] font-bold text-neutral-600">کارشناس
            <select className={SELECT} value={f.assigned} onChange={(e) => set("assigned", e.target.value)}>
              <option value="">همه</option><option value="me">سپرده به من</option><option value="none">بدون کارشناس</option>
              {agents?.items.map((a) => <option key={a.id} value={String(a.id)}>{a.full_name}</option>)}
            </select></label>
          <label className="flex flex-col gap-1 text-[11px] font-bold text-neutral-600 lg:col-span-2">جستجو (شناسهٔ تیکت، موضوع، نام، موبایل، شمارهٔ سفارش)
            <span className="flex gap-2"><input className={cn(SELECT, "flex-1")} value={qInput} onChange={(e) => setQInput(e.target.value)} maxLength={100} />
              <OpsButton type="submit">جستجو</OpsButton></span></label>
        </form>
      </OpsSection>

      <div className={cn("grid gap-5", selected && "min-[1680px]:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]")}>
        <OpsSection icon={Inbox} title="تیکت‌ها" desc={data ? `${data.total.toLocaleString("fa-IR")} مورد` : undefined}>
          {!data ? <EmptyState>در حال بارگذاری…</EmptyState> : data.items.length === 0 ? <EmptyState>تیکتی با این صافی‌ها نیست.</EmptyState> : (
            <div className={T.wrap}>
              <table className={T.table}>
                <thead className={T.thead}><tr>{["شناسه", "موضوع / مشتری", "اولویت", "وضعیت", "کارشناس", "آخرین پیام"].map((h) => <th key={h} scope="col" className={T.th}>{h}</th>)}</tr></thead>
                <tbody>{data.items.map((t) => (
                  <tr key={t.id} className={cn(T.tr, "cursor-pointer hover:bg-[#F7F9FB]", selected === t.id && "bg-[#EEF3F9]")} onClick={() => select(t.id)}>
                    <td className={cn(T.td, "font-bold text-mm-blue")}><button type="button" className="hover:underline" onClick={(e) => { e.stopPropagation(); select(t.id); }}><bdi>{t.number}</bdi></button></td>
                    <td className={T.td}><p className="font-bold text-neutral-900">{t.subject}</p><p className="text-[11px] text-neutral-500">{t.customer?.full_name} · {t.category_label}</p></td>
                    <td className={T.td}><PriorityChip priority={t.priority} label={t.priority_label} /></td>
                    <td className={T.td}><StatusChip status={t.status} label={t.status_label} /></td>
                    <td className={cn(T.td, "text-xs")}>{t.assigned_to?.full_name ?? "—"}</td>
                    <td className={cn(T.td, "whitespace-nowrap text-xs text-neutral-600")}>{faTime(t.last_message_at)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {data && pages > 1 && <div className="mt-3 flex items-center justify-center gap-2 text-sm">
            <OpsButton disabled={data.page <= 1} onClick={() => set("page", String(data.page - 1))}>قبلی</OpsButton>
            <span className="tabular-nums">{data.page.toLocaleString("fa-IR")} / {pages.toLocaleString("fa-IR")}</span>
            <OpsButton disabled={data.page >= pages} onClick={() => set("page", String(data.page + 1))}>بعدی</OpsButton>
          </div>}
        </OpsSection>
        {selected && <div className="order-first min-[1680px]:order-none"><TicketPanel key={selected} id={selected} meta={meta} agents={agents} onChange={load} onClose={() => select(null)} /></div>}
      </div>
    </div>
  );
}

function TicketPanel({ id, meta, agents, onChange, onClose }: {
  id: number; meta: SupportMeta | null; agents: { items: { id: number; full_name: string }[]; me: number } | null;
  onChange: () => void; onClose: () => void;
}) {
  const { token } = useAuth();
  const [d, setD] = useState<TicketDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ body: string; key: string } | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    supportAdmin.get(token, id).then(setD).catch((e) => setErr(errorText(e, "دریافت تیکت ناموفق بود")));
  }, [token, id]);
  useEffect(load, [load]);
  usePolling(load, 15000, !!token && !!d && d.ticket.status !== "closed");

  const act = async (fn: () => Promise<TicketDetail>) => {
    setBusy(true);
    try { setD(await fn()); setErr(null); onChange(); } catch (e) { setErr(errorText(e, "عملیات ناموفق بود")); } finally { setBusy(false); }
  };
  const send = async (body: string) => {
    if (!token) return false;
    if (!pending.current || pending.current.body !== body) pending.current = { body, key: newIdempotencyKey() };
    try { setD(await supportAdmin.reply(token, id, body, pending.current.key)); pending.current = null; setErr(null); onChange(); return true; }
    catch (e) { setErr(errorText(e, "ارسال پاسخ ناموفق بود")); return false; }
  };

  if (!d) return <OpsSection title="تیکت">{err ? <Alert>{err}</Alert> : <EmptyState>در حال بارگذاری…</EmptyState>}</OpsSection>;
  const t = d.ticket, closed = t.status === "closed";
  return (
    <section className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_6px_rgba(17,24,39,0.05)]" aria-labelledby="staff-ticket-title">
      <header className="flex items-start justify-between gap-3 bg-mm-navy px-4 py-3 text-white">
        <div className="min-w-0">
          <h2 id="staff-ticket-title" className="truncate text-base font-black">{t.subject}</h2>
          <p className="text-[11px] text-white/70"><bdi>{t.number}</bdi> · {t.category_label} · ثبت {faTime(t.created_at)}</p>
        </div>
        <button type="button" onClick={onClose} className="shrink-0 rounded-lg bg-white/10 px-2 py-1 text-xs font-bold hover:bg-white/20">بستن پنل</button>
      </header>
      <div className="grid gap-3 border-b border-line bg-[#F7F9FB] p-4 text-sm sm:grid-cols-2">
        <p><span className="text-neutral-500">مشتری: </span><b>{t.customer?.full_name ?? "—"}</b>{t.customer?.phone && <> · <bdi dir="ltr">{t.customer.phone}</bdi></>}</p>
        <p><span className="text-neutral-500">سفارش: </span>{t.order ? <><bdi className="font-bold">{t.order.order_number}</bdi> <span className="text-[11px] text-neutral-500">({statusInfo(t.order.status).label}{t.order.channel === "organization" ? " · سازمانی" : ""})</span></> : "—"}</p>
        <label className="flex items-center gap-2"><span className="shrink-0 text-neutral-500">کارشناس:</span>
          <select className={cn(SELECT, "flex-1")} disabled={busy} value={t.assigned_to?.id ?? ""}
            onChange={(e) => token && act(() => supportAdmin.assign(token, id, e.target.value ? Number(e.target.value) : null))}>
            <option value="">بدون کارشناس</option>{agents?.items.map((a) => <option key={a.id} value={a.id}>{a.full_name}{a.id === agents.me ? " (من)" : ""}</option>)}
          </select></label>
        <label className="flex items-center gap-2"><span className="shrink-0 text-neutral-500">اولویت:</span>
          <select className={cn(SELECT, "flex-1")} disabled={busy} value={t.priority}
            onChange={(e) => token && act(() => supportAdmin.priority(token, id, e.target.value))}>
            {(meta?.priorities ?? [{ value: t.priority, label: t.priority_label }]).map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select></label>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
          <StatusChip status={t.status} label={t.status_label} />
          {agents && t.assigned_to?.id !== agents.me && !closed &&
            <OpsButton disabled={busy} onClick={() => token && act(() => supportAdmin.assign(token, id, agents.me))}><UserCheck className="h-4 w-4" aria-hidden />برداشتن برای خودم</OpsButton>}
          {closed
            ? <OpsButton disabled={busy} onClick={() => token && act(() => supportAdmin.reopen(token, id))}><RotateCcw className="h-4 w-4" aria-hidden />بازگشایی</OpsButton>
            : <OpsButton disabled={busy} onClick={() => token && window.confirm("تیکت بسته شود؟ مشتری اعلان می‌گیرد.") && act(() => supportAdmin.close(token, id))}><CircleCheck className="h-4 w-4" aria-hidden />بستن تیکت</OpsButton>}
        </div>
      </div>
      <div className="max-h-[55vh] min-h-[280px] overflow-y-auto bg-[#FAFBFD] p-4"><ChatThread messages={d.messages} mine="staff" /></div>
      <div className="border-t border-line p-3">
        {err && <div className="mb-2"><Alert>{err}</Alert></div>}
        {closed ? <p className="rounded-xl bg-neutral-50 p-3 text-sm text-neutral-600">تیکت بسته است؛ برای پاسخ ابتدا آن را بازگشایی کنید.</p>
          : <Composer onSend={send} max={4000} placeholder="پاسخ به مشتری…" />}
      </div>
    </section>
  );
}

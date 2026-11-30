"use client";
// Stitch 87 building blocks shared by /support, /support/[id] and /admin/support.
// Presentational: every value comes from the support API (lib/support.ts). No agent names, online
// status, response-time or satisfaction figures are shown — the backend has none of them.
import { useEffect, useRef, useState } from "react";
import { Headset, SendHorizontal, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";
import { faClock, faTime, type TicketMessage, type TicketPriority, type TicketStatus } from "@/lib/support";

const STATUS_TONE: Record<TicketStatus, string> = {
  open: "bg-honey-tint text-[#8A6516]",
  waiting_support: "bg-[#FDEBDD] text-[#9A4B12]",
  waiting_customer: "bg-[#EAF1F9] text-mm-blue",
  closed: "bg-neutral-100 text-neutral-600",
};
const PRIORITY_TONE: Record<TicketPriority, string> = {
  normal: "bg-neutral-100 text-neutral-600",
  high: "bg-honey-tint text-[#8A6516]",
  urgent: "bg-danger-50 text-danger-700",
};

export function StatusChip({ status, label }: { status: TicketStatus; label: string }) {
  return <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold", STATUS_TONE[status])}>
    <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />{label}</span>;
}

export function PriorityChip({ priority, label }: { priority: TicketPriority; label: string }) {
  return <span className={cn("inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-bold", PRIORITY_TONE[priority])}>{label}</span>;
}

/** Conversation bubbles in Stitch 87's layout: support on the start (right) side, the customer on the end side.
 * `mine` is the role of the person looking, so staff see their own replies on the end side. */
export function ChatThread({ messages, mine }: { messages: TicketMessage[]; mine: "customer" | "staff" }) {
  const end = useRef<HTMLDivElement>(null);
  const last = messages.length ? messages[messages.length - 1].id : 0;
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [last]);
  let day = "";
  return (
    <div className="flex flex-col gap-4" role="log" aria-live="polite" aria-label="گفتگوی تیکت">
      {messages.map((m) => {
        const own = m.author_role === mine;
        const d = new Date(m.created_at).toLocaleDateString("fa-IR-u-ca-persian", { dateStyle: "medium" });
        const sep = d !== day ? (day = d) : null;
        return (
          <div key={m.id} className="flex flex-col gap-4">
            {sep && <p className="self-center rounded-full bg-[#EEF3F9] px-3 py-1 text-[11px] font-bold text-brand-navy">{sep}</p>}
            <div className={cn("flex items-end gap-2", own ? "flex-row-reverse" : "flex-row")}>
              <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white",
                m.author_role === "staff" ? "bg-mm-navy" : "bg-[#9DB3CC]")} aria-hidden>
                {m.author_role === "staff" ? <Headset className="h-4 w-4" /> : <UserRound className="h-4 w-4" />}
              </span>
              <div className={cn("max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-7 shadow-[0_1px_4px_rgba(17,24,39,0.06)] md:max-w-[75%]",
                own ? "rounded-bl-md bg-mm-navy text-white" : "rounded-br-md border border-line bg-white text-neutral-800")}>
                <p className={cn("mb-1 text-[11px] font-bold", own ? "text-white/70" : "text-mm-blue")}>{m.author_name}</p>
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.body}</p>
                <p className={cn("mt-1 text-[10px] tabular-nums", own ? "text-white/60" : "text-neutral-400")} title={faTime(m.created_at)}>{faClock(m.created_at)}</p>
              </div>
            </div>
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}

/** Message composer (Stitch 87 bottom bar). Text only: no attachment button — there is no upload API for tickets. */
export function Composer({ onSend, disabled, max, placeholder = "پیام خود را بنویسید…" }: {
  onSend: (body: string) => Promise<boolean>; disabled?: boolean; max: number; placeholder?: string;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try { if (await onSend(body)) setText(""); } finally { setBusy(false); }
  };
  return (
    <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label className="sr-only" htmlFor="support-composer">متن پیام</label>
      <textarea id="support-composer" value={text} maxLength={max} rows={2} disabled={disabled || busy}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(); } }}
        placeholder={placeholder}
        className="min-h-12 flex-1 resize-y rounded-xl border border-line bg-[#F3F6FA] px-4 py-3 text-sm leading-7 outline-none focus:border-mm-navy focus:bg-white disabled:opacity-60" />
      <button type="submit" disabled={disabled || busy || !text.trim()} aria-label="ارسال پیام"
        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-mm-navy text-white hover:bg-mm-deep disabled:opacity-50">
        <SendHorizontal className="h-5 w-5 -scale-x-100" aria-hidden />
      </button>
    </form>
  );
}

/** Poll `fn` every `ms` while the tab is visible (no websockets; Stitch's "live chat" is near-live polling). */
export function usePolling(fn: () => void, ms: number, enabled: boolean) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!enabled) return;
    const tick = () => { if (document.visibilityState === "visible") ref.current(); };
    const id = window.setInterval(tick, ms);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [ms, enabled]);
}

export function errorText(e: unknown, fallback: string): string {
  return e && typeof e === "object" && "message" in e && typeof (e as { message: unknown }).message === "string"
    ? (e as { message: string }).message : fallback;
}

"use client";
// Customer questions waiting for an answer. The answer is public on the product page and goes to the customer's notifications.
import { useEffect, useState } from "react";
import Link from "next/link";
import { CircleHelp } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStaffCan } from "@/lib/admin-access";
import { faDate } from "@/lib/utils";
import { Alert, EmptyState, OpsButton, OpsSection } from "@/components/stitch/ops/OpsUi";

type Q = { id: number; body: string; created_at: string; product: string; slug: string };
export default function AdminQuestions() {
  const { token } = useAuth(), can = useStaffCan("support", "content", "catalog"), [items, setItems] = useState<Q[] | null>(null), [text, setText] = useState<Record<number, string>>({}), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (token) apiRequest<{ items: Q[] }>("/admin/product-questions", { token, cache: "no-store" }).then((r) => setItems(r.items)).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token]);
  const send = async (q: Q, action: "answer" | "reject") => { const answer = action === "answer" ? text[q.id] : window.prompt("دلیل رد؟ برای پرسنده فرستاده می‌شود.")?.trim(); if (!answer) return; try { setItems((await apiRequest<{ items: Q[] }>(`/admin/product-questions/${q.id}`, { token: token!, method: "POST", body: JSON.stringify({ action, answer }) })).items); setMsg({ ok: true, text: action === "answer" ? "پاسخ منتشر شد." : "پرسش رد شد." }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } };
  return <OpsSection id="questions" icon={CircleHelp} title="پرسش‌های کالا" desc="پاسخ شما زیر همان کالا دیده می‌شود.">{msg && <Alert ok={msg.ok}>{msg.text}</Alert>}
    {!items ? <EmptyState>در حال دریافت…</EmptyState> : !items.length ? <EmptyState>پرسش بی‌پاسخی نیست.</EmptyState> : <ul className="divide-y divide-line">{items.map((q) => <li key={q.id} className="space-y-2 py-3 text-sm"><p className="text-xs text-neutral-500"><Link href={`/products/${q.slug}`} target="_blank" className="font-bold underline">{q.product}</Link> · {faDate(q.created_at)}</p><p className="font-bold leading-7">{q.body}</p>
      {can && <><textarea aria-label="پاسخ" rows={2} maxLength={1000} value={text[q.id] ?? ""} onChange={(e) => setText({ ...text, [q.id]: e.target.value })} className="w-full rounded-xl border border-line p-3" /><div className="flex gap-2"><OpsButton primary disabled={(text[q.id] ?? "").trim().length < 3} onClick={() => void send(q, "answer")}>انتشار پاسخ</OpsButton><OpsButton onClick={() => void send(q, "reject")}>رد</OpsButton></div></>}</li>)}</ul>}</OpsSection>;
}

"use client";
// Shops that asked to be paid. Answering «انجام شد» needs a completed settlement batch; this page itself moves no money.
import { useEffect, useState } from "react";
import { Inbox } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useStaffCan } from "@/lib/admin-access";
import { faDate, formatPrice } from "@/lib/utils";
import { Alert, Chip, OpsButton, OpsSection } from "@/components/stitch/ops/OpsUi";

type R = { id: number; supplier_id: number; shop: string; amount_minor: number; ready_minor: number; note: string | null; created_at: string; payout_hold: number };
export function SettlementRequests({ token, onPick }: { token: string; onPick: (supplierId: number) => void }) {
  const can = useStaffCan("finance"), [items, setItems] = useState<R[]>([]), [error, setError] = useState("");
  useEffect(() => { apiRequest<{ items: R[] }>("/admin/settlement-requests", { token, cache: "no-store" }).then((r) => setItems(r.items)).catch(() => {}); }, [token]);
  const answer = async (r: R, decision: "done" | "declined") => {
    const text = decision === "declined" ? window.prompt(`دلیل رد درخواست «${r.shop}»؟ فروشنده آن را می‌بیند.`)?.trim() : undefined;
    if (decision === "declined" && !text) return;
    try { setItems((await apiRequest<{ items: R[] }>(`/admin/settlement-requests/${r.id}/answer`, { token, method: "POST", body: JSON.stringify({ decision, answer: text }) })).items); setError(""); } catch (e) { setError((e as Error).message); }
  };
  if (!items.length) return null;
  return <OpsSection id="settle-req" icon={Inbox} title="درخواست تسویهٔ فروشگاه‌ها" desc="اول دستهٔ تسویه را با مرجع بانکی کامل کنید، بعد «انجام شد» را بزنید.">
    {error && <div className="mb-3"><Alert>{error}</Alert></div>}
    <ul className="divide-y divide-line">{items.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
      <span className="flex flex-wrap items-center gap-2"><b>{r.shop}</b>{formatPrice(r.amount_minor)} · {faDate(r.created_at)}{r.payout_hold ? <Chip tone="danger">شبا تأیید نشده</Chip> : r.ready_minor !== r.amount_minor ? <Chip tone="honey">قابل تسویهٔ الان: {formatPrice(r.ready_minor)}</Chip> : null}</span>
      <span className="flex gap-2"><OpsButton onClick={() => onPick(r.supplier_id)}>بازکردن حساب</OpsButton>{can && <><OpsButton primary onClick={() => void answer(r, "done")}>انجام شد</OpsButton><OpsButton onClick={() => void answer(r, "declined")}>رد</OpsButton></>}</span></li>)}</ul>
  </OpsSection>;
}

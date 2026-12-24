"use client";
// Technical desk: open errors, connector health and the latest sync runs. No customer, order or money data is read here.
import { useCallback, useEffect, useState } from "react";
import { Plug, RefreshCw, TriangleAlert } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStaffCan } from "@/lib/admin-access";
import { faDate, toPersianNum } from "@/lib/utils";
import { SystemWatch } from "./SystemWatch";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection, T } from "@/components/stitch/ops/OpsUi";

type Exc = { id: number; title: string; exception_type: string; severity: string; status: string; created_at: string };
type Conn = { id: number; name: string; connector_type: string; status: string; last_successful_sync_at: string | null; last_error: string | null };
type Run = { id: number; connector_account_id: number; job_type: string; status: string; started_at: string; records_processed: number; records_failed: number };
const SEV: Record<string, string> = { low: "کم", medium: "متوسط", high: "زیاد", critical: "فوری" };
const STATE: Record<string, [string, "mint" | "danger" | "honey" | "navy"]> = { active: ["فعال", "mint"], inactive: ["خاموش", "navy"], error: ["خراب", "danger"], suspended: ["متوقف", "honey"],
  running: ["در حال اجرا", "navy"], completed: ["موفق", "mint"], failed: ["ناموفق", "danger"], cancelled: ["لغوشده", "honey"] };
const state = (v: string) => { const [l, t] = STATE[v] ?? [v, "navy" as const]; return <Chip tone={t}>{l}</Chip>; };

export default function AdminTechnical() {
  const { token } = useAuth(), canResolve = useStaffCan("technical");
  const [d, setD] = useState<{ exceptions: Exc[]; connectors: Conn[]; runs: Run[] } | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(0);
  const load = useCallback(() => {
    if (!token) return;
    const get = <X,>(p: string) => apiRequest<X>(p, { token, cache: "no-store" });
    Promise.all([get<{ exceptions?: Exc[]; items?: Exc[]; data?: Exc[] }>("/exceptions?status=open"), get<{ items: Conn[] }>("/admin/connectors"), get<{ data: Run[] }>("/sync-runs?limit=20")])
      .then(([e, c, r]) => { setD({ exceptions: e.exceptions ?? e.items ?? e.data ?? [], connectors: c.items, runs: r.data }); setError(""); }).catch((e: Error) => setError(e.message));
  }, [token]);
  useEffect(load, [load]);
  const resolve = async (x: Exc) => {
    const note = window.prompt(`چه کردید؟ (${x.title})`)?.trim();
    if (!note) return;
    setBusy(x.id);
    try { await apiRequest(`/exceptions/${x.id}/resolve`, { token: token!, method: "POST", body: JSON.stringify({ resolution_notes: note }) }); load(); } catch (e) { setError((e as Error).message); } finally { setBusy(0); }
  };
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={Plug} eyebrow="فنی" title="اتصال‌ها و خطاها" desc="سلامت اتصال‌ها، همگام‌سازی‌ها و خطاهای باز." actions={<OpsButton primary onClick={load}><RefreshCw size={16} aria-hidden="true" />به‌روزرسانی</OpsButton>} />
    {error && <Alert>{error}</Alert>}
    {token && <SystemWatch token={token} />}
    {!d ? !error && <EmptyState>در حال دریافت…</EmptyState> : <>
      <OpsSection id="errors" icon={TriangleAlert} title={`خطای داده و اتصال (${toPersianNum(d.exceptions.length)})`}>
        {!d.exceptions.length ? <EmptyState>خطای بازی نیست.</EmptyState> : <div className={T.wrap}><table className={T.table}>
          <thead className={T.thead}><tr><th className={T.th}>خطا</th><th className={T.th}>شدت</th><th className={T.th}>تاریخ</th><th className={T.th}><span className="sr-only">اقدام</span></th></tr></thead>
          <tbody>{d.exceptions.map((x) => <tr key={x.id} className={T.tr}><td className={T.td}><b>{x.title}</b><p dir="ltr" className="text-right text-[11px] text-neutral-500">{x.exception_type}</p></td>
            <td className={T.td}>{SEV[x.severity] ?? x.severity}</td><td className={T.td}>{toPersianNum(faDate(x.created_at))}</td>
            <td className={T.td}>{canResolve && <OpsButton disabled={busy === x.id} onClick={() => void resolve(x)}>حل شد</OpsButton>}</td></tr>)}</tbody></table></div>}
      </OpsSection>
      <OpsSection id="connectors" icon={Plug} title={`اتصال‌ها (${toPersianNum(d.connectors.length)})`}>
        {!d.connectors.length ? <EmptyState>هنوز اتصالی ساخته نشده است.</EmptyState> : <div className={T.wrap}><table className={T.table}>
          <thead className={T.thead}><tr><th className={T.th}>نام</th><th className={T.th}>نوع</th><th className={T.th}>وضعیت</th><th className={T.th}>آخرین همگام‌سازی موفق</th><th className={T.th}>آخرین خطا</th></tr></thead>
          <tbody>{d.connectors.map((c) => <tr key={c.id} className={T.tr}><td className={T.td + " font-bold"}>{c.name}</td><td className={T.td}><span dir="ltr">{c.connector_type}</span></td><td className={T.td}>{state(c.status)}</td>
            <td className={T.td}>{c.last_successful_sync_at ? toPersianNum(faDate(c.last_successful_sync_at)) : "—"}</td><td className={T.td}>{c.last_error || "—"}</td></tr>)}</tbody></table></div>}
      </OpsSection>
      <OpsSection id="runs" icon={RefreshCw} title="آخرین همگام‌سازی‌ها">
        {!d.runs.length ? <EmptyState>هنوز همگام‌سازی اجرا نشده است.</EmptyState> : <div className={T.wrap}><table className={T.table}>
          <thead className={T.thead}><tr><th className={T.th}>شماره</th><th className={T.th}>وضعیت</th><th className={T.th}>شروع</th><th className={T.th}>رکورد</th><th className={T.th}>ناموفق</th></tr></thead>
          <tbody>{d.runs.map((r) => <tr key={r.id} className={T.tr}><td className={T.td}>{toPersianNum(r.id)}</td><td className={T.td}>{state(r.status)}</td><td className={T.td}>{toPersianNum(faDate(r.started_at))}</td>
            <td className={T.td}>{toPersianNum(r.records_processed)}</td><td className={T.td}>{toPersianNum(r.records_failed)}</td></tr>)}</tbody></table></div>}
      </OpsSection></>}
  </div>;
}

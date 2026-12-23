"use client";
// Stitch 056 «تاریخچهٔ ورود و لاگ ممیزی»: sign-ins of super-admins and staff, and «خروج از همهٔ دستگاه‌ها» for one person.
import { useCallback, useEffect, useState } from "react";
import { History } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { formatJalaliDateTime } from "@/lib/procurement/jalali";
import { Alert, Chip, EmptyState, OpsButton, OpsSection } from "@/components/stitch/ops/OpsUi";

type Row = { id: number; user_id: number; full_name: string; ip_address: string | null; created_at: string; action: string; action_fa: string };

export function StaffLogins({ token, currentUserId }: { token: string; currentUserId?: number }) {
  const [rows, setRows] = useState<Row[] | null>(null), [who, setWho] = useState<{ id: number; name: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => { apiRequest<{ items: Row[] }>(`/admin/staff/logins${who ? `?user_id=${who.id}` : ""}`, { token, cache: "no-store" })
    .then((r) => setRows(r.items)).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token, who]);
  useEffect(load, [load]);
  const end = async () => {
    if (!who || !window.confirm(`${who.name} از همهٔ دستگاه‌ها خارج شود؟`)) return;
    try { await apiRequest(`/admin/staff/users/${who.id}/end-sessions`, { token, method: "POST", body: "{}" }); setMsg({ ok: true, text: `${who.name} از همهٔ دستگاه‌ها خارج شد و باید دوباره وارد شود.` }); load(); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  };
  return <OpsSection id="logins" icon={History} title={who ? `ورودهای ${who.name}` : "ورودهای اخیر همکارها"} desc="صد رویداد آخر مدیرها و همکارها. برای دیدن یک نفر روی نامش بزنید."
    action={who && <div className="flex flex-wrap gap-2">{who.id !== currentUserId && <OpsButton onClick={end}>خروج از همهٔ دستگاه‌ها</OpsButton>}<OpsButton onClick={() => setWho(null)}>همه</OpsButton></div>}>
    {msg && <div className="mb-3"><Alert ok={msg.ok}>{msg.text}</Alert></div>}
    {!rows ? <EmptyState>در حال دریافت…</EmptyState> : !rows.length ? <EmptyState>ورودی ثبت نشده است.</EmptyState>
      : <ul className="max-h-96 divide-y divide-line overflow-y-auto">{rows.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <span className="flex flex-wrap items-center gap-2"><button type="button" className="min-h-10 font-bold text-brand-navy hover:underline" onClick={() => setWho({ id: r.user_id, name: r.full_name })}>{r.full_name}</button>
          <Chip tone={r.action === "user.logged_in" ? "mint" : r.action === "user.login_failed" || r.action === "user.login_locked" ? "danger" : undefined}>{r.action_fa}</Chip></span>
        <span className="text-xs text-neutral-500">{formatJalaliDateTime(r.created_at)}{r.ip_address && <span dir="ltr" className="ms-2">{r.ip_address}</span>}</span></li>)}</ul>}
  </OpsSection>;
}

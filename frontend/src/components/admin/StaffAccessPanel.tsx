"use client";
// Staff roles (internal teams), password-lockout unlock and second-factor reset for one account.
// Backend: /api/v1/admin/staff/users/<id>, PUT .../roles, POST /admin/users/<id>/unlock, POST /admin/users/<id>/mfa/reset.
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import a from "./admin.module.css";
import s from "@/components/content/content.module.css";
import { StaffLink, staffLink } from "./StaffInvites";

type Detail = {
  user: { id: number; email: string; full_name: string; role: string; is_active: boolean };
  staff_roles: string[]; super_admin: boolean; has_staff_login?: boolean;
  mfa: { enrolled: boolean; activated_at: string | null; recovery_codes_remaining: number };
  login_lockout: { locked: boolean; locked_until: number | null; failed_count: number };
};
export type RoleGuide = { code: string; label: string; may: string; may_not: string; conflicts: { with: string; why: string }[] };

export function StaffAccessPanel({ token, userId, currentUserId }: { token: string; userId: number; currentUserId?: number }) {
  const [d, setD] = useState<Detail | null>(null), [roles, setRoles] = useState<string[]>([]);
  const [link, setLink] = useState("");
  const [guide, setGuide] = useState<RoleGuide[]>([]);
  useEffect(() => { apiRequest<{ roles: RoleGuide[] }>("/admin/staff", { token }).then((r) => setGuide(r.roles)).catch((e) => setError((e as Error).message)); }, [token]);
  const [reason, setReason] = useState(""), [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const load = useCallback(async () => {
    const r = await apiRequest<Detail>(`/admin/staff/users/${userId}`, { token });
    setD(r); setRoles(r.staff_roles); setReason(""); setConfirmed(false);
  }, [token, userId]);
  useEffect(() => { setD(null); setError(""); setNotice(""); load().catch((e) => setError((e as Error).message)); }, [load]);
  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true); setError(""); setNotice("");
    try { await fn(); await load(); setNotice(done); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  if (!d) return error ? <p className={s.message} role="alert">{error}</p> : null;
  const self = d.user.id === currentUserId, eligible = ["customer", "employee"].includes(d.user.role);
  const ok = reason.trim().length >= 3 && confirmed && !busy;
  const warnings = guide.flatMap((g) => !roles.includes(g.code) ? [] : g.conflicts.filter((c) => roles.includes(c.with) && g.code < c.with)
    .map((c) => `«${g.label}» و «${guide.find((x) => x.code === c.with)?.label}»: ${c.why}.`));
  return <div className={s.panel}>
    <h2>نقش‌های کارکنان و امنیت ورود</h2>
    {d.super_admin ? <p className={s.note}>این حساب مدیر ارشد است و به همهٔ بخش‌ها دسترسی دارد.</p> : <>
      <p className={s.note}>هر نقش فقط بخش‌های همان تیم را باز می‌کند. نقش فقط به حساب «مشتری» یا «کارمند پلتفرم» داده می‌شود.</p>
      <fieldset disabled={!eligible || self || busy} style={{ border: 0, padding: 0 }}>
        {guide.map((g) => <label key={g.code} className={s.check} style={{ alignItems: "flex-start", marginBottom: 10 }}>
          <input type="checkbox" checked={roles.includes(g.code)} onChange={(e) => setRoles((r) => e.target.checked ? [...r, g.code] : r.filter((x) => x !== g.code))} />
          <span><b>{g.label}</b><br /><small>می‌تواند: {g.may}</small><br /><small>نمی‌تواند: {g.may_not}</small></span></label>)}
      </fieldset>
      {warnings.length > 0 && <div className={s.message} role="alert"><b>این ترکیب کنترل دونفره را از بین می‌برد:</b>{warnings.map((w) => <p key={w}>{w}</p>)}<p>اگر تیم کوچک است می‌توانید ثبت کنید؛ در تاریخچه می‌ماند.</p></div>}
    </>}
    <p className={s.note}>ورود دومرحله‌ای: {d.mfa.enrolled ? `فعال (${d.mfa.recovery_codes_remaining} کد بازیابی باقی‌مانده)` : "فعال نشده"} · ورود با رمز: {d.login_lockout.locked ? "قفل شده پس از تلاش‌های ناموفق" : "باز"}</p>
    <label>دلیل تغییر<textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} /></label>
    <label className={s.check}><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />حساب انتخاب‌شده و این تغییر را تأیید می‌کنم</label>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {!d.super_admin && eligible && !self && <button className={a.primary} disabled={!ok}
        onClick={() => act(() => apiRequest(`/admin/staff/users/${userId}/roles`, { token, method: "PUT", body: JSON.stringify({ roles, expected_roles: d.staff_roles, reason, confirm_scope: true }) }), "نقش‌های کارکنان با ثبت سابقه به‌روز شد.")}>ثبت نقش‌ها</button>}
      {d.login_lockout.locked && <button className={a.primary} disabled={!ok}
        onClick={() => act(() => apiRequest(`/admin/users/${userId}/unlock`, { token, method: "POST", body: JSON.stringify({ reason }) }), "قفل ورود برداشته شد.")}>باز کردن قفل ورود</button>}
      {d.has_staff_login && !d.super_admin && !self && <button className={a.secondary} disabled={busy}
        onClick={() => act(async () => { const r = await apiRequest<{ token: string }>(`/admin/staff/users/${userId}/password-link`, { token, method: "POST", body: "{}" }); setLink(staffLink(r.token)); }, "لینک ساخت رمز تازه آماده شد.")}>لینک رمز تازه</button>}
      {d.mfa.enrolled && !self && <button className={a.primary} disabled={!ok}
        onClick={() => act(() => apiRequest(`/admin/users/${userId}/mfa/reset`, { token, method: "POST", body: JSON.stringify({ reason, confirm_scope: true }) }), "ورود دومرحله‌ای بازنشانی شد؛ کاربر در ورود بعدی دوباره فعالش می‌کند.")}>بازنشانی ورود دومرحله‌ای</button>}
    </div>
    {link && <StaffLink link={link} name={d.user.full_name} />}
    {error && <p className={s.message} role="alert">{error}</p>}{notice && <p className={s.message} role="status">{notice}</p>}
  </div>;
}

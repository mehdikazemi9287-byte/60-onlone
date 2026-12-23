"use client";
// Create a colleague: name, mobile and roles → a one-time link. The person sets their own password; nobody else sees it.
import { useCallback, useEffect, useState } from "react";
import { UserPlus } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { faDate, toPersianNum } from "@/lib/utils";
import { Alert, Chip, OpsButton, OpsSection } from "@/components/stitch/ops/OpsUi";
import type { RoleGuide } from "./StaffAccessPanel";

type Invite = { id: number; full_name: string; phone: string; roles: string[]; is_reset: boolean; expires_at: string; expired: boolean };
export function StaffLink({ link, name }: { link: string; name: string }) {
  const [copied, setCopied] = useState(false);
  return <Alert ok><b>لینک {name} آماده است.</b><p>فقط همین یک بار نمایش داده می‌شود، ۷ روز اعتبار دارد و یک بار کار می‌کند. آن را برای خودش بفرستید.</p>
    <div className="mt-2 flex flex-wrap items-center gap-2"><input readOnly dir="ltr" value={link} aria-label="لینک دعوت" onFocus={(e) => e.target.select()} className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-white px-3 text-xs" />
      <OpsButton onClick={() => { navigator.clipboard?.writeText(link).then(() => setCopied(true)).catch(() => {}); }}>{copied ? "کپی شد" : "کپی لینک"}</OpsButton></div></Alert>;
}
export const staffLink = (token: string) => `${window.location.origin}/staff/join#${token}`;

export function StaffInvites({ token }: { token: string }) {
  const [guide, setGuide] = useState<RoleGuide[]>([]), [items, setItems] = useState<Invite[]>([]), [open, setOpen] = useState(false);
  const [name, setName] = useState(""), [phone, setPhone] = useState(""), [roles, setRoles] = useState<string[]>([]), [error, setError] = useState(""), [busy, setBusy] = useState(false), [made, setMade] = useState<{ link: string; name: string } | null>(null);
  const load = useCallback(() => { apiRequest<{ items: Invite[] }>("/admin/staff/invites", { token, cache: "no-store" }).then((r) => setItems(r.items)).catch((e: Error) => setError(e.message)); }, [token]);
  useEffect(() => { load(); apiRequest<{ roles: RoleGuide[] }>("/admin/staff", { token }).then((r) => setGuide(r.roles)).catch(() => {}); }, [token, load]);
  const fa = (c: string) => guide.find((g) => g.code === c)?.label ?? c;
  const warnings = guide.flatMap((g) => roles.includes(g.code) ? g.conflicts.filter((c) => roles.includes(c.with) && g.code < c.with).map((c) => c.why) : []);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(""); setMade(null);
    try { const r = await apiRequest<{ token: string }>("/admin/staff/invites", { token, method: "POST", body: JSON.stringify({ full_name: name, phone, roles }) }); setMade({ link: staffLink(r.token), name }); setName(""); setPhone(""); setRoles([]); setOpen(false); load(); }
    catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  const revoke = async (i: Invite) => { if (!window.confirm(`لینک ${i.full_name} باطل شود؟`)) return; try { await apiRequest(`/admin/staff/invites/${i.id}/revoke`, { token, method: "POST", body: "{}" }); load(); } catch (x) { setError((x as Error).message); } };
  return <OpsSection id="invite" icon={UserPlus} title="همکار جدید" desc="نام، موبایل و نقش را بنویسید؛ خودش با لینک رمزش را می‌سازد و با شمارهٔ موبایلش وارد می‌شود."
    action={!open && <OpsButton primary onClick={() => { setOpen(true); setMade(null); }}>ساخت همکار</OpsButton>}>
    <div className="flex flex-col gap-4">{error && <Alert>{error}</Alert>}{made && <StaffLink {...made} />}
      {open && <form onSubmit={submit} className="flex flex-col gap-4">
        <div className="grid gap-3 md:grid-cols-2"><label className="text-sm font-bold">نام و نام خانوادگی<input required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3" /></label>
          <label className="text-sm font-bold">شمارهٔ همراه<input required dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09" className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3" /></label></div>
        <fieldset className="grid gap-2 md:grid-cols-2 xl:grid-cols-3"><legend className="mb-2 text-sm font-bold">نقش</legend>{guide.map((g) => <label key={g.code} className={`flex cursor-pointer gap-2 rounded-xl border p-3 text-xs leading-6 ${roles.includes(g.code) ? "border-mm-navy bg-[#EAF1F9]" : "border-line"}`}>
          <input type="checkbox" checked={roles.includes(g.code)} onChange={(e) => setRoles((r) => e.target.checked ? [...r, g.code] : r.filter((x) => x !== g.code))} /><span><b className="block text-sm">{g.label}</b>{g.may}</span></label>)}</fieldset>
        {warnings.map((w) => <Alert key={w}>با این ترکیب {w}. اگر تیم کوچک است مانعی ندارد.</Alert>)}
        <div className="flex gap-2"><OpsButton type="submit" primary disabled={busy || !roles.length}>ساخت لینک</OpsButton><OpsButton onClick={() => setOpen(false)}>انصراف</OpsButton></div></form>}
      {items.length > 0 && <ul className="divide-y divide-line border-t border-line">{items.map((i) => <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
        <span><b>{i.full_name}</b> · <span dir="ltr">{toPersianNum(i.phone)}</span><small className="block text-neutral-500">{i.is_reset ? "رمز تازه" : i.roles.map(fa).join("، ")}</small></span>
        <span className="flex items-center gap-2"><Chip tone={i.expired ? "danger" : "honey"}>{i.expired ? "مهلت تمام شد" : `منتظر تا ${toPersianNum(faDate(i.expires_at))}`}</Chip><OpsButton onClick={() => void revoke(i)}>باطل کردن</OpsButton></span></li>)}</ul>}
    </div></OpsSection>;
}

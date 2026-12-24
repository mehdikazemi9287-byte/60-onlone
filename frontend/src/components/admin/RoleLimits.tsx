"use client";
// Stitch 056 «ماتریس دسترسی»: the owner narrows a role per area (full / view / off). It never grants what the role did not have.
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { Notice, cx } from "@/components/procurement/ui";
import s from "@/components/procurement/proc.module.css";

type Level = "full" | "view" | "off";
type M = { areas: { code: string; label: string }[]; roles: { code: string; label: string; editable: boolean; cells: Record<string, { standard: Level; level: Level }> }[] };
const FA: Record<Level, string> = { full: "کامل", view: "فقط دیدن", off: "بسته" };
export function RoleLimits({ token }: { token: string }) {
  const [m, setM] = useState<M | null>(null), [role, setRole] = useState("uploader"), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  useEffect(() => { apiRequest<M>("/admin/staff/matrix", { token }).then(setM).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token]);
  const r = m?.roles.find((x) => x.code === role);
  const save = async (area: string, label: string, level: Level) => {
    const reason = window.prompt(`دسترسی «${r!.label}» به «${label}» می‌شود: ${FA[level]}. دلیل؟`)?.trim();
    if (!reason) return;
    setBusy(true); setMsg(null);
    try { setM(await apiRequest<M>("/admin/staff/matrix", { token, method: "PUT", body: JSON.stringify({ role, area, level, reason }) })); setMsg({ ok: true, text: "ثبت شد و از همین حالا برای همهٔ دارندگان این نقش اجرا می‌شود." }); }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); }
  };
  if (!m) return msg && <Notice tone="bad">{msg.text}</Notice>;
  return <section className={s.card} id="limits"><div className={s.sectionHead}><div><h2>تغییر دسترسی یک نقش</h2><p>این‌جا فقط می‌شود دسترسی را کم کرد یا به حالت اصلی برگرداند. برای دسترسی بیشتر، نقش دیگری هم به آن شخص بدهید.</p></div>
    <label>نقش <select className={s.input} value={role} onChange={(e) => { setRole(e.target.value); setMsg(null); }}>{m.roles.filter((x) => x.editable).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></label></div>
    {msg && <Notice tone={msg.ok ? "info" : "bad"}>{msg.text}</Notice>}
    <div className={s.tableWrap}><table className={cx(s.table, s.cards)}><thead><tr><th>بخش</th><th>حالت اصلی</th><th>الان</th></tr></thead><tbody>{r && m.areas.filter((a) => r.cells[a.code]).map((a) => { const c = r.cells[a.code]; return <tr key={a.code}>
      <td className={s.full}><b>{a.label}</b></td><td data-label="حالت اصلی">{FA[c.standard]}</td><td data-label="الان"><select aria-label={`دسترسی به ${a.label}`} className={s.input} disabled={busy} value={c.level} onChange={(e) => void save(a.code, a.label, e.target.value as Level)}>
        {(["full", "view", "off"] as const).filter((l) => l !== "full" || c.standard === "full").map((l) => <option key={l} value={l}>{FA[l]}</option>)}</select></td></tr>; })}</tbody></table></div></section>;
}

"use client";
// The organization's own admin decides who buys at which quantity level (GET/POST /buying/{org}/members).
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { toPersianNum as fa } from "@/lib/utils";
import { OrganizationRecords, useOrganization } from "./Dashboard";
import s from "./panel.module.css";

type Level = { id: number; name: string; min_qty: number };
type Member = { id: number; full_name: string; role: string; levels: number[] };
type State = { levels: Level[]; items: Member[] };
const ROLE: Record<string, string> = { organization_admin: "مدیر سازمان", procurement_agent: "مأمور خرید", employee: "کارمند" };

export default function MemberLevels() {
  const a = useOrganization();
  if (!a.org) return <OrganizationRecords kind="members" />;
  // Finance keeps the read-only list; only the organization's admin may change levels.
  if (a.org.membership.role !== "organization_admin") return <OrganizationRecords kind="members" />;
  return <Editor key={a.selected} org={a.selected} token={a.token!} />;
}

function Editor({ org, token }: { org: string; token: string }) {
  const [data, setData] = useState<State | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(0), [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    setError("");
    apiRequest<State>(`/buying/${org}/members`, { token }).then((d) => { if (live) setData(d); }).catch((e) => { if (live) setError(e.message); });
    return () => { live = false; };
  }, [org, token, retry]);
  async function toggle(m: Member, level: number) {
    setBusy(m.id); setError(""); setNotice("");
    const levels = m.levels.includes(level) ? m.levels.filter((x) => x !== level) : [...m.levels, level];
    try {
      setData(await apiRequest<State>(`/buying/${org}/members/${m.id}`, { token, method: "POST", body: JSON.stringify({ levels }) }));
      setNotice(`سطح خرید ${m.full_name} ذخیره شد.`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(0); }
  }
  return (
    <section className={s.card}>
      <div className={s.sectionHead}><div><h2>اعضا و سطح خرید</h2><p>هر عضو فقط قیمت سطح‌هایی را می‌بیند که اینجا برایش روشن است.</p></div></div>
      {error && <div className={s.error} role="alert">{error} <button onClick={() => setRetry((x) => x + 1)}>تلاش دوباره</button></div>}
      {notice && <p role="status" className={s.notice}>{notice}</p>}
      {!data ? !error && <p role="status">در حال دریافت اعضا…</p> : !data.levels.length ? (
        <div className={s.notice}>هنوز سطح قیمتی برای سازمان شما فعال نشده است؛ شصت‌آنلاین پس از قرارداد آن را فعال می‌کند.</div>
      ) : (
        <div className={s.tableWrap}><table className={s.table}>
          <thead><tr><th>عضو</th><th>نقش</th>{data.levels.map((l) => <th key={l.id}>{l.name}<br /><small>از {fa(l.min_qty)} عدد</small></th>)}</tr></thead>
          <tbody>{data.items.map((m) => (
            <tr key={m.id}><td>{m.full_name}</td><td>{ROLE[m.role] ?? m.role}</td>
              {data.levels.map((l) => (
                <td key={l.id}><input type="checkbox" style={{ width: 20, height: 20 }} aria-label={`${l.name} برای ${m.full_name}`} checked={m.levels.includes(l.id)}
                  disabled={busy === m.id || m.role === "organization_admin"} onChange={() => toggle(m, l.id)} /></td>))}
            </tr>))}</tbody>
        </table></div>)}
      <div className={s.notice}>مدیر سازمان همیشه همهٔ سطح‌ها را دارد. برای افزودن یا حذف عضو با شصت‌آنلاین تماس بگیرید.</div>
    </section>
  );
}

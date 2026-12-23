"use client";
// Shops that signed up on /sell and wait for a decision (POST /admin/shop-applications/<id>/review).
import { useCallback, useEffect, useState } from "react";
import { BadgeCheck, Store } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStaffCan } from "@/lib/admin-access";
import type { Shop } from "@/lib/shops";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection, T } from "@/components/stitch/ops/OpsUi";

const KIND: Record<string, string> = { shop: "غرفه‌دار", brand: "برند رسمی", partner: "شریک" };
const TABS = [["submitted", "منتظر بررسی"], ["approved", "تأییدشده"], ["rejected", "ردشده"]] as const;

type Licence = { id: number; title: string; number: string; shop: string; supplier_id: number };
export default function ShopRequests() {
  const { token } = useAuth(), can = useStaffCan("catalog");
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("submitted"), [rows, setRows] = useState<Shop[] | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState(""), [busy, setBusy] = useState(0);
  const load = useCallback(() => { if (!token) return; setRows(null); apiRequest<{ items: Shop[] }>("/admin/shop-applications?stage=" + tab, { token, cache: "no-store" }).then((r) => { setRows(r.items); setError(""); }).catch((e: Error) => setError(e.message)); }, [token, tab]);
  useEffect(load, [load]);
  const decide = async (x: Shop, decision: "approve" | "reject") => {
    const note = decision === "reject" ? window.prompt(`دلیل رد «${x.title}»؟`)?.trim() : undefined;
    if (decision === "reject" && !note) return;
    if (decision === "approve" && !window.confirm(`غرفهٔ «${x.title}» فعال شود؟ بعد از آن می‌تواند کالا بفرستد.`)) return;
    setBusy(x.id); setNotice("");
    try { await apiRequest(`/admin/shop-applications/${x.id}/review`, { token: token!, method: "POST", body: JSON.stringify({ decision, note }) }); setNotice(decision === "approve" ? `غرفهٔ «${x.title}» فعال شد.` : `درخواست «${x.title}» رد شد.`); load(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(0); }
  };
  const [lic, setLic] = useState<Licence[]>([]);
  useEffect(() => { if (token) apiRequest<{ items: Licence[] }>("/admin/shop-applications/licences", { token, cache: "no-store" }).then((r) => setLic(r.items)).catch(() => {}); }, [token]);
  const judge = async (l: Licence, decision: "approve" | "reject") => {
    const note = decision === "reject" ? window.prompt(`دلیل رد «${l.title}»؟`)?.trim() : undefined;
    if (decision === "reject" ? !note : !window.confirm(`شمارهٔ «${l.title}» را در سامانهٔ صادرکننده دیده‌اید؟ بعد از تأیید در صفحهٔ غرفه نشان داده می‌شود.`)) return;
    try { setLic((await apiRequest<{ items: Licence[] }>(`/admin/shop-applications/licences/${l.id}/decide`, { token: token!, method: "POST", body: JSON.stringify({ decision, note }) })).items); setNotice("مجوز بررسی شد."); }
    catch (e) { setError((e as Error).message); }
  };
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={Store} title="درخواست غرفه" desc="فروشگاه‌هایی که از صفحهٔ «فروش در شصت‌آنلاین» ثبت‌نام کرده‌اند." />
    <div className="flex flex-wrap gap-2" role="group" aria-label="وضعیت">{TABS.map(([k, l]) => <OpsButton key={k} primary={tab === k} onClick={() => { setTab(k); setNotice(""); }}>{l}</OpsButton>)}</div>
    {error && <Alert>{error}</Alert>}{notice && <Alert ok>{notice}</Alert>}
    {!rows ? !error && <EmptyState>در حال دریافت…</EmptyState> : !rows.length ? <EmptyState>درخواستی در این بخش نیست.</EmptyState>
      : <div className={T.wrap}><table className={T.table}>
        <thead className={T.thead}><tr><th className={T.th}>غرفه</th><th className={T.th}>نوع</th><th className={T.th}>شهر</th><th className={T.th}>شبا</th><th className={T.th}><span className="sr-only">اقدام</span></th></tr></thead>
        <tbody>{rows.map((x) => <tr key={x.id} className={T.tr}>
          <td className={T.td}><b>{x.title}</b><p className="max-w-xs text-[11px] leading-5 text-neutral-500">{x.bio}</p></td><td className={T.td}>{KIND[x.kind] ?? x.kind}</td><td className={T.td}>{[x.province, x.city].filter(Boolean).join("، ")}</td>
          <td className={T.td}><Chip tone={x.sheba_on_file ? "mint" : "honey"}>{x.sheba_on_file ? "ثبت شده" : "ندارد"}</Chip></td>
          <td className={T.td}><div className="flex flex-wrap gap-2"><OpsButton href={`/admin/suppliers/${x.id}`}>پرونده</OpsButton>{tab === "submitted" && can && <><OpsButton primary disabled={!!busy} onClick={() => void decide(x, "approve")}>تأیید غرفه</OpsButton><OpsButton disabled={!!busy} onClick={() => void decide(x, "reject")}>رد</OpsButton></>}</div></td></tr>)}</tbody></table></div>}
    {lic.length > 0 && <OpsSection id="licences" icon={BadgeCheck} title="مجوزهای منتظر بررسی" desc="مجوزی که تأیید نشود در صفحهٔ غرفه دیده نمی‌شود.">
      <ul className="divide-y divide-line">{lic.map((l) => <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span><b>{l.shop}</b> · {l.title} · <span dir="ltr">{l.number}</span></span>
        {can && <span className="flex gap-2"><OpsButton primary onClick={() => void judge(l, "approve")}>تأیید</OpsButton><OpsButton onClick={() => void judge(l, "reject")}>رد</OpsButton></span>}</li>)}</ul></OpsSection>}
  </div>;
}

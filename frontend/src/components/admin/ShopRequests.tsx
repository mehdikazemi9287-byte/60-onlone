"use client";
// Shops that signed up on /sell and wait for a decision (POST /admin/shop-applications/<id>/review).
import { useCallback, useEffect, useState } from "react";
import { Store } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStaffCan } from "@/lib/admin-access";
import type { Shop } from "@/lib/shops";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, T } from "@/components/stitch/ops/OpsUi";

const KIND: Record<string, string> = { shop: "غرفه‌دار", brand: "برند رسمی", partner: "شریک" };
const TABS = [["submitted", "منتظر بررسی"], ["approved", "تأییدشده"], ["rejected", "ردشده"]] as const;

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
  </div>;
}

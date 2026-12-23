"use client";
// The uploader's own products: what waits, what came back with a reason, what is on the site.
import { useCallback, useEffect, useState } from "react";
import { ClipboardList } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { faDate, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, T } from "@/components/stitch/ops/OpsUi";

type Row = { id: number; title: string; brand: string | null; created_at: string; note: string | null; state: "returned" | "waiting" | "live" };
const TABS: [Row["state"], string][] = [["returned", "برگشتی"], ["waiting", "منتظر انتشار"], ["live", "روی سایت"]];

export default function MyWork() {
  const { token } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null), [picked, setTab] = useState<Row["state"] | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(0);
  const load = useCallback(() => { if (token) apiRequest<{ items: Row[] }>("/admin/catalog/my-products", { token, cache: "no-store" }).then((r) => { setRows(r.items); setError(""); }).catch((e: Error) => setError(e.message)); }, [token]);
  useEffect(load, [load]);
  const tab = picked ?? (rows?.some((r) => r.state === "returned") ? "returned" : "waiting");
  const shown = rows?.filter((r) => r.state === tab) ?? [];
  const fixed = async (r: Row) => {
    setBusy(r.id);
    try { await apiRequest(`/admin/catalog/products/${r.id}/returned-fixed`, { token: token!, method: "POST", body: "{}" }); load(); } catch (e) { setError((e as Error).message); } finally { setBusy(0); }
  };
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={ClipboardList} title="کارهای من" desc="کالاهایی که خودتان ثبت کرده‌اید." actions={<OpsButton primary href="/admin/catalog/new">کالای جدید</OpsButton>} />
    {error && <Alert>{error}</Alert>}
    <div className="flex flex-wrap gap-2" role="group" aria-label="وضعیت">{TABS.map(([k, l]) => <OpsButton key={k} primary={tab === k} onClick={() => setTab(k)}>{l} ({toPersianNum(rows?.filter((r) => r.state === k).length ?? 0)})</OpsButton>)}</div>
    {!rows ? !error && <EmptyState>در حال دریافت…</EmptyState> : !shown.length ? <EmptyState>{tab === "returned" ? "کار برگشتی ندارید." : "کالایی در این بخش نیست."}</EmptyState>
      : <div className={T.wrap}><table className={T.table}>
        <thead className={T.thead}><tr><th className={T.th}>کالا</th><th className={T.th}>{tab === "returned" ? "چه چیزی اصلاح شود" : "ثبت"}</th><th className={T.th}><span className="sr-only">اقدام</span></th></tr></thead>
        <tbody>{shown.map((r) => <tr key={r.id} className={T.tr}>
          <td className={T.td}><b>{r.title}</b><p className="text-[11px] text-neutral-500">{r.brand || "بدون برند"}</p></td>
          <td className={T.td}>{tab === "returned" ? <Chip tone="danger">{r.note}</Chip> : toPersianNum(faDate(r.created_at))}</td>
          <td className={T.td}><div className="flex flex-wrap gap-2">{r.state !== "live" && <OpsButton href={`/admin/catalog/${r.id}/edit`}>مشخصات و توضیح</OpsButton>}
            {r.state === "returned" && <OpsButton primary disabled={busy === r.id} onClick={() => void fixed(r)}>اصلاح کردم</OpsButton>}</div></td></tr>)}</tbody></table></div>}
  </div>;
}

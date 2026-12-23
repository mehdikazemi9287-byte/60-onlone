"use client";
// New goods sent by shops: approve (and publish), attach to a product that already exists, send back, or refuse.
import { useCallback, useEffect, useState } from "react";
import { Store } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStaffCan } from "@/lib/admin-access";
import { STATUS_TONE, type SellerProduct } from "@/lib/seller-products";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero } from "@/components/stitch/ops/OpsUi";

const TABS = [["submitted", "منتظر بررسی"], ["needs_changes", "برگشت‌خورده"], ["approved", "تأییدشده"], ["rejected", "ردشده"]] as const;

export default function SellerProducts() {
  const { token } = useAuth(), can = useStaffCan("catalog", "approver");
  const [tab, setTab] = useState<SellerProduct["status"]>("submitted"), [rows, setRows] = useState<SellerProduct[] | null>(null), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(0), [same, setSame] = useState<Record<number, string>>({});
  const load = useCallback(() => { if (!token) return; setRows(null); apiRequest<{ items: SellerProduct[] }>("/admin/seller-products?status=" + tab, { token, cache: "no-store" }).then((r) => setRows(r.items)).catch((e: Error) => setError(e.message)); }, [token, tab]);
  useEffect(load, [load]);
  const decide = async (x: SellerProduct, action: "approve" | "return" | "reject") => {
    let note: string | undefined;
    if (action !== "approve") { note = window.prompt(action === "return" ? "فروشنده چه چیزی را اصلاح کند؟" : "دلیل رد؟")?.trim(); if (!note) return; }
    setBusy(x.id); setError(""); setNotice("");
    try {
      await apiRequest(`/admin/seller-products/${x.id}/decide`, { token: token!, method: "POST", body: JSON.stringify({ action, note, expected_version: x.row_version, ...(action === "approve" && same[x.id] ? { existing_product_id: Number(same[x.id]) } : {}) }) });
      setNotice(action === "approve" ? `«${x.title_fa}» روی سایت رفت.` : action === "return" ? `«${x.title_fa}» به فروشنده برگشت.` : `«${x.title_fa}» رد شد.`); load();
    } catch (e) { setError((e as Error).message); } finally { setBusy(0); }
  };
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={Store} title="کالای فروشگاه‌ها" desc="کالای تازه‌ای که فروشگاه‌ها فرستاده‌اند. با تأیید، کالا با قیمت و موجودی همان فروشگاه روی سایت می‌رود." />
    <div className="flex flex-wrap gap-2" role="group" aria-label="وضعیت">{TABS.map(([k, l]) => <OpsButton key={k} primary={tab === k} onClick={() => { setTab(k); setNotice(""); }}>{l}</OpsButton>)}</div>
    {error && <Alert>{error}</Alert>}{notice && <Alert ok>{notice}</Alert>}
    {!rows ? !error && <EmptyState>در حال دریافت…</EmptyState> : !rows.length ? <EmptyState>کالایی در این بخش نیست.</EmptyState>
      : <div className="grid gap-4 xl:grid-cols-2">{rows.map((x) => <article key={x.id} className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-4">
        <div className="flex gap-3 overflow-x-auto">{x.photos.map((p) => /* eslint-disable-next-line @next/next/no-img-element */ <img key={p.id} src={p.thumb} alt={x.title_fa} width={112} height={112} className="h-28 w-28 shrink-0 rounded-xl border border-line bg-white object-contain" />)}</div>
        <div><h2 className="font-black text-neutral-900">{x.title_fa}</h2><p className="text-xs leading-6 text-neutral-500">{x.shop?.title} · {x.brand}{x.model ? ` · ${x.model}` : ""} · {x.category_fa}</p></div>
        <p className="text-sm"><b>{formatPrice(x.price_minor)}</b> · موجودی {toPersianNum(x.stock_quantity)} {x.unit}</p>
        {x.description_fa && <p className="whitespace-pre-line text-sm leading-7 text-neutral-600">{x.description_fa}</p>}
        {Object.keys(x.specs).length > 0 && <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">{Object.entries(x.specs).map(([k, v]) => <div key={k} className="flex gap-2"><dt className="text-neutral-500">{k}</dt><dd className="font-bold">{v}</dd></div>)}</dl>}
        {x.status !== "submitted" && <p className="text-xs"><Chip tone={STATUS_TONE[x.status]}>{x.status_fa}</Chip> {x.review_note}</p>}
        {x.status === "submitted" && can && <>
          {!!x.similar?.length && <label className="text-xs font-bold">این کالا از قبل روی سایت هست؟
            <select value={same[x.id] ?? ""} onChange={(e) => setSame((v) => ({ ...v, [x.id]: e.target.value }))} className="mt-1 h-11 w-full rounded-xl border border-line bg-white px-3">
              <option value="">نه، کالای تازه است</option>{x.similar.map((m) => <option key={m.product_id} value={m.product_id}>بله: {m.title}</option>)}</select></label>}
          <div className="flex flex-wrap gap-2"><OpsButton primary disabled={!!busy} onClick={() => void decide(x, "approve")}>{same[x.id] ? "افزودن قیمت به همان کالا" : "تأیید و انتشار"}</OpsButton>
            <OpsButton disabled={!!busy} onClick={() => void decide(x, "return")}>برگشت برای اصلاح</OpsButton><OpsButton disabled={!!busy} onClick={() => void decide(x, "reject")}>رد</OpsButton></div></>}
      </article>)}</div>}
  </div>;
}

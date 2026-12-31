"use client";
// Shipment list with links to the printable documents.
// admin/logistics staff: GET /admin/logistics/shipments?status&provider&q ; supplier: GET /supplier/shipments (own only).
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Search, Truck } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { errText, SHIP_STATUS_FA, type Shipment } from "@/lib/commerce";
import { cn } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection, T } from "@/components/stitch/ops/OpsUi";
import { fa, faDateTime } from "./A4";
import type { Scope } from "./ShipmentDocs";

type Row = { id: number; tracking_number: string; status: string; provider_code: string; carrier_name_fa?: string | null;
  created_at?: string; deliver_by_at: string | null; order_number?: string; shipping_city?: string; supplier_name?: string; discrepancy_count?: number };

const STATUS_TONE: Record<string, "navy" | "mint" | "danger" | "honey"> = { delivered: "mint", failed: "danger", returned: "danger", created: "honey" };

export function ShipmentList({ scope }: { scope: Scope }) {
  const { token, loading } = useAuth();
  const [rows, setRows] = useState<Row[] | null>(null), [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState(""), [applied, setApplied] = useState(""), [status, setStatus] = useState("");
  const base = scope === "admin" ? "/admin/logistics/shipments" : "/supplier/shipments";
  const load = useCallback(async () => {
    if (!token) return;
    setErr(null);
    try {
      if (scope === "admin") {
        const p = new URLSearchParams(); if (applied) p.set("q", applied); if (status) p.set("status", status);
        setRows((await apiRequest<{ shipments: Row[] }>(`/admin/logistics/shipments${p.toString() ? "?" + p : ""}`, { token })).shipments);
      } else {
        const list = (await apiRequest<{ shipments: Shipment[] }>("/supplier/shipments", { token })).shipments;
        setRows(list.map((s) => ({ id: s.id, tracking_number: s.tracking_number, status: s.status, provider_code: s.provider_code,
          deliver_by_at: s.deliver_by_at, order_number: (s.label?.reference as { order_number?: string } | undefined)?.order_number })));
      }
    } catch (e) { setErr(errText(e)); setRows([]); }
  }, [token, scope, applied, status]);
  useEffect(() => { load(); }, [load]);
  // Only parcels delivered by our own driver have a proof; for the others the server says so.
  const [proof, setProof] = useState<{ tracking: string; method: "code" | "photo" | "signature"; receiver_name: string; recorded_by: string; recorded_at: string; image: string | null } | null>(null);
  const showProof = async (r: Row) => { setErr(null); setProof(null); try { setProof({ tracking: r.tracking_number, ...(await apiRequest<Omit<NonNullable<typeof proof>, "tracking">>(`/admin/logistics/shipments/${r.id}/proof`, { token: token! })) }); } catch (e) { setErr(errText(e)); } };

  return (
    <div className={cn("space-y-5", scope === "supplier" && "mx-auto max-w-6xl px-4 py-6")} dir="rtl">
      <OpsHero icon={Truck} eyebrow={scope === "admin" ? "لجستیک" : "پنل تأمین‌کننده"} title="مرسوله‌ها و اسناد حمل"
        desc="برای هر مرسوله حوالهٔ رسمی خروج انبار (A4) و برگهٔ تحویل راننده از دادهٔ ثبت‌شدهٔ همان مرسوله ساخته می‌شود."
        actions={scope === "admin" ? <><OpsButton href="/admin/logistics">داشبورد لجستیک</OpsButton><OpsButton href="/admin/logistics/discrepancies">پرونده‌های مغایرت</OpsButton></> : undefined} />
      <OpsSection icon={FileText} title="فهرست مرسوله‌ها">
        {scope === "admin" && (
          <form onSubmit={(e) => { e.preventDefault(); setApplied(q.trim()); }} className="mb-4 flex flex-wrap items-end gap-2">
            <label className="grid flex-1 gap-1 text-xs font-bold text-neutral-700">شمارهٔ رهگیری یا سفارش
              <input value={q} onChange={(e) => setQ(e.target.value)} className="form-input" dir="ltr" maxLength={60} /></label>
            <label className="grid gap-1 text-xs font-bold text-neutral-700">وضعیت
              <select value={status} onChange={(e) => setStatus(e.target.value)} className="form-input">
                <option value="">همه</option>{Object.entries(SHIP_STATUS_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
            <OpsButton type="submit"><Search className="h-4 w-4" aria-hidden />جستجو</OpsButton>
          </form>)}
        {err && <Alert>{err}</Alert>}
        {proof && <div role="status" className="mb-4 rounded-xl border border-line p-4 text-sm"><b dir="ltr">{proof.tracking}</b> · تحویل به {proof.receiver_name} با {{ code: "کد خریدار", photo: "عکس", signature: "امضا" }[proof.method]} · راننده {proof.recorded_by} · {faDateTime(proof.recorded_at)}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {proof.image && <img src={proof.image} alt="سند تحویل" className="mt-3 max-h-80 rounded-xl border border-line" />}</div>}
        {!loading && !token ? <EmptyState>برای دیدن مرسوله‌ها وارد حساب شوید. <Link className="font-bold underline" href={"/login?next=" + base}>ورود به حساب</Link></EmptyState>
          : err && !rows?.length ? <EmptyState><button type="button" className="font-bold underline" onClick={() => { setRows(null); void load(); }}>تلاش دوباره</button></EmptyState>
          : rows === null ? <EmptyState>در حال بارگذاری…</EmptyState> : rows.length === 0 ? <EmptyState>مرسوله‌ای ثبت نشده است.</EmptyState> : (
          <div className={T.wrap}><table className={cn(T.table, "min-w-[720px]")}>
            <thead className={T.thead}><tr>{["رهگیری", "سفارش", "حامل", "وضعیت", "مهلت تحویل", ...(scope === "admin" ? ["مقصد", "فروشنده", "مغایرت"] : []), "اسناد"].map((h) =>
              <th key={h} scope="col" className={T.th}>{h}</th>)}</tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className={T.tr}>
                <td className={cn(T.td, "font-mono text-xs")} dir="ltr">{r.tracking_number}</td>
                <td className={T.td} dir="ltr">{r.order_number ?? "—"}</td>
                <td className={T.td}>{r.carrier_name_fa ?? r.provider_code}</td>
                <td className={T.td}><Chip tone={STATUS_TONE[r.status] ?? "navy"}>{SHIP_STATUS_FA[r.status] ?? r.status}</Chip></td>
                <td className={cn(T.td, "text-xs")}>{faDateTime(r.deliver_by_at)}</td>
                {scope === "admin" && <><td className={T.td}>{r.shipping_city ?? "—"}</td><td className={T.td}>{r.supplier_name ?? "—"}</td>
                  <td className={T.td}>{r.discrepancy_count ? <Chip tone="danger">{fa(r.discrepancy_count)}</Chip> : "—"}</td></>}
                <td className={T.td}><div className="flex flex-wrap gap-1.5 text-xs font-bold">
                  {scope === "admin" && r.status === "delivered" && <button type="button" className="underline" onClick={() => void showProof(r)}>سند تحویل</button>}
                  <Link className="rounded-lg bg-[#EAF1F9] px-2 py-1 text-mm-blue" href={`${base}/${r.id}/exit-permit`}>حوالهٔ خروج</Link>
                  <Link className="rounded-lg bg-[#EAF1F9] px-2 py-1 text-mm-blue" href={`${base}/${r.id}/driver-slip`}>برگهٔ راننده</Link>
                  {scope === "admin" && <Link className="rounded-lg bg-amber-50 px-2 py-1 text-amber-900" href={`${base}/${r.id}/discrepancy`}>مغایرت</Link>}
                </div></td>
              </tr>))}</tbody></table></div>)}
      </OpsSection>
    </div>
  );
}

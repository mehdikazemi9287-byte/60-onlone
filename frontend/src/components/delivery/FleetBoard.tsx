"use client";
// Own vehicles, their drivers, and which open parcel goes with which vehicle (Stitch 119/133).
import { useEffect, useState } from "react";
import { Package, Truck } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStaffCan } from "@/lib/admin-access";
import { SHIP_STATUS_FA } from "@/lib/commerce";
import { latinDigits } from "@/lib/shops";
import { faDate, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection } from "@/components/stitch/ops/OpsUi";

type V = { id: number; title: string; plate: string; capacity_kg: number | null; is_active: boolean; driver_name: string | null; driver_login: string | null; open_shipments: number };
type S = { id: number; tracking_number: string; status: string; deliver_by_at: string | null; order_number: string; shipping_city: string; vehicle_id: number | null };
type Data = { vehicles: V[]; shipments: S[] };
const EMPTY = { title: "", plate: "", capacity: "", driver: "", is_active: true }, input = "mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm";
export default function FleetBoard() {
  const { token } = useAuth(), can = useStaffCan("logistics"), [d, setD] = useState<Data | null>(null), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [f, setF] = useState(EMPTY), [id, setId] = useState<number | null>(null);
  useEffect(() => { if (token) apiRequest<Data>("/admin/logistics/fleet", { token, cache: "no-store" }).then(setD).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token]);
  const send = async (path: string, method: string, body: object, ok: string) => { setMsg(null); try { setD(await apiRequest<Data>("/admin/logistics/fleet" + path, { token: token!, method, body: JSON.stringify(body) })); setMsg({ ok: true, text: ok }); return true; } catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } };
  const save = async (e: React.FormEvent) => { e.preventDefault(); if (await send("/vehicles" + (id ? `/${id}` : ""), id ? "PUT" : "POST", { title: f.title, plate: f.plate, capacity_kg: Number(latinDigits(f.capacity)) || null, driver_login: f.driver, is_active: f.is_active }, "خودرو ذخیره شد.")) { setF(EMPTY); setId(null); } };
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={Truck} eyebrow="ارسال" title="ناوگان و رانندگان" desc="خودرو را ثبت کنید، مرسوله را به آن بدهید؛ راننده از صفحهٔ «تحویل‌های من» کار را می‌بیند و سند تحویل می‌گیرد." actions={<OpsButton href="/admin/logistics/shipments">همهٔ مرسوله‌ها</OpsButton>} />
    {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}
    <OpsSection icon={Package} title="مرسوله‌های باز">{!d ? <EmptyState>در حال دریافت…</EmptyState> : !d.shipments.length ? <EmptyState>مرسولهٔ بازی نیست.</EmptyState> : <ul className="divide-y divide-line">{d.shipments.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><span><b dir="ltr">{s.tracking_number}</b> · {s.shipping_city} · سفارش <span dir="ltr">{s.order_number}</span> <Chip>{SHIP_STATUS_FA[s.status] ?? s.status}</Chip>{s.deliver_by_at && <span className="text-xs text-neutral-500"> تا {faDate(s.deliver_by_at)}</span>}</span>
      <select aria-label={`خودروی مرسولهٔ ${s.tracking_number}`} disabled={!can} value={s.vehicle_id ?? ""} onChange={(e) => void send(`/shipments/${s.id}`, "PUT", { vehicle_id: e.target.value ? Number(e.target.value) : null }, "تخصیص ذخیره شد.")} className="h-11 rounded-xl border border-line bg-white px-3 text-sm"><option value="">بدون خودرو (شرکت حمل)</option>{d.vehicles.filter((v) => v.is_active || v.id === s.vehicle_id).map((v) => <option key={v.id} value={v.id}>{v.title}{v.driver_name ? ` · ${v.driver_name}` : ""}</option>)}</select></li>)}</ul>}</OpsSection>
    <OpsSection icon={Truck} title="خودروها">{d && <ul className="divide-y divide-line">{d.vehicles.map((v) => <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><span><b>{v.title}</b> · {v.plate} · {v.driver_name ?? "بدون راننده"}{v.capacity_kg ? ` · ${toPersianNum(v.capacity_kg)} کیلو` : ""} {!v.is_active && <Chip tone="danger">غیرفعال</Chip>} <Chip>{toPersianNum(v.open_shipments)} مرسوله</Chip></span>{can && <OpsButton onClick={() => { setId(v.id); setF({ title: v.title, plate: v.plate, capacity: v.capacity_kg ? String(v.capacity_kg) : "", driver: v.driver_login ?? "", is_active: v.is_active }); }}>ویرایش</OpsButton>}</li>)}</ul>}
      {can && <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label className="text-xs font-bold">نام خودرو<input required minLength={2} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={input} /></label><label className="text-xs font-bold">پلاک<input required minLength={3} value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value })} className={input} /></label>
        <label className="text-xs font-bold">ظرفیت (کیلوگرم)<input inputMode="numeric" value={f.capacity} onChange={(e) => setF({ ...f, capacity: e.target.value })} className={input} /></label><label className="text-xs font-bold">موبایل یا ایمیل حساب راننده<input dir="ltr" value={f.driver} onChange={(e) => setF({ ...f, driver: e.target.value })} className={input} /></label>
        {id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} />فعال</label>}<div className="flex gap-2"><OpsButton primary type="submit">{id ? "ذخیره" : "ثبت خودرو"}</OpsButton>{id && <OpsButton onClick={() => { setId(null); setF(EMPTY); }}>انصراف</OpsButton>}</div></form>}</OpsSection>
  </div>;
}

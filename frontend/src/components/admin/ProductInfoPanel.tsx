"use client";
// Certificates and 360 frames of one sellable product (Stitch 012/116).
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { toPersianNum } from "@/lib/utils";
import { JalaliField, readImage } from "@/components/commerce/OrgMoney";
import { Alert, Chip, OpsButton } from "@/components/stitch/ops/OpsUi";

type D = { certificates: { id: number; title: string; issuer: string; number: string; is_shown: boolean }[]; spin: string[]; min_frames: number };
const input = "mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm";
export function ProductInfoPanel({ token, productId, name }: { token: string; productId: number; name: string }) {
  const base = `/admin/product-info/${productId}`, [d, setD] = useState<D | null>(null), [f, setF] = useState({ title: "", issuer: "", number: "", valid_until: "" }), [hasDate, setHasDate] = useState(false), [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { apiRequest<D>(base, { token, cache: "no-store" }).then(setD).catch(() => {}); }, [base, token]);
  const run = async (fn: () => Promise<D>, ok: string) => { setBusy(true); setMsg(null); try { setD(await fn()); setMsg({ ok: true, text: ok }); return true; } catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } finally { setBusy(false); } };
  if (!d) return null;
  const put = (path: string, method: string, body: object) => apiRequest<D>(base + path, { token, method, body: JSON.stringify(body) });
  const frames = (files: FileList | null) => { const list = [...(files ?? [])].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })).slice(0, 36); if (list.length < d.min_frames) { setMsg({ ok: false, text: `دست‌کم ${toPersianNum(d.min_frames)} عکس انتخاب کنید.` }); return; }
    void run(async () => { let last = d; for (let i = 0; i < list.length; i++) last = await put(`/frames/${i + 1}`, "PUT", { image_base64: await readImage(list[i]) }); return last; }, "عکس‌های چرخان ذخیره شد."); };
  return <section dir="rtl" className="mt-5 space-y-4 rounded-2xl border border-line bg-white p-5"><h2 className="text-base font-black">گواهی و نمای ۳۶۰ · {name}</h2>{msg && <Alert ok={msg.ok}>{msg.text}</Alert>}
    <ul className="divide-y divide-line">{d.certificates.map((c) => <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{c.title} · {c.issuer} · <span dir="ltr">{c.number}</span> <Chip tone={c.is_shown ? "mint" : "navy"}>{c.is_shown ? "روی سایت" : "پنهان"}</Chip></span><OpsButton disabled={busy} onClick={() => void run(() => put(`/certificates/${c.id}`, "PUT", { is_shown: !c.is_shown }), "ذخیره شد.")}>{c.is_shown ? "پنهان کن" : "نمایش بده"}</OpsButton></li>)}</ul>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={async (e) => { e.preventDefault(); if (await run(async () => put("/certificates", "POST", { ...f, valid_until: hasDate ? f.valid_until : null, ...(file ? { image_base64: await readImage(file) } : {}) }), "گواهی ثبت شد و در صفحهٔ کالا دیده می‌شود.")) { setF({ title: "", issuer: "", number: "", valid_until: "" }); setFile(null); setHasDate(false); } }}>
      <label className="text-xs font-bold">عنوان گواهی<input required minLength={3} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={input} /></label><label className="text-xs font-bold">صادرکننده<input required minLength={2} value={f.issuer} onChange={(e) => setF({ ...f, issuer: e.target.value })} className={input} /></label><label className="text-xs font-bold">شماره<input required minLength={2} dir="ltr" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} className={input} /></label>
      <div><label className="flex items-center gap-2 text-xs font-bold"><input type="checkbox" checked={hasDate} onChange={(e) => setHasDate(e.target.checked)} />تاریخ پایان اعتبار دارد</label>{hasDate && <JalaliField label="معتبر تا" value={f.valid_until} onChange={(valid_until) => setF((x) => ({ ...x, valid_until }))} />}</div>
      <label className="text-xs font-bold">عکس گواهی (اختیاری)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-2 block w-full" /></label><div className="self-end"><OpsButton primary type="submit" disabled={busy || (hasDate && !f.valid_until)}>ثبت گواهی</OpsButton></div></form>
    <label className="block border-t border-line pt-3 text-sm font-bold">نمای ۳۶۰: {d.spin.length ? `${toPersianNum(d.spin.length)} عکس دارد. ` : ""}از ۸ تا ۳۶ عکس دورتادور کالا را با نام شماره‌دار یک‌جا انتخاب کنید (هر عکس تا ۲ مگابایت).<input type="file" multiple disabled={busy} accept="image/jpeg,image/png,image/webp" onChange={(e) => { frames(e.target.files); e.target.value = ""; }} className="mt-2 block w-full text-xs font-normal" /></label></section>;
}

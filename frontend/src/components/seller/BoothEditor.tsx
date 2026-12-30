"use client";
// The seller's own side of Stitch 075 (booth text, licences) and 007 (Sheba, request to be paid).
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { latinDigits, previewShopFile, shops, type ShopFile, type BoothDetails, type BoothLicence, type SettlementRequest, type Shop } from "@/lib/shops";
import { faDate, formatPrice, toPersianNum } from "@/lib/utils";

const box = "rounded-2xl border border-neutral-200 bg-white p-4 md:p-5", field = "mt-1 w-full rounded-xl border border-line bg-white px-3 text-sm";
const btn = "inline-flex min-h-11 items-center rounded-xl px-4 text-sm font-bold disabled:opacity-50", primary = `${btn} bg-petrol text-white`, plain = `${btn} border border-line`;
type Msg = { ok: boolean; text: string } | null;
const Note = ({ m }: { m: Msg }) => m && <p role={m.ok ? "status" : "alert"} className={`mt-3 rounded-xl p-3 text-sm ${m.ok ? "bg-mm-mint text-success-700" : "bg-danger-50 text-danger-700"}`}>{m.text}</p>;
const LIC = { pending: "در انتظار بررسی", approved: "تأییدشده", rejected: "ردشده" };
const REQ = { open: "در صف مالی", done: "انجام شد", declined: "رد شد", withdrawn: "پس گرفته شد" };

export function PayoutBox({ token, shop, readyMinor, onShop }: { token: string; shop: Shop; readyMinor: number; onShop: (s: Shop) => void }) {
  const [sheba, setSheba] = useState(""), [bank, setBank] = useState(""), [edit, setEdit] = useState(!shop.sheba_on_file), [busy, setBusy] = useState(false), [msg, setMsg] = useState<Msg>(null);
  const [items, setItems] = useState<SettlementRequest[]>([]);
  useEffect(() => { apiRequest<{ items: SettlementRequest[] }>("/supplier/settlement-requests", { token, cache: "no-store" }).then((r) => setItems(r.items)).catch(() => {}); }, [token]);
  const run = async (fn: () => Promise<string>) => { setBusy(true); setMsg(null); try { setMsg({ ok: true, text: await fn() }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); } };
  const save = (e: React.FormEvent) => { e.preventDefault(); void run(async () => {
    const r = await shops.update(token, { sheba: latinDigits(sheba), ...(bank.trim() ? { bank_name: bank } : {}) }); onShop(r.shop); setSheba(""); setEdit(false);
    return "شبا ثبت شد. بعد از بررسی مالی، واریز به همین حساب انجام می‌شود."; }); };
  const ask = () => run(async () => { setItems((await apiRequest<{ items: SettlementRequest[] }>("/supplier/settlement-requests", { token, method: "POST", body: "{}" })).items); return "درخواست تسویه به مالی رسید."; });
  const open = items.some((i) => i.status === "open");
  return <section className={box} aria-labelledby="payout-h">
    <h2 id="payout-h" className="text-base font-black">حساب و تسویه</h2>
    <p className="mt-2 text-sm text-neutral-600">{!shop.sheba_on_file ? "برای دریافت پول، شمارهٔ شبا به نام صاحب غرفه لازم است." : shop.payout_hold ? "شبای تازه در انتظار بررسی مالی است و تا تأیید، واریز انجام نمی‌شود." : "شبا ثبت و تأیید شده است."}</p>
    {edit ? <form onSubmit={save} className="mt-3 grid gap-3 md:grid-cols-[2fr_1fr_auto] md:items-end">
      <label className="text-sm font-bold">شمارهٔ شبا<input required dir="ltr" value={sheba} onChange={(e) => setSheba(e.target.value)} placeholder="IR" maxLength={34} autoComplete="off" className={`${field} h-11`} /></label>
      <label className="text-sm font-bold">نام بانک<input value={bank} onChange={(e) => setBank(e.target.value)} maxLength={100} className={`${field} h-11`} /></label>
      <button className={primary} disabled={busy}>ثبت شبا</button></form>
      : <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={primary} disabled={busy || open || readyMinor <= 0 || shop.payout_hold} onClick={ask}>{open ? "درخواست تسویه در صف مالی است" : `درخواست تسویهٔ ${formatPrice(readyMinor)}`}</button>
        <button type="button" className={plain} onClick={() => setEdit(true)}>تغییر شبا</button></div>}
    <Note m={msg} />
    {items.length > 0 && <ul className="mt-4 divide-y divide-line text-sm">{items.map((i) => <li key={i.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{formatPrice(i.amount_minor)} · {faDate(i.created_at)}</span><span className="font-bold">{REQ[i.status]}{i.answer ? `: ${i.answer}` : ""}</span></li>)}</ul>}
  </section>;
}

/** Catalogue PDFs and gallery photos; an admin approves each one before buyers see it. */
function BoothFiles({ token }: { token: string }) {
  const [items, setItems] = useState<ShopFile[]>([]), [kind, setKind] = useState<ShopFile["kind"]>("catalog"), [busy, setBusy] = useState(false), [msg, setMsg] = useState<Msg>(null), [seen, setSeen] = useState<{ id: number; src: string } | null>(null);
  const path = "/supplier/shop/documents";
  useEffect(() => { apiRequest<{ items: ShopFile[] }>(path, { token, cache: "no-store" }).then((r) => setItems(r.items)).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token]);
  const run = async (fn: () => Promise<void>, ok?: string) => { setBusy(true); setMsg(null); try { await fn(); if (ok) setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); } };
  const add = (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); const form = e.currentTarget, body = new FormData(form); void run(async () => {
    const r = await fetch("/api/v1" + path, { method: "POST", headers: { Authorization: "Bearer " + token }, body }), j = await r.json().catch(() => null);
    if (!r.ok) throw new Error(j?.error?.message ?? "بارگذاری انجام نشد.");
    setItems(j.items); form.reset(); setKind("catalog"); }, "فایل رسید و بعد از تأیید مدیر در غرفه دیده می‌شود."); };
  return <>
    <h3 className="mt-5 text-sm font-black">کاتالوگ و گالری</h3>
    <p className="mt-1 text-xs leading-6 text-neutral-600">کاتالوگ PDF تا ۵ مگابایت، عکس کارگاه و محصول تا ۲ مگابایت. قیمت سازمانی و شمارهٔ تماس در فایل نباشد.</p>
    <ul className="mt-2 divide-y divide-line text-sm">{items.map((f) => <li key={f.id} className="py-2"><div className="flex flex-wrap items-center justify-between gap-2"><span><b>{f.title}</b> · {f.kind === "catalog" ? "کاتالوگ" : "عکس"} · {LIC[f.status!]}{f.note ? `: ${f.note}` : ""}</span>
      <span className="flex gap-3"><button type="button" className="min-h-10 text-xs font-bold text-petrol" disabled={busy} onClick={() => void run(async () => { const src = await previewShopFile(`${path}/${f.id}`, token, f); setSeen(src ? { id: f.id, src } : null); })}>دیدن</button>
        <button type="button" className="min-h-10 text-xs font-bold text-danger-700" disabled={busy} onClick={() => { if (window.confirm(`«${f.title}» از غرفه برداشته شود؟`)) void run(async () => setItems((await apiRequest<{ items: ShopFile[] }>(`${path}/${f.id}/withdraw`, { token, method: "POST", body: "{}" })).items), "فایل برداشته شد."); }}>برداشتن</button></span></div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {seen?.id === f.id && <img src={seen.src} alt={f.title} className="mt-2 max-h-72 rounded-xl" />}</li>)}</ul>
    <form className="mt-3 grid gap-3 md:grid-cols-[1fr_2fr_2fr_auto] md:items-end" onSubmit={add}>
      <label className="text-sm font-bold">نوع<select name="kind" value={kind} onChange={(e) => setKind(e.target.value as ShopFile["kind"])} className={`${field} h-11`}><option value="catalog">کاتالوگ PDF</option><option value="gallery">عکس گالری</option></select></label>
      <label className="text-sm font-bold">عنوان<input name="title" required minLength={3} maxLength={120} className={`${field} h-11`} /></label>
      <label className="text-sm font-bold">فایل<input key={kind} name="file" type="file" required accept={kind === "catalog" ? "application/pdf" : "image/png,image/jpeg,image/webp"} className={`${field} h-11 py-2`} /></label>
      <button className={plain} disabled={busy}>{busy ? "در حال ارسال…" : "ارسال"}</button></form>
    <Note m={msg} />
  </>;
}

export function BoothEditor({ token }: { token: string }) {
  type D = BoothDetails<BoothLicence>;
  const [d, setD] = useState<D | null>(null), [w, setW] = useState(""), [v, setV] = useState(""), [title, setTitle] = useState(""), [number, setNumber] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState<Msg>(null);
  const take = useCallback((x: D) => { setD(x); setW(x.wholesale_terms ?? ""); setV(x.delivery_terms ?? ""); }, []);
  useEffect(() => { apiRequest<D>("/supplier/shop/booth", { token }).then(take).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token, take]);
  const send = async (path: string, method: string, body: object, ok: string) => { setBusy(true); setMsg(null);
    try { take(await apiRequest<D>(path, { token, method, body: JSON.stringify(body) })); setMsg({ ok: true, text: ok }); return true; } catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } finally { setBusy(false); } };
  return <section className={box} aria-labelledby="booth-h">
    <h2 id="booth-h" className="text-base font-black">صفحهٔ غرفه</h2>
    <p className="mt-1 text-sm text-neutral-600">این متن‌ها را خریدار در صفحهٔ غرفه می‌بیند.{d ? ` ${toPersianNum(d.followers)} نفر غرفه را دنبال می‌کنند.` : ""}</p>
    <form className="mt-3 grid gap-3 md:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void send("/supplier/shop/booth", "PUT", { wholesale_terms: w, delivery_terms: v }, "متن غرفه ذخیره شد."); }}>
      <label className="text-sm font-bold">شرایط فروش عمده<textarea rows={4} maxLength={2000} value={w} onChange={(e) => setW(e.target.value)} className={`${field} py-2`} /></label>
      <label className="text-sm font-bold">ارسال و تحویل<textarea rows={4} maxLength={2000} value={v} onChange={(e) => setV(e.target.value)} className={`${field} py-2`} /></label>
      <div><button className={primary} disabled={busy || !d}>ذخیرهٔ متن</button></div></form>
    <h3 className="mt-5 text-sm font-black">مجوزها</h3>
    <ul className="mt-2 divide-y divide-line text-sm">{d?.licences.map((l) => <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span><b>{l.title}</b> · <span dir="ltr">{l.number}</span> · {LIC[l.status]}{l.note ? `: ${l.note}` : ""}</span>
      <button type="button" className="min-h-10 text-xs font-bold text-danger-700" disabled={busy} onClick={() => { if (window.confirm(`«${l.title}» از غرفه برداشته شود؟`)) void send(`/supplier/shop/licences/${l.id}/withdraw`, "POST", {}, "مجوز برداشته شد."); }}>برداشتن</button></li>)}</ul>
    <form className="mt-3 grid gap-3 md:grid-cols-[2fr_1fr_auto] md:items-end" onSubmit={async (e) => { e.preventDefault(); if (await send("/supplier/shop/licences", "POST", { title, number }, "مجوز ثبت شد و بعد از بررسی دیده می‌شود.")) { setTitle(""); setNumber(""); } }}>
      <label className="text-sm font-bold">نام مجوز<input required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className={`${field} h-11`} /></label>
      <label className="text-sm font-bold">شماره<input required minLength={2} maxLength={60} dir="ltr" value={number} onChange={(e) => setNumber(e.target.value)} className={`${field} h-11`} /></label>
      <button className={plain} disabled={busy}>افزودن مجوز</button></form>
    <Note m={msg} />
    <BoothFiles token={token} />
  </section>;
}

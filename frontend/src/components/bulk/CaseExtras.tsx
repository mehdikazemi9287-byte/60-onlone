"use client";
// On one bulk case: delivery addresses from a sheet (Stitch 104), proofs to approve (011) and the wished payment method (182).
import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { faDate, toPersianNum } from "@/lib/utils";
import { readImage } from "@/components/commerce/OrgMoney";

type Dest = { row_no: number; recipient: string; phone: string; province: string; city: string; address: string; postal_code: string | null; quantity: number };
type Proof = { id: number; title: string; note: string | null; image: string; status: "waiting" | "approved" | "changes"; signer_name: string | null; signer_title: string | null; answer: string | null; answered_at: string | null };
type Extras = { destinations: Dest[]; destinations_quantity: number; ordered_quantity: number; proofs: Proof[]; payment: string | null; payment_options: { code: string; label: string }[] };
const ST = { waiting: "منتظر پاسخ", approved: "تأییدشده", changes: "تغییر خواسته شد" };
const field = "mt-1 min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm", primary = "min-h-11 rounded-xl bg-petrol px-4 text-sm font-bold text-white disabled:opacity-50", ghost = "min-h-11 rounded-xl border border-line px-4 text-sm font-bold";
const TEMPLATE = "data:text/csv;charset=utf-8," + encodeURIComponent("\ufeffگیرنده,موبایل,استان,شهر,نشانی,کد پستی,تعداد\n");
const csv = (d: Dest[]) => "data:text/csv;charset=utf-8," + encodeURIComponent("\ufeffردیف,گیرنده,موبایل,استان,شهر,نشانی,کد پستی,تعداد\n" + d.map((x) => [x.row_no, x.recipient, x.phone, x.province, x.city, x.address, x.postal_code ?? "", x.quantity].map((v) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`).join(",")).join("\n"));

export function CaseExtras({ code, token, staff = false, closed }: { code: string; token: string; staff?: boolean; closed: boolean }) {
  const base = `${staff ? "/admin" : ""}/bulk-orders/${encodeURIComponent(code)}`;
  const [d, setD] = useState<Extras | null>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string; rows?: { row: number; errors: string[] }[] } | null>(null);
  const [title, setTitle] = useState(""), [note, setNote] = useState(""), [file, setFile] = useState<File | null>(null), [name, setName] = useState(""), [role, setRole] = useState(""), [sure, setSure] = useState(false);
  useEffect(() => { apiRequest<Extras>(base + "/extras", { token, cache: "no-store" }).then(setD).catch(() => {}); }, [base, token]);
  const act = useCallback(async (path: string, method: string, body: BodyInit, ok: string) => { setBusy(true); setMsg(null);
    try {
      if (body instanceof FormData) {
        // apiRequest always sends JSON; the browser must set the multipart boundary itself.
        const r = await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}/api/v1${base}${path}`, { method, body, headers: { Authorization: `Bearer ${token}` } });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { setMsg({ ok: false, text: j?.error?.message ?? "خواندن فایل ناموفق بود", rows: j?.error?.details?.invalid }); return false; }
        setD(j as Extras);
      } else setD(await apiRequest<Extras>(base + path, { token, method, body }));
      setMsg({ ok: true, text: ok }); return true; }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } finally { setBusy(false); } }, [base, token]);
  if (!d) return null;
  const upload = (f?: File) => { if (!f) return; const fd = new FormData(); fd.append("file", f); void act("/destinations", "POST", fd, "نشانی‌ها ثبت شد."); };
  const sendProof = async (e: React.FormEvent) => { e.preventDefault(); if (!file) return; let img; try { img = await readImage(file); } catch (x) { setMsg({ ok: false, text: (x as Error).message }); return; }
    if (await act("/proofs", "POST", JSON.stringify({ title, note, image_base64: img }), "برای مشتری فرستاده شد.")) { setTitle(""); setNote(""); setFile(null); } };
  const answer = (p: Proof, approve: boolean) => { const text = approve ? undefined : window.prompt("چه تغییری لازم است؟")?.trim(); if (!approve && !text) return;
    void act(`/proofs/${p.id}/answer`, "POST", JSON.stringify({ approve, answer: text, signer_name: name, signer_title: role }), approve ? "طرح تأیید شد." : "درخواست تغییر فرستاده شد."); };
  const mismatch = d.destinations.length > 0 && d.destinations_quantity !== d.ordered_quantity;
  return <>
    {msg && <div role={msg.ok ? "status" : "alert"} className={`rounded-xl p-3 text-sm ${msg.ok ? "bg-mm-mint text-success-700" : "bg-danger-50 text-danger-700"}`}>{msg.text}{msg.rows && <ul className="mt-2 list-disc ps-5 text-xs leading-6">{msg.rows.map((r) => <li key={r.row}>ردیف {toPersianNum(r.row)}: {r.errors.join("، ")}</li>)}</ul>}</div>}
    {(d.proofs.length > 0 || staff) && <section className="card p-4"><h2 className="mb-3 font-black">طرح و کاتالوگ برای تأیید</h2>
      <ul className="space-y-4">{d.proofs.map((p) => <li key={p.id} className="grid gap-3 border-b border-line pb-4 text-sm last:border-0 md:grid-cols-[240px_1fr]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <a href={p.image} download={`${p.title}.webp`}><img src={p.image} alt={p.title} className="w-full rounded-xl border border-line object-contain" /></a>
        <div><b>{p.title}</b> · {ST[p.status]}{p.note && <p className="mt-1 whitespace-pre-line leading-7">{p.note}</p>}
          {p.status !== "waiting" && <p className="mt-1 text-xs text-neutral-500">{p.signer_name ? `${p.signer_name}${p.signer_title ? `، ${p.signer_title}` : ""} · ` : ""}{p.answered_at ? faDate(p.answered_at) : ""}{p.answer ? ` · ${p.answer}` : ""}</p>}
          {!staff && !closed && p.status === "waiting" && <div className="mt-3 space-y-2"><div className="grid gap-2 sm:grid-cols-2"><label className="text-xs font-bold">نام تأییدکننده<input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} className={field} /></label><label className="text-xs font-bold">سمت<input value={role} maxLength={120} onChange={(e) => setRole(e.target.value)} className={field} /></label></div>
            <label className="flex items-start gap-2 text-xs leading-6"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1 h-4 w-4" />این نسخه را دیدم و همین تولید شود. نام، زمان و حساب من به‌عنوان تأیید ثبت می‌شود.</label>
            <div className="flex gap-2"><button type="button" className={primary} disabled={busy || !sure || name.trim().length < 3} onClick={() => answer(p, true)}>تأیید نهایی</button><button type="button" className={ghost} disabled={busy} onClick={() => answer(p, false)}>تغییر لازم است</button></div></div>}</div></li>)}</ul>
      {staff && !closed && <form onSubmit={sendProof} className="mt-3 grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold">عنوان نسخه<input required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className={field} /></label><label className="text-xs font-bold">عکس طرح (تا ۲ مگابایت)<input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-2 block w-full text-xs" /></label>
        <label className="text-xs font-bold sm:col-span-2">توضیح<input maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={field} /></label><div><button className={primary} disabled={busy || !file}>فرستادن برای تأیید</button></div></form>}</section>}
    <section className="card p-4"><h2 className="mb-1 font-black">تحویل به چند نشانی</h2>
      {!staff && !closed && <><p className="text-xs leading-6 text-neutral-500">اگر کالا باید به چند نفر یا چند شعبه برسد، فایل نشانی‌ها را بدهید. فایل تازه جای فایل قبلی را می‌گیرد.</p>
        <div className="mt-2 flex flex-wrap items-center gap-3"><a href={TEMPLATE} download="60online-addresses.csv" className="inline-flex min-h-11 items-center text-sm font-bold underline">گرفتن فایل نمونه</a><label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-petrol px-4 text-sm font-bold text-white focus-within:ring-2">انتخاب اکسل یا CSV<input type="file" accept=".xlsx,.csv" className="sr-only" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} /></label></div></>}
      {!d.destinations.length ? staff && <p className="text-sm text-neutral-500">مشتری فایل نشانی نداده است.</p> : <><p className="mt-3 text-sm">{toPersianNum(d.destinations.length)} نشانی، جمع {toPersianNum(d.destinations_quantity)} عدد. <a className="font-bold underline" href={csv(d.destinations)} download={`${code}-addresses.csv`}>دانلود فهرست</a></p>
        {mismatch && <p className="mt-1 text-sm font-bold text-[#8A6516]">جمع تعداد نشانی‌ها با تعداد سفارش ({toPersianNum(d.ordered_quantity)}) یکی نیست.</p>}
        <ul className="mt-2 max-h-72 divide-y divide-line overflow-y-auto text-xs leading-6">{d.destinations.slice(0, 100).map((x) => <li key={x.row_no} className="py-1"><b>{x.recipient}</b> · {toPersianNum(x.quantity)} عدد · {x.province}، {x.city}، {x.address}</li>)}</ul></>}</section>
    <section className="card p-4"><h2 className="mb-2 font-black">روش پرداخت پیشنهادی</h2>
      {staff || closed ? <p className="text-sm">{d.payment_options.find((o) => o.code === d.payment)?.label ?? "انتخاب نشده"}</p>
        : <><label className="text-sm">می‌خواهید چطور پرداخت کنید؟<select value={d.payment ?? ""} disabled={busy} onChange={(e) => e.target.value && void act("/payment", "PUT", JSON.stringify({ method: e.target.value }), "روش پرداخت ثبت شد.")} className={`${field} max-w-md`}><option value="">انتخاب کنید</option>{d.payment_options.map((o) => <option key={o.code} value={o.code}>{o.label}</option>)}</select></label><p className="mt-1 text-xs text-neutral-500">این پیشنهاد شماست؛ در پیش‌فاکتور نهایی قطعی می‌شود.</p></>}</section>
  </>;
}

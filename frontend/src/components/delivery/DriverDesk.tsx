"use client";
// Driver's phone page (Stitch 132/133): own open parcels, scan or type the tracking number, and close each with the buyer's
// code, a photo or a signature. The server never sends the code here.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { SHIP_STATUS_FA } from "@/lib/commerce";
import { latinDigits } from "@/lib/shops";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { readImage } from "@/components/commerce/OrgMoney";

type P = { id: number; tracking_number: string; status: string; cod_amount_minor: number; order_number: string; recipient_name: string; recipient_phone: string; shipping_province: string; shipping_city: string; shipping_line1: string; code_locked: boolean };
type Data = { is_driver: boolean; items: P[] };
const main = "min-h-12 rounded-xl bg-petrol px-4 text-sm font-bold text-white disabled:opacity-50", ghost = "min-h-12 rounded-xl border border-line bg-white px-4 text-sm font-bold", field = "mt-1 h-12 w-full rounded-xl border border-line bg-white px-3 text-base";

function Signature({ onChange }: { onChange: (data: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), down = useRef(false);
  const at = (e: React.PointerEvent) => { const c = ref.current!, b = c.getBoundingClientRect(); return [(e.clientX - b.left) * c.width / b.width, (e.clientY - b.top) * c.height / b.height] as const; };
  const clear = () => { const c = ref.current!, x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); onChange(null); };
  useEffect(() => { const c = ref.current!, x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); }, []);
  return <div><canvas ref={ref} width={600} height={260} aria-label="جای امضا" className="w-full touch-none rounded-xl border border-line bg-white"
    onPointerDown={(e) => { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); const x = ref.current!.getContext("2d")!; x.lineWidth = 4; x.lineCap = "round"; x.strokeStyle = "#0A2735"; x.beginPath(); x.moveTo(...at(e)); }}
    onPointerMove={(e) => { if (!down.current) return; const x = ref.current!.getContext("2d")!; x.lineTo(...at(e)); x.stroke(); }}
    onPointerUp={() => { down.current = false; onChange(ref.current!.toDataURL("image/png").split(",")[1]); }} /><button type="button" onClick={clear} className="mt-1 min-h-10 text-xs font-bold underline">پاک کردن امضا</button></div>;
}
type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
function Scanner({ onCode, onClose }: { onCode: (v: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLVideoElement>(null), [err, setErr] = useState(""), done = useRef(onCode); done.current = onCode;
  useEffect(() => {
    let stream: MediaStream | null = null, stop = false;
    const Ctor = (window as unknown as { BarcodeDetector?: new () => Detector }).BarcodeDetector;
    if (!Ctor || !navigator.mediaDevices) { setErr("این مرورگر اسکن ندارد؛ کد رهگیری را بنویسید."); return; }
    void (async () => { try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }); if (stop) { stream.getTracks().forEach((t) => t.stop()); return; }
      const v = ref.current!; v.srcObject = stream; await v.play(); const det = new Ctor(); while (!stop) { const hit = (await det.detect(v).catch(() => []))[0]; if (hit) { done.current(hit.rawValue); return; } await new Promise((r) => setTimeout(r, 250)); } } catch { setErr("دوربین باز نشد؛ اجازهٔ دوربین را بدهید یا کد را بنویسید."); } })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  return <div className="rounded-2xl bg-neutral-900 p-3 text-white">{err ? <p role="alert" className="text-sm">{err}</p> : <video ref={ref} muted playsInline className="w-full rounded-xl" />}<button type="button" onClick={onClose} className="mt-2 min-h-11 text-sm font-bold underline">بستن</button></div>;
}
function Close({ p, onSend }: { p: P; onSend: (body: object) => Promise<void> }) {
  const [method, setMethod] = useState<"code" | "photo" | "signature">(p.code_locked ? "photo" : "code"), [name, setName] = useState(p.recipient_name), [code, setCode] = useState(""), [img, setImg] = useState<string | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const pick = (m: typeof method) => { setMethod(m); setImg(null); setErr(""); };
  return <form className="mt-3 space-y-3 border-t border-line pt-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(""); try { await onSend({ method, receiver_name: name, code: latinDigits(code), image_base64: img }); } catch (x) { setErr((x as Error).message); } finally { setBusy(false); } }}>
    <div className="grid grid-cols-3 gap-2" role="group" aria-label="شیوهٔ تأیید تحویل">{([["code", "کد خریدار"], ["photo", "عکس"], ["signature", "امضا"]] as const).map(([m, l]) => <button key={m} type="button" aria-pressed={method === m} disabled={m === "code" && p.code_locked} onClick={() => pick(m)} className={`min-h-11 rounded-xl text-sm font-bold disabled:opacity-40 ${method === m ? "bg-mm-navy text-white" : "border border-line"}`}>{l}</button>)}</div>
    <label className="block text-sm font-bold">نام تحویل‌گیرنده<input required minLength={3} value={name} onChange={(e) => setName(e.target.value)} className={field} /></label>
    {method === "code" && <label className="block text-sm font-bold">کد ۵ رقمی که خریدار در صفحهٔ سفارش می‌بیند<input required inputMode="numeric" autoComplete="off" dir="ltr" maxLength={5} value={code} onChange={(e) => setCode(e.target.value)} className={field} /></label>}
    {method === "photo" && <label className="block text-sm font-bold">عکس بسته در محل تحویل<input required type="file" accept="image/*" capture="environment" className="mt-2 block w-full text-sm" onChange={(e) => { const f = e.target.files?.[0]; setErr(""); if (f) void shrink(f).then(setImg).catch((x: Error) => setErr(x.message)); }} /></label>}
    {method === "signature" && <Signature onChange={setImg} />}
    {err && <p role="alert" className="rounded-xl bg-danger-50 p-3 text-sm text-danger-700">{err}</p>}
    <button className={`${main} w-full`} disabled={busy || (method === "code" ? latinDigits(code).length !== 5 : !img)}>تحویل شد</button></form>;
}
/** Phone cameras give 5–10 MB files: scale down before sending. */
async function shrink(f: File): Promise<string> {
  try { const b = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement("canvas"); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext("2d")!.drawImage(b, 0, 0, c.width, c.height); return c.toDataURL("image/jpeg", 0.8).split(",")[1]; } catch { return readImage(f); }
}
export default function DriverDesk() {
  const { token, loading } = useAuth(), [d, setD] = useState<Data | null>(null), [open, setOpen] = useState<number | null>(null), [q, setQ] = useState(""), [scan, setScan] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => { if (token) apiRequest<Data>("/me/deliveries", { token, cache: "no-store" }).then(setD).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token]);
  useEffect(load, [load]);
  const find = (v: string) => { const t = latinDigits(v).trim().toUpperCase(), hit = d?.items.find((p) => p.tracking_number.toUpperCase() === t); setScan(false); if (hit) { setOpen(hit.id); setMsg(null); setTimeout(() => document.getElementById(`p${hit.id}`)?.scrollIntoView({ block: "center" }), 50); } else setMsg({ ok: false, text: "این مرسوله در فهرست شما نیست." }); };
  const status = async (p: P, s: string) => { try { setD(await apiRequest<Data>(`/me/deliveries/${p.id}/status`, { token: token!, method: "POST", body: JSON.stringify({ status: s }) })); setMsg({ ok: true, text: "ثبت شد." }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } };
  return <main dir="rtl" className="mx-auto w-full max-w-lg space-y-4 px-4 py-5"><h1 className="text-xl font-black">تحویل‌های من</h1>
    {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-xl p-3 text-sm ${msg.ok ? "bg-mm-mint text-success-700" : "bg-danger-50 text-danger-700"}`}>{msg.text}</p>}
    {!loading && !token ? <p className="text-sm">برای دیدن مرسوله‌ها <Link href="/auth/login?next=/driver" className="font-bold underline">وارد شوید</Link>.</p> : !d ? <p className="text-sm text-neutral-500">در حال دریافت…</p>
      : !d.is_driver ? <p className="text-sm">این حساب به هیچ خودرویی وصل نیست. از واحد ارسال بخواهید شما را رانندهٔ خودرو کند.</p> : <>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); find(q); }}><input aria-label="کد رهگیری" placeholder="کد رهگیری" dir="ltr" value={q} onChange={(e) => setQ(e.target.value)} className="h-12 min-w-0 flex-1 rounded-xl border border-line px-3" /><button className={ghost}>پیدا کن</button><button type="button" className={main} onClick={() => setScan(true)}>اسکن</button></form>
        {scan && <Scanner onCode={find} onClose={() => setScan(false)} />}
        {!d.items.length ? <p className="card p-5 text-sm">مرسولهٔ بازی ندارید.</p> : <p className="text-sm text-neutral-500">{toPersianNum(d.items.length)} مرسوله</p>}
        {d.items.map((p) => <article id={`p${p.id}`} key={p.id} className="card p-4 text-sm"><div className="flex justify-between gap-2"><b dir="ltr">{p.tracking_number}</b><span>{SHIP_STATUS_FA[p.status] ?? p.status}</span></div>
          <p className="mt-2 font-bold">{p.recipient_name}</p><p className="leading-7">{p.shipping_province}، {p.shipping_city}، {p.shipping_line1}</p>{p.cod_amount_minor > 0 && <p className="mt-1 font-bold text-danger-700">دریافت در محل: {formatPrice(p.cod_amount_minor)}</p>}
          <div className="mt-3 flex flex-wrap gap-2"><a href={`tel:${p.recipient_phone}`} className={`${ghost} inline-flex items-center`}>تماس</a><a className={`${ghost} inline-flex items-center`} href={`geo:0,0?q=${encodeURIComponent(`${p.shipping_province} ${p.shipping_city} ${p.shipping_line1}`)}`}>نقشه</a>
            {p.status !== "out_for_delivery" && <button type="button" className={ghost} onClick={() => void status(p, "out_for_delivery")}>راه افتادم</button>}{p.status === "out_for_delivery" && <button type="button" className={ghost} onClick={() => void status(p, "failed")}>تحویل نشد</button>}<button type="button" className={main} aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>تحویل</button></div>
          {open === p.id && <Close p={p} onSend={async (body) => { try { setD(await apiRequest<Data>(`/me/deliveries/${p.id}/deliver`, { token: token!, method: "POST", body: JSON.stringify(body) })); setOpen(null); setMsg({ ok: true, text: "تحویل ثبت شد." }); } catch (e) { load(); throw e; } }} />}</article>)}</>}
  </main>;
}

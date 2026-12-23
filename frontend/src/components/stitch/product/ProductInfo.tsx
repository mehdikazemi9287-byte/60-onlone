"use client";
// Product page extras (Stitch 012/078/116): 360 view, checked certificates and customer questions. The first content is server-rendered.
import { useRef, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { faDate, toPersianNum } from "@/lib/utils";

export type ProductInfoData = { questions: { id: number; body: string; answer: string; answered_at: string }[]; certificates: { id: number; title: string; issuer: string; number: string; valid_until: string | null; image: string | null }[]; spin: string[] };
const card = "mt-8 rounded-[14px] border border-[#E4E2DD] bg-white p-4 md:p-6", h2 = "text-lg font-black text-mm-text md:text-[22px]";

function Spin({ frames, title }: { frames: string[]; title: string }) {
  const [i, setI] = useState(0), [on, setOn] = useState(false), x = useRef<number | null>(null), step = (n: number) => setI((v) => (v + n + frames.length) % frames.length);
  return <section aria-label="نمای ۳۶۰ درجه" className={card}><h2 className={h2}>نمای ۳۶۰ درجه</h2>
    {!on ? <button type="button" onClick={() => setOn(true)} className="mt-3 min-h-11 rounded-xl border border-line px-4 text-sm font-bold">چرخاندن کالا</button> : <>
      <div className="mx-auto mt-3 aspect-square w-full max-w-md cursor-ew-resize touch-pan-y select-none overflow-hidden rounded-xl bg-[#F6F4EF]" onPointerDown={(e) => { x.current = e.clientX; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={() => { x.current = null; }} onPointerMove={(e) => { if (x.current !== null && Math.abs(e.clientX - x.current) > 14) { step(e.clientX > x.current ? 1 : -1); x.current = e.clientX; } }}>
        {/* All frames stay mounted so dragging does not wait for the network. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {frames.map((f, n) => <img key={f + n} src={f} alt={n === i ? `${title}، زاویهٔ ${toPersianNum(n + 1)}` : ""} draggable={false} className={`h-full w-full object-contain ${n === i ? "" : "hidden"}`} />)}</div>
      <div className="mt-3 flex items-center justify-center gap-3"><button type="button" onClick={() => step(-1)} className="min-h-11 rounded-xl border border-line px-4 text-sm font-bold">چرخش به راست</button><button type="button" onClick={() => step(1)} className="min-h-11 rounded-xl border border-line px-4 text-sm font-bold">چرخش به چپ</button></div></>}</section>;
}
export function ProductInfo({ slug, title, data }: { slug: string; title: string; data: ProductInfoData }) {
  const { token } = useAuth(), [body, setBody] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ask = async (e: React.FormEvent) => { e.preventDefault(); setBusy(true); setMsg(null); try { await apiRequest(`/products/${encodeURIComponent(slug)}/questions`, { token: token!, method: "POST", body: JSON.stringify({ body }) }); setBody(""); setMsg({ ok: true, text: "پرسش شما رسید. پاسخ در اعلان‌هایتان می‌آید." }); } catch (x) { setMsg({ ok: false, text: (x as Error).message }); } finally { setBusy(false); } };
  return <>
    {data.spin.length > 0 && <Spin frames={data.spin} title={title} />}
    {data.certificates.length > 0 && <section className={card}><h2 className={h2}>گواهی و مجوز</h2><ul className="mt-3 grid gap-3 sm:grid-cols-2">{data.certificates.map((c) => <li key={c.id} className="flex gap-3 rounded-xl border border-line p-3 text-sm">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {c.image && <a href={c.image} target="_blank" rel="noopener noreferrer"><img src={c.image} alt={`تصویر ${c.title}`} loading="lazy" className="h-20 w-16 rounded-lg object-cover" /></a>}<div><b>{c.title}</b><p className="mt-1 text-neutral-600">{c.issuer}</p><p className="text-neutral-600">شماره: <span dir="ltr">{c.number}</span></p>{c.valid_until && <p className="text-xs text-neutral-500">معتبر تا {faDate(c.valid_until)}</p>}</div></li>)}</ul></section>}
    <section id="questions" className={card}><h2 className={h2}>پرسش و پاسخ</h2>
      {data.questions.length > 0 && <ul className="mt-3 divide-y divide-line">{data.questions.map((q) => <li key={q.id} className="py-3 text-sm leading-7"><p className="font-bold">{q.body}</p><p className="mt-1 whitespace-pre-line text-neutral-700">شصت‌آنلاین: {q.answer}</p></li>)}</ul>}
      {token ? <form onSubmit={ask} className="mt-3"><label className="text-sm font-bold">پرسش شما دربارهٔ این کالا<textarea required minLength={10} maxLength={500} rows={2} value={body} onChange={(e) => setBody(e.target.value)} className="mt-1 w-full rounded-xl border border-line p-3 text-sm font-normal" /></label><button disabled={busy || body.trim().length < 10} className="mt-2 min-h-11 rounded-xl bg-petrol px-5 text-sm font-bold text-white disabled:opacity-50">ارسال پرسش</button></form>
        : <p className="mt-3 text-sm"><Link href={`/auth/login?next=${encodeURIComponent(`/products/${slug}`)}`} className="font-bold underline">وارد شوید</Link> تا دربارهٔ این کالا بپرسید.</p>}
      {msg && <p role={msg.ok ? "status" : "alert"} className={`mt-2 text-sm font-bold ${msg.ok ? "text-success-700" : "text-danger-700"}`}>{msg.text}</p>}</section>
  </>;
}

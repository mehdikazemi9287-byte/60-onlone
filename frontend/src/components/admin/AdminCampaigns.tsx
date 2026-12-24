"use client";
// Timed home-page campaigns (Stitch 052/140). A campaign goes on the first slide of the home page between its two times and
// leaves by itself. Saving never publishes: «انتشار» is a separate button, and editing takes it down again.
import { useEffect, useState } from "react";
import { CalendarClock, Megaphone } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useStaffCan } from "@/lib/admin-access";
import { JalaliField } from "@/components/commerce/OrgMoney";
import { formatJalaliDateTime } from "@/lib/procurement/jalali";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection } from "@/components/stitch/ops/OpsUi";
import { MediaImagePicker } from "./MediaImagePicker";

type C = { id: number; title: string; body: string; button_label: string; link: string; image_url: string; starts_at: string; ends_at: string; is_live: boolean; state: "off" | "scheduled" | "live" | "ended" };
const STATE: Record<C["state"], [string, "navy" | "honey" | "mint" | "danger"]> = { off: ["پیش‌نویس", "navy"], scheduled: ["زمان‌بندی‌شده", "honey"], live: ["روی سایت", "mint"], ended: ["تمام‌شده", "danger"] };
const EMPTY = { title: "", body: "", button_label: "مشاهده", link: "/category/", image_url: "", d1: "", t1: "00:00", d2: "", t2: "23:59" };
const local = (iso: string) => { const d = new Date(new Date(iso).getTime() + 210 * 60000).toISOString(); return [d.slice(0, 10), d.slice(11, 16)]; };
const input = "mt-1 h-11 w-full rounded-xl border border-line bg-white px-3 text-sm";

export default function AdminCampaigns() {
  const { token } = useAuth(), can = useStaffCan("content", "marketing");
  const [items, setItems] = useState<C[] | null>(null), [f, setF] = useState(EMPTY), [id, setId] = useState<number | null>(null), [key, setKey] = useState(0), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { if (token) apiRequest<{ items: C[] }>("/admin/site-campaigns", { token, cache: "no-store" }).then((r) => setItems(r.items)).catch((e: Error) => setMsg({ ok: false, text: e.message })); }, [token]);
  const send = async (path: string, method: string, body: object, ok: string) => { setBusy(true); setMsg(null); try { setItems((await apiRequest<{ items: C[] }>("/admin/site-campaigns" + path, { token: token!, method, body: JSON.stringify(body) })).items); setMsg({ ok: true, text: ok }); return true; } catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } finally { setBusy(false); } };
  const reset = () => { setF(EMPTY); setId(null); setKey((k) => k + 1); };
  const save = async (e: React.FormEvent) => { e.preventDefault(); const { d1, t1, d2, t2, ...rest } = f;
    if (await send(id ? `/${id}` : "", id ? "PUT" : "POST", { ...rest, starts_at: `${d1}T${t1}:00+03:30`, ends_at: `${d2}T${t2}:59+03:30` }, "ذخیره شد. برای نمایش روی سایت «انتشار» را بزنید.")) reset(); };
  const edit = (c: C) => { const [d1, t1] = local(c.starts_at), [d2, t2] = local(c.ends_at); setF({ title: c.title, body: c.body, button_label: c.button_label, link: c.link, image_url: c.image_url, d1, t1, d2, t2 }); setId(c.id); setKey((k) => k + 1); document.getElementById("form")?.scrollIntoView(); };
  return <div className="flex flex-col gap-5" dir="rtl">
    <OpsHero icon={Megaphone} eyebrow="محتوا و بازاریابی" title="بنر و کمپین زمان‌دار" desc="کمپین در زمان خودش اولین اسلاید صفحهٔ اصلی می‌شود و سر ساعت پایان خودش برداشته می‌شود." />
    {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}
    <OpsSection icon={CalendarClock} title="کمپین‌ها">{!items ? <EmptyState>در حال دریافت…</EmptyState> : !items.length ? <EmptyState>هنوز کمپینی ساخته نشده است.</EmptyState> : <ul className="divide-y divide-line">{items.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={c.image_url} alt="" className="h-14 w-24 rounded-lg object-cover" />
      <div className="min-w-0 flex-1"><b>{c.title}</b> <Chip tone={STATE[c.state][1]}>{STATE[c.state][0]}</Chip><p className="mt-1 text-xs text-neutral-500">{formatJalaliDateTime(c.starts_at)} تا {formatJalaliDateTime(c.ends_at)} · <span dir="ltr">{c.link}</span></p></div>
      {can && <div className="flex gap-2"><OpsButton onClick={() => edit(c)}>ویرایش</OpsButton>{c.is_live ? <OpsButton disabled={busy} onClick={() => void send(`/${c.id}/live`, "PUT", { live: false }, "از سایت برداشته شد.")}>توقف</OpsButton> : c.state !== "ended" && <OpsButton primary disabled={busy} onClick={() => window.confirm(`«${c.title}» روی صفحهٔ اصلی منتشر شود؟`) && void send(`/${c.id}/live`, "PUT", { live: true }, "منتشر شد. تا یک دقیقه بعد روی سایت دیده می‌شود.")}>انتشار</OpsButton>}</div>}</li>)}</ul>}</OpsSection>
    {can && <OpsSection id="form" icon={Megaphone} title={id ? "ویرایش کمپین" : "کمپین تازه"}><form key={key} onSubmit={save} className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-bold">عنوان<input required minLength={3} maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={input} /></label>
      <label className="text-sm font-bold">متن کوتاه<input maxLength={200} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} className={input} /></label>
      <label className="text-sm font-bold">متن دکمه<input required minLength={2} maxLength={30} value={f.button_label} onChange={(e) => setF({ ...f, button_label: e.target.value })} className={input} /></label>
      <label className="text-sm font-bold">صفحهٔ مقصد در همین سایت<input required dir="ltr" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} className={input} /></label>
      <div className="grid grid-cols-[1fr_110px] gap-2"><JalaliField label="شروع" value={f.d1} onChange={(d1) => setF((x) => ({ ...x, d1 }))} /><label className="text-sm font-bold">ساعت<input required type="time" value={f.t1} onChange={(e) => setF({ ...f, t1: e.target.value })} className={input} /></label></div>
      <div className="grid grid-cols-[1fr_110px] gap-2"><JalaliField label="پایان" value={f.d2} onChange={(d2) => setF((x) => ({ ...x, d2 }))} /><label className="text-sm font-bold">ساعت<input required type="time" value={f.t2} onChange={(e) => setF({ ...f, t2: e.target.value })} className={input} /></label></div>
      <div className="sm:col-span-2"><MediaImagePicker value={f.image_url} onChange={(image_url) => setF((x) => ({ ...x, image_url }))} label="عکس بنر (افقی)" /></div>
      <div className="flex gap-2"><OpsButton primary type="submit" disabled={busy || !f.d1 || !f.d2 || !f.image_url}>ذخیرهٔ پیش‌نویس</OpsButton>{id && <OpsButton onClick={reset}>انصراف</OpsButton>}</div></form></OpsSection>}
  </div>;
}

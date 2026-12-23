"use client";
// Server error log, alert rules and connected services (Stitch 032/058). Refreshes itself every 30 seconds while the tab is open.
import { useCallback, useEffect, useState } from "react";
import { BellRing, ServerCrash, ToggleRight } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useStaffCan } from "@/lib/admin-access";
import { latinDigits } from "@/lib/shops";
import { formatJalaliDateTime } from "@/lib/procurement/jalali";
import { toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsSection } from "@/components/stitch/ops/OpsUi";

type Err = { id: number; method: string; route: string; kind: string; place: string; hits: number; last_at: string };
type Rule = { metric: string; label: string; threshold: number; window_minutes: number; is_on: boolean; last_alert_at: string | null; now: number };
type Service = { code: string; label: string; ok: boolean; detail: string };
type Data = { errors: Err[]; rules: Rule[]; services: Service[] };
const num = (v: string) => Number(latinDigits(v)) || 0;

function RuleRow({ r, can, onSave }: { r: Rule; can: boolean; onSave: (r: Rule) => void }) {
  const [t, setT] = useState(String(r.threshold)), [w, setW] = useState(String(r.window_minutes)), [on, setOn] = useState(r.is_on);
  const box = "h-10 w-20 rounded-xl border border-line px-2 text-center text-sm";
  return <li className="flex flex-wrap items-center gap-2 py-3 text-sm"><b className="min-w-32">{r.label}</b><Chip tone={r.is_on && r.now >= r.threshold ? "danger" : "mint"}>الان {toPersianNum(r.now)}</Chip>
    <label>بیشتر از <input disabled={!can} inputMode="numeric" value={t} onChange={(e) => setT(e.target.value)} className={box} aria-label={`آستانهٔ ${r.label}`} /></label><label>در <input disabled={!can} inputMode="numeric" value={w} onChange={(e) => setW(e.target.value)} className={box} aria-label={`بازهٔ ${r.label}`} /> دقیقه</label>
    <label className="flex items-center gap-1"><input type="checkbox" disabled={!can} checked={on} onChange={(e) => setOn(e.target.checked)} />فعال</label>{can && <OpsButton onClick={() => onSave({ ...r, threshold: num(t), window_minutes: num(w), is_on: on })}>ذخیره</OpsButton>}
    {r.last_alert_at && <span className="text-xs text-neutral-500">آخرین هشدار {formatJalaliDateTime(r.last_alert_at)}</span>}</li>;
}
export function SystemWatch({ token, only }: { token: string; only?: "services" }) {
  const can = useStaffCan("technical"), [d, setD] = useState<Data | null>(null), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(() => apiRequest<Data>("/admin/technical", { token, cache: "no-store" }).then(setD).catch((e: Error) => setMsg({ ok: false, text: e.message })), [token]);
  useEffect(() => { void load(); if (only) return; const t = setInterval(() => { if (!document.hidden) void load(); }, 30000); return () => clearInterval(t); }, [load, only]);
  const send = async (path: string, method: string, body: object, ok: string) => { try { setD(await apiRequest<Data>("/admin/technical" + path, { token, method, body: JSON.stringify(body) })); setMsg({ ok: true, text: ok }); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } };
  if (!d) return msg ? <Alert>{msg.text}</Alert> : <EmptyState>در حال دریافت…</EmptyState>;
  return <>
    {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}
    <OpsSection icon={ToggleRight} title="وضعیت سرویس‌های وصل‌شده" desc="کلیدها فقط روی سرور تنظیم می‌شوند و اینجا نشان داده نمی‌شوند."><ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{d.services.map((s) => <li key={s.code} className="rounded-xl border border-line p-3 text-sm"><div className="flex justify-between gap-2"><b>{s.label}</b><Chip tone={s.ok ? "mint" : "honey"}>{s.ok ? "وصل" : "وصل نیست"}</Chip></div><p className="mt-1 text-xs text-neutral-500">{s.detail}</p></li>)}</ul></OpsSection>
    {!only && <><OpsSection icon={ServerCrash} title={`خطای سرور (${toPersianNum(d.errors.length)})`} desc="هر سی ثانیه تازه می‌شود. متن خطا فقط در لاگ سرور است چون ممکن است اطلاعات مشتری داشته باشد.">{!d.errors.length ? <EmptyState>خطای بازی نیست.</EmptyState> : <ul className="divide-y divide-line">{d.errors.map((e) => <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><div className="min-w-0"><p dir="ltr" className="break-all text-left font-mono text-xs"><b>{e.method}</b> {e.route}<br />{e.kind} · {e.place}</p><p className="text-xs text-neutral-500">{toPersianNum(e.hits)} بار، آخرین {formatJalaliDateTime(e.last_at)}</p></div>
      {can && <OpsButton onClick={() => { const note = window.prompt("چه کردید؟")?.trim(); if (note) void send(`/errors/${e.id}/resolve`, "POST", { note }, "بسته شد. اگر دوباره رخ دهد باز می‌شود."); }}>حل شد</OpsButton>}</li>)}</ul>}</OpsSection>
      <OpsSection icon={BellRing} title="قاعده‌های هشدار" desc="هشدار در زنگ اعلان مدیر کل و کارشناس فنی می‌آید؛ هر قاعده در هر بازه فقط یک بار."><ul className="divide-y divide-line">{d.rules.map((r) => <RuleRow key={r.metric} r={r} can={can} onSave={(x) => void send(`/rules/${x.metric}`, "PUT", { threshold: x.threshold, window_minutes: x.window_minutes, is_on: x.is_on }, "قاعده ذخیره شد.")} />)}</ul></OpsSection></>}
  </>;
}

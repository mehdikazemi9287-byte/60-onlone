"use client";
// Customer side of the club: wheel, missions, rewards bought with coins, and my prizes. All from /me/club; a part with nothing
// switched on by the owner is not shown.
import { useEffect, useState } from "react";
import { Dices, Gift, Target } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { cn, faDate, formatPrice, toPersianNum } from "@/lib/utils";
import { CARD, PRIMARY, SectionTitle } from "./LoyaltyParts";

type Club = { wheel: { on: boolean; left?: number; needs_orders?: number; slices?: { id: number; title: string; chance: number }[] }; balance_coins: number;
  missions: { id: number; title: string; metric: "orders" | "spend" | "reviews"; target: number; progress: number; reward: string; ends_at: string; claimed: boolean }[];
  rewards: { id: number; title: string; description: string; image_url: string | null; cost_coins: number }[]; wins: { id: number; title: string; status: "pending" | "delivered" | "cancelled"; note: string | null; created_at: string }[] };
const WIN = { pending: "در انتظار تحویل", delivered: "تحویل شد", cancelled: "لغو شد" }, COLORS = ["#F6C445", "#0F6674", "#F08A5D", "#2F6B8F", "#8CBF88", "#C9A227"];

export function ClubPlay({ token, onChange }: { token: string; onChange?: () => void }) {
  const [c, setC] = useState<Club | null>(null), [turn, setTurn] = useState(0), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => { apiRequest<Club>("/me/club", { token, cache: "no-store" }).then(setC).catch(() => {}); }, [token]);
  if (!c) return null;
  const run = async (path: string, body: object, ok: string) => { setBusy(true); setMsg(null); try { setC(await apiRequest<Club>("/me/club" + path, { token, method: "POST", body: JSON.stringify(body) })); setMsg({ ok: true, text: ok }); onChange?.(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); } };
  const slices = c.wheel.slices ?? [], step = 360 / Math.max(1, slices.length);
  const spin = async () => { setBusy(true); setMsg(null); try { const r = await apiRequest<{ won: { id: number; title: string }; club: Club }>("/me/club/spin", { token, method: "POST", body: "{}" }); const i = Math.max(0, slices.findIndex((s) => s.id === r.won.id));
    setTurn((t) => t - (t % 360) + 1800 + (360 - (i * step + step / 2))); const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches; await new Promise((ok) => setTimeout(ok, still ? 0 : 3200)); setC(r.club); setMsg({ ok: true, text: r.won.id ? `بردید: ${r.won.title}` : "این بار پوچ بود." }); onChange?.(); } catch (e) { setMsg({ ok: false, text: (e as Error).message }); } finally { setBusy(false); } };
  const amount = (m: Club["missions"][number], n: number) => (m.metric === "spend" ? formatPrice(n) : toPersianNum(n));
  return <>
    {msg && <p role={msg.ok ? "status" : "alert"} className={cn("rounded-xl p-4 text-sm font-bold", msg.ok ? "bg-mm-mint text-success-700" : "bg-danger-50 text-danger-700")}>{msg.text}</p>}
    {(c.wheel.on || c.missions.length > 0) && <div className="grid gap-5 lg:grid-cols-2">
      {c.wheel.on && <section className={cn(CARD, "p-5 text-center md:p-6")}><h2 className="flex items-center gap-2 text-lg font-black text-mm-text"><Dices className="h-5 w-5 text-petrol" aria-hidden />گردونهٔ شانس</h2>
        <div className="relative mx-auto my-5 h-52 w-52" aria-hidden><span className="absolute -top-2 left-1/2 z-10 -translate-x-1/2 border-x-[10px] border-t-[16px] border-x-transparent border-t-mm-navy" /><div className="h-full w-full rounded-full border-4 border-mm-navy transition-transform duration-[3000ms] ease-out motion-reduce:transition-none" style={{ transform: `rotate(${turn}deg)`, background: `conic-gradient(${slices.map((_, i) => `${COLORS[i % COLORS.length]} ${i * step}deg ${(i + 1) * step}deg`).join(",")})` }} /></div>
        <ul className="mb-4 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs">{slices.map((s, i) => <li key={s.id} className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} />{s.title} · شانس {toPersianNum(String(s.chance).replace(".", "٫"))}٪</li>)}</ul>
        <button type="button" onClick={() => void spin()} disabled={busy || !c.wheel.left || !!c.wheel.needs_orders} className={cn(PRIMARY, "w-full disabled:opacity-50")}>{c.wheel.needs_orders ? `بعد از ${toPersianNum(c.wheel.needs_orders)} خرید تحویل‌شده باز می‌شود` : c.wheel.left ? `بچرخان (${toPersianNum(c.wheel.left)} چرخش امروز)` : "چرخش امروز تمام شد"}</button></section>}
      {c.missions.length > 0 && <section className={cn(CARD, "p-5 md:p-6")}><h2 className="flex items-center gap-2 text-lg font-black text-mm-text"><Target className="h-5 w-5 text-petrol" aria-hidden />مأموریت‌ها</h2><ul className="divide-y divide-line">{c.missions.map((m) => <li key={m.id} className="py-3 text-sm"><div className="flex justify-between gap-2"><b>{m.title}</b><span>{amount(m, m.progress)} از {amount(m, m.target)}</span></div><div className="my-2 h-2 rounded-full bg-warm-cream"><div className="h-2 rounded-full bg-honey" style={{ width: `${Math.min(100, m.progress * 100 / m.target)}%` }} /></div>
        <div className="flex items-center justify-between gap-2 text-xs text-mm-muted"><span>جایزه: {m.reward} · تا {faDate(m.ends_at)}</span>{m.claimed ? <b className="text-success-700">گرفتید</b> : m.progress >= m.target && <button type="button" disabled={busy} onClick={() => void run(`/missions/${m.id}/claim`, {}, "جایزه ثبت شد.")} className={PRIMARY}>گرفتن جایزه</button>}</div></li>)}</ul></section>}</div>}
    {c.rewards.length > 0 && <section><SectionTitle icon={Gift} title="جایزه با کوین" sub={`موجودی شما ${toPersianNum(c.balance_coins)} کوین`} /><ul className="grid grid-cols-2 gap-4 md:grid-cols-4">{c.rewards.map((r) => <li key={r.id} className={cn(CARD, "flex flex-col gap-2 p-4 text-sm")}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {r.image_url && <img src={r.image_url} alt={r.title} loading="lazy" className="aspect-square w-full rounded-xl object-cover" />}<b>{r.title}</b>{r.description && <p className="text-xs leading-6 text-mm-muted">{r.description}</p>}<button type="button" disabled={busy || c.balance_coins < r.cost_coins} onClick={() => window.confirm(`${toPersianNum(r.cost_coins)} کوین برای «${r.title}» کم شود؟`) && void run(`/rewards/${r.id}/redeem`, { request_id: crypto.randomUUID(), cost_coins: r.cost_coins }, "جایزه برای شما ثبت شد. برای تحویل تماس می‌گیریم.")} className={cn(PRIMARY, "mt-auto disabled:opacity-50")}>{toPersianNum(r.cost_coins)} کوین</button></li>)}</ul></section>}
    {c.wins.length > 0 && <section className={cn(CARD, "p-5")}><h2 className="text-lg font-black text-mm-text">جایزه‌های من</h2><ul className="divide-y divide-line">{c.wins.map((x) => <li key={x.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{x.title} · {faDate(x.created_at)}</span><b>{WIN[x.status]}{x.note ? `: ${x.note}` : ""}</b></li>)}</ul></section>}
  </>;
}

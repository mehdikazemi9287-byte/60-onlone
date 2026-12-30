"use client";
// /admin/agency — an admin writes and publishes opportunities; support follows applications (backend agency.py re-checks both).
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { MapPin } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { AgencyMeta, Opportunity } from "@/lib/agency";
import { faDate, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection } from "@/components/stitch/ops/OpsUi";

type Opp = Opportunity & { next: string[]; applications: number };
type App = { id: number; title: string; kind: string; full_name: string; mobile: string; company_name: string | null; province: string; city: string | null; experience: string | null; message: string | null;
  status: string; status_fa: string; note: string | null; created_at: string; next: string[]; can_join_network: boolean };
type Apps = { items: App[]; total: number; page: number; page_size: number; counts: Record<string, number>; statuses: { code: string; label: string }[] };
const field = "mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-normal";
const MOVE: Record<string, string> = { published: "انتشار", closed: "بستن" };

export default function AdminAgency() {
  const { token, user } = useAuth(), admin = user?.role === "admin";
  const [opps, setOpps] = useState<Opp[] | null>(null), [meta, setMeta] = useState<AgencyMeta | null>(null), [apps, setApps] = useState<Apps | null>(null);
  const [status, setStatus] = useState(""), [page, setPage] = useState(1), [edit, setEdit] = useState<Opp | "new" | null>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [o, a] = await Promise.all([apiRequest<AgencyMeta & { items: Opp[] }>("/admin/agency/opportunities", { token, cache: "no-store" }),
        apiRequest<Apps>(`/admin/agency/applications?page=${page}${status ? "&status=" + status : ""}`, { token, cache: "no-store" })]);
      setOpps(o.items); setMeta(o); setApps(a);
    } catch (e) { setMsg({ ok: false, text: (e as Error).message }); }
  }, [token, status, page]);
  useEffect(() => { void load(); }, [load]);
  const send = async (path: string, body: object, ok: string, method = "POST") => {
    setBusy(true); setMsg(null);
    try { await apiRequest("/admin/agency" + path, { token: token!, method, body: JSON.stringify(body) }); setMsg({ ok: true, text: ok }); await load(); return true; }
    catch (e) { setMsg({ ok: false, text: (e as Error).message }); return false; } finally { setBusy(false); }
  };
  const label = (code: string) => apps?.statuses.find((x) => x.code === code)?.label ?? code;
  const decide = (a: App, to: string) => {
    const note = to === "rejected" ? window.prompt("دلیل رد؟ متقاضی آن را می‌بیند.")?.trim() : undefined;
    if (to === "rejected" ? !note : !window.confirm(`وضعیت «${a.full_name}» به «${label(to)}» تغییر کند؟`)) return;
    void send(`/applications/${a.id}/status`, { status: to, note }, "وضعیت تغییر کرد.");
  };
  const join = (a: App) => {
    const contract_reference = window.prompt("شمارهٔ قرارداد امضاشده؟")?.trim(); if (!contract_reference) return;
    const slug = window.prompt("شناسهٔ لاتین فروشگاه (مثل yazd-markazi)؟")?.trim(); if (!slug) return;
    void send(`/applications/${a.id}/network`, { contract_reference, slug }, "فروشگاه فعال شد و روی نقشهٔ شبکه آمد.");
  };
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), text = (k: string) => String(f.get(k) ?? "").trim() || null;
    const body = { kind: f.get("kind"), title: text("title"), goods: text("goods"), province: f.get("province"), cities: text("cities"), exclusive: f.get("exclusive") === "on", commission: text("commission"),
      needs: Object.fromEntries(meta!.needs.map((n) => [n.code, text("need_" + n.code)])), offers: f.getAll("offers") };
    if (await send(edit === "new" ? "/opportunities" : `/opportunities/${(edit as Opp).id}`, body, "ذخیره شد.", edit === "new" ? "POST" : "PUT")) setEdit(null);
  };
  const cur = edit && edit !== "new" ? edit : null, waiting = apps?.counts.waiting ?? 0;
  return (
    <div className="flex flex-col gap-5" dir="rtl">
      <OpsHero icon={MapPin} title="فرصت‌های نمایندگی" desc="فرصت را بنویسید و منتشر کنید؛ درخواست‌ها را تا قرارداد پیش ببرید." actions={admin && <OpsButton primary onClick={() => setEdit("new")}>فرصت تازه</OpsButton>} />
      {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}
      {edit && meta && <OpsSection title={cur ? "ویرایش فرصت" : "فرصت تازه"}>
        <form key={cur?.id ?? "new"} onSubmit={save} className="grid gap-3 text-sm font-bold md:grid-cols-2">
          <label>نوع<select name="kind" defaultValue={cur?.kind} className={field}>{meta.kinds.map((k) => <option key={k.code} value={k.code}>{k.label}</option>)}</select></label>
          <label>عنوان<input name="title" required minLength={5} maxLength={140} defaultValue={cur?.title} className={field} /></label>
          <label>استان<select name="province" defaultValue={cur?.province.slug} className={field}>{meta.provinces.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</select></label>
          <label>شهرها (خالی = همهٔ استان)<input name="cities" maxLength={300} defaultValue={cur?.cities ?? ""} className={field} /></label>
          <label>دستهٔ کالا<input name="goods" maxLength={200} defaultValue={cur?.goods ?? ""} className={field} /></label>
          <label>پورسانت (خالی = در قرارداد مشخص می‌شود)<input name="commission" maxLength={200} defaultValue={cur?.commission ?? ""} className={field} /></label>
          <fieldset className="grid gap-3 md:col-span-2 md:grid-cols-3"><legend className="mb-1">چه می‌خواهیم (خالی = لازم نیست)</legend>{meta.needs.map((n) => <label key={n.code}>{n.label}<input name={"need_" + n.code} maxLength={200} defaultValue={cur?.needs.find((x) => x.code === n.code)?.value ?? ""} className={field} /></label>)}</fieldset>
          <fieldset className="flex flex-wrap gap-4 md:col-span-2"><legend className="mb-1">چه می‌دهیم</legend>{meta.offers.map((x) => <label key={x.code} className="flex min-h-11 items-center gap-2 font-normal"><input type="checkbox" name="offers" value={x.code} defaultChecked={cur?.offers.some((y) => y.code === x.code)} />{x.label}</label>)}</fieldset>
          <label className="flex min-h-11 items-center gap-2 font-normal md:col-span-2"><input type="checkbox" name="exclusive" defaultChecked={cur?.exclusive} />انحصاری (فقط با قرارداد جدا و مدت‌دار)</label>
          <div className="flex gap-2"><OpsButton primary type="submit" disabled={busy}>ذخیره</OpsButton><OpsButton onClick={() => setEdit(null)}>انصراف</OpsButton></div>
        </form></OpsSection>}
      <OpsSection title="فرصت‌ها" desc={waiting ? `${toPersianNum(waiting)} نفر منتظر خبر فرصت در استان خود هستند.` : undefined}>
        {!opps ? <EmptyState>در حال دریافت…</EmptyState> : !opps.length ? <EmptyState>هنوز فرصتی نوشته نشده است.</EmptyState> :
          <ul className="divide-y divide-line text-sm">{opps.map((o) => <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span><b>{o.title}</b> · {o.kind_fa} · {o.province.name} · {toPersianNum(o.applications)} درخواست</span>
            <span className="flex flex-wrap items-center gap-2"><Chip tone={o.status === "published" ? "mint" : "honey"}>{o.status_fa}</Chip>{admin && <><OpsButton onClick={() => setEdit(o)}>ویرایش</OpsButton>
              {o.next.map((x) => <OpsButton key={x} primary={x === "published"} disabled={busy} onClick={() => { if (window.confirm(`«${o.title}»: ${MOVE[x]}؟`)) void send(`/opportunities/${o.id}/status`, { status: x }, "وضعیت فرصت تغییر کرد."); }}>{MOVE[x]}</OpsButton>)}</>}</span></li>)}</ul>}
      </OpsSection>
      <OpsSection title="درخواست‌ها">
        <label className="mb-3 block max-w-xs text-sm font-bold">وضعیت<select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className={field}><option value="">همه</option>{apps?.statuses.filter((x) => x.code !== "waiting").map((x) => <option key={x.code} value={x.code}>{x.label} ({toPersianNum(apps.counts[x.code] ?? 0)})</option>)}</select></label>
        {!apps?.items.length ? <EmptyState>درخواستی نیست.</EmptyState> : <ul className="divide-y divide-line text-sm">{apps.items.map((a) => <li key={a.id} className="grid gap-2 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><span><b>{a.full_name}</b>{a.company_name ? ` · ${a.company_name}` : ""} · <bdi dir="ltr">{a.mobile}</bdi> · {a.province}، {a.city} · {faDate(a.created_at)}</span><Chip>{a.status_fa}</Chip></div>
          <p className="text-neutral-600">{[a.title, a.experience && `سابقه: ${a.experience}`, a.message, a.note && `یادداشت: ${a.note}`].filter(Boolean).join(" · ")}</p>
          <div className="flex flex-wrap gap-2">{a.next.map((x) => <OpsButton key={x} disabled={busy} onClick={() => decide(a, x)}>{x === "rejected" ? "رد" : label(x)}</OpsButton>)}{a.can_join_network && admin && <OpsButton primary disabled={busy} onClick={() => join(a)}>افزودن به شبکه</OpsButton>}</div></li>)}</ul>}
        {apps && apps.total > apps.page_size && <div className="mt-3 flex gap-2"><OpsButton disabled={page <= 1} onClick={() => setPage(page - 1)}>قبلی</OpsButton><OpsButton disabled={page * apps.page_size >= apps.total} onClick={() => setPage(page + 1)}>بعدی</OpsButton></div>}
      </OpsSection>
    </div>
  );
}

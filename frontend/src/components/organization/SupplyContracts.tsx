"use client";
// قراردادهای تأمین دوره‌ای — organization view over REAL data only:
//   GET /orgs/{id}/credit-contract  (the organization's contract with limit/due terms, if any)
//   GET /me/recurring               (the caller's recurring lists; filtered to this organization)
//   POST /me/recurring {organization_id}, /me/recurring/{id}/{pause|resume|cancel}, /quote, /runs
// Lists belong to the member who created them (server rule); this page does not show other members' lists.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, CheckCircle2, Download, FileSignature, FileText, Headphones, Plus, Repeat, Stamp, Trash2, Truck } from "lucide-react";
import { PrintHead, PrintSheet, SignBoxes } from "@/components/print/PrintSheet";
import { jalaliToIso } from "@/lib/jalali";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, errText, FREQ_FA, RECUR_FA, type CreditContract, type DraftQuote, type RecurringList } from "@/lib/commerce";
import { faDate, formatPrice } from "@/lib/utils";
import { Flash, ListState, btnGhost, n } from "@/components/commerce/ui";
import { NewList, QuoteView, ReadyRun } from "@/components/commerce/Recurring";
import { useOrganization, OrgSelector } from "./Dashboard";
import { cn } from "@/lib/utils";

const CONTRACT_FA: Record<string, string> = { active: "فعال", frozen: "مسدود موقت", closed: "بسته‌شده" };
const STATUS_CLS: Record<string, string> = { active: "bg-emerald-50 text-emerald-800", paused: "bg-amber-50 text-amber-800", cancelled: "bg-canvas-sunken text-ink-muted" };

export default function SupplyContracts() {
  const { user } = useAuth();
  return <Body key={user?.id ?? "guest"} />;
}

function Body() {
  const o = useOrganization();
  const { token } = useAuth();
  const orgId = o.selected ? Number(o.selected) : null;
  const [contract, setContract] = useState<CreditContract | null | undefined>(undefined);
  const [lists, setLists] = useState<RecurringList[] | null>(null), [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0), [flash, setFlash] = useState<{ ok: boolean; text: string } | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [quote, setQuote] = useState<{ id: number; q: DraftQuote | null; err?: string } | null>(null);
  const [from, setFrom] = useState(""), [to, setTo] = useState(""), [freq, setFreq] = useState(""), [st, setSt] = useState("");
  const fromIso = from.trim() ? jalaliToIso(from) : null, toIso = to.trim() ? jalaliToIso(to) : null;
  const badFrom = !!from.trim() && !fromIso, badTo = !!to.trim() && !toIso;
  const shown = lists?.filter((l) => (!freq || l.frequency === freq) && (!st || l.status === st)
    && (!fromIso || l.next_run_on >= fromIso) && (!toIso || l.next_run_on <= toIso))
    .sort((a, b) => (a.status === b.status ? a.next_run_on.localeCompare(b.next_run_on) : a.status === "active" ? -1 : 1)) ?? null;

  // PDF draft: an A4 print view (Persian text renders correctly via the browser's «Save as PDF»).
  const [draft, setDraft] = useState<{ list: RecurringList; quote: DraftQuote | null } | null>(null);
  const printDraft = async (l: RecurringList) => {
    if (!token) return;
    let q: DraftQuote | null = null;
    try { q = (await apiRequest<{ quote: DraftQuote }>(`/me/recurring/${l.id}/quote`, { token })).quote; } catch {}
    setDraft({ list: l, quote: q });
  };
  const closeDraft = useCallback(() => setDraft(null), []);
  // Stamp & signature images: kept only in this page's memory as data: URLs (the site CSP allows data:, not blob:);
  // never uploaded or stored.
  const [stamp, setStamp] = useState<string | null>(null), [sign, setSign] = useState<string | null>(null);
  const [imgErr, setImgErr] = useState<string | null>(null);
  const pickImage = (set: (u: string | null) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = ""; setImgErr(null);
    if (!f) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(f.type)) { setImgErr("فقط تصویر PNG، JPG یا WebP"); return; }
    if (f.size > 2 * 1024 * 1024) { setImgErr("حجم تصویر باید کمتر از ۲ مگابایت باشد"); return; }
    const r = new FileReader();
    r.onload = () => set(typeof r.result === "string" ? r.result : null);
    r.onerror = () => setImgErr("خواندن تصویر ناموفق بود");
    r.readAsDataURL(f);
  };

  const exportCsv = () => {
    if (!shown?.length) return;
    // Excel-compatible CSV (UTF-8 with BOM so Persian text opens correctly in Excel).
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const rows = [["عنوان", "دوره", "وضعیت", "نوبت بعدی", "آخرین نوبت", "کالا", "تعداد"].map(esc).join(",")];
    for (const l of shown) for (const it of l.items) rows.push([l.title, FREQ_FA[l.frequency], RECUR_FA[l.status], faDate(l.next_run_on), l.last_run_on ? faDate(l.last_run_on) : "", it.title_fa, it.quantity].map(esc).join(","));
    const blob = new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = `supply-contracts-${o.org?.display_name ?? orgId}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  useEffect(() => {
    if (!token || !orgId) return;
    let off = false;
    setContract(undefined); setLists(null); setError(null);
    apiRequest<{ contract: CreditContract | null }>(`/orgs/${orgId}/credit-contract`, { token })
      .then((r) => !off && setContract(r.contract)).catch(() => !off && setContract(null));
    apiRequest<{ items: RecurringList[] }>("/me/recurring", { token })
      .then((r) => !off && setLists(r.items.filter((l) => l.organization_id === orgId)))
      .catch((e) => !off && setError(errText(e, "بارگذاری فهرست‌ها ناموفق بود")));
    return () => { off = true; };
  }, [token, orgId, retry]);

  const act = async (l: RecurringList, action: "pause" | "resume" | "cancel") => {
    if (!token) return;
    if (action === "cancel" && !window.confirm(`فهرست «${l.title}» لغو شود؟ این کار برگشت ندارد.`)) return;
    setBusyId(l.id); setFlash(null);
    try {
      const { list } = await apiRequest<{ list: RecurringList }>(`/me/recurring/${l.id}/${action}`, { token, method: "POST" });
      setLists((cur) => cur && (list.status === "cancelled" ? cur.filter((x) => x.id !== l.id) : cur.map((x) => (x.id === l.id ? list : x))));
      setFlash({ ok: true, text: action === "pause" ? "تأمین دوره‌ای متوقف شد." : action === "resume" ? "تأمین دوره‌ای دوباره فعال شد." : "فهرست لغو شد." });
    } catch (e) { setFlash({ ok: false, text: errText(e) }); } finally { setBusyId(null); }
  };
  const showQuote = async (id: number) => {
    if (!token) return;
    if (quote?.id === id) { setQuote(null); return; }
    setQuote({ id, q: null });
    try { const r = await apiRequest<{ quote: DraftQuote }>(`/me/recurring/${id}/quote`, { token }); setQuote((c) => (c?.id === id ? { id, q: r.quote } : c)); }
    catch (e) { setQuote((c) => (c?.id === id ? { id, q: null, err: errText(e) } : c)); }
  };

  const active = lists?.filter((l) => l.status === "active") ?? [];
  const nextList = [...active].sort((a, b) => a.next_run_on.localeCompare(b.next_run_on))[0];
  const next = nextList?.next_run_on;

  return (
    <div dir="rtl" className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-line bg-white p-5">
        <div><p className="flex items-center gap-1.5 text-[12px] font-bold text-mm-blue"><span className="h-1.5 w-1.5 rounded-full bg-mm-blue" />مدیریت تأمین پیوسته · میز کار سازمانی</p>
          <h1 className="text-2xl font-extrabold text-ink">قراردادهای تأمین دوره‌ای</h1>
          <p className="mt-1 max-w-2xl text-sm text-ink-muted">اقلام تکراری سازمان (آبدارخانه، اداری، بهداشتی) را یک‌بار تعریف کنید؛ در هر دوره پیش‌فاکتور با قیمت روز ساخته می‌شود و تا تأیید شما پرداختی انجام نمی‌شود.</p></div>
        <div className="flex flex-wrap gap-2">
          <a href="#supply-list" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-canvas-sunken px-4 text-sm font-bold text-ink hover:bg-line"><CalendarClock className="h-4 w-4" />زمان‌بندی محموله‌ها</a>
          <a href="#new-supply" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-mm-deep px-4 text-sm font-bold text-white hover:bg-mm-navy"><Plus className="h-4 w-4" />ثبت قرارداد تأمین جدید</a>
        </div>
      </header>
      <OrgSelector state={o} />
      <Flash msg={flash} />

      {token && orgId && <>
        <div className="grid gap-3 md:grid-cols-3" aria-label="خلاصهٔ قراردادهای تأمین">
          <section className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white p-5">
            <div><p className="text-xs text-ink-muted">قراردادهای فعال دورهٔ جاری</p>
              <p className="mt-1 text-lg font-extrabold text-mm-blue">{n(active.length)} پیمان فعال تدارکات</p>
              <p className="text-xs text-ink-muted">{n(active.length)} فعال هم‌اکنون · {n(lists?.filter((l) => l.status === "paused").length ?? 0)} متوقف موقت</p></div>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-mm-blue/10 text-mm-blue"><CheckCircle2 className="h-6 w-6" /></span>
          </section>
          <section className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white p-5">
            <div><p className="text-xs text-ink-muted">تاریخ تحویل محمولهٔ بعدی</p>
              <p className="mt-1 text-lg font-extrabold text-ink">{next ? faDate(next) : "—"}</p>
              <p className="text-xs text-ink-muted">{nextList ? nextList.title : "قرارداد فعالی نیست"}</p></div>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-mm-deep text-white"><Truck className="h-6 w-6" /></span>
          </section>
          <section className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-white p-5" aria-labelledby="ct-h">
            <div className="min-w-0"><p id="ct-h" className="text-xs text-ink-muted">قرارداد اعتباری سازمان {contract && <span className={cn("ms-1 rounded-full px-2 py-0.5 text-[10px] font-bold", contract.status === "active" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>{CONTRACT_FA[contract.status] ?? contract.status}</span>}</p>
              {contract === undefined ? <p role="status" className="mt-1 text-sm text-ink-faint">در حال بارگذاری…</p>
                : contract === null ? <p className="mt-1 text-sm text-ink-muted">ثبت نشده؛ تسویه با روش پرداخت عادی</p>
                : <><p className="mt-1 text-lg font-extrabold text-ink tabular-nums">{formatPrice(contract.headroom_minor)}</p>
                  <p className="text-xs text-ink-muted">ماندهٔ قابل استفاده · <span dir="ltr">{contract.contract_number || contract.reference}</span> · مهلت {n(contract.due_days)} روز</p></>}</div>
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-canvas-sunken text-ink"><FileSignature className="h-6 w-6" /></span>
          </section>
        </div>

        <section id="supply-list" className="scroll-mt-40 rounded-2xl border border-line bg-white p-4 md:p-5" aria-labelledby="ls-h">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <h2 id="ls-h" className="flex items-center gap-2 text-[15px] font-bold text-ink"><Repeat className="h-4 w-4" />فهرست قراردادهای جاری سازمان <span className="rounded-full bg-canvas-sunken px-2 py-0.5 text-xs font-medium text-ink-muted">{n(shown?.length ?? 0)} پیمان</span></h2>
            <span className="text-xs text-ink-muted">مرتب‌سازی بر اساس: <b className="text-ink">موعد تحویل نزدیک</b></span>
            <button type="button" onClick={exportCsv} disabled={!shown?.length} className={`${btnGhost} inline-flex items-center gap-1.5`}><Download className="h-4 w-4" />خروجی اکسل</button>
          </div>
          <div role="search" aria-label="فیلتر فهرست‌ها" className="mb-4 grid grid-cols-2 gap-2 rounded-2xl bg-canvas p-3">
            <label className="grid gap-1 text-[11px] font-semibold text-ink-muted">نوبت بعدی از تاریخ
              <input value={from} onChange={(e) => setFrom(e.target.value)} placeholder="۱۴۰۵/۰۸/۰۱" inputMode="numeric" aria-invalid={badFrom} className={`form-input text-sm ${badFrom ? "!border-red-400" : ""}`} /></label>
            <label className="grid gap-1 text-[11px] font-semibold text-ink-muted">تا تاریخ
              <input value={to} onChange={(e) => setTo(e.target.value)} placeholder="۱۴۰۵/۰۸/۳۰" inputMode="numeric" aria-invalid={badTo} className={`form-input text-sm ${badTo ? "!border-red-400" : ""}`} /></label>
            <div className="col-span-2 flex flex-wrap gap-4"><Seg label="تناوب" value={freq} onChange={setFreq} options={[["", "همه دوره‌ها"], ...Object.entries(FREQ_FA)]} />
            <Seg label="وضعیت" value={st} onChange={setSt} options={[["", "همه"], ["active", "در جریان"], ["paused", "متوقف موقت"]]} /></div>
            {(badFrom || badTo) && <p role="alert" className="col-span-full text-xs text-red-700">تاریخ را به شکل سال/ماه/روز شمسی بنویسید؛ مثل ۱۴۰۵/۰۸/۰۱</p>}
          </div>
          <ListState items={shown} error={error} empty={lists?.length ? "هیچ فهرستی با این فیلترها پیدا نشد." : "هنوز فهرست تأمین دوره‌ای برای این سازمان تعریف نکرده‌اید."} onRetry={() => setRetry((x) => x + 1)} />
          <ul className="grid gap-3">
            {shown?.map((l) => <li key={l.id} className="rounded-2xl border border-line p-4 md:p-5">
              <div className="flex flex-wrap items-start gap-3">
                <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", l.status === "active" ? "bg-mm-deep text-white" : "bg-canvas-sunken text-ink-muted")}><Repeat className="h-5 w-5" strokeWidth={1.7} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2"><p className="font-bold text-ink">{l.title}</p>
                    <span className="rounded-full bg-mm-blue/10 px-2.5 py-0.5 text-[11px] font-bold text-mm-blue">دوره: {FREQ_FA[l.frequency]}</span>
                    <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-bold", STATUS_CLS[l.status])}>{RECUR_FA[l.status]}</span></div>
                  <p className="mt-1 text-xs text-ink-muted">کد: <span dir="ltr" className="font-semibold text-ink">RC-{l.id}</span> · {n(l.items.length)} قلم</p>
                  {l.status === "active" && <p className="mt-1 text-xs font-bold text-mm-blue">نوبت تأمین بعدی: {faDate(l.next_run_on)}</p>}
                </div>
              </div>
              <p className="mt-3 border-t border-line pt-3 text-[11px] text-ink-faint">اقلام هر نوبت:</p>
              <ul className="mt-1.5 flex flex-wrap gap-1.5">{l.items.map((it) => <li key={it.product_id} className="inline-flex items-center gap-1 rounded-lg border border-line bg-canvas px-2.5 py-1 text-[11px] text-ink-soft"><CheckCircle2 className="h-3.5 w-3.5 text-mm-blue" />{it.title_fa} × {n(it.quantity)}</li>)}</ul>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={btnGhost} aria-expanded={quote?.id === l.id} onClick={() => showQuote(l.id)}>پیش‌فاکتور</button>
                <button type="button" className={`${btnGhost} inline-flex items-center gap-1.5`} onClick={() => printDraft(l)}><FileText className="h-4 w-4" />پیش‌نویس PDF</button>
                <Link className={`${btnGhost} inline-flex items-center gap-1.5`} href={`/organization/supply-contracts/${l.id}/print`}><FileSignature className="h-4 w-4" />قرارداد A4</Link>
                {l.status === "active" && <button type="button" className={btnGhost} disabled={busyId === l.id} onClick={() => act(l, "pause")}>توقف</button>}
                {l.status === "paused" && <button type="button" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-mm-blue px-4 text-sm font-bold text-white disabled:opacity-60" disabled={busyId === l.id} onClick={() => act(l, "resume")}>ازسرگیری قرارداد</button>}
                <button type="button" className={`${btnGhost} text-red-700`} disabled={busyId === l.id} onClick={() => act(l, "cancel")}>لغو</button>
              </div>
              {quote?.id === l.id && <QuoteView q={quote.q} err={quote.err} />}
              {l.status === "active" && <ReadyRun token={token} listId={l.id} />}
            </li>)}
          </ul>
        </section>
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-white p-5">
          <div className="flex items-start gap-3"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-mm-deep text-white"><Headphones className="h-5 w-5" /></span>
            <div><h2 className="text-[15px] font-bold text-ink">نیاز به تغییر حجم عمده یا افزودن پیمان اختصاصی دارید؟</h2>
              <p className="text-sm text-ink-muted">برای قراردادهای فصلی و تغییر اقلام عمده، تیکت تدارکات ثبت کنید یا قرارداد تازه تعریف کنید.</p></div></div>
          <div className="flex flex-wrap gap-2"><Link href="/support" className={`${btnGhost} inline-flex items-center gap-1.5`}>ارسال تیکت به پشتیبانی</Link>
            <a href="#new-supply" className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-mm-deep px-4 text-sm font-bold text-white"><FileText className="h-4 w-4" />درخواست قرارداد جدید</a></div>
        </section>
        <section aria-labelledby="st-h" className="rounded-2xl border border-line bg-white p-4 md:p-5">
          <div className="mb-3 flex items-center gap-2"><Stamp className="h-4 w-4 text-ink" /><h2 id="st-h" className="text-[15px] font-bold text-ink">مهر و امضای سازمان روی پیش‌نویس</h2></div>
          <div className="grid gap-3 sm:grid-cols-2">
            {([["مهر سازمان", stamp, setStamp], ["امضای نماینده", sign, setSign]] as [string, string | null, (u: string | null) => void][]).map(([label, url, set]) => (
              <div key={label} className="flex items-center gap-3 rounded-2xl border border-dashed border-line-strong p-3">
                <span className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-line" style={{ background: "#fff" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {url ? <img src={url} alt={label} className="max-h-full max-w-full object-contain" /> : <Stamp className="h-6 w-6 text-ink-faint" strokeWidth={1.4} />}
                </span>
                <div className="flex-1"><p className="text-sm font-bold text-ink">{label}</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <label className={`${btnGhost} cursor-pointer`}>{url ? "تغییر تصویر" : "انتخاب تصویر"}
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pickImage(set)} /></label>
                    {url && <button type="button" className={`${btnGhost} inline-flex items-center gap-1`} onClick={() => set(null)}><Trash2 className="h-3.5 w-3.5" />حذف</button>}
                  </div></div>
              </div>))}
          </div>
          {imgErr && <p role="alert" className="mt-2 text-xs text-red-700">{imgErr}</p>}
          <p className="mt-2 text-[11px] text-ink-muted">تصاویر فقط روی همین دستگاه و همین صفحه برای چاپ پیش‌نویس استفاده می‌شوند؛ به سرور ارسال یا ذخیره نمی‌شوند. PNG بدون زمینه بهترین نتیجه را می‌دهد. این امضای تصویری جایگزین امضای الکترونیکی معتبر قانونی نیست.</p>
        </section>

        <div id="new-supply" className="scroll-mt-40"><NewList token={token} organizationId={orgId} label="تعریف تأمین دوره‌ای جدید" placeholder="مثلاً اقلام ماهانهٔ آبدارخانه"
          onCreated={(l) => { setLists((c) => [l, ...(c ?? [])]); setFlash({ ok: true, text: "فهرست تأمین دوره‌ای سازمان ساخته شد." }); }} /></div>

      </>}
      {draft && <PrintSheet onDone={closeDraft}><ContractDraft orgName={o.org?.display_name ?? ""} contract={contract ?? null} list={draft.list} quote={draft.quote} stamp={stamp} sign={sign} /></PrintSheet>}
    </div>
  );
}

function ContractDraft({ orgName, contract, list, quote, stamp, sign }: { orgName: string; contract: CreditContract | null; list: RecurringList; quote: DraftQuote | null; stamp: string | null; sign: string | null }) {
  const lineOf = (pid: number) => quote?.lines.find((x) => x.product_id === pid);
  return (
    <>
      <PrintHead title="پیش‌نویس قرارداد تأمین دوره‌ای" number={`RC-${list.id}`} />
      <p className="cp-note">این سند پیش‌نویس است و تا امضای طرفین اعتبار قراردادی ندارد. قیمت‌ها پیش‌برآورد با قیمت روز تهیه هستند و در هر نوبت دوباره محاسبه می‌شوند.</p>
      <table className="cp-kv"><tbody>
        <tr><th>سازمان خریدار</th><td>{orgName || "—"}</td><th>عنوان فهرست</th><td>{list.title}</td></tr>
        <tr><th>دورهٔ تأمین</th><td>{FREQ_FA[list.frequency]}</td><th>نوبت بعدی</th><td>{faDate(list.next_run_on)}</td></tr>
        <tr><th>وضعیت</th><td>{RECUR_FA[list.status]}</td><th>قرارداد اعتباری</th><td>{contract ? `${contract.contract_number || contract.reference} · مهلت پرداخت ${n(contract.due_days)} روز` : "ثبت نشده"}</td></tr>
      </tbody></table>
      <table className="cp-items">
        <thead><tr><th>ردیف</th><th>کالا</th><th>تعداد در هر نوبت</th><th>مبلغ واحد (پیش‌برآورد)</th><th>مبلغ ردیف</th></tr></thead>
        <tbody>{list.items.map((it, i) => { const ln = lineOf(it.product_id); return (
          <tr key={it.product_id}><td>{n(i + 1)}</td><td>{it.title_fa}</td><td>{n(it.quantity)}</td>
            <td>{ln ? formatPrice(ln.unit_price_minor) : "—"}</td><td>{ln ? formatPrice(ln.line_after_discounts_minor) : "قابل فروش نیست"}</td></tr>); })}</tbody>
        {quote && <tfoot>
          {quote.totals.discount_total_minor > 0 && <tr><td colSpan={4}>تخفیف دوره‌ای</td><td>{formatPrice(quote.totals.discount_total_minor)}</td></tr>}
          <tr><td colSpan={4}>جمع قابل پرداخت هر نوبت (پیش‌برآورد)</td><td>{formatPrice(quote.totals.payable_minor)}</td></tr></tfoot>}
      </table>
      {/* eslint-disable @next/next/no-img-element */}
      <SignBoxes labels={["نمایندهٔ سازمان خریدار", "شصت‌آنلاین"]} images={{ 0: <>{stamp && <img className="cp-stamp" src={stamp} alt="" />}{sign && <img className="cp-signature" src={sign} alt="" />}</> }} />
    </>
  );
}

function Seg({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div className="grid gap-1 text-[11px] font-semibold text-ink-muted" role="group" aria-label={label}>{label}
      <div className="flex flex-wrap gap-1 rounded-xl bg-white p-1">
        {options.map(([k, v]) => <button key={k || "all"} type="button" aria-pressed={value === k} onClick={() => onChange(k)}
          className={cn("min-h-9 rounded-lg px-3 text-xs font-bold", value === k ? "bg-mm-deep text-white" : "text-ink-muted hover:text-ink")}>{v}</button>)}
      </div>
    </div>
  );
}

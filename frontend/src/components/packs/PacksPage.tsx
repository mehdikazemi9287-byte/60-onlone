"use client";
// «پک‌ها» page (/pack-builder), Stitch 2026-12-13: screens _17 (desktop, newest), _6 (previous desktop), _10 (mobile).
// Structure: navy intro «پک‌های خانوار و مناسبتی» → «پک‌های آماده» (real published packs) → «پک‌ساز — پک خودت را بساز».
// STATE AND LOGIC are carried over from PackStudio.tsx (kept, no longer routed here): draft/saved/pending handoff,
// ?pack= / ?group= / ?mode= params, ready-pack selection + count, customize dialog, compare, budget builder with the
// 60AI intent parser, org-only procurement box. The editor is PackBuilderStitch (same logic as PackBuilderInteractive).
// Owner instruction 2026-12-13: new look allowed; logic must stay identical. No sample data: everything is from the API.
import { scopedDraftKey, pendingDraftKey } from "@/lib/client-draft-storage";
import { useAuth } from "@/lib/auth-context";
import { useModeAccess } from "@/lib/shopping-mode";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Package, RefreshCw, Scale, Sparkles, SlidersHorizontal, WalletCards, FolderOpen } from "lucide-react";
import { type PackDraft } from "@/components/home/PackBuilderInteractive";
import { BudgetBuilder, type BudgetPreset } from "./BudgetBuilder";
import { loadPackDetails } from "./PackCard";
import { PackReadyCard } from "./PackReadyCard";
import { PackCustomizeDialog } from "./PackCustomizeDialog";
import { PackSelectPanel, PackSelectBar } from "./PackSelectPanel";
import { ProcurementServices } from "./ProcurementServices";
import { PackBuilderStitch } from "./PackBuilderStitch";
import { Steps } from "./PackStudio";
import { parsePackIntent, type PackIntent } from "./pack-intent";
import { P, pBtnNavy, pBtnOutline, pCard } from "./stitch-tokens";
import { useGoodImages } from "@/lib/imageQuality";
import { storefront, type PackDetail } from "@/lib/storefront";
import { toPersianNum } from "@/lib/utils";

type Method = "template" | "budget" | "scratch";
const text = (p: PackDetail) => `${p.title_fa} ${p.purpose_fa} ${p.occasion ?? ""} ${p.kind_fa}`;
const has = (re: RegExp) => (p: PackDetail) => re.test(text(p));
// Same filter predicates as PackStudio (matching on real pack fields only); labels use «پک».
const GROUPS: [string, string, (p: PackDetail) => boolean][] = [
  ["", "همه پک‌ها", () => true],
  ["livelihood", "معیشتی و ارزاق", (p) => p.kind === "livelihood" || (p.audience === "household" && p.kind !== "occasion")],
  ["occasion", "مناسبت‌ها و نذورات", (p) => p.kind === "occasion" || !!p.occasion || has(/نذر|محرم|افطار/)(p)],
  ["cultural", "فرهنگی و مدارس", has(/فرهنگ|کتاب|مدرس|تحصیل|نوشت.?افزار|تحریر/)],
  ["premium", "هدایای فاخر", (p) => ["premium", "executive"].includes(p.tier ?? "")],
  ["work", "سازمانی و کارکنان", (p) => ["organization", "office", "employee_gift"].includes(p.audience)],
  ["hotel", "هتل و پذیرایی", has(/هتل|پذیرایی|مهمانسرا/)],
  ["charity", "خیریه", has(/خیریه|نیازمند|مستمند|مهربانی/)],
];
const GROUP_ALIASES: Record<string, string> = { home: "livelihood", gift: "work" };

function Breadcrumb({ current }: { current: string }) {
  return <nav aria-label="مسیر صفحه" className="flex items-center gap-2 text-xs leading-5 text-[#304A59]">
    <Link href="/" className="inline-flex min-h-9 items-center hover:text-[#0A2735]">صفحه اصلی</Link>
    <ChevronLeft className="h-3.5 w-3.5" aria-hidden />
    <span className="font-medium text-[#0A2735]">{current}</span>
  </nav>;
}

export function PacksPage(){const{user}=useAuth();return <PacksPageBody key={user?.id??"guest"}/>;}
function PacksPageBody() {
  const [method, setMethod] = useState<Method>("template"), [draft, setDraft] = useState<PackDraft | null>(null);
  const [saved, setSaved] = useState<PackDraft | null>(null), [pending, setPending] = useState<PackDraft | null>(null);
  const [packs, setPacks] = useState<PackDetail[] | null>(null), [error, setError] = useState("");
  const [revision, setRevision] = useState(0), [step, setStep] = useState(1), [group, setGroup] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [selected, setSelected] = useState<PackDetail | null>(null), [count, setCount] = useState("1");
  const [customizing, setCustomizing] = useState<PackDetail | null>(null);
  const [preset, setPreset] = useState<BudgetPreset | null>(null);
  const [aiText, setAiText] = useState(""), [aiHint, setAiHint] = useState("");
  const builderRef = useRef<HTMLElement>(null);
  const orgBuyer = useModeAccess().org;
  const readDraft = (raw: string | null): PackDraft | null => { try { const d = JSON.parse(raw ?? "null"); return d && Array.isArray(d.items) && d.items.every((i: { slug?: string; quantity?: number }) => typeof i.slug === "string" && Number.isInteger(i.quantity) && Number(i.quantity) > 0) ? {items: d.items, count: Number.isInteger(d.count) && d.count > 0 && d.count <= 100000 ? d.count : 1} : null; } catch { return null; } };
  const fromPack = (p: PackDetail, n?: number): PackDraft => ({ count: n ?? Math.max(1, p.min_order_qty), items: p.items.filter(i => i.slug).map(i => ({ slug: i.slug!, title: i.title_fa, quantity: i.quantity, imageUrl: i.image_url, priceMinor: null })) });
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const g = params.get("group"), key = g ? GROUP_ALIASES[g] ?? g : ""; if (GROUPS.some(([k]) => k === key)) setGroup(key);
    let stored: PackDraft | null = null, handoff: PackDraft | null = null;
    try { stored = readDraft(localStorage.getItem(scopedDraftKey("60o_pack_builder_draft"))); handoff = readDraft(sessionStorage.getItem(scopedDraftKey("60o_pack_draft"))); sessionStorage.removeItem(scopedDraftKey("60o_pack_draft")); } catch { /* unavailable storage */ }
    try { handoff ??= readDraft(localStorage.getItem(pendingDraftKey("60o_pack_builder_draft"))); } catch { /* unavailable storage */ }
    const packSlug = params.get("pack");
    if (packSlug) {
      if (stored?.items.length) setSaved(stored);
      storefront.pack(packSlug).then(r => { const next = fromPack(r.pack); if (!next.items.length) return; if (stored?.items.length) { setDraft(stored); setPending(next); } else setDraft(next); })
        .catch(() => setError("دریافت این پک ناموفق بود؛ از فهرست پک‌های آماده انتخاب کنید."));
      return;
    }
    if (stored?.items.length) { setSaved(stored); if (handoff) setPending(handoff); }
    else if (handoff) setDraft(handoff);
    else if (params.get("mode") === "scratch") { setMethod("scratch"); setDraft({items: [], count: 1}); }
    else if (params.get("mode") === "budget") setMethod("budget");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { let active = true; loadPackDetails().then(p => { if (active) setPacks(p.filter(x => x.items.length)); }).catch(() => { if (active) setError("دریافت پک‌های آماده ناموفق بود. دوباره تلاش کنید."); }); return () => { active = false; }; }, [revision]);
  const top = () => { if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" }); };
  const open = (next: PackDraft) => { if (saved?.items.length) setPending(next); else { setDraft(next); setRevision(x => x+1); } top(); };
  const back = () => { try { setSaved(readDraft(localStorage.getItem(scopedDraftKey("60o_pack_builder_draft")))); } catch { /* unavailable */ } setDraft(null); setMethod("template"); };
  const filter = GROUPS.find(g => g[0] === group) ?? GROUPS[0];
  const counts = useMemo(() => Object.fromEntries(GROUPS.map(([k, , f]) => [k, packs?.filter(f).length ?? 0])), [packs]);
  const shown = useMemo(() => packs?.filter(filter[2]) ?? null, [packs, filter]);
  const good = useGoodImages((shown ?? []).flatMap(p => p.items.map(i => i.image_url)));
  const toggle = (slug: string) => setPicked(x => x.includes(slug) ? x.filter(s => s !== slug) : x.length >= 4 ? x : [...x, slug]);
  const select = (p: PackDetail) => { if (selected?.slug === p.slug) { setSelected(null); return; } setSelected(p); setCount(String(Math.max(1, p.min_order_qty))); };
  const continueSelected = () => { const n = Number(count); if (selected && Number.isInteger(n) && n > 0) open(fromPack(selected, n)); };
  const chooseMethod = (key: Method) => { setMethod(key); if (key === "scratch") open({items: [], count: 1}); else builderRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const onIntent = useCallback((intent: PackIntent) => {
    setMethod("budget");
    setPreset({ nonce: Date.now(), ...intent });
    setTimeout(() => builderRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, []);
  // Same validation as StudioHero: the input only prefills the budget builder; suggestions come from the real catalog.
  const submitIntent = (e: React.FormEvent) => {
    e.preventDefault();
    const intent = parsePackIntent(aiText);
    if (!intent.people && !intent.budgetToman && !intent.occasion) { setAiHint("نوع پک، تعداد و بودجه هر پک را بنویسید؛ مثلاً «پک معیشتی ۲۰۰ نفره، هر پک ۲ میلیون»."); return; }
    setAiHint(!intent.budgetToman ? "بودجه هر پک مشخص نشد؛ آن را در فرم بودجه وارد کنید." : "");
    onIntent(intent);
  };
  const used = new Set<string>();
  const pendingAlert = (onKeep: () => void) => pending && <PendingAlert pending={pending} onReplace={() => { setDraft(pending); setSaved(null); setPending(null); try { localStorage.removeItem(pendingDraftKey("60o_pack_builder_draft")); } catch { /* unavailable storage */ } setRevision(x => x+1); }} onKeep={() => { setPending(null); try { localStorage.removeItem(pendingDraftKey("60o_pack_builder_draft")); } catch { /* unavailable storage */ } onKeep(); }} />;

  if (draft) {
    const reviewing = step >= 2;
    return <div className="space-y-5" dir="rtl">
      <Breadcrumb current="پک‌ساز" />
      <header className="rounded-2xl p-5 text-white md:p-6" style={{ background: P.navy }}>
        <h1 id="pack-studio-title" tabIndex={-1} className="text-xl font-black outline-none md:text-2xl">{reviewing ? "بازبینی و تأیید پک" : "پک خودت را بساز"}</h1>
        <p className="mt-1 text-sm leading-7 text-white/85">{reviewing ? "مرحله‌ی دوم: اقلام، تعداد و مبلغ را بررسی و پک را تأیید کنید؛ پس از تأیید، اقلام به سبد خرید می‌رود." : "حذف، افزودن و تغییر تعداد اقلام؛ همه در همین پک."}</p>
      </header>
      <Steps active={step} />
      {pendingAlert(() => {})}
      <PackBuilderStitch key={revision} draft={draft} onBack={back} onStep={setStep} />
    </div>;
  }

  const side = !!selected || !!saved?.items.length;
  return <div className="flex flex-col gap-8 pb-24 lg:pb-0" dir="rtl">
    <Breadcrumb current="پک‌های خانوار و مناسبتی" />
    <section aria-labelledby="pack-studio-title" className="flex flex-col gap-6 rounded-[18px] bg-[#0A2735] p-6 text-white md:flex-row md:items-center md:justify-between md:gap-8 md:p-8">
      <div className="flex max-w-2xl flex-col gap-2">
        <span className="inline-flex w-fit rounded-full bg-[#F2C14E] px-4 py-1 text-xs font-medium leading-4 text-[#0A2735]">انتخاب سریع یا چیدمان شخصی</span>
        <h1 id="pack-studio-title" tabIndex={-1} className="text-[28px] font-extrabold leading-[38px] outline-none md:text-[36px] md:leading-[48px]">پک‌های خانوار و مناسبتی</h1>
        <p className="text-sm leading-[22px] text-white/85">پک‌های چیده‌شده را انتخاب کنید، یا در «پک‌ساز» اقلام مورد نیازتان را کنار هم بگذارید و پک اختصاصی خودتان را بسازید.</p>
      </div>
      <a href="#custom-builder" className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-[10px] bg-[#FF6D41] px-8 py-2 text-sm font-semibold leading-5 text-[#0A2735] transition-opacity duration-150 hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF6D41]/30">پک خودت را بساز</a>
    </section>
    {pendingAlert(() => { if (saved?.items.length) setDraft(saved); })}

    <div id="ready-packs" className="grid scroll-mt-40 grid-cols-1 items-start gap-6 lg:grid-cols-12">
      <section aria-labelledby="ready-packs-heading" className={`flex min-w-0 flex-col gap-4 ${side ? "lg:col-span-8" : "lg:col-span-12"}`}>
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h2 id="ready-packs-heading" className="text-2xl font-bold leading-[34px] text-[#0A2735]">پک‌های آماده</h2>
          {saved?.items.length ? <button type="button" onClick={() => setDraft(saved)} className="min-h-11 text-xs font-bold text-[#004E72] hover:underline lg:hidden">ادامه پک ذخیره‌شده ({toPersianNum(saved.items.length)} نوع کالا)</button> : null}
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0" role="group" aria-label="دسته‌بندی پک‌های آماده">
          {GROUPS.map(([k, l]) => { const on = group === k; return <button key={k || "all"} type="button" aria-pressed={on} onClick={() => setGroup(k)}
            className={`min-h-9 shrink-0 rounded-full px-4 text-xs font-medium transition-colors duration-150 ${on ? "bg-[#0A2735] text-white" : "border border-[#E4E2DD] bg-white text-[#304A59] hover:border-[#0A2735] hover:text-[#0A2735]"}`}>{l}{packs ? ` (${toPersianNum(counts[k] ?? 0)})` : ""}</button>; })}
        </div>
        {error && <div role="alert" className="flex flex-wrap items-center gap-3 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-800">{error}<button type="button" className="inline-flex min-h-11 items-center gap-1 font-bold underline" onClick={() => {setError("");setRevision(x => x+1);}}><RefreshCw className="h-4 w-4" aria-hidden /> تلاش دوباره</button></div>}
        {shown === null ? !error && <div role="status" aria-label="در حال دریافت پک‌های آماده" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map(i => <div key={i} className="h-[420px] animate-pulse rounded-[18px] border border-[#E4E2DD] bg-white" />)}</div>
          : !shown.length ? <div className={`${pCard} p-8 text-center`}><Package className="mx-auto h-8 w-8 text-[#8A97A0]" strokeWidth={1.25} aria-hidden /><p className="mt-3 text-sm text-[#0A2735]">پکی در این دسته منتشر نشده است.</p><p className="mt-1 text-xs text-[#5B6B75]">دسته‌ی دیگری را ببینید یا در پک‌ساز پک خودتان را بسازید.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2"><button type="button" className={pBtnOutline} onClick={() => chooseMethod("budget")}>بر اساس بودجه</button><button type="button" className={pBtnOutline} onClick={() => chooseMethod("scratch")}>انتخاب دستی</button></div></div>
          : <div className={`grid items-stretch gap-6 sm:grid-cols-2 ${side ? "xl:grid-cols-3" : "lg:grid-cols-3"}`}>{shown.map(p => <PackReadyCard key={p.slug} p={p} good={good} used={used} selected={selected?.slug === p.slug}
              orgBuyer={orgBuyer} onSelect={() => select(p)} onCustomize={() => setCustomizing(p)} compare={{ picked: picked.includes(p.slug), onPick: () => toggle(p.slug) }} />)}</div>}
        {picked.length >= 2 ? <Link href={`/packs/compare?slugs=${picked.join(",")}`} className={pBtnNavy}><Scale className="h-4 w-4" aria-hidden /> مقایسه {toPersianNum(picked.length)} پک</Link>
          : picked.length === 1 ? <p className="text-xs text-[#5B6B75]">برای مقایسه حداقل یک پک دیگر انتخاب کنید (حداکثر ۴).</p> : null}
      </section>
      {side && <div className="lg:col-span-4 lg:self-stretch">
        <PackSelectPanel pack={selected} count={count} setCount={setCount} onContinue={continueSelected} onClear={() => setSelected(null)}
          savedItems={saved?.items.length ?? null} onResumeSaved={() => saved && setDraft(saved)} />
      </div>}
    </div>

    <section id="custom-builder" ref={builderRef} aria-labelledby="builder-heading" className="flex scroll-mt-40 flex-col gap-6 rounded-[18px] border-2 border-[#F2C14E] bg-white p-4 sm:p-6">
      <div>
        <h2 id="builder-heading" className="text-2xl font-bold leading-[34px] text-[#0A2735]">پک‌ساز — پک خودت را بساز</h2>
        <p className="mt-1 text-xs leading-5 text-[#304A59]">اقلام دلخواه را به پک اختصاصی خود اضافه یا کم کنید؛ پیش از رفتن به سبد خرید، پک را بررسی و تأیید می‌کنید.</p>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <button type="button" onClick={() => chooseMethod("scratch")} className="flex min-h-24 items-start gap-4 rounded-[14px] border p-4 text-right transition-colors duration-150 hover:border-[#0A2735]" style={{ background: "#F2F1EC", borderColor: "#E4E2DD" }}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: P.orange }}><SlidersHorizontal className="h-5 w-5" aria-hidden /></span>
          <span><b className="block text-[15px] font-semibold leading-6 text-[#0A2735]">انتخاب دستی اقلام</b><span className="mt-1 block text-xs leading-6 text-[#5B6B75]">از کاتالوگ واقعی کالاها، قلم‌به‌قلم پک خودتان را بچینید.</span></span>
        </button>
        <button type="button" aria-pressed={method === "budget"} onClick={() => chooseMethod("budget")} className="flex min-h-24 items-start gap-4 rounded-[14px] border p-4 text-right transition-colors duration-150 hover:border-[#0A2735]" style={{ background: "#F2F1EC", borderColor: method === "budget" ? P.navy : "#E4E2DD" }}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-white" style={{ background: P.blue }}><WalletCards className="h-5 w-5" aria-hidden /></span>
          <span><b className="block text-[15px] font-semibold leading-6 text-[#0A2735]">ساخت بر اساس بودجه</b><span className="mt-1 block text-xs leading-6 text-[#5B6B75]">سقف هزینه‌ی هر پک و تعداد را بدهید؛ ترکیب پیشنهادی از کاتالوگ واقعی ساخته می‌شود.</span></span>
        </button>
      </div>
      {saved?.items.length ? <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed p-3 text-sm" style={{ borderColor: P.yellow }}>
        <FolderOpen className="h-4 w-4 text-[#004E72]" aria-hidden /><span className="text-[#0A2735]">یک پک ذخیره‌شده با {toPersianNum(saved.items.length)} نوع کالا دارید.</span>
        <button type="button" onClick={() => setDraft(saved)} className="min-h-11 font-bold text-[#004E72] hover:underline">ادامه پک ذخیره‌شده</button></div> : null}
      <form onSubmit={submitIntent} aria-label="دستیار هوشمند 60AI" className="rounded-[14px] border border-[#E4E2DD] bg-[#F2F1EC] p-4">
        <label htmlFor="pack-ai-input" className="mb-2 flex items-center gap-1.5 text-sm font-bold text-[#0A2735]"><Sparkles className="h-4 w-4 text-[#004E72]" aria-hidden /> پیشنهاد هوشمند 60AI</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input id="pack-ai-input" value={aiText} onChange={(e) => setAiText(e.target.value)} maxLength={300} placeholder="مثال: پک معیشتی ۵۰۰ نفره، هر پک تا ۱٫۵ میلیون"
            className="h-12 min-w-0 flex-1 rounded-lg border border-[#E9E4DA] bg-white px-3 text-sm placeholder:text-[#8A97A0] focus:border-[#004E72] focus:outline-none focus:ring-4 focus:ring-[#004E72]/10" />
          <button type="submit" className={pBtnNavy}><Sparkles className="h-4 w-4" aria-hidden /> پیشنهاد بده</button>
        </div>
        {aiHint ? <p role="status" className="mt-2 text-xs leading-6 text-[#92400E]">{aiHint}</p> : <p className="mt-2 text-[11px] leading-6 text-[#5B6B75]">پیشنهاد فقط از کالاهای واقعی کاتالوگ ساخته می‌شود.</p>}
      </form>
      {method === "budget" && <BudgetBuilder preset={preset} onOpen={(items, n) => open({ items, count: n })} />}
    </section>

    {orgBuyer && <ProcurementServices pack={selected} count={count} onCharity={() => { setMethod("budget"); setPreset({ nonce: Date.now(), people: null, budgetToman: null, occasion: "charity" }); builderRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }} />}
    <PackSelectBar pack={selected} count={count} onContinue={continueSelected} />
    <PackCustomizeDialog pack={customizing} onClose={() => setCustomizing(null)} onApply={(d) => { setCustomizing(null); open(d); }} />
  </div>;
}

function PendingAlert({ pending, onReplace, onKeep }: { pending: PackDraft; onReplace: () => void; onKeep: () => void }) {
  return <div role="alert" className="rounded-xl border bg-[#FFF8E6] p-4" style={{ borderColor: P.yellow }}>
    <p className="text-sm text-[#0A2735]">یک پک ذخیره‌شده دارید. ترکیب جدید ({toPersianNum(pending.items.length)} نوع کالا) جایگزین آن شود؟</p>
    <div className="mt-3 flex flex-wrap gap-3"><button type="button" className={pBtnNavy} onClick={onReplace}>جایگزینی پک</button><button type="button" className={pBtnOutline} onClick={onKeep}>حفظ پک فعلی</button></div>
  </div>;
}

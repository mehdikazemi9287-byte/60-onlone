"use client";
// Stitch 54 — shipping weight & cost estimator. Uses ONLY the public endpoint POST /api/v1/shipping/quote
// (backend/app/services/shipping_rate_service.quote_shipping): volumetric weight, carrier tariffs, zones, remote areas,
// COD and insurance are computed on the server. Options priced from the local tariff table (`source: "tariff"`) are the
// sample rates of migration 0060 until operations replace them, so every price is labelled «برآورد».
// Not in the design scope of the API: fleet/truck suggestions, unloading type, Excel address upload, multi-part schedule
// → shown as «به‌زودی».
import { useState } from "react";
import { Calculator, Clock, Package, Plus, Scale, Trash2, Truck, Upload } from "lucide-react";
import { apiRequest } from "@/lib/api";
import { errText } from "@/lib/commerce";
import { Alert, Chip, EmptyState, OpsSection, Soon } from "@/components/stitch/ops/OpsUi";
import { fa, kg, toman } from "./A4";

// Iran's 31 provinces (geography, not business data).
export const PROVINCES = ["آذربایجان شرقی", "آذربایجان غربی", "اردبیل", "اصفهان", "البرز", "ایلام", "بوشهر", "تهران", "چهارمحال و بختیاری",
  "خراسان جنوبی", "خراسان رضوی", "خراسان شمالی", "خوزستان", "زنجان", "سمنان", "سیستان و بلوچستان", "فارس", "قزوین", "قم", "کردستان",
  "کرمان", "کرمانشاه", "کهگیلویه و بویراحمد", "گلستان", "گیلان", "لرستان", "مازندران", "مرکزی", "هرمزگان", "همدان", "یزد"];

type Parcel = { length: string; width: string; height: string; weight: string; count: string; fragile: boolean };
type Option = { provider_code: string; service_level: string; service_name_fa: string; price_minor: number; eta_days_min: number;
  eta_days_max: number; billable_weight_g: number; cod: number; source?: string };
const LEVEL_FA: Record<string, string> = { same_day: "همان‌روز", express: "اکسپرس", economy: "اقتصادی" };
const num = (s: string) => { const v = s.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim(); return /^\d+(\.\d+)?$/.test(v) ? Number(v) : NaN; };
const empty: Parcel = { length: "", width: "", height: "", weight: "", count: "1", fragile: false };

function Place({ label, p, c, setP, setC }: { label: string; p: string; c: string; setP: (v: string) => void; setC: (v: string) => void }) {
  return (
    <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-1 text-xs font-black text-neutral-800">{label}</legend>
      <label className="grid gap-1 text-xs font-bold text-neutral-600">استان<select required value={p} onChange={(e) => setP(e.target.value)} className="form-input">
        <option value="">انتخاب کنید</option>{PROVINCES.map((x) => <option key={x}>{x}</option>)}</select></label>
      <label className="grid gap-1 text-xs font-bold text-neutral-600">شهر<input required value={c} onChange={(e) => setC(e.target.value)} maxLength={60} className="form-input" /></label>
    </fieldset>
  );
}

export default function ShippingCalculator() {
  const [op, setOp] = useState("تهران"), [oc, setOc] = useState("تهران"), [dp, setDp] = useState(""), [dc, setDc] = useState("");
  const [parcels, setParcels] = useState<Parcel[]>([{ ...empty }]);
  const [insurance, setInsurance] = useState(""), [strategy, setStrategy] = useState<"cheapest" | "fastest">("cheapest");
  const [res, setRes] = useState<{ selected: Option; options: Option[] } | null>(null), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const set = (i: number, patch: Partial<Parcel>) => setParcels((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const totals = parcels.reduce((a, p) => {
    const n = num(p.count), w = num(p.weight), l = num(p.length), wd = num(p.width), h = num(p.height);
    if ([n, w, l, wd, h].some((x) => !(x > 0))) return { ...a, ok: false };
    return { ok: a.ok, weight: a.weight + n * w, volume: a.volume + n * (l * wd * h) / 1_000_000, count: a.count + n };
  }, { ok: true, weight: 0, volume: 0, count: 0 });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null); setRes(null);
    if (!totals.ok) { setErr("ابعاد، وزن و تعداد هر بسته را با عدد مثبت وارد کنید."); return; }
    if (parcels.some((p) => !Number.isInteger(num(p.count)))) { setErr("تعداد بسته باید عدد صحیح باشد."); return; }
    if (totals.count > 1000) { setErr("حداکثر ۱۰۰۰ بسته در هر برآورد."); return; }
    const list = parcels.map((p) => ({ length_mm: Math.round(num(p.length) * 10), width_mm: Math.round(num(p.width) * 10),
      height_mm: Math.round(num(p.height) * 10), gross_weight_g: Math.round(num(p.weight) * 1000), is_fragile: p.fragile, quantity: num(p.count) }));
    const ins = insurance.trim() ? num(insurance) : 0;
    if (Number.isNaN(ins) || ins < 0) { setErr("ارزش کالا برای بیمه نامعتبر است."); return; }
    setBusy(true);
    try {
      setRes(await apiRequest<{ selected: Option; options: Option[] }>("/shipping/quote", { method: "POST", body: JSON.stringify({
        origin: { province: op, city: oc.trim() }, destination: { province: dp, city: dc.trim() }, parcels: list,
        insurance_value_minor: Math.round(ins * 10), strategy }) }));
    } catch (e2) { setErr(errText(e2, "برآورد هزینه ممکن نشد.")); } finally { setBusy(false); }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <form onSubmit={submit} className="space-y-5">
        <OpsSection icon={Truck} title="مبدأ و مقصد">
          <div className="space-y-4">
            <Place label="مبدأ (انبار یا محل بارگیری)" p={op} c={oc} setP={setOp} setC={setOc} />
            <Place label="مقصد تحویل" p={dp} c={dc} setP={setDp} setC={setDc} />
          </div>
        </OpsSection>
        <OpsSection icon={Package} title="بسته‌ها" desc="ابعاد به سانتی‌متر و وزن ناخالص به کیلوگرم، برای هر نوع بسته">
          <ul className="space-y-3">{parcels.map((p, i) => (
            <li key={i} className="rounded-xl border border-line p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-black text-neutral-700">بستهٔ {fa(i + 1)}
                {parcels.length > 1 && <button type="button" onClick={() => setParcels((ps) => ps.filter((_, j) => j !== i))} aria-label={`حذف بستهٔ ${i + 1}`} className="text-danger-700"><Trash2 className="h-4 w-4" aria-hidden /></button>}</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                {([["length", "طول"], ["width", "عرض"], ["height", "ارتفاع"], ["weight", "وزن (کیلو)"], ["count", "تعداد"]] as [keyof Parcel, string][]).map(([k, l]) =>
                  <label key={k} className="grid gap-1 text-[11px] font-bold text-neutral-600">{l}<input inputMode="decimal" required value={p[k] as string} onChange={(e) => set(i, { [k]: e.target.value })} className="form-input" dir="ltr" /></label>)}
              </div>
              <label className="mt-2 flex items-center gap-2 text-xs"><input type="checkbox" checked={p.fragile} onChange={(e) => set(i, { fragile: e.target.checked })} />شکستنی</label>
            </li>))}</ul>
          <button type="button" onClick={() => setParcels((ps) => [...ps, { ...empty }])} disabled={parcels.length >= 10} className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-mm-blue disabled:opacity-40"><Plus className="h-4 w-4" aria-hidden />افزودن نوع بستهٔ دیگر</button>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            <label className="grid gap-1 text-xs font-bold text-neutral-700">ارزش کالا برای بیمه (تومان، اختیاری)<input inputMode="numeric" value={insurance} onChange={(e) => setInsurance(e.target.value)} className="form-input" dir="ltr" /></label>
            <label className="grid gap-1 text-xs font-bold text-neutral-700">اولویت انتخاب<select value={strategy} onChange={(e) => setStrategy(e.target.value as "cheapest" | "fastest")} className="form-input">
              <option value="cheapest">ارزان‌ترین</option><option value="fastest">سریع‌ترین</option></select></label>
          </div>
        </OpsSection>
        <button type="submit" disabled={busy} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-mm-navy text-sm font-bold text-white disabled:opacity-50">
          <Calculator className="h-4 w-4" aria-hidden />{busy ? "در حال محاسبه…" : "برآورد هزینهٔ حمل"}</button>
        <div className="grid gap-3 sm:grid-cols-2">
          <Soon icon={Upload} title="بارگذاری اکسل نشانی‌ها و پارت‌بندی" text="تفکیک خودکار چند مقصد و زمان‌بندی پارت‌ها هنوز API ندارد." />
          <Soon icon={Truck} title="پیشنهاد نوع و تعداد خودرو" text="ظرفیت ناوگان باری (خاور، تک، ده‌چرخ) و نوع تخلیه در سامانه تعریف نشده است." />
        </div>
      </form>

      <div className="space-y-4" aria-live="polite">
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-line bg-white p-4"><p className="flex items-center gap-1.5 text-xs font-bold text-neutral-600"><Scale className="h-4 w-4 text-mm-blue" aria-hidden />وزن ناخالص کل</p>
            <p className="mt-1 text-xl font-black">{totals.ok && totals.count ? kg(totals.weight * 1000) : "—"}</p></div>
          <div className="rounded-2xl border border-line bg-white p-4"><p className="text-xs font-bold text-neutral-600">حجم کل</p>
            <p className="mt-1 text-xl font-black">{totals.ok && totals.count ? `${fa(totals.volume.toFixed(3).replace(/\.?0+$/, ""))} م³` : "—"}</p></div>
          <div className="rounded-2xl border border-line bg-white p-4"><p className="text-xs font-bold text-neutral-600">تعداد بسته</p>
            <p className="mt-1 text-xl font-black">{totals.ok ? fa(totals.count) : "—"}</p></div>
        </div>
        {err && <Alert>{err}</Alert>}
        {!res && !err && <EmptyState>مبدأ، مقصد و بسته‌ها را وارد کنید تا گزینه‌های حمل از تعرفهٔ ثبت‌شده محاسبه شود.</EmptyState>}
        {res && (
          <OpsSection icon={Clock} title="گزینه‌های حمل" desc="وزن قابل‌محاسبه بیشینهٔ وزن واقعی و حجمی است و سامانه آن را گرد می‌کند.">
            <ul className="space-y-2">{res.options.map((o, i) => (
              <li key={`${o.provider_code}-${o.service_level}`} className={`rounded-xl border p-3 ${i === 0 ? "border-mm-navy bg-[#EAF1F9]" : "border-line"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-black text-neutral-900">{o.service_name_fa} <span className="text-xs font-bold text-neutral-500">({LEVEL_FA[o.service_level] ?? o.service_level})</span></p>
                  <p className="text-lg font-black">{toman(o.price_minor)} <span className="text-xs font-normal text-neutral-500">تومان</span></p>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-neutral-600">
                  {i === 0 && <Chip tone="mint">{strategy === "cheapest" ? "ارزان‌ترین" : "سریع‌ترین"}</Chip>}
                  {o.source === "live" ? <Chip>نرخ لحظه‌ای شرکت حمل</Chip> : <Chip tone="honey">برآورد — تعرفهٔ موقت سامانه</Chip>}
                  <span>زمان تحویل: {o.eta_days_max === 0 ? "همان روز" : `${fa(o.eta_days_min)} تا ${fa(o.eta_days_max)} روز کاری`}</span>
                  <span>وزن قابل‌محاسبه: {kg(o.billable_weight_g)}</span>
                </div>
              </li>))}</ul>
            <p className="mt-3 rounded-xl bg-honey-tint p-3 text-[11px] leading-6 text-[#8A6516]">همهٔ مبالغ «برآورد» است. تعرفه‌های اولیهٔ سامانه نمونه‌اند و تا جایگزینی با نرخ رسمی شرکت‌های حمل، هزینهٔ قطعی هنگام صدور بارنامه تعیین می‌شود.</p>
          </OpsSection>)}
      </div>
    </div>
  );
}

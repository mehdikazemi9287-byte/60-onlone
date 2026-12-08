"use client";

// Stitch 80 «احراز هویت حقوقی و استعلام بهای رسمی سازمانی» — the public business application, laid out as the design:
// ① مشخصات ثبتی سازمان ② بارگذاری مدارک («به‌زودی»: no file storage for applications yet) ③ نشانی دفتر مرکزی
// 2026-12-08 wave 2: warm palette of Stitch 154/155 (layout of the page itself in app/business/register).
// ④ درخواست استعلام بها (sector, item rows, settlement preference) + sticky summary sidebar.
// One submission: POST /api/v1/b2b/applications (new optional fields from migration 0093). Nothing here creates an account,
// a price or a contract; 60Online reviews the request and contacts the person named in it.
import { useMemo, useState, type ReactNode } from "react";
import {
  Building, Building2, CheckCircle2, ClipboardList, CloudUpload, FileBadge, Hospital, HandHeart, Hotel,
  Contact, Landmark, MapPin, Plus, Send, Store, Trash2, Wallet,
} from "lucide-react";
import { apiRequest, ApiError } from "@/lib/api";
import { toPersianNum } from "@/lib/utils";
import { jalaliToIso } from "@/lib/jalali";

const field = "mt-1.5 min-h-11 w-full rounded-lg border border-transparent bg-warm-cream px-3 py-2.5 text-sm text-mm-text focus:border-cta focus:bg-white outline-none";
const cardCls = "rounded-xl bg-white p-5 border border-warm-beige md:p-7";
const SECTORS: [string, string, typeof Building][] = [
  ["private", "شرکت خصوصی", Building2], ["government", "دستگاه دولتی / ارگان", Landmark], ["health", "بیمارستان و درمان", Hospital],
  ["hospitality", "هتل و پذیرایی", Hotel], ["charity", "خیریه و مسجد", HandHeart], ["retail", "فروشگاه (خرید عمده)", Store],
];
const UNITS = ["عدد", "بسته", "کارتن", "کیلوگرم", "لیتر", "سبد آماده"];
const PAYMENTS: [string, string, string][] = [
  ["credit", "اعتباری مدت‌دار", "پس از بررسی و قرارداد، خرید با اعتبار سازمانی و صورت‌حساب دوره‌ای"],
  ["cheque", "تسویه با چک صیادی", "ثبت چک سازمانی؛ دریافت چک به معنی وصول وجه نیست"],
  ["cash", "نقدی", "پرداخت پیش از ارسال؛ شرایط تخفیف در پیش‌فاکتور مشخص می‌شود"],
];
type Row = { description: string; quantity: string; unit: string; due_date: string };
const emptyRow = (): Row => ({ description: "", quantity: "", unit: "عدد", due_date: "" });

function Section({ icon: Icon, title, sub, badge, children }: { icon: typeof Building; title: string; sub: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section className={cardCls}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-warm-sand text-petrol"><Icon className="h-5 w-5" aria-hidden /></span>
          <div><h3 className="text-base font-black text-mm-navy md:text-lg">{title}</h3><p className="text-xs text-mm-muted">{sub}</p></div>
        </div>
        {badge}
      </div>
      {children}
    </section>
  );
}

export function BusinessApplication({ aside }: { aside?: ReactNode }) {
  const [f, setF] = useState({ buyer_kind: "organization", legal_name: "", national_id: "", economic_code: "", registration_no: "",
    business_license_no: "", contact_name: "", phone: "", city: "", postal_code: "", address: "", staff_band: "", monthly_band: "",
    message: "", sector: "", payment_preference: "" });
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const filled = useMemo(() => rows.filter((r) => r.description.trim()), [rows]);
  const units = useMemo(() => filled.reduce((s, r) => s + (parseInt(r.quantity.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))), 10) || 0), 0), [filled]);
  const setRow = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("busy"); setError(null);
    const body: Record<string, unknown> = {};
    Object.entries(f).forEach(([k, v]) => { if (v.trim()) body[k] = v.trim(); });
    if (f.buyer_kind === "retailer") delete body.sector;
    if (filled.some((r) => r.due_date.trim() && !jalaliToIso(r.due_date))) {
      setError("موعد تحویل را به شکل سال/ماه/روز شمسی بنویسید؛ مثل ۱۴۰۵/۱۰/۱۵"); setState("idle"); return;
    }
    if (filled.length) body.rfq_items = filled.map((r) => ({ description: r.description.trim(), quantity: r.quantity.trim(), unit: r.unit, due_date: r.due_date.trim() ? jalaliToIso(r.due_date) : null }));
    try {
      await apiRequest("/b2b/applications", { method: "POST", body: JSON.stringify({ ...body, privacy_consent: consent }) });
      setState("done");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "ارسال ناموفق بود");
      setState("idle");
    }
  };

  const summary = (
    <div className={cardCls}>
      <div className="flex items-center justify-between gap-2"><h3 className="text-base font-black text-mm-navy">خلاصهٔ درخواست استعلام</h3><span className="rounded-full bg-warm-sage px-2.5 py-0.5 text-xs font-bold text-petrol">پیش‌نویس</span></div>
      <dl className="mt-4 space-y-3 text-sm">
        <div className="flex justify-between gap-2"><dt className="text-mm-muted">تعداد ردیف‌های سفارشی</dt><dd className="font-black text-mm-text">{toPersianNum(filled.length)} قلم کالا</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-mm-muted">برآورد حجم کل</dt><dd className="font-black text-mm-text">{toPersianNum(units.toLocaleString("en-US"))} واحد</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-mm-muted">حوزهٔ فعالیت</dt><dd className="font-bold text-petrol">{f.buyer_kind === "retailer" ? "فروشگاه" : SECTORS.find((s) => s[0] === f.sector)?.[1] ?? "—"}</dd></div>
        <div className="flex justify-between gap-2"><dt className="text-mm-muted">شیوهٔ تسویهٔ ترجیحی</dt><dd className="font-bold text-mm-text">{PAYMENTS.find((p) => p[0] === f.payment_preference)?.[1] ?? "—"}</dd></div>
      </dl>
      <p className="mt-4 rounded-lg bg-warm-cream p-3 text-xs leading-6 text-mm-muted">قیمت و پیش‌فاکتور رسمی پس از بررسی درخواست و تأیید سازمان صادر می‌شود؛ این فرم قیمت یا تعهدی ایجاد نمی‌کند.</p>
    </div>
  );

  if (state === "done") {
    return <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <p role="status" className="flex items-start gap-3 rounded-xl bg-mm-mint p-6 leading-8 text-[#2F6B4F]"><CheckCircle2 className="mt-1 h-5 w-5 shrink-0" aria-hidden />درخواست شما ثبت شد. همکاران ما برای بررسی مدارک، قرارداد و صدور پیش‌فاکتور با رابط معرفی‌شده تماس می‌گیرند. وضعیت را پس از ورود با همان شمارهٔ موبایل در «پیگیری وضعیت درخواست» ببینید.</p>
      <aside className="flex flex-col gap-4">{aside}</aside>
    </div>;
  }
  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]" aria-label="ثبت سازمان و درخواست استعلام">
      <div className="flex min-w-0 flex-col gap-6">
        {error && <p role="alert" className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}
        <Section icon={Building} title="مشخصات ثبتی سازمان یا شرکت" sub="مطابق آگهی تأسیس و آخرین روزنامهٔ رسمی"
          badge={<span className="rounded-full bg-warm-sage px-2.5 py-0.5 text-xs font-bold text-petrol">لازم برای فاکتور رسمی</span>}>
          <fieldset className="mb-4">
            <legend className="text-sm font-bold text-mm-text">نوع حساب</legend>
            <div className="mt-2 flex gap-3">
              {[["organization", "سازمان یا شرکت"], ["retailer", "فروشگاه (خرید عمده)"]].map(([v, l]) => (
                <label key={v} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg px-4 py-3 text-center text-sm font-bold ring-1 ${f.buyer_kind === v ? "bg-sun-soft text-mm-navy ring-2 ring-sun" : "text-mm-muted ring-warm-beige"}`}>
                  <input type="radio" name="kind" value={v} checked={f.buyer_kind === v} onChange={set("buyer_kind")} className="sr-only" />{l}
                </label>))}
            </div>
          </fieldset>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm font-medium text-mm-text">نام رسمی {f.buyer_kind === "retailer" ? "فروشگاه" : "شرکت یا نهاد حقوقی"} *<input className={field} required minLength={2} maxLength={200} value={f.legal_name} onChange={set("legal_name")} /></label>
            <label className="text-sm font-medium text-mm-text">شناسهٔ ملی حقوقی (۱۱ رقمی)<input className={field} inputMode="numeric" dir="ltr" value={f.national_id} onChange={set("national_id")} /></label>
            <label className="text-sm font-medium text-mm-text">کد اقتصادی ۱۲ رقمی<input className={field} inputMode="numeric" dir="ltr" maxLength={12} value={f.economic_code} onChange={set("economic_code")} /></label>
            {f.buyer_kind === "retailer"
              ? <label className="text-sm font-medium text-mm-text">شمارهٔ جواز کسب<input className={field} dir="ltr" value={f.business_license_no} onChange={set("business_license_no")} /></label>
              : <label className="text-sm font-medium text-mm-text">شمارهٔ ثبت شرکت<input className={field} dir="ltr" maxLength={30} value={f.registration_no} onChange={set("registration_no")} /></label>}
            <label className="text-sm font-medium text-mm-text">نام و نام خانوادگی رابط *<input className={field} required minLength={2} maxLength={120} autoComplete="name" value={f.contact_name} onChange={set("contact_name")} /></label>
            <label className="text-sm font-medium text-mm-text">موبایل رابط *<input className={field} required type="tel" inputMode="numeric" dir="ltr" autoComplete="tel" placeholder="09xxxxxxxxx" value={f.phone} onChange={set("phone")} /></label>
            <label className="text-sm font-medium text-mm-text">تعداد کارکنان
              <select className={field} value={f.staff_band} onChange={set("staff_band")}><option value="">—</option>{["1-10", "11-50", "51-200", "201-1000", "1000+"].map((b) => <option key={b} value={b}>{b}</option>)}</select></label>
            <label className="text-sm font-medium text-mm-text">حجم خرید ماهانه (تومان)
              <select className={field} value={f.monthly_band} onChange={set("monthly_band")}><option value="">—</option>
                <option value="<100m">کمتر از ۱۰ میلیون</option><option value="100m-500m">۱۰ تا ۵۰ میلیون</option><option value="500m-2b">۵۰ تا ۲۰۰ میلیون</option><option value="2b+">بیش از ۲۰۰ میلیون</option></select></label>
          </div>
        </Section>

        <Section icon={CloudUpload} title="بارگذاری مدارک و احراز نمایندگی" sub="آخرین روزنامهٔ رسمی، معرفی‌نامهٔ نماینده و کارت ملی نماینده"
          badge={<span className="rounded-full bg-sun-soft px-2.5 py-0.5 text-xs font-bold text-mm-navy">به‌زودی</span>}>
          <div className="grid gap-3 sm:grid-cols-3">
            {([[FileBadge, "آخرین روزنامهٔ رسمی"], [ClipboardList, "معرفی‌نامهٔ نماینده"], [Contact, "کارت ملی نماینده"]] as const).map(([Icon, t]) => (
              <div key={t} className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-warm-beige bg-warm-cream p-4 text-center">
                <Icon className="h-6 w-6 text-mm-muted" aria-hidden /><b className="text-sm text-mm-text">{t}</b>
              </div>))}
          </div>
          <p className="mt-3 text-xs leading-6 text-mm-muted">بارگذاری آنلاین مدارک هنوز فعال نیست؛ پس از ثبت درخواست، کارشناس شصت‌آنلاین مدارک را برای قرارداد از رابط شما دریافت می‌کند.</p>
        </Section>

        <Section icon={MapPin} title="نشانی دفتر مرکزی و انبار تخلیهٔ بار" sub="برای هماهنگی ارسال و صدور فاکتور رسمی">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm font-medium text-mm-text">شهر دفتر مرکزی<input className={field} maxLength={60} value={f.city} onChange={set("city")} /></label>
            <label className="text-sm font-medium text-mm-text">کد پستی ۱۰ رقمی<input className={field} inputMode="numeric" dir="ltr" maxLength={10} value={f.postal_code} onChange={set("postal_code")} /></label>
            <label className="text-sm font-medium text-mm-text md:col-span-2">نشانی کامل دفتر مرکزی<textarea className={field} rows={2} maxLength={400} value={f.address} onChange={set("address")} /></label>
          </div>
        </Section>

        <Section icon={ClipboardList} title="درخواست استعلام بها و پیش‌فاکتور رسمی" sub="نوع خریدار، اقلام مورد نیاز و شیوهٔ تسویهٔ ترجیحی">
          {f.buyer_kind === "organization" && (
            <fieldset className="mb-5">
              <legend className="text-sm font-bold text-mm-text">نوع خریدار و حوزهٔ فعالیت</legend>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {SECTORS.filter(([v]) => v !== "retail").map(([v, l, Icon]) => (
                  <label key={v} className={`flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg p-2 text-center text-xs font-bold ring-1 ${f.sector === v ? "bg-warm-peach text-cta ring-2 ring-cta" : "text-mm-muted ring-warm-beige"}`}>
                    <input type="radio" name="sector" value={v} checked={f.sector === v} onChange={set("sector")} className="sr-only" /><Icon className="h-5 w-5" aria-hidden />{l}
                  </label>))}
              </div>
            </fieldset>)}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b className="text-sm text-mm-text">اقلام مورد نظر، تعداد تخمینی و موعد تحویل</b>
            <button type="button" disabled={rows.length >= 30} onClick={() => setRows([...rows, emptyRow()])} className="inline-flex min-h-9 items-center gap-1 text-sm font-bold text-petrol disabled:opacity-50"><Plus className="h-4 w-4" aria-hidden /> افزودن ردیف کالا</button>
          </div>
          <div className="mt-3 space-y-2">
            <div className="hidden grid-cols-[minmax(0,2fr)_110px_120px_150px_40px] gap-2 rounded-lg bg-warm-sand px-3 py-2 text-xs font-bold text-mm-muted md:grid"><span>شرح کالا</span><span>تعداد تخمینی</span><span>واحد</span><span>موعد تحویل</span><span className="sr-only">حذف</span></div>
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 rounded-lg ring-1 ring-warm-beige p-2 md:grid-cols-[minmax(0,2fr)_110px_120px_150px_40px] md:ring-0 md:p-0">
                <input aria-label={`شرح کالای ردیف ${i + 1}`} className={`${field} col-span-2 mt-0 md:col-span-1`} maxLength={200} placeholder="مثلاً کاغذ A4 دبل آ ۸۰ گرمی" value={r.description} onChange={(e) => setRow(i, "description", e.target.value)} />
                <input aria-label={`تعداد ردیف ${i + 1}`} className={`${field} mt-0`} inputMode="numeric" dir="ltr" placeholder="500" value={r.quantity} onChange={(e) => setRow(i, "quantity", e.target.value)} required={!!r.description.trim()} />
                <select aria-label={`واحد ردیف ${i + 1}`} className={`${field} mt-0`} value={r.unit} onChange={(e) => setRow(i, "unit", e.target.value)}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
                <label className="relative"><span className="sr-only">موعد تحویل ردیف {i + 1}</span><input className={`${field} mt-0`} inputMode="numeric" placeholder="۱۴۰۵/۱۰/۱۵" value={r.due_date} onChange={(e) => setRow(i, "due_date", e.target.value)} aria-invalid={!!r.due_date.trim() && !jalaliToIso(r.due_date)} /></label>
                <button type="button" aria-label={`حذف ردیف ${i + 1}`} disabled={rows.length === 1} onClick={() => setRows(rows.filter((_, j) => j !== i))} className="flex min-h-11 items-center justify-center rounded-lg text-mm-muted hover:bg-warm-sand disabled:opacity-40"><Trash2 className="h-4 w-4" aria-hidden /></button>
              </div>))}
          </div>
          <fieldset className="mt-6">
            <legend className="text-sm font-bold text-mm-text">شیوهٔ تسویهٔ مالی ترجیحی</legend>
            <div className="mt-2 grid gap-2 md:grid-cols-3">
              {PAYMENTS.map(([v, l, d]) => (
                <label key={v} className={`flex cursor-pointer flex-col gap-1 rounded-lg p-3 ring-1 ${f.payment_preference === v ? "bg-warm-peach ring-2 ring-cta" : "ring-warm-beige"}`}>
                  <span className="flex items-center gap-2 text-sm font-bold text-mm-text"><input type="radio" name="pay" value={v} checked={f.payment_preference === v} onChange={set("payment_preference")} /><Wallet className="h-4 w-4 text-petrol" aria-hidden />{l}</span>
                  <span className="text-xs leading-5 text-mm-muted">{d}</span>
                </label>))}
            </div>
            <p className="mt-2 text-xs text-mm-muted">این فقط ترجیح شماست؛ شرایط نهایی پرداخت در قرارداد و سیاست پرداخت سازمان تعیین می‌شود.</p>
          </fieldset>
          <label className="mt-5 block text-sm text-mm-text">توضیح (اختیاری)<textarea className={field} rows={3} maxLength={1000} value={f.message} onChange={set("message")} /></label>
        </Section>

        <section className="flex flex-col gap-4 rounded-xl bg-warm-sand p-5 md:flex-row md:items-center md:justify-between md:p-6">
          <label className="flex items-start gap-2 text-xs leading-6 text-mm-muted md:max-w-xl">
            <input type="checkbox" required className="mt-1.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>موافقم شصت‌آنلاین برای بررسی درخواست و عقد قرارداد با رابط معرفی‌شده تماس بگیرد. این اطلاعات فقط برای همین منظور نگهداری می‌شود و اگر قراردادی بسته نشود حداکثر پس از ۱۸۰ روز حذف می‌شود (<a href="/help/privacy" className="underline">حریم خصوصی</a>).</span>
          </label>
          <button disabled={state === "busy" || !consent} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-lg bg-cta px-8 text-sm font-bold text-white transition hover:bg-cta-hover disabled:opacity-60">
            <Send className="h-4 w-4" aria-hidden />{state === "busy" ? "در حال ارسال…" : "ارسال درخواست و استعلام پیش‌فاکتور"}
          </button>
        </section>
      </div>
      <aside className="flex flex-col gap-4 lg:sticky lg:top-36 lg:self-start">{summary}{aside}</aside>
    </form>
  );
}

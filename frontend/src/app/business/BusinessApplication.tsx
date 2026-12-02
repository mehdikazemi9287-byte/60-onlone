"use client";

import { useState } from "react";
import { apiRequest, ApiError } from "@/lib/api";

// Visual: mm-*/honey (Stitch 80); submission logic unchanged (POST /api/v1/b2b/applications).
const field = "mt-1.5 min-h-11 w-full rounded-lg border border-transparent bg-[#EEF2F6] px-3 py-2.5 text-sm text-mm-text focus:border-mm-blue focus:bg-white outline-none";

export function BusinessApplication() {
  const [f, setF] = useState({ buyer_kind: "organization", legal_name: "", national_id: "", business_license_no: "",
    contact_name: "", phone: "", city: "", staff_band: "", monthly_band: "", message: "" });
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setState("busy"); setError(null);
    const body: Record<string, string> = {};
    Object.entries(f).forEach(([k, v]) => { if (v.trim()) body[k] = v.trim(); });
    try {
      await apiRequest("/b2b/applications", { method: "POST", body: JSON.stringify({ ...body, privacy_consent: consent }) });
      setState("done");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "ارسال ناموفق بود");
      setState("idle");
    }
  };

  if (state === "done") {
    return <p role="status" className="mt-6 rounded-lg bg-mm-mint p-6 leading-8 text-[#2F6B4F]">درخواست شما ثبت شد. همکاران ما برای قرارداد و باز کردن حساب با شما تماس می‌گیرند.</p>;
  }
  return (
    <form onSubmit={submit} className="mt-6 grid gap-4 md:grid-cols-2">
      {error && <p role="alert" className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700 md:col-span-2">{error}</p>}
      <fieldset className="md:col-span-2">
        <legend className="text-sm font-bold text-mm-text">نوع حساب</legend>
        <div className="mt-2 flex gap-3">
          {[["organization", "سازمان یا شرکت"], ["retailer", "فروشگاه (خرید عمده)"]].map(([v, l]) => (
            <label key={v} className={`flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-lg px-4 py-3 text-center text-sm font-bold ring-1 ${f.buyer_kind === v ? "bg-honey-tint text-mm-navy ring-2 ring-honey" : "text-mm-muted ring-[#E3E8EE]"}`}>
              <input type="radio" name="kind" value={v} checked={f.buyer_kind === v} onChange={set("buyer_kind")} className="sr-only" />{l}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="text-sm font-medium text-mm-text">نام {f.buyer_kind === "retailer" ? "فروشگاه" : "سازمان"}<input className={field} required minLength={2} maxLength={200} value={f.legal_name} onChange={set("legal_name")} /></label>
      <label className="text-sm font-medium text-mm-text">شناسهٔ ملی شرکت/سازمان (اختیاری)<input className={field} inputMode="numeric" dir="ltr" value={f.national_id} onChange={set("national_id")} /></label>
      {f.buyer_kind === "retailer" && <label className="text-sm font-medium text-mm-text">شمارهٔ جواز کسب (اختیاری)<input className={field} dir="ltr" value={f.business_license_no} onChange={set("business_license_no")} /></label>}
      <label className="text-sm font-medium text-mm-text">نام و نام خانوادگی رابط<input className={field} required minLength={2} maxLength={120} autoComplete="name" value={f.contact_name} onChange={set("contact_name")} /></label>
      <label className="text-sm font-medium text-mm-text">موبایل رابط<input className={field} required type="tel" inputMode="numeric" dir="ltr" autoComplete="tel" placeholder="09xxxxxxxxx" value={f.phone} onChange={set("phone")} /></label>
      <label className="text-sm font-medium text-mm-text">شهر<input className={field} maxLength={60} value={f.city} onChange={set("city")} /></label>
      <label className="text-sm font-medium text-mm-text">تعداد کارکنان
        <select className={field} value={f.staff_band} onChange={set("staff_band")}><option value="">—</option>{["1-10", "11-50", "51-200", "201-1000", "1000+"].map((b) => <option key={b} value={b}>{b}</option>)}</select></label>
      <label className="text-sm font-medium text-mm-text">حجم خرید ماهانه (تومان)
        <select className={field} value={f.monthly_band} onChange={set("monthly_band")}><option value="">—</option>
          <option value="<100m">کمتر از ۱۰ میلیون</option><option value="100m-500m">۱۰ تا ۵۰ میلیون</option><option value="500m-2b">۵۰ تا ۲۰۰ میلیون</option><option value="2b+">بیش از ۲۰۰ میلیون</option></select></label>
      <label className="text-sm md:col-span-2">توضیح (اختیاری)<textarea className={field} rows={3} maxLength={1000} value={f.message} onChange={set("message")} /></label>
      <label className="flex items-start gap-2 text-xs leading-6 text-mm-muted md:col-span-2">
        <input type="checkbox" required className="mt-1.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>موافقم شصت‌آنلاین برای بررسی درخواست و عقد قرارداد با رابط معرفی‌شده تماس بگیرد. این اطلاعات فقط برای همین منظور نگهداری می‌شود و اگر قراردادی بسته نشود حداکثر پس از ۱۸۰ روز حذف می‌شود (<a href="/help/privacy" className="underline">حریم خصوصی</a>).</span>
      </label>
      <div className="md:col-span-2"><button disabled={state === "busy" || !consent} className="inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-mm-navy py-3 text-sm font-bold text-white transition hover:bg-mm-deep disabled:opacity-60 md:w-auto md:px-10">{state === "busy" ? "در حال ارسال…" : "ارسال درخواست"}</button></div>
    </form>
  );
}

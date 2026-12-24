"use client";

// «همکاری با ما» form (/careers). Two tabs: «فرصت‌های شغلی» (kind=job) and «همکاری تجاری» (kind=partner).
// POST /api/v1/careers/applications stores the request for the staff queue (/admin/careers). Nothing is e-mailed or
// sent by SMS automatically; the copy says only that the team reviews and calls. Hidden honeypot field «website».

import { useEffect, useState } from "react";
import { Briefcase, CheckCircle2, Handshake, Send } from "lucide-react";
import { careers, JOB_CATEGORIES, PARTNER_CATEGORIES, type CareersKind } from "@/lib/careers";
import { errText } from "@/lib/commerce";

const input = "mt-1 w-full rounded-xl border border-line bg-white px-3 py-2.5 text-base font-normal text-neutral-900 outline-none focus:border-neutral-500 md:text-sm";
const label = "block text-xs font-bold text-neutral-700";
const blank = { category: "", full_name: "", mobile: "", email: "", province: "", city: "", company_name: "", message: "", link_url: "", website: "" };

export function CareersForm() {
  const [kind, setKind] = useState<CareersKind>("job");
  const [f, setF] = useState({ ...blank, category: "marketer" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // #partner / #jobs links on the page open the matching tab.
  useEffect(() => {
    const sync = () => {
      const h = window.location.hash;
      if (h === "#partner" || h === "#partner-form") choose("partner");
      else if (h === "#jobs" || h === "#jobs-form") choose("job");
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(k: CareersKind) {
    setKind(k);
    setF((prev) => ({ ...prev, category: k === "job" ? "marketer" : "supplier" }));
    setError(null);
  }
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.value });
  const opt = (v: string) => v.trim() || undefined;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await careers.apply({
        kind, category: f.category, full_name: f.full_name.trim(), mobile: f.mobile.trim(), email: opt(f.email),
        province: opt(f.province), city: opt(f.city), company_name: kind === "partner" ? opt(f.company_name) : undefined,
        message: opt(f.message), link_url: opt(f.link_url), privacy_consent: consent, website: f.website || undefined,
      });
      setDone(true);
    } catch (err) { setError(errText(err, "ثبت درخواست ممکن نشد")); } finally { setBusy(false); }
  }

  const cats = kind === "job" ? JOB_CATEGORIES : PARTNER_CATEGORIES;
  const tabs: [CareersKind, string, typeof Briefcase][] = [["job", "فرصت‌های شغلی", Briefcase], ["partner", "همکاری تجاری", Handshake]];

  return (
    <section id="careers-form" aria-labelledby="careers-form-title" className="scroll-mt-28 rounded-2xl border border-line bg-white p-4 md:p-8">
      <h2 id="careers-form-title" className="text-lg font-black text-neutral-900 md:text-xl">فرم درخواست همکاری</h2>
      <div role="tablist" aria-label="نوع درخواست" className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-neutral-100 p-1">
        {tabs.map(([k, l, Icon]) => (
          <button key={k} type="button" role="tab" id={`tab-${k}`} aria-selected={kind === k} aria-controls="careers-panel"
            onClick={() => choose(k)} disabled={done}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-bold transition ${kind === k ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600 hover:text-neutral-900"}`}>
            <Icon className="h-4 w-4" aria-hidden />{l}
          </button>
        ))}
      </div>

      <div id="careers-panel" role="tabpanel" aria-labelledby={`tab-${kind}`} className="mt-5">
        {done ? (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 p-4 text-sm font-bold text-emerald-800">
            <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />درخواست شما ثبت شد؛ همکاران ما آن را بررسی می‌کنند و در صورت تناسب تماس می‌گیرند.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            {kind === "job" && f.category === "marketer" && (
              <p className="rounded-xl bg-amber-50 p-3 text-xs leading-6 text-amber-800">بازاریاب پورسانتی: درآمد بر پایهٔ فروش؛ شرایط و درصد پورسانت در گفت‌وگو و قرارداد مشخص می‌شود.</p>
            )}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              <label className={label}>{kind === "job" ? "زمینهٔ شغلی *" : "نوع همکاری *"}
                <select required value={f.category} onChange={set("category")} className={input}>
                  {cats.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
                </select>
              </label>
              <label className={label}>نام و نام خانوادگی *
                <input required minLength={2} maxLength={120} autoComplete="name" value={f.full_name} onChange={set("full_name")} className={input} />
              </label>
              <label className={label}>شمارهٔ همراه *
                <input required inputMode="tel" type="tel" autoComplete="tel" dir="ltr" maxLength={14} placeholder="09xxxxxxxxx"
                  value={f.mobile} onChange={set("mobile")} className={`${input} text-left`} />
              </label>
              {kind === "partner" && (
                <label className={label}>نام شرکت / فروشگاه / برند *
                  <input required minLength={2} maxLength={160} autoComplete="organization" value={f.company_name} onChange={set("company_name")} className={input} />
                </label>
              )}
              <label className={label}>ایمیل (اختیاری)
                <input type="email" dir="ltr" maxLength={254} autoComplete="email" value={f.email} onChange={set("email")} className={`${input} text-left`} />
              </label>
              <label className={label}>استان (اختیاری)
                <input maxLength={60} value={f.province} onChange={set("province")} className={input} />
              </label>
              <label className={label}>شهر (اختیاری)
                <input maxLength={80} autoComplete="address-level2" value={f.city} onChange={set("city")} className={input} />
              </label>
              <label className={label}>{kind === "job" ? "پیوند رزومه یا نمونه‌کار (اختیاری)" : "وبسایت یا صفحهٔ معرفی (اختیاری)"}
                <input type="url" dir="ltr" maxLength={500} placeholder="https://" value={f.link_url} onChange={set("link_url")} className={`${input} text-left`} />
              </label>
            </div>
            <label className={label}>{kind === "job" ? "دربارهٔ خودتان و سابقهٔ کار (اختیاری)" : "توضیح همکاری پیشنهادی (اختیاری)"}
              <textarea maxLength={2000} rows={4} value={f.message} onChange={set("message")} className={input} />
            </label>
            {/* honeypot: hidden from people, bots fill it */}
            <input type="text" name="website" tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} className="hidden" aria-hidden />
            <label className="flex items-start gap-2 text-xs leading-6 text-neutral-600">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required className="mt-1 h-4 w-4" />
              با تماس همکاران شصت‌آنلاین و نگهداری این اطلاعات برای بررسی درخواست موافقم.
            </label>
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <button type="submit" disabled={busy || !consent}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-mm-navy px-6 text-sm font-bold text-white transition hover:bg-mm-deep disabled:opacity-50 md:w-auto">
              <Send className="h-4 w-4" aria-hidden />{busy ? "در حال ثبت…" : "ثبت درخواست"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

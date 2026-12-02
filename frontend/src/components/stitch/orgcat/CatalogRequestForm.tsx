"use client";

// Stitch 57/59 «ارسال/درخواست کاتالوگ» form. POST /storefront/pack-catalogs/requests stores a lead for the admin
// (/admin/pack-catalogs → درخواست‌ها). Nothing is sent by e-mail/WhatsApp automatically (no such integration);
// the copy says so honestly. Rate limited on the server per phone and per IP.

import { useState } from "react";
import { CheckCircle2, Mail, Send, ShieldCheck } from "lucide-react";
import { packCatalogs, type Season } from "@/lib/orgcat";
import { errText } from "@/lib/commerce";

const input = "mt-1 w-full rounded-xl border border-line bg-[#F8FAFC] px-3 py-2.5 text-sm font-normal outline-none focus:border-mm-navy focus:bg-white";

export function CatalogRequestForm({ catalogs, seasons }: { catalogs: { slug: string; title_fa: string }[]; seasons: Season[] }) {
  const [f, setF] = useState({ organization_name: "", contact_name: "", phone: "", email: "", occasion: "yalda", quantity_estimate: "",
    catalog_slug: "", message: "", website: "" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      await packCatalogs.request({ ...f, email: f.email || undefined, catalog_slug: f.catalog_slug || undefined,
        quantity_estimate: f.quantity_estimate || undefined, message: f.message || undefined, privacy_consent: consent });
      setDone(true);
    } catch (err) { setError(errText(err, "ثبت درخواست ممکن نشد")); } finally { setBusy(false); }
  }

  return (
    <section id="catalog-request" aria-labelledby="catalog-request-title" className="scroll-mt-28 overflow-hidden rounded-2xl bg-white shadow-[0_1px_6px_rgba(17,24,39,0.06)] ring-1 ring-line">
      <div className="h-1.5 bg-mm-navy" aria-hidden />
      <div className="p-5 md:p-8">
        <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-mm-navy text-white"><Mail className="h-6 w-6" aria-hidden /></span>
            <div>
              <h2 id="catalog-request-title" className="text-lg font-black text-neutral-900 md:text-xl">درخواست کاتالوگ و استعلام برای سازمان</h2>
              <p className="mt-1 text-sm leading-7 text-neutral-600">اطلاعات سازمان و مناسبت را بفرستید؛ کارشناس فروش سازمانی برای ارسال کاتالوگ و استعلام قیمت تیراژ با شما تماس می‌گیرد.</p>
            </div>
          </div>
        </div>
        {done ? (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-mm-mint p-4 text-sm font-bold text-success-700">
            <CheckCircle2 className="h-5 w-5" aria-hidden />درخواست شما ثبت شد؛ همکاران ما به‌زودی تماس می‌گیرند.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs font-bold text-neutral-700">نام شرکت یا سازمان *
                <input required minLength={2} maxLength={160} value={f.organization_name} onChange={set("organization_name")} className={input} />
              </label>
              <label className="text-xs font-bold text-neutral-700">نام مسئول تدارکات / رفاه *
                <input required minLength={2} maxLength={120} value={f.contact_name} onChange={set("contact_name")} className={input} />
              </label>
              <label className="text-xs font-bold text-neutral-700">شمارهٔ همراه *
                <input required inputMode="tel" dir="ltr" value={f.phone} onChange={set("phone")} placeholder="09xxxxxxxxx" className={`${input} text-left`} />
              </label>
              <label className="text-xs font-bold text-neutral-700">ایمیل سازمانی (اختیاری)
                <input type="email" dir="ltr" maxLength={254} value={f.email} onChange={set("email")} className={`${input} text-left`} />
              </label>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <label className="text-xs font-bold text-neutral-700">مناسبت *
                <select required value={f.occasion} onChange={set("occasion")} className={input}>
                  {seasons.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}
                </select>
              </label>
              <label className="text-xs font-bold text-neutral-700">تعداد تقریبی بسته (اختیاری)
                <input inputMode="numeric" value={f.quantity_estimate} onChange={set("quantity_estimate")} placeholder="مثلاً ۱۲۰" className={input} />
              </label>
              <label className="text-xs font-bold text-neutral-700">کاتالوگ مورد نظر (اختیاری)
                <select value={f.catalog_slug} onChange={set("catalog_slug")} className={input}>
                  <option value="">— هر کاتالوگ مرتبط —</option>
                  {catalogs.map((c) => <option key={c.slug} value={c.slug}>{c.title_fa}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-xs font-bold text-neutral-700">توضیحات (اختیاری)
              <textarea maxLength={1000} rows={3} value={f.message} onChange={set("message")} className={input} />
            </label>
            {/* honeypot: hidden from people, bots fill it */}
            <input type="text" tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} className="hidden" aria-hidden />
            <label className="flex items-start gap-2 text-xs leading-6 text-neutral-600">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required className="mt-1" />
              با تماس کارشناس شصت‌آنلاین و نگهداری این اطلاعات برای پیگیری درخواست موافقم.
            </label>
            {error && <p role="alert" className="rounded-xl bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}
            <div className="flex flex-col-reverse gap-3 md:flex-row md:items-center md:justify-between">
              <p className="flex items-center gap-1.5 text-xs text-neutral-500"><ShieldCheck className="h-4 w-4" aria-hidden />اطلاعات تماس شما فقط برای پیگیری همین درخواست استفاده می‌شود.</p>
              <button type="submit" disabled={busy || !consent}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-mm-navy px-6 text-sm font-bold text-white transition hover:bg-mm-deep disabled:opacity-50">
                <Send className="h-4 w-4" aria-hidden />{busy ? "در حال ثبت…" : "ثبت درخواست کاتالوگ"}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

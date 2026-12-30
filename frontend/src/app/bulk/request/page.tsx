"use client";
import { HydrationNotice } from "@/components/HydrationNotice";
import { use, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { jalaliToIso } from "@/lib/jalali";
import s from "../../org/portal.module.css";
import OrgInquiry from "./OrgInquiry";
type Params = Record<"wanted" | "org" | "item" | "qty", string | string[] | undefined>;
export default function Page({ searchParams }: { searchParams: Promise<Params> }) {
  const params = use(searchParams);
  // Opened from /org («استعلام قیمت»): the signed-in form; everyone else gets the form below unchanged.
  if (typeof params.org === "string" && /^[1-9]\d{0,14}$/.test(params.org))
    return <OrgInquiry oid={Number(params.org)} slug={String(params.item ?? "")} qty={Number(params.qty) || 1} />;
  return <Request raw={params.wanted} />;
}
function Request({ raw }: { raw?: string | string[] }) {
  // Prefill only (brand pages, 2026-12-25); the visitor can edit it and the server validates it as before.
  const wanted = (typeof raw === "string" ? raw : "").slice(0, 120);
  const [sent, setSent] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [tracking, done] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = Object.fromEntries(new FormData(e.currentTarget));
    const phone = String(data.phone).trim();
    const needDate = jalaliToIso(String(data.need_date));
    if (!needDate) {
      setError("تاریخ را به شمسی و به شکل ۱۴۰۵/۱۱/۱۵ وارد کنید.");
      return;
    }
    data.need_date = needDate;
    setBusy(true);
    setError("");
    try {
      if (!sent) {
        await apiRequest("/event-leads/code", {
          method: "POST",
          body: JSON.stringify({ phone }),
        });
        setSent(phone);
      } else {
        const r = await apiRequest<{ tracking: string }>("/event-leads", {
          method: "POST",
          body: JSON.stringify(data),
        });
        done(r.tracking);
      }
    } catch {
      setError(
        sent
          ? "ثبت انجام نشد. کد و اطلاعات را بررسی کنید."
          : "ارسال کد انجام نشد. شماره را بررسی و کمی بعد تلاش کنید.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="px-4 py-10">
      <HydrationNotice />
      <div className={s.frame} style={{ maxWidth: 820 }}>
        <div className={s.banner}>
          <h1>درخواست خرید عمده و مراسم</h1>
          <p>نیازتان را بنویسید تا برای هماهنگی با شما تماس بگیریم.</p>
        </div>
        {tracking ? (
          <section className={s.panel} role="status">
            <h2>درخواست ثبت شد</h2>کد پیگیری <bdi>{tracking}</bdi>
            <p>کارشناس با شما تماس می‌گیرد</p>
          </section>
        ) : (
          <form className={s.panel} onSubmit={submit}>
            <div className={s.fields}>
              <label>
                نام و نام خانوادگی
                <input name="name" autoComplete="name" required />
              </label>
              <label>
                شماره همراه
                <input
                  name="phone"
                  type="tel"
                  dir="ltr"
                  readOnly={!!sent || busy}
                  required
                />
              </label>
              <label>
                مناسبت
                <input name="occasion" required />
              </label>
              <label>
                کالا یا بسته مورد نیاز
                <input name="wanted" defaultValue={wanted} required />
              </label>
              <label>
                تعداد
                <input
                  name="quantity"
                  type="number"
                  min={1}
                  max={1000000}
                  required
                />
              </label>
              <label>
                تاریخ مورد نیاز (شمسی)
                <input
                  name="need_date"
                  inputMode="numeric"
                  placeholder="۱۴۰۵/۱۱/۱۵"
                  required
                />
              </label>
            </div>
            <label>
              توضیحات (اختیاری)
              <textarea name="description" rows={3} />
            </label>
            {sent && (
              <div className={s.line}>
                <label>
                  کد پیامک‌شده به {sent}
                  <input
                    name="code"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    required
                  />
                </label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setSent("");
                    setError("");
                  }}
                >
                  ویرایش شماره یا ارسال مجدد
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className={s.error}>
                {error}
              </p>
            )}
            <button className={s.primary} disabled={busy}>
              {busy
                ? "در حال ارسال…"
                : sent
                  ? "تأیید و ثبت درخواست"
                  : "دریافت کد تأیید"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}

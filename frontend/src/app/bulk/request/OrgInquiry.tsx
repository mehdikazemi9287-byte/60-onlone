"use client";
// «استعلام قیمت» from the organization portal: one case for one or more goods without a price.
// The link only prefills; the server checks membership and prices again (POST /buying/<org>/inquiries).
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { HydrationNotice } from "@/components/HydrationNotice";
import { apiRequest, newIdempotencyKey } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { jalaliToIso } from "@/lib/jalali";
import { toPersianNum as fa } from "@/lib/utils";
import s from "../../org/portal.module.css";

type Good = { slug: string; title_fa: string };
type Row = Good & { quantity: string };

export default function OrgInquiry({ oid, slug, qty }: { oid: number; slug: string; qty: number }) {
  const { user, token, loading } = useAuth();
  const [org, setOrg] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [found, setFound] = useState<Good[] | null>(null);
  const [q, setQ] = useState("");
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [tracking, done] = useState("");
  const key = useRef({ body: "", value: "" });

  const search = (words: string) =>
    apiRequest<{ items: Good[] }>(`/buying/${oid}/products?` + new URLSearchParams({ show: "inquiry", q: words }), { token: token! }).then((r) => r.items);

  useEffect(() => {
    if (!token) return;
    let live = true;
    apiRequest<{ items: { id: number; name: string }[] }>("/buying/me", { token })
      .then((r) => {
        const mine = r.items.find((o) => o.id === oid);
        if (!live) return;
        if (mine) setOrg(mine.name);
        else setError("این سازمان در حساب شما فعال نیست.");
      })
      .catch(() => live && setError("دسترسی خرید سازمانی برای این حساب فعال نیست."));
    if (slug)
      apiRequest<Good>(`/buying/${oid}/inquiry-good/` + encodeURIComponent(slug), { token })
        .then((g) => live && setRows((rs) => (rs.length ? rs : [{ ...g, quantity: String(qty) }])))
        .catch(() => live && setError("این کالا قابل استعلام نیست؛ کالای دیگری را جستجو کنید."));
    return () => {
      live = false;
    };
  }, [token, oid, slug, qty]);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !token) return;
    const form = new FormData(e.currentTarget);
    const date = String(form.get("need_date") || "").trim();
    const need_date = date ? jalaliToIso(date) : null;
    if (date && !need_date) return setError("تاریخ را به شمسی و به شکل ۱۴۰۵/۱۱/۱۵ وارد کنید.");
    const body = JSON.stringify({
      need_date,
      city: form.get("city") || null,
      note: form.get("note") || null,
      lines: rows.map((r) => ({ slug: r.slug, quantity: Number(r.quantity) })),
    });
    // Same request twice = one case; a changed request gets a new key.
    if (key.current.body !== body) key.current = { body, value: newIdempotencyKey() };
    setBusy(true);
    setError("");
    try {
      const r = await apiRequest<{ tracking_code: string }>(`/buying/${oid}/inquiries`, {
        token, method: "POST", headers: { "Idempotency-Key": key.current.value }, body });
      done(r.tracking_code);
    } catch (cause) {
      setError((cause as Error).message || "ثبت انجام نشد؛ دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="px-4 py-10">
      <HydrationNotice />
      <div className={s.frame} style={{ maxWidth: 820 }}>
        <div className={s.banner}>
          <div>
            <h1>استعلام قیمت سازمانی</h1>
            <p>{org || "قیمت را کارشناس ۶۰آنلاین اعلام می‌کند."}</p>
          </div>
          <Link href="/org">بازگشت به کالاهای سازمان</Link>
        </div>
        {tracking ? (
          <section className={s.panel} role="status">
            <h2>استعلام ثبت شد</h2>
            <p>
              کد پیگیری <bdi>{tracking}</bdi>. کارشناس ۶۰آنلاین قیمت را در همین پرونده اعلام می‌کند.
            </p>
            <Link className={s.secondary} href={"/bulk/" + tracking}>دیدن پرونده</Link>
          </section>
        ) : loading ? (
          <p className={s.note} role="status">در حال بررسی ورود…</p>
        ) : !user || !token ? (
          <p className={s.note}>
            برای استعلام سازمانی{" "}
            <Link className="font-bold underline" href={"/login?next=" + encodeURIComponent(`/bulk/request?org=${oid}&item=${encodeURIComponent(slug)}&qty=${qty}`)}>
              وارد شوید
            </Link>
            .
          </p>
        ) : (
          <>
            <form
              className={s.panel}
              onSubmit={(e) => {
                e.preventDefault();
                search(q.trim()).then(setFound).catch(() => setError("جستجو انجام نشد."));
              }}
            >
              <label>
                افزودن کالای دیگر به همین استعلام
                <div className="flex gap-2">
                  <input value={q} maxLength={150} onChange={(e) => setQ(e.target.value)} placeholder="نام یا کد کالا" />
                  <button className={s.secondary}>جستجو</button>
                </div>
              </label>
              {found && !found.length && <p>کالای بی‌قیمتی با این نام پیدا نشد.</p>}
              {found?.filter((g) => !rows.some((r) => r.slug === g.slug)).map((g) => (
                <div key={g.slug} className={s.line}>
                  <span>{g.title_fa}</span>
                  <button type="button" className={s.secondary} onClick={() => setRows((rs) => [...rs, { slug: g.slug, title_fa: g.title_fa, quantity: "1" }])}>
                    افزودن
                  </button>
                </div>
              ))}
            </form>
            <form className={s.panel} onSubmit={submit}>
              {!rows.length && <p>هنوز کالایی انتخاب نشده است.</p>}
              {rows.map((r) => (
                <div key={r.slug} className={s.row}>
                  <h3>{r.title_fa}</h3>
                  <div className={s.line}>
                    <label>
                      تعداد
                      <input type="number" min={1} max={1000000} required value={r.quantity}
                        onChange={(e) => setRows((rs) => rs.map((x) => (x.slug === r.slug ? { ...x, quantity: e.target.value } : x)))} />
                    </label>
                    {rows.length > 1 && (
                      <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.slug !== r.slug))}>برداشتن</button>
                    )}
                  </div>
                </div>
              ))}
              <div className={s.fields}>
                <label>
                  تاریخ نیاز (شمسی، اختیاری)
                  <input name="need_date" inputMode="numeric" placeholder="۱۴۰۵/۱۱/۱۵" />
                </label>
                <label>
                  شهر تحویل (اختیاری)
                  <input name="city" maxLength={60} />
                </label>
              </div>
              <label>
                توضیحات (اختیاری)
                <textarea name="note" rows={3} maxLength={2000} />
              </label>
              {error && <p role="alert" className={s.error}>{error}</p>}
              <button className={s.primary} disabled={busy || !org || !rows.length}>
                {busy ? "در حال ثبت…" : `ثبت استعلام${rows.length > 1 ? ` ${fa(rows.length)} کالا` : ""}`}
              </button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}

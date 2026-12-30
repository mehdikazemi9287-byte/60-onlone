"use client";

// «سفارش عمده و مراسم» — one form for every non-ordinary purchase (docs/specs/BULK-ORDER-SCENARIO-2026-12-07-FA.md).
// Data: GET /bulk-orders/meta, POST /bulk-orders/preview (server prices), POST /bulk-orders, GET /bulk-orders.
// The client never sends or computes a price; it only renders what the server classified.
import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiRequest, catalog, newIdempotencyKey } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { faDate, formatPrice, toPersianNum } from "@/lib/utils";

type Opt = { code: string; label_fa: string };
type Meta = { occasions: Opt[]; buyer_kinds: Opt[]; substitutions: Opt[]; max_lines: number };
type Row = { key: string; slug?: string; title: string; quantity: number; unit: string; brand_preference: string; substitution: string };
type PricedLine = { title_fa: string; quantity: number; unit: string | null; price_kind: string; price_kind_fa: string;
  unit_price_minor: number | null; line_total_minor: number | null; lead_time_days: number | null };
type Summary = { line_count: number; priced_count: number; inquiry_count: number; all_priced: boolean;
  priced_subtotal_minor: number; total_minor: number | null; max_lead_time_days: number | null; excludes: string };
type Mine = { tracking_code: string; occasion_fa: string; status_fa: string; need_date: string | null; created_at: string };

// 2026-12-08 wave 2: warm look of Stitch 156/157; prefill from ?buyer=&occasion=&org= (cards on /bulk, org panel).
const field = "mt-1 w-full rounded-xl border border-warm-beige bg-warm-cream p-2.5 text-sm outline-none focus:border-cta focus:bg-white dark:bg-transparent";
const box = "rounded-2xl border border-warm-beige bg-white p-4 md:p-5";
const btn = "inline-flex min-h-11 items-center justify-center rounded-xl bg-cta px-5 text-sm font-bold text-white transition hover:bg-cta-hover disabled:opacity-60";
const h2 = "text-base font-black text-mm-navy";
const KIND_STYLE: Record<string, string> = {
  priced: "bg-warm-sage text-petrol", tiered: "bg-warm-peach text-cta", inquiry: "bg-sun-soft text-[#8A6414]",
};
let seq = 0;
const blank = (): Row => ({ key: "r" + ++seq, title: "", quantity: 1, unit: "", brand_preference: "", substitution: "same_tier" });

export default function BulkOrder() {
  const { user, token, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [buyerKind, setBuyerKind] = useState("person"), [groupName, setGroupName] = useState("");
  const [occasion, setOccasion] = useState(""), [needDate, setNeedDate] = useState(""), [city, setCity] = useState("");
  const [note, setNote] = useState(""), [orgs, setOrgs] = useState<{ id: number; name: string }[]>([]), [org, setOrg] = useState("");
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [query, setQuery] = useState(""), [results, setResults] = useState<{ slug: string; name: string }[]>([]);
  const [priced, setPriced] = useState<{ lines: PricedLine[]; summary: Summary } | null>(null);
  const [mine, setMine] = useState<Mine[]>([]);
  const [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const key = useRef("");
  // Opened from a booth («درخواست خرید عمده از این غرفه»): the case carries the booth; the server checks it again.
  const shopSlug = params.get("shop") ?? "";
  const [shop, setShop] = useState<{ slug: string; title: string } | null>(null);
  useEffect(() => {
    if (!shopSlug) { setShop(null); return; }
    apiRequest<{ shop: { title: string } }>("/shops/" + encodeURIComponent(shopSlug)).then((r) => setShop({ slug: shopSlug, title: r.shop.title })).catch(() => setShop(null));
  }, [shopSlug]);

  useEffect(() => { key.current = newIdempotencyKey(); apiRequest<Meta>("/bulk-orders/meta").then(setMeta).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    if (!token) return;
    apiRequest<{ items: Mine[] }>("/bulk-orders", { token }).then((r) => setMine(r.items)).catch(() => undefined);
    apiRequest<{ items: { id: number; name?: string; name_fa?: string; display_name?: string }[] }>("/organizations", { token })
      .then((r) => setOrgs(r.items.map((o) => ({ id: o.id, name: o.display_name || o.name_fa || o.name || "سازمان " + o.id }))))
      .catch(() => setOrgs([]));
  }, [token]);
  // Prefill from the link that opened the form (/bulk cards, organization panel). Only known codes are taken.
  useEffect(() => {
    if (!meta) return;
    const b = params.get("buyer"), o = params.get("occasion"), g = params.get("org");
    if (b && meta.buyer_kinds.some((k) => k.code === b) && (b !== "organization" || orgs.length > 0)) setBuyerKind(b);
    if (o && meta.occasions.some((k) => k.code === o)) setOccasion(o);
    if (g && orgs.some((x) => String(x.id) === g)) setOrg(g);
  }, [meta, orgs, params]);
  // Any change invalidates the shown prices and the idempotency key (a different request is a different case).
  useEffect(() => { setPriced(null); key.current = newIdempotencyKey(); }, [buyerKind, groupName, occasion, needDate, city, note, org, rows, shop]);

  if (loading) return <p className="py-8">در حال بررسی ورود…</p>;
  if (!user || !token)
    return (
      <section className={box + " my-6"}>
        <p className="mb-4">برای ثبت سفارش عمده و پیگیری آن، با شماره‌ی موبایل وارد شوید.</p>
        <Link className={btn} href={"/login?next=" + encodeURIComponent(shopSlug ? "/bulk?shop=" + encodeURIComponent(shopSlug) : "/bulk")}>ورود با موبایل</Link>
      </section>
    );

  const set = (k: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === k ? { ...r, ...patch } : r)));
  const payload = () => ({
    buyer_kind: buyerKind, occasion, need_date: needDate || null, city: city || null, note: note || null,
    group_name: buyerKind === "group" ? groupName : null,
    ...(shop ? { shop: shop.slug } : {}),
    organization_id: buyerKind === "organization" && org ? Number(org) : null,
    lines: rows.filter((r) => r.slug || r.title.trim()).map((r) => ({
      ...(r.slug ? { slug: r.slug } : { title: r.title.trim() }), quantity: r.quantity, unit: r.unit || null,
      brand_preference: r.brand_preference || null, substitution: r.substitution })),
  });

  async function search(e: FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    try {
      const r = await catalog.list({ q: query.trim(), page_size: 8 });
      setResults(r.items.map((p) => ({ slug: p.slug, name: p.name })));
    } catch (err) { setError((err as Error).message); }
  }
  function addProduct(p: { slug: string; name: string }) {
    if (rows.some((r) => r.slug === p.slug)) return;
    setRows((rs) => [...rs.filter((r) => r.slug || r.title.trim()), { ...blank(), slug: p.slug, title: p.name }]);
    setResults([]); setQuery("");
  }
  async function check() {
    setError(""); setBusy(true);
    try { setPriced(await apiRequest("/bulk-orders/preview", { token: token!, method: "POST", body: JSON.stringify(payload()) })); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  async function submit() {
    if (busy) return;
    setError(""); setBusy(true);
    try {
      const r = await apiRequest<{ bulk_order: { tracking_code: string } }>("/bulk-orders", {
        token: token!, method: "POST", headers: { "Idempotency-Key": key.current }, body: JSON.stringify(payload()) });
      router.push("/bulk/" + r.bulk_order.tracking_code);
    } catch (err) { setError((err as Error).message); setBusy(false); }
  }

  const max = meta?.max_lines ?? 60;
  return (
    <div className="space-y-6">
      {shop && <p className="rounded-xl bg-warm-sage p-3 text-sm text-petrol">درخواست خرید عمده از غرفهٔ <b>{shop.title}</b>؛ کارشناس ۶۰آنلاین آن را پیگیری می‌کند.</p>}
      {mine.length > 0 && (
        <section className={box}>
          <h2 className={h2 + " mb-3"}>پرونده‌های من</h2>
          <ul className="divide-y divide-warm-beige">
            {mine.map((m) => (
              <li key={m.tracking_code} className="py-2 flex flex-wrap justify-between gap-2 text-sm">
                <Link className="font-medium text-petrol" href={"/bulk/" + m.tracking_code}>{m.tracking_code}</Link>
                <span>{m.occasion_fa}</span><span>{m.status_fa}</span><span className="text-mm-muted">{faDate(m.created_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className={box + " space-y-4"}>
        <h2 className={h2}>۱. برای چه کسی و چه مناسبتی؟</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">خریدار
            <select className={field} value={buyerKind} onChange={(e) => setBuyerKind(e.target.value)}>
              {meta?.buyer_kinds.filter((b) => b.code !== "organization" || orgs.length > 0)
                .map((b) => <option key={b.code} value={b.code}>{b.label_fa}</option>)}
            </select>
          </label>
          {buyerKind === "group" && (
            <label className="text-sm">نام مجموعه
              <input className={field} value={groupName} maxLength={120} onChange={(e) => setGroupName(e.target.value)} placeholder="مثلاً هیئت محله" />
            </label>
          )}
          {buyerKind === "organization" && (
            <label className="text-sm">سازمان
              <select className={field} value={org} onChange={(e) => setOrg(e.target.value)}>
                <option value="">انتخاب کنید</option>
                {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          )}
          <label className="text-sm">مناسبت
            <select className={field} value={occasion} onChange={(e) => setOccasion(e.target.value)}>
              <option value="">انتخاب کنید</option>
              {meta?.occasions.map((o) => <option key={o.code} value={o.code}>{o.label_fa}</option>)}
            </select>
          </label>
          <label className="text-sm">تاریخ نیاز (اختیاری)
            <input type="date" className={field} value={needDate} onChange={(e) => setNeedDate(e.target.value)} />
          </label>
          <label className="text-sm">شهر تحویل
            <input className={field} value={city} maxLength={60} onChange={(e) => setCity(e.target.value)} />
          </label>
        </div>
      </section>

      <section className={box + " space-y-4"}>
        <h2 className={h2}>۲. چه می‌خواهید؟</h2>
        <form onSubmit={search} className="flex gap-2">
          <input className={field} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جستجو در کالاها (مثلاً برنج، روغن، خرما)" />
          <button className={btn + " shrink-0"} type="submit">جستجو</button>
        </form>
        {results.length > 0 && (
          <ul className="divide-y divide-warm-beige rounded-xl border border-warm-beige">
            {results.map((p) => (
              <li key={p.slug} className="flex justify-between items-center gap-2 p-2 text-sm">
                <span>{p.name}</span>
                <button type="button" className="text-petrol font-medium" onClick={() => addProduct(p)}>افزودن</button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-mm-muted">اگر کالایی را پیدا نکردید، نامش را در یک ردیف خالی بنویسید؛ برایش استعلام قیمت می‌گیریم.</p>
        <div className="space-y-3">
          {rows.map((r, i) => (
            <div key={r.key} className="grid gap-2 sm:grid-cols-12 items-end rounded-xl border border-warm-beige p-3">
              <label className="text-xs sm:col-span-4">ردیف {toPersianNum(i + 1)}
                {r.slug ? <p className="p-2.5 text-sm font-medium">{r.title}</p>
                  : <input className={field} value={r.title} maxLength={160} placeholder="نام کالا" onChange={(e) => set(r.key, { title: e.target.value })} />}
              </label>
              <label className="text-xs sm:col-span-2">تعداد
                <input type="number" min={1} max={1000000} className={field} value={r.quantity}
                  onChange={(e) => set(r.key, { quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })} />
              </label>
              <label className="text-xs sm:col-span-2">واحد
                <input className={field} value={r.unit} maxLength={30} placeholder="عدد، کیلو، کارتن" onChange={(e) => set(r.key, { unit: e.target.value })} />
              </label>
              <label className="text-xs sm:col-span-2">برند دلخواه
                <input className={field} value={r.brand_preference} maxLength={80} onChange={(e) => set(r.key, { brand_preference: e.target.value })} />
              </label>
              <label className="text-xs sm:col-span-2">جایگزین
                <select className={field} value={r.substitution} onChange={(e) => set(r.key, { substitution: e.target.value })}>
                  {meta?.substitutions.map((s) => <option key={s.code} value={s.code}>{s.label_fa}</option>)}
                </select>
              </label>
              {rows.length > 1 && (
                <button type="button" className="text-xs text-red-700 sm:col-span-12 text-start"
                  onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>برداشتن این ردیف</button>
              )}
            </div>
          ))}
        </div>
        {rows.length < max && <button type="button" className="text-petrol font-medium text-sm" onClick={() => setRows((rs) => [...rs, blank()])}>+ ردیف تازه</button>}
        <label className="text-sm block">توضیحات (بسته‌بندی، نحوه‌ی تحویل، هر نکته‌ی دیگر)
          <textarea className={field} rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </section>

      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-800 text-sm">{error}</p>}

      <section className={box + " space-y-4"}>
        <h2 className={h2}>{buyerKind === "organization" ? "۳. بررسی قیمت و ثبت" : "۳. ثبت درخواست"}</h2>
        {buyerKind !== "organization" ? (
          // Outside an organization the server gives no price before staff announce it (spec 2026-12-25, 7-1).
          <>
            <p className="text-sm">کارشناس ۶۰آنلاین تماس می‌گیرد و قیمت را در پروندهٔ شما اعلام می‌کند.</p>
            <button type="button" className={btn} disabled={busy || !occasion} onClick={submit}>{busy ? "در حال ثبت…" : "ثبت درخواست"}</button>
          </>
        ) : !priced ? (
          <button type="button" className={btn} disabled={busy || !occasion} onClick={check}>
            {busy ? "در حال بررسی…" : "بررسی قیمت‌ها"}
          </button>
        ) : (
          <>
            <ul className="divide-y divide-warm-beige text-sm">
              {priced.lines.map((l, i) => (
                <li key={i} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{l.title_fa} × {toPersianNum(l.quantity)}{l.unit ? " " + l.unit : ""}</span>
                  <span className={"rounded-full px-2 py-0.5 text-xs " + (KIND_STYLE[l.price_kind] ?? "")}>{l.price_kind_fa}</span>
                  <span>{l.line_total_minor !== null ? formatPrice(l.line_total_minor) : "قیمت پس از استعلام"}</span>
                </li>
              ))}
            </ul>
            <div className="rounded-xl bg-warm-cream p-3 text-sm space-y-1 dark:bg-white/5">
              {priced.summary.all_priced
                ? <p className="font-bold">جمع اقلام: {formatPrice(priced.summary.total_minor ?? 0)}</p>
                : <p><b>{toPersianNum(priced.summary.inquiry_count)} ردیف</b> نیاز به استعلام دارد؛ بعد از ثبت، قیمت کامل را تا پایان روز کاری بعد اعلام می‌کنیم.
                    {priced.summary.priced_count > 0 && <> جمع ردیف‌های قیمت‌دار: {formatPrice(priced.summary.priced_subtotal_minor)}.</>}</p>}
              {priced.summary.max_lead_time_days !== null && <p>زمان آماده‌سازی تأمین‌کننده: حدود {toPersianNum(priced.summary.max_lead_time_days)} روز</p>}
              <p className="text-mm-muted">{priced.summary.excludes}</p>
            </div>
            <button type="button" className={btn} disabled={busy} onClick={submit}>{busy ? "در حال ثبت…" : "ثبت درخواست"}</button>
          </>
        )}
      </section>
    </div>
  );
}

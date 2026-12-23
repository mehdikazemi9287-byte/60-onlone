"use client";
// Product page «نظرات خریداران» (Stitch 78 language: rating summary + histogram + review list + write entry).
// Data: GET /products/:slug/reviews (approved only, server-rendered first page passed in as `initial`),
//       GET /me/reviews/:product_id (signed-in: eligibility + own review).
// Honest states: no approved review → empty state, no average shown; backend unreachable → says so.
import { useEffect, useState } from "react";
import Link from "next/link";
import { BadgeCheck, MessageSquareText, PenLine, ShieldCheck } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { faDate, toPersianNum } from "@/lib/utils";
import { reviewsApi, type PublicReviewPage, type ReviewState } from "@/lib/reviews";
import { Stars, faAverage } from "./ReviewBits";

const card = "rounded-2xl border border-neutral-200 bg-white";

export function ProductReviews({ slug, productId, initial }: { slug: string; productId: number | null; initial: PublicReviewPage | null }) {
  const [data, setData] = useState<PublicReviewPage | null>(initial);
  const [sort, setSort] = useState("newest");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(initial === null);

  const load = async (page: number, s = sort) => {
    setBusy(true);
    try { setData(await reviewsApi.publicPage(slug, page, s)); setFailed(false); }
    catch { setFailed(true); }
    finally { setBusy(false); }
  };
  // Backend was unreachable during SSR: try once more from the browser.
  useEffect(() => { if (initial === null) void load(1); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sum = data?.summary;
  const count = sum?.count ?? 0;
  const maxBar = sum ? Math.max(1, ...Object.values(sum.histogram)) : 1;

  return (
    <section id="reviews" aria-labelledby="reviews-title" className="mt-8 scroll-mt-24">
      <h2 id="reviews-title" className="mb-3 flex items-center gap-2 text-lg font-black text-mm-text md:text-[22px]">
        <MessageSquareText className="h-5 w-5 text-honey" aria-hidden="true" />نظرات خریداران
        {count > 0 && <span className="text-sm font-bold text-mm-muted">({toPersianNum(count)} نظر)</span>}
      </h2>

      <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* Summary + histogram + write entry */}
        <div className="space-y-4">
          <div className={`${card} p-4 sm:p-5`}>
            {failed && !data ? (
              <p role="status" className="text-sm leading-7 text-mm-muted">نظرات این کالا الان در دسترس نیست؛ کمی بعد دوباره سر بزنید.</p>
            ) : count > 0 && sum?.average != null ? (
              <>
                <div className="flex items-end gap-3">
                  <strong className="text-4xl font-black tabular-nums text-mm-navy">{faAverage(sum.average)}</strong>
                  <div className="pb-1">
                    <Stars value={sum.average} />
                    <p className="mt-1 text-xs text-mm-muted">از ۵ — بر پایهٔ {toPersianNum(count)} نظر تأییدشده</p>
                  </div>
                </div>
                <span className="sr-only">میانگین امتیاز {faAverage(sum.average)} از ۵ بر پایهٔ {toPersianNum(count)} نظر</span>
                <ul className="mt-4 space-y-1.5" aria-label="توزیع امتیازها">
                  {[5, 4, 3, 2, 1].map((n) => {
                    const v = sum.histogram[String(n) as "1"];
                    return (
                      <li key={n} className="flex items-center gap-2 text-xs">
                        <span className="w-10 shrink-0 text-mm-muted">{toPersianNum(n)} ستاره</span>
                        <span className="h-2 flex-1 rounded-full bg-neutral-100" aria-hidden="true">
                          <span className="block h-2 rounded-full bg-honey" style={{ width: `${(v / maxBar) * 100}%` }} />
                        </span>
                        <span className="w-8 shrink-0 text-left tabular-nums text-mm-muted">{toPersianNum(v)}</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <div role="status">
                <p className="text-sm font-bold text-mm-text">هنوز نظری برای این کالا منتشر نشده است.</p>
                <p className="mt-1 text-xs leading-6 text-mm-muted">اولین نظر را خریدارانی ثبت می‌کنند که این کالا را از شصت‌آنلاین خریده و تحویل گرفته‌اند.</p>
              </div>
            )}
          </div>
          <WriteEntry slug={slug} productId={productId} />
          <p className="flex items-start gap-2 rounded-2xl bg-canvas p-3 text-xs leading-6 text-mm-muted">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-mm-blue" aria-hidden="true" />
            فقط خریدارانی که کالا را تحویل گرفته‌اند می‌توانند نظر بدهند. هر نظر پیش از انتشار بررسی می‌شود و نام نویسنده کوتاه‌شده نمایش داده می‌شود.
          </p>
        </div>

        {/* List */}
        <div className={`${card} min-w-0 p-4 sm:p-5`}>
          {count > 0 && data ? (
            <>
              <div className="mb-3 flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-mm-text">{toPersianNum(count)} نظر خریدار</p>
                <label className="flex items-center gap-2 text-xs text-mm-muted">مرتب‌سازی
                  <select value={sort} disabled={busy} onChange={(e) => { setSort(e.target.value); void load(1, e.target.value); }}
                    className="h-9 rounded-lg border border-line bg-white px-2 text-xs text-mm-text">
                    <option value="newest">جدیدترین</option><option value="highest">بیشترین امتیاز</option><option value="lowest">کمترین امتیاز</option>
                  </select>
                </label>
              </div>
              <ul className={busy ? "opacity-60" : undefined} aria-busy={busy}>
                {data.items.map((r) => (
                  <li key={r.id} className="border-t border-line py-4 first:border-t-0 first:pt-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Stars value={r.rating} />
                      <span className="sr-only">{toPersianNum(r.rating)} از ۵</span>
                      {r.title && <h3 className="text-sm font-black text-mm-text">{r.title}</h3>}
                    </div>
                    <p className="mt-2 whitespace-pre-line text-sm leading-7 text-mm-text">{r.body}</p>
                    {!!r.tags_fa?.length && <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="نقاط قوت و ضعف">{r.tags_fa.map((t) => <li key={t} className="rounded-full bg-canvas px-2.5 py-1 text-[11px] font-bold text-mm-muted">{t}</li>)}</ul>}
                    {!!r.photos?.length && <div className="mt-3 flex flex-wrap gap-2">{r.photos.map((u, i) => (
                      <a key={u} href={u} target="_blank" rel="noopener nofollow" className="block h-20 w-20 overflow-hidden rounded-lg border border-line">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt={`عکس ${toPersianNum(i + 1)} خریدار`} loading="lazy" className="h-full w-full object-cover" /></a>))}</div>}
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-mm-muted">
                      <span className="font-bold text-mm-text">{r.author}</span>
                      {r.verified_purchase && <span className="inline-flex items-center gap-1 text-success-700"><BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />خریدار تأییدشده</span>}
                      <span>{faDate(r.created_at)}</span>
                      {r.edited && <span>(ویرایش‌شده)</span>}
                    </p>
                  </li>
                ))}
              </ul>
              {data.pages > 1 && (
                <nav aria-label="صفحه‌های نظرات" className="mt-3 flex items-center justify-between border-t border-line pt-3 text-sm">
                  <button type="button" disabled={busy || data.page <= 1} onClick={() => load(data.page - 1)} className="min-h-10 rounded-lg px-3 font-bold text-mm-navy disabled:opacity-40">قبلی</button>
                  <span className="text-xs text-mm-muted">صفحهٔ {toPersianNum(data.page)} از {toPersianNum(data.pages)}</span>
                  <button type="button" disabled={busy || data.page >= data.pages} onClick={() => load(data.page + 1)} className="min-h-10 rounded-lg px-3 font-bold text-mm-navy disabled:opacity-40">بعدی</button>
                </nav>
              )}
            </>
          ) : (
            <div className="flex h-full min-h-32 flex-col items-center justify-center gap-2 text-center" role="status">
              <MessageSquareText className="h-8 w-8 text-neutral-300" aria-hidden="true" />
              <p className="text-sm text-mm-muted">{failed && !data ? "فهرست نظرات بارگذاری نشد." : "نظری برای نمایش وجود ندارد."}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** «نظر بدهید» entry: shown according to the signed-in user's real eligibility (delivered purchase). */
function WriteEntry({ slug, productId }: { slug: string; productId: number | null }) {
  const { token, loading } = useAuth();
  const [state, setState] = useState<ReviewState | null>(null);
  useEffect(() => {
    if (!token || productId == null || productId <= 0) return;
    let live = true;
    reviewsApi.state(token, productId).then((s) => { if (live) setState(s); }).catch(() => {});
    return () => { live = false; };
  }, [token, productId]);
  if (productId == null || productId <= 0 || loading) return null;
  if (!token) {
    return (
      <Link href={`/login?next=${encodeURIComponent(`/products/${slug}#reviews`)}`}
        className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line-strong bg-white px-4 text-sm font-bold text-mm-navy hover:border-mm-navy">
        <PenLine className="h-4 w-4" aria-hidden="true" />خریدار این کالا هستید؟ برای ثبت نظر وارد شوید
      </Link>
    );
  }
  if (!state) return null;
  if (!state.eligible || !state.order_number) {
    return <p className="rounded-xl bg-canvas p-3 text-xs leading-6 text-mm-muted">{state.reason_fa}</p>;
  }
  const href = `/orders/${encodeURIComponent(state.order_number)}/review?product=${productId}`;
  return (
    <div className="rounded-2xl border border-honey/40 bg-honey-tint p-4">
      {state.review ? (
        <p className="text-sm leading-7 text-mm-text">نظر شما: <strong>{state.review.status_fa}</strong>
          {state.review.status === "rejected" && state.review.rejection_reason && <span className="block text-xs text-danger-700">دلیل: {state.review.rejection_reason}</span>}</p>
      ) : <p className="text-sm font-bold text-mm-text">این کالا را تحویل گرفته‌اید؛ تجربه‌تان را بنویسید.</p>}
      <Link href={href} className="mt-3 flex min-h-11 items-center justify-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white hover:bg-brand-blueDark">
        <PenLine className="h-4 w-4" aria-hidden="true" />{state.review ? "ویرایش نظر من" : "نظر بدهید"}
      </Link>
    </div>
  );
}

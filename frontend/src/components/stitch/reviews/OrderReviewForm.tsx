"use client";
// 2026-12-08 wave 1: palette aligned to the Stitch 12-07 harmonized customer screens (warm-* / petrol / cta tokens).
// /orders/[order_number]/review — Stitch 78 «ثبت نظر و تجربه خرید».
// Layout of 78: breadcrumb, hero band, items-of-this-order sidebar (pick a product) + delivery card + honesty card,
// main column: «در حال نظردهی برای» header with the product's public average, 1) rating, 3) detailed text, actions.
// Data: GET /me/reviews/reviewable?order_number= (only DELIVERED lines of the user's own order),
//       GET /products/:slug/reviews (public average, approved only), PUT /me/reviews/:product_id.
// Quick tags, up to three photos and the anonymous switch: Stitch 085 (migration 0109). The public name is otherwise
// first name + last initial. Not rendered: 60coin reward, four sub-criteria ratings, video, draft saving.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { BadgeCheck, Camera, CheckCircle2, ChevronLeft, ImageOff, Lightbulb, MessageSquareText, PenLine, Send, ShieldCheck, Truck, UserRound, X } from "lucide-react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { cn, faDate, toPersianNum } from "@/lib/utils";
import { RATING_FA, REVIEW_LIMITS, REVIEW_MAX_PHOTOS, REVIEW_MAX_TAGS, REVIEW_TAGS, reviewsApi, type ReviewableItem, type ReviewSummary } from "@/lib/reviews";
import { StarPicker, Stars, faAverage } from "./ReviewBits";

const card = "rounded-2xl border border-warm-beige bg-white shadow-[0_1px_6px_rgba(17,24,39,0.05)]";
const STATUS_TONE = { pending: "bg-sun-soft text-[#8A6516]", approved: "bg-mm-mint text-success-700", rejected: "bg-danger-50 text-danger-700" } as const;

export default function OrderReviewForm() {
  const { order_number: orderNumber } = useParams<{ order_number: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const { token, loading: authLoading } = useAuth();
  const [items, setItems] = useState<ReviewableItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  useEffect(() => {
    if (authLoading || !token) return;
    reviewsApi.reviewable(token, orderNumber)
      .then((r) => {
        setItems(r.items);
        const wanted = Number(search.get("product"));
        setSelected(r.items.find((i) => i.product_id === wanted)?.product_id ?? r.items.find((i) => !i.review)?.product_id ?? r.items[0]?.product_id ?? null);
      })
      .catch((e) => setError(e instanceof ApiError ? e.message : "خطا در دریافت اقلام سفارش"));
  }, [token, authLoading, orderNumber, search]);

  const base = `/orders/${encodeURIComponent(orderNumber)}`;
  if (!authLoading && !token) {
    return (
      <div className="internal-page container-page py-24 text-center" dir="rtl">
        <h1 className="mb-2 text-lg font-black text-mm-text">برای ثبت نظر وارد شوید</h1>
        <Link href={`/login?next=${encodeURIComponent(base + "/review")}`} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full bg-mm-deep px-6 text-sm font-bold text-white">ورود به حساب کاربری</Link>
      </div>
    );
  }
  const current = items?.find((i) => i.product_id === selected) ?? null;

  return (
    <div className="internal-page container-page py-6 md:py-8" dir="rtl">
      <nav aria-label="مسیر صفحه" className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-mm-muted">
        <Link href="/" className="hover:text-petrol">خانه</Link><ChevronLeft className="h-3 w-3" aria-hidden="true" />
        <Link href="/orders" className="hover:text-petrol">سفارش‌های من</Link><ChevronLeft className="h-3 w-3" aria-hidden="true" />
        <Link href={base} className="hover:text-petrol">سفارش <span dir="ltr">#{orderNumber}</span></Link><ChevronLeft className="h-3 w-3" aria-hidden="true" />
        <span className="font-bold text-mm-navy">ثبت نظر و تجربه خرید</span>
      </nav>

      {/* Hero band (78). The coin reward of the design has no backend → replaced by the real moderation promise. */}
      <header className="mb-5 overflow-hidden rounded-2xl bg-gradient-to-l from-mm-navy to-mm-deep p-5 text-white md:p-6">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-honey"><MessageSquareText className="h-6 w-6" aria-hidden="true" /></span>
          <div>
            <p className="mb-1 inline-flex rounded-full bg-honey px-2.5 py-0.5 text-[11px] font-black text-mm-deep">فقط خریداران تأییدشده</p>
            <h1 className="text-xl font-black leading-[1.6] md:text-2xl">ثبت نظر و تجربهٔ خرید</h1>
            <p className="mt-1 max-w-3xl text-sm leading-7 text-white/80">تجربهٔ واقعی شما به تصمیم دیگر خریداران کمک می‌کند. نظر پس از بررسی کارشناس روی صفحهٔ کالا منتشر می‌شود.</p>
          </div>
        </div>
      </header>

      {error ? <p role="alert" className="rounded-2xl bg-danger-50 p-4 text-sm text-danger-700">{error}</p>
        : !items ? <div className="h-64 animate-pulse rounded-2xl bg-neutral-100" />
        : !items.length ? (
          <div className={cn(card, "p-8 text-center")} role="status">
            <p className="text-sm font-bold text-mm-text">در این سفارش کالای تحویل‌شده‌ای برای نظردادن نیست.</p>
            <p className="mt-1 text-xs leading-6 text-mm-muted">پس از تحویل کالا می‌توانید از همین‌جا نظرتان را ثبت کنید.</p>
            <Link href={base} className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-line-strong px-4 text-sm font-bold text-mm-navy">بازگشت به سفارش</Link>
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
            {/* Sidebar: items of this order (78, right column in RTL) */}
            <aside className="space-y-4" aria-label="اقلام این سفارش">
              <section className={cn(card, "p-4")}>
                <div className="mb-1 flex items-center justify-between gap-2">
                  <h2 className="text-sm font-black text-mm-text">اقلام این سفارش</h2>
                  <span className="rounded-full bg-warm-peach px-2 py-0.5 text-[11px] font-bold text-petrol">{toPersianNum(items.length)} کالا تحویل‌شده</span>
                </div>
                <p className="mb-3 text-xs text-mm-muted">کالایی را که می‌خواهید دربارهٔ آن نظر بدهید انتخاب کنید:</p>
                <ul className="space-y-2">
                  {items.map((it) => {
                    const on = it.product_id === selected;
                    return (
                      <li key={it.product_id}>
                        <button type="button" onClick={() => setSelected(it.product_id)} aria-pressed={on}
                          className={cn("flex w-full items-center gap-3 rounded-xl border p-2.5 text-right transition", on ? "border-mm-blue bg-warm-peach" : "border-warm-beige hover:border-petrol")}>
                          <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", on ? "bg-mm-blue" : "bg-neutral-300")} aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 text-xs font-bold leading-6 text-mm-text">{it.title_fa}</span>
                            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-mm-muted">تعداد: {toPersianNum(it.quantity)}
                              {it.review && <span className={cn("rounded-full px-1.5 py-0.5 font-bold", STATUS_TONE[it.review.status])}>{it.review.status_fa}</span>}</span>
                          </span>
                          <Thumb url={it.image_url} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {current?.delivered_at && (
                  <p className="mt-3 flex items-center justify-between gap-2 border-t border-warm-beige pt-3 text-xs text-mm-muted">
                    <span className="flex items-center gap-1.5 font-bold text-mm-text"><Truck className="h-4 w-4 text-petrol" aria-hidden="true" />تاریخ تحویل</span>
                    {faDate(current.delivered_at)}
                  </p>
                )}
              </section>
              <section className="rounded-2xl border border-mm-blue/20 bg-warm-peach p-4">
                <h2 className="mb-2 flex items-center gap-2 text-sm font-black text-mm-navy"><ShieldCheck className="h-4 w-4" aria-hidden="true" />ضمانت صداقت بازخورد</h2>
                <p className="text-xs leading-6 text-mm-muted">فقط کسانی که این کالا را از شصت‌آنلاین خریده و تحویل گرفته‌اند می‌توانند نظر بدهند. نظرها پیش از انتشار بررسی می‌شوند؛ ویرایش هر نظر دوباره به صف بررسی می‌رود.</p>
                <p className="mt-2 flex flex-wrap gap-3 text-[11px] font-bold text-mm-navy">
                  <span className="flex items-center gap-1"><BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />تأیید اصالت خرید</span>
                  <span className="flex items-center gap-1"><UserRound className="h-3.5 w-3.5" aria-hidden="true" />نام کوتاه‌شده</span>
                </p>
              </section>
            </aside>

            {current && token && <ReviewEditor key={current.product_id} token={token} item={current}
              onSaved={(rv) => setItems((prev) => prev?.map((x) => (x.product_id === current.product_id ? { ...x, review: rv } : x)) ?? prev)}
              onCancel={() => router.push(base)} />}
          </div>
        )}
    </div>
  );
}

function Thumb({ url }: { url: string | null }) {
  return url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={url} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-warm-beige bg-white object-contain" loading="lazy" />
    : <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-canvas text-neutral-400"><ImageOff className="h-4 w-4" aria-hidden="true" /></span>;
}

type Photo = { id: string; thumb: string | null; data?: string };
const same = (a: string[] | undefined, b: string[]) => [...(a ?? [])].sort().join() === [...b].sort().join();

function ReviewEditor({ token, item, onSaved, onCancel }: { token: string; item: ReviewableItem;
  onSaved: (r: NonNullable<ReviewableItem["review"]>) => void; onCancel: () => void }) {
  const [rating, setRating] = useState(item.review?.rating ?? 0);
  const [title, setTitle] = useState(item.review?.title ?? "");
  const [body, setBody] = useState(item.review?.body ?? "");
  const [tags, setTags] = useState<string[]>(item.review?.tags ?? []);
  const [anonymous, setAnonymous] = useState(item.review?.anonymous ?? false);
  const [photos, setPhotos] = useState<Photo[]>(item.review?.photos ?? []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [publicSummary, setPublicSummary] = useState<ReviewSummary | null>(null);
  useEffect(() => {
    if (!item.product_slug) return;
    reviewsApi.publicPage(item.product_slug, 1).then((r) => setPublicSummary(r.summary)).catch(() => {});
  }, [item.product_slug]);

  const bodyLen = body.trim().length;
  const valid = rating >= 1 && bodyLen >= REVIEW_LIMITS.bodyMin && bodyLen <= REVIEW_LIMITS.bodyMax && title.trim().length <= REVIEW_LIMITS.titleMax;
  const unchanged = useMemo(() => !!item.review && item.review.rating === rating && item.review.title === title.trim() && item.review.body === body.trim()
    && item.review.anonymous === anonymous && same(item.review.tags, tags) && same(item.review.photos?.map((p) => p.id), photos.map((p) => p.id)),
    [item.review, rating, title, body, anonymous, tags, photos]);
  const toggleTag = (k: string) => setTags((t) => (t.includes(k) ? t.filter((x) => x !== k) : t.length < REVIEW_MAX_TAGS ? [...t, k] : t));
  const addPhotos = async (files: FileList | null) => {
    setMsg(null);
    const room = REVIEW_MAX_PHOTOS - photos.length, picked = Array.from(files ?? []).slice(0, room);
    if (picked.some((f) => f.size > 2 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(f.type))) {
      setMsg({ ok: false, text: "هر عکس باید JPEG، PNG یا WebP و حداکثر ۲ مگابایت باشد." }); return;
    }
    const read = await Promise.all(picked.map((f) => new Promise<Photo>((ok, bad) => {
      const r = new FileReader();
      r.onload = () => ok({ id: `new-${f.name}-${f.size}-${f.lastModified}`, thumb: String(r.result), data: String(r.result).split(",")[1] });
      r.onerror = () => bad(r.error); r.readAsDataURL(f);
    }))).catch(() => []);
    setPhotos((p) => [...p, ...read.filter((n) => !p.some((x) => x.id === n.id))].slice(0, REVIEW_MAX_PHOTOS));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await reviewsApi.submit(token, item.product_id, { rating, title, body, tags, anonymous,
        photos: photos.map((p) => (p.data ? { data_base64: p.data } : { id: p.id })) });
      onSaved(r.review);
      setTitle(r.review.title); setBody(r.review.body);
      setTags(r.review.tags ?? []); setAnonymous(!!r.review.anonymous); setPhotos(r.review.photos ?? []);
      setMsg({ ok: true, text: r.changed ? "نظر شما ثبت شد و پس از بررسی کارشناس منتشر می‌شود." : "تغییری نسبت به نظر قبلی شما نبود." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof ApiError ? err.message : "ثبت نظر ناموفق بود؛ دوباره تلاش کنید." });
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="min-w-0 space-y-4" aria-labelledby="review-for">
      <section className={cn(card, "flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between")}>
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-warm-peach text-petrol"><PenLine className="h-5 w-5" aria-hidden="true" /></span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-petrol">در حال نظردهی برای:</p>
            <h2 id="review-for" className="line-clamp-2 text-sm font-black leading-7 text-mm-text md:text-base">{item.title_fa}</h2>
          </div>
        </div>
        {publicSummary && publicSummary.count > 0 && publicSummary.average != null ? (
          <p className="flex shrink-0 items-center gap-2 rounded-full border border-warm-beige px-3 py-1 text-xs text-mm-muted">
            میانگین امتیاز خریداران: <strong className="text-mm-navy">{faAverage(publicSummary.average)}</strong><Stars value={publicSummary.average} size="h-3.5 w-3.5" />
            <span>({toPersianNum(publicSummary.count)} نظر)</span>
          </p>
        ) : publicSummary ? <p className="shrink-0 text-xs text-mm-muted">هنوز نظری برای این کالا منتشر نشده است.</p> : null}
      </section>

      {item.review && (
        <p role="status" className={cn("rounded-xl p-3 text-xs leading-6", STATUS_TONE[item.review.status])}>
          وضعیت نظر فعلی شما: <strong>{item.review.status_fa}</strong>
          {item.review.status === "rejected" && item.review.rejection_reason && <> — دلیل: {item.review.rejection_reason}</>}
          {" "}با ویرایش، نظر دوباره به صف بررسی می‌رود.
        </p>
      )}

      <section className={cn(card, "p-4 md:p-5")} aria-labelledby="rate-title">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 id="rate-title" className="text-sm font-black text-mm-text md:text-base">۱. امتیاز کلی شما به این کالا</h3>
            <p className="mt-0.5 text-xs text-mm-muted">از ۱ تا ۵ ستاره انتخاب کنید.</p>
          </div>
          {rating > 0 && <span className="rounded-full bg-warm-peach px-2.5 py-1 text-[11px] font-bold text-petrol">{RATING_FA[rating]} ({toPersianNum(rating)} از ۵)</span>}
        </div>
        <div className="rounded-xl bg-canvas p-3"><StarPicker value={rating} onChange={setRating} labels={RATING_FA} /></div>
      </section>

      <section className={cn(card, "p-4 md:p-5")} aria-labelledby="tags-title">
        <h3 id="tags-title" className="text-sm font-black text-mm-text md:text-base">۲. نقاط قوت و ضعف (اختیاری)</h3>
        <p className="mt-0.5 text-xs text-mm-muted">حداکثر {toPersianNum(REVIEW_MAX_TAGS)} مورد را انتخاب کنید.</p>
        {[true, false].map((good) => (
          <div key={String(good)} className="mt-3 flex flex-wrap gap-2" role="group" aria-label={good ? "نقاط قوت" : "نقاط ضعف"}>
            {REVIEW_TAGS.filter((t) => t.good === good).map((t) => {
              const on = tags.includes(t.key);
              return (
                <button key={t.key} type="button" aria-pressed={on} disabled={!on && tags.length >= REVIEW_MAX_TAGS} onClick={() => toggleTag(t.key)}
                  className={cn("min-h-10 rounded-full border px-3 text-xs font-bold disabled:opacity-40",
                    on ? (good ? "border-success-700 bg-mm-mint text-success-700" : "border-danger-700 bg-danger-50 text-danger-700") : "border-warm-beige bg-white text-mm-text hover:border-petrol")}>
                  {good ? "+ " : "− "}{t.label}</button>
              );
            })}
          </div>
        ))}
      </section>

      <section className={cn(card, "p-4 md:p-5")} aria-labelledby="text-title">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 id="text-title" className="text-sm font-black text-mm-text md:text-base">۳. متن نظر و شرح تجربه</h3>
            <p className="mt-0.5 text-xs text-mm-muted">چه نکته‌ای برای دیگر خریداران مفید است؟</p>
          </div>
          <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-[11px] font-bold text-mm-muted">حداقل {toPersianNum(REVIEW_LIMITS.bodyMin)} نویسه</span>
        </div>
        <p className="mb-3 flex items-start gap-2 rounded-xl bg-sun-soft p-3 text-xs leading-6 text-[#6B4F12]">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          دربارهٔ کیفیت، بسته‌بندی و تطابق کالا با توضیحات بنویسید. لینک، شمارهٔ تلفن و اطلاعات شخصی منتشر نمی‌شود و نظر را رد می‌کند.
        </p>
        <label className="mb-1 block text-xs font-bold text-mm-text" htmlFor="rv-title">عنوان (اختیاری)</label>
        <input id="rv-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={REVIEW_LIMITS.titleMax}
          className="mb-3 h-11 w-full rounded-xl border border-warm-beige bg-white px-3 text-sm focus:border-mm-blue focus:outline-none" />
        <label className="mb-1 block text-xs font-bold text-mm-text" htmlFor="rv-body">متن نظر</label>
        <textarea id="rv-body" value={body} onChange={(e) => setBody(e.target.value)} rows={6} maxLength={REVIEW_LIMITS.bodyMax} required
          aria-describedby="rv-count" className="w-full rounded-xl border border-warm-beige bg-canvas p-3 text-sm leading-7 focus:border-mm-blue focus:bg-white focus:outline-none" />
        <p id="rv-count" className="mt-1 flex justify-between text-[11px] text-mm-muted">
          <span>حداقل نیاز: {toPersianNum(REVIEW_LIMITS.bodyMin)} نویسه</span>
          <span className={cn(bodyLen > REVIEW_LIMITS.bodyMax && "text-danger-700")}>{toPersianNum(bodyLen)} / {toPersianNum(REVIEW_LIMITS.bodyMax)} نویسه</span>
        </p>
      </section>

      <section className={cn(card, "p-4 md:p-5")} aria-labelledby="photo-title">
        <h3 id="photo-title" className="text-sm font-black text-mm-text md:text-base">۴. عکس کالا (اختیاری)</h3>
        <p className="mt-0.5 text-xs leading-6 text-mm-muted">حداکثر {toPersianNum(REVIEW_MAX_PHOTOS)} عکس، هر کدام تا ۲ مگابایت. عکس بعد از تأیید نظر دیده می‌شود؛ چهره، نشانی و برگهٔ سفارش در آن نباشد.</p>
        <div className="mt-3 flex flex-wrap gap-3">
          {photos.map((p, i) => (
            <span key={p.id} className="relative h-20 w-20 overflow-hidden rounded-xl border border-warm-beige bg-canvas">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.thumb && <img src={p.thumb} alt={`عکس ${toPersianNum(i + 1)}`} className="h-full w-full object-cover" />}
              <button type="button" aria-label={`برداشتن عکس ${toPersianNum(i + 1)}`} onClick={() => setPhotos((x) => x.filter((y) => y.id !== p.id))}
                className="absolute left-0 top-0 flex h-8 w-8 items-center justify-center rounded-br-xl bg-white/90 text-danger-700"><X className="h-4 w-4" aria-hidden="true" /></button>
            </span>
          ))}
          {photos.length < REVIEW_MAX_PHOTOS && (
            <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong text-[11px] font-bold text-petrol focus-within:ring-2 focus-within:ring-mm-blue">
              <Camera className="h-5 w-5" aria-hidden="true" />افزودن عکس
              <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
      </section>

      <section className={cn(card, "flex items-start gap-3 p-4")}>
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warm-peach text-petrol"><UserRound className="h-5 w-5" aria-hidden="true" /></span>
        <label className="flex flex-1 cursor-pointer items-start justify-between gap-3">
          <span>
            <span className="block text-sm font-black text-mm-text">ثبت نظر به صورت ناشناس</span>
            <span className="mt-0.5 block text-xs leading-6 text-mm-muted">{anonymous ? "روی صفحهٔ کالا «خریدار ناشناس» نوشته می‌شود. کارشناس بررسی نام شما را می‌بیند."
              : "روی صفحهٔ کالا فقط نام کوچک و حرف اول نام خانوادگی دیده می‌شود، مثل «مریم ر.». شماره و ایمیل هرگز نمایش داده نمی‌شود."}</span>
          </span>
          <input type="checkbox" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-petrol" />
        </label>
      </section>

      {msg && <p role={msg.ok ? "status" : "alert"} className={cn("flex items-start gap-2 rounded-xl p-3 text-sm leading-7", msg.ok ? "bg-mm-mint text-success-700" : "bg-danger-50 text-danger-700")}>
        {msg.ok && <CheckCircle2 className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />}{msg.text}</p>}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={onCancel} className="min-h-11 text-sm font-bold text-mm-muted hover:text-mm-navy">انصراف و بازگشت به سفارش</button>
        <div className="flex flex-wrap items-center gap-2">
          {item.product_slug && <Link href={`/products/${item.product_slug}#reviews`} className="inline-flex min-h-11 items-center rounded-xl border border-line-strong bg-white px-4 text-sm font-bold text-mm-navy">مشاهدهٔ صفحهٔ کالا</Link>}
          <button type="submit" disabled={!valid || busy || unchanged}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-petrol px-5 text-sm font-black text-white hover:bg-mm-deep disabled:opacity-50">
            <Send className="h-4 w-4" aria-hidden="true" />{busy ? "در حال ثبت…" : item.review ? "ثبت ویرایش نظر" : "ثبت و ارسال نظر"}
          </button>
        </div>
      </div>
    </form>
  );
}

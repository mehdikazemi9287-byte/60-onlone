"use client";
// /admin/reviews — moderation of customer product reviews (Stitch 78 back office), OpsUi building blocks.
// Data: GET /admin/reviews?status= (admin only), POST /admin/reviews/:id/moderate {decision, edit_count, reason}.
// The admin sends the edit_count they read: if the customer edited meanwhile the backend answers 409 and the
// list is re-read, so an unseen text is never approved. Every decision is audit-logged by the backend.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock3, MessageSquareText, RefreshCw, XCircle } from "lucide-react";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { faDate, toPersianNum } from "@/lib/utils";
import { reviewsApi, type AdminReview, type AdminReviewPage, type ReviewStatus } from "@/lib/reviews";
import { Alert, Chip, EmptyState, Kpi, OpsButton, OpsHero, OpsSection } from "@/components/stitch/ops/OpsUi";
import { Stars } from "./ReviewBits";

const TABS: { key: ReviewStatus | "all"; label: string }[] = [
  { key: "pending", label: "در انتظار بررسی" }, { key: "approved", label: "منتشرشده" }, { key: "rejected", label: "ردشده" }, { key: "all", label: "همه" },
];
const TONE = { pending: "honey", approved: "mint", rejected: "danger" } as const;

export default function AdminReviews() {
  const { token } = useAuth();
  const [tab, setTab] = useState<ReviewStatus | "all">("pending");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<AdminReviewPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setBusy(true);
    try { setData(await reviewsApi.adminList(token, tab, page)); }
    catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : "دریافت نظرها ناموفق بود" }); }
    finally { setBusy(false); }
  }, [token, tab, page]);
  useEffect(() => { void load(); }, [load]);

  const decide = async (r: AdminReview, decision: "approve" | "reject", reason?: string) => {
    if (!token) return;
    setMsg(null);
    try {
      await reviewsApi.moderate(token, r.id, { decision, edit_count: r.edit_count, reason });
      setMsg({ ok: true, text: decision === "approve" ? "نظر منتشر شد." : "نظر رد شد و دلیل آن به مشتری نشان داده می‌شود." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : "ثبت تصمیم ناموفق بود" });
    }
    await load();
  };

  const c = data?.counts;
  return (
    <div className="space-y-5" dir="rtl">
      <OpsHero icon={MessageSquareText} eyebrow="کیفیت و اعتماد" title="بررسی نظرات مشتریان"
        desc="فقط نظر خریدارانی که کالا را تحویل گرفته‌اند به این صف می‌رسد. نظر تا تأیید شما روی صفحهٔ کالا نمایش داده نمی‌شود و ویرایش مشتری آن را دوباره به صف برمی‌گرداند."
        actions={<OpsButton onClick={() => void load()} disabled={busy}><RefreshCw className="h-4 w-4" aria-hidden="true" />به‌روزرسانی</OpsButton>} />

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi icon={Clock3} label="در انتظار بررسی" value={c ? toPersianNum(c.pending) : null} tone="honey" busy={busy && !c} />
        <Kpi icon={CheckCircle2} label="منتشرشده" value={c ? toPersianNum(c.approved) : null} tone="mint" busy={busy && !c} />
        <Kpi icon={XCircle} label="ردشده" value={c ? toPersianNum(c.rejected) : null} tone="danger" busy={busy && !c} />
      </div>

      {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}

      <OpsSection icon={MessageSquareText} title="صف نظرها" desc="جدیدترین‌ها بالاتر. نام کامل مشتری فقط برای شما نمایش داده می‌شود؛ روی سایت «نام عمومی» دیده می‌شود."
        action={<div role="tablist" aria-label="وضعیت نظر" className="flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} onClick={() => { setTab(t.key); setPage(1); }}
              className={tab === t.key ? "min-h-9 rounded-full bg-mm-navy px-3 text-xs font-bold text-white" : "min-h-9 rounded-full border border-line px-3 text-xs font-bold text-brand-navy"}>{t.label}</button>
          ))}
        </div>}>
        {!data ? <EmptyState>{busy ? "در حال بارگذاری…" : "داده‌ای دریافت نشد."}</EmptyState>
          : !data.items.length ? <EmptyState>نظری در این وضعیت نیست.</EmptyState> : (
            <ul className="space-y-3" aria-busy={busy}>
              {data.items.map((r) => <ReviewRow key={`${r.id}-${r.edit_count}-${r.status}`} r={r} onDecide={decide} />)}
            </ul>
          )}
        {data && data.pages > 1 && (
          <nav aria-label="صفحه‌ها" className="mt-4 flex items-center justify-between text-sm">
            <OpsButton disabled={busy || page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</OpsButton>
            <span className="text-xs text-neutral-500">صفحهٔ {toPersianNum(data.page)} از {toPersianNum(data.pages)}</span>
            <OpsButton disabled={busy || page >= data.pages} onClick={() => setPage((p) => p + 1)}>بعدی</OpsButton>
          </nav>
        )}
      </OpsSection>
    </div>
  );
}

function ReviewRow({ r, onDecide }: { r: AdminReview; onDecide: (r: AdminReview, d: "approve" | "reject", reason?: string) => Promise<void> }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (d: "approve" | "reject") => { setBusy(true); await onDecide(r, d, d === "reject" ? reason : undefined); setBusy(false); };
  return (
    <li className="rounded-xl border border-line p-4">
      <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={TONE[r.status]}>{r.status_fa}</Chip>
            <Stars value={r.rating} /><span className="text-xs text-neutral-500">{toPersianNum(r.rating)} از ۵</span>
            {r.edit_count > 0 && <Chip>ویرایش {toPersianNum(r.edit_count)}</Chip>}
          </div>
          <p className="mt-1 text-sm font-bold text-neutral-900">
            <Link href={`/products/${r.product_slug}`} className="hover:text-mm-blue" target="_blank">{r.title_fa}</Link>
          </p>
          <p className="mt-0.5 text-[11px] text-neutral-500">
            مشتری: {r.customer_name} (نام عمومی: {r.public_author}) · سفارش <span dir="ltr">#{r.order_number}</span> · {faDate(r.updated_at)}
          </p>
        </div>
      </div>
      {r.title && <h3 className="mt-3 text-sm font-black text-neutral-900">{r.title}</h3>}
      <p className="mt-1 whitespace-pre-line text-sm leading-7 text-neutral-700">{r.body}</p>
      {!!r.tags_fa?.length && <p className="mt-2 flex flex-wrap gap-1.5">{r.tags_fa.map((t) => <Chip key={t}>{t}</Chip>)}</p>}
      {!!r.photos?.length && <div className="mt-2 flex flex-wrap gap-2">{r.photos.map((p, i) => p.thumb && (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={p.id} src={p.thumb} alt={`عکس ${toPersianNum(i + 1)} مشتری`} className="h-28 w-28 rounded-lg border border-line object-contain" />))}</div>}
      {r.status === "rejected" && r.rejection_reason && <p className="mt-2 text-xs text-danger-700">دلیل رد: {r.rejection_reason}</p>}
      {r.moderated_at && <p className="mt-1 text-[11px] text-neutral-400">آخرین تصمیم: {r.moderator_name ?? "مدیر"} · {faDate(r.moderated_at)}</p>}
      <div className="mt-3 flex flex-wrap items-end gap-2 border-t border-line pt-3">
        {r.status !== "approved" && <OpsButton primary disabled={busy} onClick={() => void run("approve")}><CheckCircle2 className="h-4 w-4" aria-hidden="true" />تأیید و انتشار</OpsButton>}
        {r.status !== "rejected" && (rejecting ? (
          <>
            <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-neutral-600">دلیل رد (به مشتری نشان داده می‌شود)
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className="h-11 rounded-xl border border-line px-3 text-sm" />
            </label>
            <OpsButton disabled={busy || reason.trim().length < 3} onClick={() => void run("reject")}><XCircle className="h-4 w-4" aria-hidden="true" />ثبت رد</OpsButton>
            <OpsButton onClick={() => setRejecting(false)}>انصراف</OpsButton>
          </>
        ) : <OpsButton onClick={() => setRejecting(true)}><XCircle className="h-4 w-4" aria-hidden="true" />رد نظر</OpsButton>)}
      </div>
    </li>
  );
}

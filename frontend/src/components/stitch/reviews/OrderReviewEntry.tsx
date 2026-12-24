"use client";
// «نظر بدهید» entry on /orders/[order_number] (Stitch 78 wave 3). Shown only when the backend reports at least one
// DELIVERED line of this order that the user may review (GET /me/reviews/reviewable?order_number=).
import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquareText, PenLine } from "lucide-react";
import { reviewsApi, type ReviewableItem } from "@/lib/reviews";
import { toPersianNum } from "@/lib/utils";

export function OrderReviewEntry({ token, orderNumber }: { token: string; orderNumber: string }) {
  const [items, setItems] = useState<ReviewableItem[] | null>(null);
  useEffect(() => {
    let live = true;
    reviewsApi.reviewable(token, orderNumber).then((r) => { if (live) setItems(r.items); }).catch(() => {});
    return () => { live = false; };
  }, [token, orderNumber]);
  if (!items?.length) return null;
  const open = items.filter((i) => !i.review).length;
  return (
    <section aria-labelledby="order-review-title" className="flex flex-col gap-3 rounded-xl border border-honey/40 bg-honey-tint p-4 md:flex-row md:items-center md:justify-between">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#8A6516]"><MessageSquareText className="h-5 w-5" aria-hidden="true" /></span>
        <div>
          <h2 id="order-review-title" className="text-sm font-black text-mm-text">نظر شما دربارهٔ کالاهای تحویل‌شده</h2>
          <p className="mt-0.5 text-xs leading-6 text-mm-muted">
            {open > 0 ? `${toPersianNum(open)} کالا از این سفارش منتظر نظر شماست.` : "برای همهٔ کالاهای تحویل‌شده نظر ثبت کرده‌اید؛ می‌توانید ویرایش کنید."}
          </p>
        </div>
      </div>
      <Link href={`/orders/${encodeURIComponent(orderNumber)}/review`} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-mm-navy px-4 text-sm font-black text-white hover:bg-mm-deep">
        <PenLine className="h-4 w-4" aria-hidden="true" />{open > 0 ? "نظر بدهید" : "نظرهای من"}
      </Link>
    </section>
  );
}

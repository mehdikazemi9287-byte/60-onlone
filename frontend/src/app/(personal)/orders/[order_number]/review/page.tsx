import { Suspense } from "react";
import type { Metadata } from "next";
import OrderReviewForm from "@/components/stitch/reviews/OrderReviewForm";

// Stitch 78 — write/edit a review for a delivered line of the user's own order. Private page: never indexed.
export const metadata: Metadata = { title: "ثبت نظر و تجربه خرید | شصت‌آنلاین", robots: { index: false, follow: false } };

export default function Page() {
  return <Suspense fallback={<div className="internal-page container-page py-6"><div className="h-64 animate-pulse rounded-2xl bg-neutral-100" /></div>}><OrderReviewForm /></Suspense>;
}

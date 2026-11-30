// Customer product reviews (Stitch 78) — contract of backend/app/api/v1/reviews.py (migration 0087).
// Public data is approved reviews only, author = first name + last initial; no PII. The aggregate is computed by
// the backend from approved reviews only. products.rating_x10 (internal admin score) is never used here.
import { apiRequest } from "@/lib/api";

export type ReviewSummary = { count: number; average: number | null; average_x10: number | null; histogram: Record<"1" | "2" | "3" | "4" | "5", number> };
export type PublicReview = { id: number; rating: number; title: string; body: string; author: string; verified_purchase: boolean; edited: boolean; created_at: string };
export type PublicReviewPage = { product_id: number | null; summary: ReviewSummary; items: PublicReview[]; page: number; page_size: number; total: number; pages: number };
export type ReviewStatus = "pending" | "approved" | "rejected";
export type MyReview = { id: number; product_id: number; rating: number; title: string; body: string; status: ReviewStatus; status_fa: string;
  rejection_reason: string | null; edit_count: number; created_at: string; updated_at: string };
export type ReviewableItem = { product_id: number; title_fa: string; quantity: number; order_number: string; delivered_at: string | null;
  product_slug: string | null; image_url: string | null; review: MyReview | null };
export type ReviewState = { product_id: number; eligible: boolean; reason_fa: string | null; order_number: string | null; review: MyReview | null };
export type AdminReview = MyReview & { title_fa: string; product_slug: string; order_number: string; user_id: number; customer_name: string;
  public_author: string; moderated_at: string | null; moderator_name: string | null };
export type AdminReviewPage = { items: AdminReview[]; counts: Record<ReviewStatus, number>; page: number; page_size: number; total: number; pages: number };

export const REVIEW_LIMITS = { titleMax: 120, bodyMin: 10, bodyMax: 2000 } as const;
export const RATING_FA: Record<number, string> = { 1: "خیلی بد", 2: "بد", 3: "متوسط", 4: "خوب", 5: "عالی" };

/** Server-side read for SSR + JSON-LD. null when the backend is unreachable (the section then says so honestly). */
export async function serverProductReviews(slug: string): Promise<PublicReviewPage | null> {
  const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
  try {
    const res = await fetch(origin + "/api/v1/products/" + encodeURIComponent(slug) + "/reviews?page_size=5", { cache: "no-store", signal: AbortSignal.timeout(6000) });
    return res.ok ? ((await res.json()) as PublicReviewPage) : null;
  } catch {
    return null;
  }
}

export const reviewsApi = {
  publicPage: (slug: string, page: number, sort = "newest") =>
    apiRequest<PublicReviewPage>(`/products/${encodeURIComponent(slug)}/reviews?page=${page}&page_size=5&sort=${sort}`),
  state: (token: string, productId: number) => apiRequest<ReviewState>(`/me/reviews/${productId}`, { token }),
  reviewable: (token: string, orderNumber?: string) =>
    apiRequest<{ items: ReviewableItem[] }>(`/me/reviews/reviewable${orderNumber ? `?order_number=${encodeURIComponent(orderNumber)}` : ""}`, { token }),
  submit: (token: string, productId: number, body: { rating: number; title: string; body: string }) =>
    apiRequest<{ review: MyReview; changed: boolean }>(`/me/reviews/${productId}`, { token, method: "PUT", body: JSON.stringify(body) }),
  adminList: (token: string, status: ReviewStatus | "all", page: number) =>
    apiRequest<AdminReviewPage>(`/admin/reviews?status=${status}&page=${page}&page_size=20`, { token }),
  moderate: (token: string, id: number, body: { decision: "approve" | "reject"; edit_count: number; reason?: string }) =>
    apiRequest<{ review: MyReview }>(`/admin/reviews/${id}/moderate`, { token, method: "POST", body: JSON.stringify(body) }),
};

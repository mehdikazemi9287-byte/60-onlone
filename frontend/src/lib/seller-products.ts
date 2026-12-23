export type SellerProduct = { id: number; title_fa: string; brand: string; model: string | null; category_slug: string; category_fa: string; unit: string; description_fa: string | null; specs: Record<string, string>;
  price_minor: number; stock_quantity: number; status: "submitted" | "needs_changes" | "approved" | "rejected"; status_fa: string; review_note: string | null; row_version: number; created_at: string;
  photos: { id: string; thumb: string }[]; shop?: { id: number; title: string; status: string }; similar?: { product_id: number; title: string; brand: string | null }[] };
export const STATUS_TONE = { submitted: "honey", needs_changes: "danger", approved: "mint", rejected: "navy" } as const;

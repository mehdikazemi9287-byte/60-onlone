/** Phase 1 — seller shops (غرفه‌ها). */
import { apiRequest } from "@/lib/api";

export interface Shop {
  id: number;
  slug: string | null;
  title: string;
  bio: string | null;
  logo_url: string | null;
  kind: "shop" | "brand" | "partner" | "supplier";
  province: string | null;
  city: string | null;
  rating_x10: number;
  official: boolean;
  url: string | null;
  // private (owner/admin) fields
  status?: string;
  onboarding_stage?: string;
  health_status?: "good" | "at_risk" | "suspended";
  commission_rate_bps?: number;
  sheba_on_file?: boolean;
  payout_hold?: boolean;
}

export interface ShopItem {
  slug: string;
  title: string;
  price_minor: number | null;
  in_stock: boolean;
  min_order_quantity: number;
  /** First catalog photo of the product (backend 2026-12-04); null/absent → neutral icon, never a placeholder photo. */
  image_url?: string | null;
}

export interface ShopBalance {
  ready_minor: number;
  held_minor: number;
  settled_minor: number;
  hold_days: number;
}

export interface ShopApplication {
  seller_kind: "shop" | "brand" | "partner";
  legal_name: string;
  shop_title: string;
  shop_slug: string;
  national_id: string;
  mobile: string;
  province: string;
  city: string;
  sheba?: string;
  shop_bio?: string;
  accept_terms: boolean;
}

export interface BoothLicence { id: number; title: string; number: string; status: "pending" | "approved" | "rejected"; note: string | null }
export interface BoothDetails<L = { title: string; number: string }> { wholesale_terms: string | null; delivery_terms: string | null; licences: L[]; followers: number }
export interface Booth extends BoothDetails {
  /** Recorded shipping range of the live offers; null = nothing recorded. */
  shipping?: { country: boolean; provinces: string[]; all_goods: boolean } | null;
  packs: { slug: string; title_fa: string; image_url: string | null }[];
  reviews: { count: number; average: number | null; items: { id: number; rating: number; body: string; created_at: string; product_title: string; product_slug: string; author: string }[] };
}
export interface SettlementRequest { id: number; amount_minor: number; note: string | null; status: "open" | "done" | "declined" | "withdrawn"; answer: string | null; created_at: string }

export const shops = {
  list: (kind?: string) =>
    apiRequest<{ items: Shop[] }>(`/shops${kind ? `?kind=${encodeURIComponent(kind)}` : ""}`),
  page: (slug: string, page = 1) =>
    apiRequest<{ shop: Shop; items: ShopItem[]; total: number; page: number; page_size: number }>(
      `/shops/${encodeURIComponent(slug)}?page=${page}`,
    ),
  terms: () => apiRequest<{ version: string; hold_days: number }>("/shops/terms"),
  apply: (token: string, body: ShopApplication) =>
    apiRequest<{ shop: Shop }>("/sellers/apply", { method: "POST", token, body: JSON.stringify(body) }),
  mine: (token: string) => apiRequest<{ shop: Shop; balance: ShopBalance }>("/supplier/shop", { token }),
  update: (token: string, body: Partial<Pick<Shop, "title" | "bio" | "logo_url">> & Record<string, unknown>) =>
    apiRequest<{ shop: Shop }>("/supplier/shop", { method: "PUT", token, body: JSON.stringify(body) }),
};

export const KIND_LABEL: Record<string, string> = {
  shop: "غرفه‌دار",
  brand: "برند",
  partner: "شریک",
  supplier: "تأمین‌کننده",
};

export const HEALTH_LABEL: Record<string, string> = {
  good: "خوب",
  at_risk: "در خطر",
  suspended: "متوقف",
};

/** Persian/Arabic digits → Latin, for numeric fields typed on a Persian keyboard. */
export function latinDigits(v: string): string {
  return v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

/** Only https or same-site logo URLs are rendered. */
export function safeLogo(url: string | null): string | null {
  return url && (url.startsWith("https://") || url.startsWith("/")) ? url : null;
}

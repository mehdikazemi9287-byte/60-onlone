/** Stitch wave 3 «orgcat»: staff group orders (backend 0089) and seasonal pack catalogs (backend 0090). */
import { apiRequest, newIdempotencyKey } from "./api";

// ── Staff group orders (/api/v1/me/group-orders) ──
export type GroupPack = {
  id: number; slug: string; title_fa: string; kind_fa: string | null; tier_fa: string | null; occasion: string | null;
  purpose_fa: string | null; item_count: number; unit_count: number; image_url: string | null;
  availability: "purchasable" | "quote_only"; price_minor: number | null; min_order_qty: number;
};
export type GroupLine = GroupPack & { quantity: number; line_total_minor: number | null };
export type GroupMember = {
  id: number; display_name: string; is_me: boolean; is_organizer: boolean; share_status: "open" | "moved_to_cart";
  items: GroupLine[]; units: number; total_minor: number | null;
};
export type GroupOrder = {
  id: number; title: string; note: string | null; status: "open" | "locked" | "cancelled"; closes_at: string | null;
  locked_at: string | null; created_at: string; expired: boolean; invite_code: string | null;
  organization: { id: number; display_name: string } | null; is_organizer: boolean; members: GroupMember[]; me: GroupMember | null;
  discount?: { percent_bps: number; tiers: { min_units: number; percent_bps: number }[] } | null;
  merged: { items: GroupLine[]; units: number; total_minor: number | null; member_count: number };
  allowed_packs: GroupPack[];
};
export type GroupRow = {
  id: number; title: string; status: GroupOrder["status"]; closes_at: string | null; organization_name: string;
  is_organizer: boolean; share_status: GroupMember["share_status"]; member_count: number; units: number;
};
export const GROUP_STATUS_FA: Record<GroupOrder["status"], string> = { open: "در حال جمع‌آوری", locked: "نهایی شده", cancelled: "لغو شده" };

export const groupOrders = {
  list: (token: string) =>
    apiRequest<{ items: GroupRow[]; can_create: boolean; staff_allowed: boolean; reason: string | null }>("/me/group-orders", { token }),
  get: (token: string, id: number) => apiRequest<{ group: GroupOrder }>(`/me/group-orders/${id}`, { token }),
  create: (token: string, body: { title: string; note?: string; closes_at?: string }) =>
    apiRequest<{ group: GroupOrder }>("/me/group-orders", {
      method: "POST", token, body: JSON.stringify(body), headers: { "Idempotency-Key": newIdempotencyKey() },
    }),
  join: (token: string, code: string) =>
    apiRequest<{ group: GroupOrder }>("/me/group-orders/join", { method: "POST", token, body: JSON.stringify({ code }) }),
  setItem: (token: string, id: number, pack_slug: string, quantity: number) =>
    apiRequest<{ group: GroupOrder }>(`/me/group-orders/${id}/items`, { method: "PUT", token, body: JSON.stringify({ pack_slug, quantity }) }),
  lock: (token: string, id: number) => apiRequest<{ group: GroupOrder }>(`/me/group-orders/${id}/lock`, { method: "POST", token, body: "{}" }),
  cancel: (token: string, id: number) => apiRequest<{ group: GroupOrder }>(`/me/group-orders/${id}/cancel`, { method: "POST", token, body: "{}" }),
  moveToCart: (token: string, id: number, key: string) =>
    apiRequest<{ moved: boolean; shopping_mode: "staff"; group: GroupOrder }>(`/me/group-orders/${id}/move-to-cart`, {
      method: "POST", token, body: "{}", headers: { "Idempotency-Key": key },
    }),
};

// ── Seasonal pack catalogs (/api/v1/storefront/pack-catalogs) ──
export type CatalogPackItem = { title_fa: string; brand_fa: string | null; variant_label: string | null; image_url: string | null;
  quantity: number; required: boolean; weight_g: number | null; slug: string | null };
export type CatalogPack = {
  id: number; slug: string; title_fa: string; kind_fa: string | null; tier_fa: string | null; occasion: string | null;
  purpose_fa: string | null; item_count: number; unit_count: number; image_url: string | null;
  availability: "purchasable" | "quote_only"; price_minor: number | null; min_order_qty: number; lead_time_days: number | null;
  packaging_fa: string | null; brands: string[]; customizable?: boolean; items?: CatalogPackItem[]; description_fa?: string | null;
};
export type PackCatalog = {
  id: number; slug: string; title_fa: string; season: string; season_fa: string; year_label: string | null;
  description_fa: string | null; published_at: string | null; updated_at: string; cover_image_url: string | null;
  cover_pack_slug: string | null; pack_count: number; packs: CatalogPack[];
};
export type Season = { code: string; label: string };

export const packCatalogs = {
  list: (season?: string) =>
    apiRequest<{ items: PackCatalog[]; seasons: Season[] }>(`/storefront/pack-catalogs${season ? `?season=${encodeURIComponent(season)}` : ""}`),
  get: (slug: string) => apiRequest<{ catalog: PackCatalog }>(`/storefront/pack-catalogs/${encodeURIComponent(slug)}`),
  request: (body: Record<string, unknown>) =>
    apiRequest<{ received: boolean }>("/storefront/pack-catalogs/requests", { method: "POST", body: JSON.stringify(body) }),
};

// ── Admin ──
export type AdminCatalog = {
  id: number; slug: string; title_fa: string; season: string; season_fa: string; year_label: string | null; description_fa: string | null;
  cover_pack_id: number | null; status: "draft" | "published" | "archived"; sort_order: number; published_at: string | null;
  created_at: string; updated_at: string; packs: { id: number; slug: string; title_fa: string; status: string; visible: boolean }[];
  visible_pack_count: number;
};
export type CatalogRequestRow = {
  id: number; catalog_id: number | null; catalog_title: string | null; organization_name: string; contact_name: string; phone: string;
  email: string | null; occasion: string; occasion_fa: string | null; quantity_estimate: number | null; message: string | null;
  status: "new" | "contacted" | "closed"; admin_note: string | null; created_at: string;
};
export const adminPackCatalogs = {
  list: (token: string) =>
    apiRequest<{ items: AdminCatalog[]; packs: { id: number; slug: string; title_fa: string; occasion: string | null }[]; seasons: Season[] }>(
      "/admin/pack-catalogs", { token }),
  create: (token: string, body: Record<string, unknown>) =>
    apiRequest<{ catalog: AdminCatalog }>("/admin/pack-catalogs", {
      method: "POST", token, body: JSON.stringify(body), headers: { "Idempotency-Key": newIdempotencyKey() },
    }),
  update: (token: string, id: number, body: Record<string, unknown>) =>
    apiRequest<{ catalog: AdminCatalog }>(`/admin/pack-catalogs/${id}`, { method: "PUT", token, body: JSON.stringify(body) }),
  status: (token: string, id: number, action: "publish" | "unpublish" | "archive") =>
    apiRequest<{ catalog: AdminCatalog }>(`/admin/pack-catalogs/${id}/${action}`, { method: "POST", token, body: "{}" }),
  requests: (token: string) => apiRequest<{ items: CatalogRequestRow[] }>("/admin/pack-catalog-requests", { token }),
  requestStatus: (token: string, id: number, status: CatalogRequestRow["status"], note?: string) =>
    apiRequest<{ request: CatalogRequestRow }>(`/admin/pack-catalog-requests/${id}/status`, {
      method: "POST", token, body: JSON.stringify({ status, note }),
    }),
};

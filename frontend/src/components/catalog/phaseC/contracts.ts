export type Params = Record<string, string | string[] | undefined>;
export type Node = {
  id: number;
  slug: string;
  name_fa: string;
  product_count: number;
  status: "active" | "coming_soon";
  children: Node[];
};
export type Item = {
  id: number;
  slug: string;
  title_fa: string;
  brand_fa: string;
  image_url?: string;
  currency: string;
  price_minor: number | null;
  in_stock: boolean;
  purchasable: boolean;
  allowed_channels?: string[];
  price_status?: string;
  original_price_minor?: number;
  color?: string;
  colors?: string[];
  inquiry_only?: boolean;
  category_slug?: string;
  category_name_fa?: string;
  /** The brand's own published price; shown, never sold at. */
  source_price_minor?: number | null;
  test_price_minor?: number | null;
  test_good?: boolean;
};
export type Results = {
  items: Item[];
  facets: Record<string, Record<string, number>>;
  page: number;
  total: number;
  total_pages: number;
  price_hidden?: boolean;
};
export type Attribute = {
  code: string;
  name_fa: string;
  is_filterable: boolean;
  options: { code: string; label_fa: string }[];
};
export const sorts = {
  relevance: "مرتبط‌ترین",
  best_selling: "پرفروش‌ترین",
  newest: "جدیدترین",
  price_asc: "ارزان‌ترین",
  price_desc: "گران‌ترین",
  discount: "بیشترین تخفیف",
};
export function query(input: Params) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(input))
    if (
      v &&
      (/^(q|category|brand|color|fast|seller_type|in_stock|sort|view|page|min_price|max_price)$/.test(
        k,
      ) ||
        k.startsWith("attr.") ||
        k.startsWith("spec."))
    )
      for (const part of Array.isArray(v) ? v : [v])
        if (part) params.append(k, part);
  if (input.availability === "purchasable") params.set("in_stock", "1");
  if (params.get("sort") === "bestselling") params.set("sort", "best_selling");
  // Header and homepage links say "bestselling"; without this alias the page silently fell back to the default order.
  if (params.get("sort") === "bestselling") params.set("sort", "best_selling");
  if (!Object.hasOwn(sorts, params.get("sort") || "")) params.delete("sort");
  if (!/^[1-9]\d{0,7}$/.test(params.get("page") || "")) params.delete("page");
  return params;
}
export function url(
  path: string,
  params: URLSearchParams,
  changes: Record<string, string>,
) {
  const next = new URLSearchParams(params);
  next.delete("page");
  for (const [k, v] of Object.entries(changes))
    if (v) next.set(k, v);
    else next.delete(k);
  return path + (next.size ? "?" + next : "");
}

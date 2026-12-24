import type { Category } from "@/lib/types";
import type { TaxNode } from "@/lib/storefront";

/** Number of large categories that get their own product rail on the homepage (server + client). */
export const RAIL_CATEGORIES = 6;

/** Category-level nodes of the real taxonomy with products. A top-level node without children is itself a category
 * (flat taxonomies); otherwise its children are. Same shape as `categories.list()` in lib/api. */
export function flatCategories(items: TaxNode[]): Category[] {
  const out: Category[] = [];
  for (const dept of items) {
    if (!dept.children.length) { if (dept.product_count > 0) out.push({ id: dept.id, slug: dept.slug, name: dept.name_fa, icon: null, parent_id: null, product_count: dept.product_count, image_url: dept.image_url ?? null }); continue; }
    for (const c of dept.children) if (c.product_count > 0)
      out.push({ id: c.id, slug: c.slug, name: c.name_fa, icon: null, parent_id: dept.id, product_count: c.product_count, image_url: c.image_url ?? dept.image_url ?? null });
  }
  return out;
}

import "server-only";

// Product shelves of the general shop homepage (owner approval 2026-12-25). Rules, in one place:
//  * A real, purchasable price always wins. Otherwise the labelled test price of the test catalog is shown
//    (backend services/test_catalog); such a product cannot be ordered. No price at all → «استعلام قیمت».
//  * Products with a photo come first; then subcategories take turns, so a shelf is not ten of the same thing.
//  * Sample discounts and sample best-sellers exist only on test-priced products, always carry the «تست» label, and
//    disappear by themselves when real ones exist or when the test catalog is switched off.
//  * Organization-only goods, packs and bulk items never appear here.
const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";

export type ShelfItem = {
  id: number; slug: string; name: string; image: string | null; category: string;
  price: number | null; old: number | null;
  /** real price that can be ordered now */
  buyable: boolean;
  /** price comes from the test catalog */
  test: boolean;
};
export type Department = { slug: string; name: string; color: string; image: string | null; count: number };
export type HomeShelves = {
  departments: Department[];
  shelves: Record<ShelfKey, ShelfItem[]>;
  deals: { items: ShelfItem[]; sample: boolean };
  best: { items: ShelfItem[]; sample: boolean };
  brands: { name: string; product_count: number; image_url?: string | null; logo_url?: string | null }[];
};

export const SHELVES = {
  supermarket: "سوپرمارکت",
  mobile: "کالای دیجیتال و موبایل",
  laptop: "لپ‌تاپ و لوازم آن",
  "nuts-local": "آجیل و خشکبار",
  "small-appliances": "لوازم خانگی برقی",
  "beauty-health": "زیبایی و بهداشت",
  "books-stationery": "کتاب و نوشت‌افزار",
} as const;
export type ShelfKey = keyof typeof SHELVES;
const KEYS = Object.keys(SHELVES) as ShelfKey[];
const SHELF_SIZE = 14;

type Row = {
  id: number; slug: string; title_fa: string; image_url?: string | null; category_slug: string;
  price_minor: number | null; original_price_minor?: number | null; test_price_minor?: number | null;
  purchasable: boolean; in_stock: boolean; allowed_channels?: string[]; org_only?: boolean;
};

// Stale-while-revalidate, per Next worker, anonymous data only: a visitor never waits for a refresh.
const FRESH_MS = 120_000;
const store = new Map<string, { value?: unknown; at: number; pending?: Promise<unknown> }>();
async function read<T>(path: string): Promise<T | null> {
  const entry = store.get(path) ?? { at: 0 };
  store.set(path, entry);
  if (!entry.pending && Date.now() - entry.at > FRESH_MS) {
    entry.pending = fetch(`${origin}/api/v1/${path}`, { cache: "no-store", signal: AbortSignal.timeout(12_000) })
      .then(async (r) => { if (!r.ok) throw new Error(String(r.status)); entry.value = await r.json(); entry.at = Date.now(); })
      .catch(() => { entry.at = Date.now() - FRESH_MS + 10_000; })
      .finally(() => { entry.pending = undefined; });
  }
  if (entry.value === undefined) await entry.pending;
  return (entry.value as T | undefined) ?? null;
}

const HIDDEN = /پک|سازمانی|عمده/;

function item(p: Row): ShelfItem | null {
  if (p.org_only || HIDDEN.test(p.title_fa) || (p.allowed_channels && !p.allowed_channels.includes("retail"))) return null;
  const real = p.purchasable && p.in_stock && p.price_minor && p.price_minor > 0 ? p.price_minor : null;
  const test = real ? null : p.test_price_minor || null;
  return {
    id: p.id, slug: p.slug, name: p.title_fa.replace(/\s*\(تست\)\s*$/, ""), image: p.image_url || null, category: p.category_slug,
    price: real ?? test, old: real && (p.original_price_minor ?? 0) > real ? p.original_price_minor! : null, buyable: !!real, test: !!test,
  };
}

/** Real prices, then photos, then the rest; inside each group the subcategories take turns. */
function arrange(items: ShelfItem[], limit: number): ShelfItem[] {
  const rank = (p: ShelfItem) => (p.image ? 0 : 2) + (p.buyable ? 0 : 1);
  const out: ShelfItem[] = [];
  for (const r of [0, 1, 2, 3]) {
    const groups = new Map<string, ShelfItem[]>();
    for (const p of items) if (rank(p) === r) groups.set(p.category, [...(groups.get(p.category) ?? []), p]);
    const lists = [...groups.values()];
    for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i]) out.push(l[i]);
  }
  // Variants that share one photo (pen colours, for example) take one place.
  const seen = new Set<string>();
  return out.filter((p) => !p.image || (!seen.has(p.image) && !!seen.add(p.image))).slice(0, limit);
}

/** One item from each shelf in turn. */
function mix(lists: ShelfItem[][], limit: number): ShelfItem[] {
  const out: ShelfItem[] = [];
  for (let i = 0; out.length < limit && lists.some((l) => i < l.length); i++) for (const l of lists) if (l[i] && out.length < limit) out.push(l[i]);
  return out;
}

/** At most one product of a kind («کنسرو خیارشور …») in the mixed lists. */
function kinds(list: ShelfItem[]): ShelfItem[] {
  const seen = new Set<string>();
  return list.filter((p) => { const k = p.name.split(/\s+/).slice(0, 2).join(" "); return !seen.has(k) && !!seen.add(k); });
}

const SAMPLE_PERCENT = [10, 12, 15, 18, 20, 25];
/** The test price stays as it is; only a labelled sample «before» price is added. */
function sampleDeal(p: ShelfItem): ShelfItem {
  const pct = SAMPLE_PERCENT[p.id % SAMPLE_PERCENT.length];
  return { ...p, old: Math.round(p.price! / (1 - pct / 100) / 10_000) * 10_000 };
}

export async function homeShelves(): Promise<HomeShelves> {
  const [brands, deps, sold, ...rows] = await Promise.all([
    read<{ items: HomeShelves["brands"] }>("storefront/brands"),
    read<{ items: { slug: string; name_fa: string; color: string; image_url: string | null; product_count: number }[] }>("catalog/infra/departments"),
    read<{ items: Row[]; items_with_sales?: number }>("storefront/products?group=family&sort=bestselling&page=1&page_size=24"),
    ...KEYS.map((k) => read<{ items: Row[] }>(`catalog/infra/products?page_size=48&category=${k}`)),
  ]);
  const all = {} as Record<ShelfKey, ShelfItem[]>;
  KEYS.forEach((k, i) => { all[k] = arrange((rows[i]?.items ?? []).flatMap((p) => item(p) ?? []), 48); });

  // The design has one digital shelf: phones and laptops together.
  all.mobile = arrange([...all.mobile, ...all.laptop], 48);
  all.laptop = [];

  const everything = KEYS.flatMap((k) => all[k]);
  const realDeals = everything.filter((p) => p.buyable && p.old);
  // Samples start after the first cards of each shelf, so the same product is not shown twice on the page.
  const spare = (from: number) => KEYS.map((k) => all[k].slice(from).filter((p) => p.test && p.image));
  const deals = realDeals.length >= 4 ? { items: realDeals.slice(0, SHELF_SIZE), sample: false } : { items: mix(spare(SHELF_SIZE).map(kinds), 12).map(sampleDeal), sample: true };

  const realBest = (sold?.items ?? []).slice(0, Math.max(0, sold?.items_with_sales ?? 0)).flatMap((p) => item(p) ?? []);
  const inDeals = new Set(deals.items.map((p) => p.id));
  const best = realBest.length >= 6 ? { items: realBest.slice(0, 12), sample: false }
    : { items: mix([all["books-stationery"].filter((p) => p.test && p.image), ...spare(SHELF_SIZE).filter((_, i) => KEYS[i] !== "books-stationery")].map((l) => kinds(l.filter((p) => !inDeals.has(p.id)))), 12), sample: true };

  const shelves = Object.fromEntries(KEYS.map((k) => [k, all[k].filter((p) => !inDeals.has(p.id)).slice(0, SHELF_SIZE)])) as Record<ShelfKey, ShelfItem[]>;
  return {
    departments: (deps?.items ?? []).filter((d) => d.product_count > 0).map((d) => ({ slug: d.slug, name: d.name_fa, color: d.color, image: d.image_url, count: d.product_count })),
    shelves, deals, best, brands: brands?.items ?? [],
  };
}

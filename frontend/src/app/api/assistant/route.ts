import { readCatalogPages } from "@/lib/paged-catalog";
import { NextRequest, NextResponse } from "next/server";
import { runAssistant, buildPackDraft, type RawProduct } from "@/lib/assistant";
import { detectAccountIntent, fetchAccountContext } from "@/lib/assistantAccount";

export const dynamic = "force-dynamic";

const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";

type StorefrontCard = {
  id: number; slug: string; title_fa: string; brand_fa: string | null; category_slug: string; category_name_fa: string;
  price_minor: number | null; currency?: string; in_stock: boolean; availability: string; image_url: string | null;
};

// Only what the public storefront shows: the same visibility, price and availability rules as the store itself.
// (The legacy /products listing also returns hidden placeholder rows, which must never surface here.)
async function fetchAllProducts(signal: AbortSignal): Promise<RawProduct[]> {
  const cards = await readCatalogPages<StorefrontCard>(async (page, pageSignal) => {
    const res = await fetch(`${origin}/api/v1/storefront/products?group=sku&page_size=48&page=${page}`, {
      cache: "no-store",
      signal: pageSignal,
    });
    if (!res.ok) throw new Error("catalog fetch failed");
    return await res.json();
  }, signal);
  return cards.map(c => ({
    id: c.id, slug: c.slug, title_fa: c.title_fa, brand_fa: c.brand_fa, category_slug: c.category_slug, category_name_fa: c.category_name_fa,
    price: c.price_minor, price_minor: c.price_minor, currency: c.currency || "IRR", in_stock: !!c.in_stock,
    purchasable: c.availability === "purchasable", quantity_available: null, image_url: c.image_url,
  }));
}

async function fetchCategories(): Promise<{ slug: string; name_fa: string }[]> {
  const res = await fetch(`${origin}/api/v1/categories`, {
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error("categories fetch failed");
  const data = await res.json();
  return data.items as { slug: string; name_fa: string }[];
}

// Every question used to re-read the whole public catalog (up to 50 pages + categories) from the API. The data
// is public and identical for every visitor, so one shared copy is kept for a minute; failures are never cached.
const CATALOG_TTL_MS = 60_000;
let catalogCache: { at: number; data: Promise<[RawProduct[], { slug: string; name_fa: string }[]]> } | null = null;
function publicCatalog() {
  const now = Date.now();
  if (catalogCache && now - catalogCache.at < CATALOG_TTL_MS) return catalogCache.data;
  // Shared by every visitor, so not tied to one request's abort signal; bounded by its own timeout instead.
  const data = Promise.all([fetchAllProducts(AbortSignal.timeout(30000)), fetchCategories()]);
  const entry = { at: now, data };
  catalogCache = entry;
  data.catch(() => { if (catalogCache === entry) catalogCache = null; });
  return data;
}

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") || "").slice(0, 300);
  if (!q.trim()) {
    return NextResponse.json({ error: "پرسش خالی است" }, { status: 400 });
  }
  const auth = req.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  try {
    // Status questions are answered only from the caller's own records, with the caller's own token:
    // the backend's authorization decides what is visible. Read-only; the assistant never changes anything.
    const intent = detectAccountIntent(q);
    if (intent) {
      const account = await fetchAccountContext(origin, token, intent);
      return NextResponse.json({ intent: "account", account }, { headers: { "cache-control": "no-store" } });
    }
    const [products, categories] = await publicCatalog();
    const result = runAssistant(q, products, categories);
    const packDraft = buildPackDraft(q, products, categories);
    return NextResponse.json({ intent: "catalog", ...result, packDraft }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "دریافت اطلاعات فروشگاه ناموفق بود" }, { status: 502 });
  }
}

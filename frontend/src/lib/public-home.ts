import "server-only";
import { publicCache } from "./public-cache";
import { flatCategories } from "@/components/home/homeConfig";
import type { TaxNode } from "./storefront";
import type { Product } from "./types";
import type { ContentBlock } from "./content-types";
import { brandLogo } from "./brand-logos";

const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
const cached = publicCache<unknown>(32);
async function read<T>(path: string): Promise<T | null> {
  try {
    return await cached(path, async () => {
      const res = await fetch(origin + "/api/v1/" + path, {
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      const cms = path === "content/pages/homepage";
      // An unpublished page is an intentional absence, not an outage.
      if (cms && res.status === 404) return null;
      if (!res.ok) throw new Error("Public home request failed");
      const data = await res.json();
      if (!Array.isArray(cms ? data?.content?.blocks : data?.items))
        throw new Error("Incomplete home response");
      return data;
    }) as T | null;
  } catch {
    // Cold start only. A failed refresh returns the previous response.
    return null;
  }
}
type Row = {
  id: number;
  slug: string;
  title_fa: string;
  image_url?: string;
  price_minor: number | null;
  original_price_minor?: number;
  price_status: string;
  allowed_channels?: string[];
  org_only?: boolean;
  in_stock: boolean;
  purchasable: boolean;
  variant_count?: number;
};
const seasonal = (v: string) => /یلدا|yalda/i.test(v);
const expired = () => Date.now() >= Date.parse("2026-12-22T00:00:00+03:30");
const excluded = (v: string) =>
  /پک|سازمانی|عمده|pack|bulk|\/org|business/i.test(v) ||
  (seasonal(v) && expired());

async function products(category?: string) {
  const res = await read<{ items: Row[] }>(
    "storefront/products?group=sku&availability=purchasable&page_size=48" +
      (category ? "&category=" + encodeURIComponent(category) : ""),
  );
  if (!Array.isArray(res?.items)) return null;
  const items = new Map<number, Product>();
  for (const p of res.items) {
    if (
      !p.purchasable ||
      !p.in_stock ||
      p.price_status !== "verified" ||
      !p.price_minor ||
      p.price_minor <= 0 ||
      p.id <= 0 ||
      !p.image_url ||
      p.org_only ||
      !p.allowed_channels?.includes("retail") ||
      excluded(p.title_fa) ||
      Number(p.variant_count) > 1
    )
      continue;
    // Supplier list prices aren't a previous retail price. Allow only an explicit public old price.
    items.set(p.id, {
      id: p.id,
      slug: p.slug,
      name: p.title_fa,
      description: "",
      price_minor: p.price_minor,
      purchasable: true,
      image_url: p.image_url,
      original_price_minor: p.original_price_minor,
    });
  }
  return [...items.values()];
}

export async function publicHome() {
  const [tree, pool, brands, content, campaigns] = await Promise.all([
    read<{ items: TaxNode[] }>("storefront/taxonomy"),
    products(),
    read<{
      items: { name: string; product_count: number; logo_url?: string }[];
    }>("storefront/brands"),
    read<{ content: { blocks: ContentBlock[] } }>("content/pages/homepage"),
    read<{ items: { title: string; body: string; button_label: string; link: string; image_url: string; ends_at: string }[] }>("site-campaigns"),
  ]);
  if (!tree && !pool) throw new Error("Public catalog unavailable");
  const cats = flatCategories(tree?.items ?? [])
    .filter((c) => c.product_count >= 20 && !excluded(c.name + c.slug))
    .sort((a, b) => b.product_count - a.product_count);
  const groups = await Promise.all(
    cats.slice(0, 6).map(async (c) => ({ c, items: await products(c.slug) })),
  );
  const deals = (pool ?? []).filter(
    (p) => (p.original_price_minor ?? 0) > p.price_minor!,
  );
  const used = new Set(
    deals.length >= 4 ? deals.slice(0, 12).map((p) => p.id) : [],
  );
  const rails = groups
    .flatMap(({ c, items }) => {
      const selected = (items ?? [])
        .filter((p) => !used.has(p.id))
        .slice(0, 12);
      if (selected.length < 4) return [];
      selected.forEach((p) => used.add(p.id));
      return [{ c, items: selected }];
    })
    .slice(0, 3);
  const logos = (brands?.items ?? []).flatMap((b) => {
    const src = b.logo_url || brandLogo(b.name)?.src;
    return b.product_count > 0 && src && !excluded(b.name)
      ? [{ name: b.name, src }]
      : [];
  });
  const slides = (content?.content?.blocks ?? [])
    .filter(
      (b) =>
        b.enabled &&
        b.type === "hero" &&
        b.image_url &&
        /^\/(search|category|products)([/?]|$)/.test(b.link) &&
        !excluded(
          [b.title, b.body, b.link, b.button_label, b.image_url].join(" "),
        ) &&
        !/بازار کامل خانه و دیجیتال/.test(b.title),
    )
    .map((b) => ({
      title: b.title,
      body: b.body,
      label: b.button_label || "مشاهده",
      link: b.link,
      image: b.image_url,
    }));
  // Timed campaigns first; the end time is checked again because this response may come from the short cache.
  slides.unshift(...(campaigns?.items ?? []).filter((c) => Date.parse(c.ends_at) > Date.now() && !excluded([c.title, c.body].join(" ")))
    .map((c) => ({ title: c.title, body: c.body, label: c.button_label, link: c.link, image: c.image_url })));
  slides.push({
    title: "بازار آنلاین کالاهای روزانه‌ی خانه",
    body: "کالاها را جست‌وجو کنید و قیمت فروشندگان را مقایسه کنید.",
    label: "مشاهده دسته‌ها",
    link: "/category",
    // Real category photo (nuts): the stock hero.webp shows headphones and a smartwatch, which the shop does not sell yet.
    image: cats.find((c) => c.slug === "nuts-local")?.image_url || "/stitch/home/campaign-grocery.webp",
  });
  if (slides.length === 1)
    slides.push({
      title: "خرید روزانه، از جست‌وجو تا تحویل",
      body: "از میان دسته‌های فروشگاه، خریدتان را شروع کنید.",
      label: "جستجوی کالا",
      link: "/search",
      image: "/stitch/home/campaign-grocery.webp",
    });
  return {
    cats,
    rails,
    logos,
    slides,
    deals: deals.length >= 4 ? deals.slice(0, 12) : [],
    failed: !tree || !pool || groups.some((g) => !g.items),
  };
}

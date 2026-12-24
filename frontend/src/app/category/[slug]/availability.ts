import { publicCache } from "@/lib/public-cache";
import "server-only";
import { cache } from "react";

type Category = {
  slug: string;
  name_fa: string;
  product_count: number;
  status: "coming_soon" | "active";
  test_only?: boolean;
};

const statusCache = publicCache<Category | null>(256);
export const availability = cache((slug: string) =>
  statusCache(slug, async () => {
    const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
    const res = await fetch(
      origin + "/api/v1/catalog/infra/status/" + encodeURIComponent(slug),
      { cache: "no-store", signal: AbortSignal.timeout(10000) },
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("دریافت وضعیت دسته ناموفق بود");
    const data: Category = await res.json();
    if (!data?.slug) throw new Error("Incomplete category status");
    return data;
  }),
);

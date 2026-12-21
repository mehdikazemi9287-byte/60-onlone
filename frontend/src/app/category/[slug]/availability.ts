import "server-only";
import { cache } from "react";

type Category = {
  slug: string;
  name_fa: string;
  product_count: number;
  status: "coming_soon" | "active";
};
export const availability = cache(
  async (slug: string): Promise<Category | null> => {
    const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
    const res = await fetch(
      origin + "/api/v1/catalog/infra/status/" + encodeURIComponent(slug),
      { cache: "no-store", signal: AbortSignal.timeout(10000) },
    );
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("دریافت وضعیت دسته ناموفق بود");
    return res.json();
  },
);

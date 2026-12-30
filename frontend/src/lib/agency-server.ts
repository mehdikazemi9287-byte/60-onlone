import "server-only";
import { cache } from "react";
import type { AgencyMeta, Opportunity, Province } from "./agency";
const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
async function get<T>(path: string): Promise<T | null> {
  const res = await fetch(origin + "/api/v1/agency" + path, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("دریافت فرصت‌های نمایندگی ناموفق بود");
  return res.json();
}
export const serverOpportunities = cache(async (province?: string) =>
  get<AgencyMeta & { items: Opportunity[] }>("/opportunities" + (province ? "?province=" + encodeURIComponent(province) : "")));
export const serverOpportunity = cache(async (id: string) =>
  /^[1-9]\d{0,14}$/.test(id) ? get<{ opportunity: Opportunity; provinces: Province[] }>("/opportunities/" + id) : null);

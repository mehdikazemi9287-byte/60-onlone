// Homepage merchandising rules (owner 2026-12-13: «ترتیب و چیدمان را مثل یک فروشگاه حرفه‌ای ببین»).
// One place for: the season/occasion calendar, the «marginal» product list that never goes in top rows,
// the daily-needs categories and the row-selection rule. Data is always the real catalog; nothing here invents items.
import type { Product } from "@/lib/types";
import { diversify, hasImage, retail } from "./HomeSections";

/** Season / occasion calendar in the Persian (Jalali) calendar. Add Nowruz / Ramadan entries here, nowhere else. */
export type Season = {
  key: string;
  /** Jalali month (1–12) and inclusive day range */
  month: number; from: number; to: number;
  rowTitle: string; packTitle: string;
  /** category name/slug pattern of the season's products */
  cats: RegExp;
  /** brand shown first inside the season row */
  leadBrand?: string;
  /** pack occasion/title pattern */
  packs: RegExp;
};
export const SEASONS: Season[] = [
  { key: "yalda", month: 9, from: 1, to: 30, rowTitle: "ویژه‌ی شب یلدا", packTitle: "پک‌های آماده‌ی یلدا",
    cats: /آجیل|خشکبار|شیرینی|میوه(\s|‌)?ی? ?خشک|nuts|dried|sweet/i, leadBrand: "تواضع", packs: /یلدا|yalda/i },
];
export const DEFAULT_PACK_TITLE = "پک‌های آماده‌ی خانوار";

function jalali(d: Date): { month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US-u-ca-persian", { month: "numeric", day: "numeric", timeZone: "Asia/Tehran" }).formatToParts(d);
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { month: n("month"), day: n("day") };
}
export function currentSeason(d = new Date()): Season | null {
  const j = jalali(d);
  return SEASONS.find((s) => s.month === j.month && j.day >= s.from && j.day <= s.to) ?? null;
}

/** Marginal items (sauces, condiments, spices, pickles, niche specialties) never appear in the top rows. */
export const MARGINAL_CATEGORIES = /سس|چاشنی|ادویه|ترشی|شور|سرکه|کنسرو|sauce|condiment|spice/i;
export const MARGINAL_NAMES = /سس|چاشنی|ادویه|مایونز|کچاپ|خردل|ترشی|خیارشور|سرکه|پنیر بز/;
export const isMarginal = (p: Product) => MARGINAL_NAMES.test(p.name) || MARGINAL_CATEGORIES.test(`${p.category?.name ?? ""} ${p.category?.slug ?? ""}`);

/** Daily household needs (supermarket staples). */
export const DAILY_CATEGORIES = /لبنیات|شیر(?!ینی)|ماست|پنیر|روغن|برنج|حبوبات|ماکارونی|قند|شکر|چای|اساسی|خواربار|dairy|oil|rice|legume|grocery/i;

/** Contracted partner brands, in this order (owner 2026-12-13). Adding a brand creates an obligation. */
export const PARTNER_BRANDS = ["گلستان", "طبیعت", "میهن", "آریا", "تواضع", "پویا پروتئین", "مهیا پروتئین"] as const;

/**
 * Row selection: real photo (and the card-quality gate when its verdict is ready), full name, no marginal item,
 * best-sellers first, priced before quote-only, then one item per near-duplicate family with category variety.
 */
export function pickRow(list: Product[], limit: number, opts: { good?: Set<string> | null; best?: Set<number>; skip?: Set<number>; pins?: Product[] } = {}): Product[] {
  const { good, best, skip, pins = [] } = opts;
  const ok = (p: Product) => retail(p) && hasImage(p) && (!good || good.has(p.image_url!)) && p.name.trim().length >= 6 && !isMarginal(p);
  const rank = (p: Product) => (best?.has(p.id) ? 0 : 2) + (p.purchasable && p.price_minor ? 0 : 1);
  const sorted = list.filter(ok).map((p, i) => ({ p, i })).sort((a, b) => rank(a.p) - rank(b.p) || a.i - b.i).map((x) => x.p);
  const pinned = pins.filter((p) => retail(p) && hasImage(p)).slice(0, limit);
  const used = new Set([...(skip ?? []), ...pinned.map((p) => p.id)]);
  return [...pinned, ...diversify(sorted, limit - pinned.length, used)];
}

/** Lead brand first, keeping each group's own order. */
export function leadFirst(list: Product[], brand?: string): Product[] {
  if (!brand) return list;
  const n = (s?: string) => (s ?? "").replace(/[‌\s]+/g, " ").trim();
  return [...list.filter((p) => n(p.brand) === n(brand)), ...list.filter((p) => n(p.brand) !== n(brand))];
}

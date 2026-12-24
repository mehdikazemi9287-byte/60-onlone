// Official brand logos for the storefront (homepage «برندهای شصت‌آنلاین» and brand chips).
//
// RULE (AGENTS.md §9): only the brand's OFFICIAL logo file may be listed here — taken from the brand's own
// site or supplied by the brand/supplier — saved under frontend/public/brands/logos/. Never a drawn, AI-made
// or look-alike logo. Record the source next to each entry so it can be re-checked.
//
// Brands with no entry fall back to a real product photo of that brand (API `image_url`), then to a monogram.

export type BrandLogo = { src: string; source: string };

export const BRAND_LOGOS: Record<string, BrandLogo> = {
  "طبیعت": { src: "/brands/logos/tabiat.svg", source: "https://tabiatsabz.ir/wp-content/uploads/2025/08/logo-svg-1.svg (sent by owner 2026-12-02)" },
};

const norm = (s: string) => s.replace(/[‌\s]+/g, " ").replace(/ي/g, "ی").replace(/ك/g, "ک").trim();

export function brandLogo(name: string): BrandLogo | null {
  const key = norm(name);
  for (const [k, v] of Object.entries(BRAND_LOGOS)) if (norm(k) === key) return v;
  return null;
}

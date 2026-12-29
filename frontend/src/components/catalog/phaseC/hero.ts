// Listing header (owner 2026-12-29): every list page says what it is, on full colour like the homepage banners.
type Hero = { title: string; line: string; tone: string; art?: string };

const ART = "/stitch/home/art-";
const SORT: Record<string, Hero> = {
  relevance: { title: "همه کالاها", line: "خانه، سوپرمارکت و دیجیتال در یک جا", tone: "#2455d6,#0b2a7a", art: "main" },
  best_selling: { title: "پرفروش‌ترین‌ها", line: "کالاها به ترتیب فروش", tone: "#d9480f,#7c2500", art: "supermarket" },
  discount: { title: "بیشترین تخفیف", line: "کالاهای تخفیف‌دار اول", tone: "#e0364f,#8f0f2c", art: "nuts" },
  newest: { title: "تازه‌رسیده‌ها", line: "جدیدترین کالاهای فروشگاه", tone: "#7c3aed,#3b1277", art: "daily" },
  price_asc: { title: "ارزان‌ترین‌ها", line: "از کمترین قیمت", tone: "#0e9f6e,#04533c", art: "daily" },
  price_desc: { title: "گران‌ترین‌ها", line: "از بیشترین قیمت", tone: "#1e3a52,#0c2538", art: "main" },
};
/** Art is used only where the pictured goods belong to the category. */
const CATEGORY: [prefix: string, tone: string, art?: string][] = [
  ["supermarket", "#0e9f6e,#04533c", "supermarket"],
  ["nuts-local", "#e0364f,#8f0f2c", "nuts"],
  ["home-kitchen", "#0a93b0,#05506b", "daily"],
  ["cleaning-hygiene", "#0a93b0,#05506b"],
  ["beauty-health", "#c0267a,#6d0f45"],
  ["books-stationery", "#d97706,#7a3e00"],
];

export function hero(sort: string, category: string, categoryName: string | undefined, term: string): Hero {
  const by = SORT[sort] ?? SORT.relevance;
  if (category) {
    const hit = CATEGORY.find(([c]) => category === c || category.startsWith(c + "--"));
    return {
      title: categoryName ?? by.title,
      line: sort === "relevance" ? "کالاهای این دسته" : by.title,
      tone: hit?.[1] ?? "#2455d6,#0b2a7a",
      art: hit?.[2] && ART + hit[2] + ".webp",
    };
  }
  if (term) return { title: "نتایج «" + term + "»", line: "جستجو در همهٔ کالاها", tone: "#1e3a52,#0c2538" };
  return { ...by, art: by.art && ART + by.art + ".webp" };
}

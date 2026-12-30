import { Catalog } from "@/components/catalog/phaseC/Catalog";
import { query, type Params } from "@/components/catalog/phaseC/contracts";
import { hero } from "@/components/catalog/phaseC/hero";
import { site } from "@/lib/server-catalog";
export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<Params> };
export async function generateMetadata({ searchParams }: Props) {
  const p = query(await searchParams);
  const term = p.get("q") || p.get("category") || "کالاها";
  const sort = p.get("sort");
  // «پرفروش‌ترین‌ها» and the other sorted lists carry their own name in the tab, same as the page heading.
  const listing = sort && !p.get("q") && !p.get("category") ? hero(sort, "", undefined, "").title : null;
  return {
    title: listing ?? "جستجوی " + term,
    description: "مشاهده و مقایسه نتایج " + term + " در شصت‌آنلاین",
    robots: { index: false, follow: true },
    alternates: { canonical: site + "/search" + (p.size ? "?" + p : "") },
  };
}
export default async function Search({ searchParams }: Props) {
  return <Catalog input={await searchParams} />;
}

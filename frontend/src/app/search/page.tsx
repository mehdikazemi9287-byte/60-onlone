import { Catalog } from "@/components/catalog/phaseC/Catalog";
import { query, type Params } from "@/components/catalog/phaseC/contracts";
import { site } from "@/lib/server-catalog";
export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<Params> };
export async function generateMetadata({ searchParams }: Props) {
  const p = query(await searchParams);
  const term = p.get("q") || p.get("category") || "کالاها";
  return {
    title: "جستجوی " + term,
    description: "مشاهده و مقایسه نتایج " + term + " در شصت‌آنلاین",
    robots: { index: false, follow: true },
    alternates: { canonical: site + "/search" + (p.size ? "?" + p : "") },
  };
}
export default async function Search({ searchParams }: Props) {
  return <Catalog input={await searchParams} />;
}

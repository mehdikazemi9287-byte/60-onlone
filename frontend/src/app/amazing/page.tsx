// «شگفت‌انگیزها» in the homepage's own look (owner 2026-12-29): same deals, same cards, same width.
import type { Metadata } from "next";
import Link from "next/link";
import { Flame } from "lucide-react";
import { homeShelves } from "@/lib/home-shelves";
import { Card } from "@/components/home/ShopHome";
import { TestTag } from "@/components/catalog/TestTag";

export const revalidate = 0;

export async function generateMetadata(): Promise<Metadata> {
  const { deals } = await homeShelves();
  return {
    title: "شگفت‌انگیز شصتی",
    description: "پیشنهادهای تخفیف‌دار شصت‌آنلاین",
    alternates: { canonical: "https://60online.ir/amazing" },
    // Sample discounts must not reach search results.
    robots: deals.sample ? { index: false, follow: true } : undefined,
  };
}

export default async function AmazingPage() {
  const { deals } = await homeShelves();
  return (
    <div dir="rtl" className="bg-white text-st-navy">
      <div className="mx-auto flex w-full max-w-[1336px] flex-col gap-4 px-4 py-4 sm:px-6 md:py-6 lg:px-8">
        <section aria-labelledby="amazing-title" className="flex flex-col gap-4 rounded-st-lg bg-st-orange p-4 md:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Flame className="h-8 w-8" aria-hidden />
            <h1 id="amazing-title" className="text-st-h-lg">شگفت‌انگیز شصتی</h1>
            {deals.sample && <TestTag label="تخفیف‌ها نمونه است" />}
          </div>
          {deals.items.length > 0
            ? <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">{deals.items.map((p) => <Card key={p.id} p={p} cols={6} deal fill />)}</ul>
            : <p className="rounded-st bg-white p-4 text-st-body">الان پیشنهاد تخفیف‌داری نداریم.</p>}
        </section>
        <Link href="/search" className="inline-flex min-h-11 items-center self-start rounded-st border border-st-navy px-6 text-st-label-lg">دیدن همهٔ کالاها</Link>
      </div>
    </div>
  );
}

import { Suspense } from "react";
import CategoryLoading from "./CategoryLoading";
import { availability } from "./availability";
import { Catalog } from "@/components/catalog/phaseC/Catalog";
import type { Params } from "@/components/catalog/phaseC/contracts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { site } from "@/lib/server-catalog";
// Render per request. Only anonymous data loaders share results.
export const revalidate = 0;

const fa = (n: number) => n.toLocaleString("fa-IR");

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const c = await availability(slug);
  if (!c) return { title: "دسته یافت نشد", robots: { index: false } };
  if (!c.product_count)
    return {
      alternates: {
        canonical: site + "/category/" + encodeURIComponent(c.slug),
      },
      description: "اطلاع از شروع عرضهٔ " + c.name_fa + " در شصت‌آنلاین",
      title: c.name_fa + " — به‌زودی",
      robots: { index: false },
    };
  const canonical = site + "/category/" + encodeURIComponent(c.slug);
  // Real name + real count only (taxonomy API); short enough for a search snippet.
  const description = `خرید ${c.name_fa} در شصت‌آنلاین — ${fa(c.product_count)} کالا با قیمت فقط از پیشنهادهای تأییدشدهٔ فروشندگان.`;
  return {
    title: `خرید ${c.name_fa}`,
    description,
    alternates: { canonical },
    // Only test goods so far: reachable, but not for search engines.
    ...(c.test_only ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title: `خرید ${c.name_fa}`,
      description,
      url: canonical,
      locale: "fa_IR",
      type: "website",
    },
  };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Params>;
}) {
  const { slug } = await params;
  if (!(await availability(slug))) notFound();
  return (
    <Suspense fallback={<CategoryLoading />}>
      <Catalog slug={slug} input={await searchParams} />
    </Suspense>
  );
}

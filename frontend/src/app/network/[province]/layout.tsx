import type { Metadata } from "next";
import { provinceDetail } from "./province-data";

type Params = Promise<{ province: string }>;
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const data = await provinceDetail((await params).province);
  return {
    title: `فروشگاه‌های طرف قرارداد استان ${data.name}`,
    description: `فهرست و نقشهٔ فروشگاه‌های زنجیره‌ای و صنفی طرف قرارداد شصت‌آنلاین در استان ${data.name}.`,
    alternates: { canonical: `/network/${encodeURIComponent(data.slug)}` },
  };
}

export default async function Layout({ children, params }: { children: React.ReactNode; params: Params }) {
  await provinceDetail((await params).province);
  return children;
}

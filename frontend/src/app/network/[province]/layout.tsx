import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ province: string }> }): Promise<Metadata> {
  const { province } = await params;
  const name = decodeURIComponent(province);
  return {
    title: `فروشگاه‌های طرف قرارداد ${name}`,
    description: `فهرست و نقشهٔ فروشگاه‌های زنجیره‌ای و صنفی طرف قرارداد شصت‌آنلاین در ${name}.`,
    alternates: { canonical: `/network/${province}` },
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

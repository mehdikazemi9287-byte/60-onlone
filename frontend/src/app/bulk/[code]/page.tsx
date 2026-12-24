import BulkOrderCase from "@/components/bulk/BulkOrderCase";
export const metadata = { title: "پیگیری سفارش عمده", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <main dir="rtl" className="container-page max-w-4xl py-8"><BulkOrderCase code={code} /></main>;
}

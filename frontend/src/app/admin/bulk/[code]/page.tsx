import { AdminBulkCase } from "@/components/bulk/AdminBulk";
export const metadata = { title: "پرونده‌ی سفارش عمده | 60Online", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <div className="container-wide py-6"><AdminBulkCase code={code} /></div>;
}

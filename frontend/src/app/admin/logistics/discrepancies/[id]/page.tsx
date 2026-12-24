import { DiscrepancyReport } from "@/components/stitch/logistics/Discrepancy";

export const metadata = { title: "صورت‌جلسهٔ مغایرت | 60Online", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DiscrepancyReport id={id} />;
}

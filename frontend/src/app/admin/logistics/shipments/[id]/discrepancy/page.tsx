import { DiscrepancyForm } from "@/components/stitch/logistics/Discrepancy";

export const metadata = { title: "ثبت مغایرت تحویل | 60Online", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DiscrepancyForm id={id} />;
}

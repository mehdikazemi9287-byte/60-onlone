import { ExitPermit } from "@/components/stitch/logistics/ShipmentDocs";

export const metadata = { title: "حوالهٔ خروج انبار | 60Online", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ExitPermit scope="supplier" id={id} />;
}

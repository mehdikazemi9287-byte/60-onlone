import { DriverSlip } from "@/components/stitch/logistics/ShipmentDocs";

export const metadata = { title: "برگهٔ تحویل راننده | 60Online", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DriverSlip scope="supplier" id={id} />;
}

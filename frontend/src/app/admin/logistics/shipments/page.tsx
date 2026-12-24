import { ShipmentList } from "@/components/stitch/logistics/ShipmentList";

export const metadata = { title: "مرسوله‌ها و اسناد حمل | 60Online", robots: { index: false, follow: false } };

export default function Page() {
  return <ShipmentList scope="admin" />;
}

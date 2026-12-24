import { ShipmentList } from "@/components/stitch/logistics/ShipmentList";

export const metadata = { title: "مرسوله‌ها و اسناد حمل | پنل تأمین‌کننده", robots: { index: false, follow: false } };

export default function Page() {
  return <ShipmentList scope="supplier" />;
}

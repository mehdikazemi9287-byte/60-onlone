import { DiscrepancyList } from "@/components/stitch/logistics/Discrepancy";

export const metadata = { title: "پرونده‌های مغایرت بارنامه | 60Online", robots: { index: false, follow: false } };

export default function Page() {
  return <DiscrepancyList />;
}

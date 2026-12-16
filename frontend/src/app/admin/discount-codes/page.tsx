import { AdminDiscountCodes } from "@/components/admin/AdminDiscountCodes";

export const metadata = { title: "کدهای تخفیف | 60Online", robots: { index: false, follow: false } };

export default function Page() {
  return <div className="container-wide py-6"><AdminDiscountCodes /></div>;
}

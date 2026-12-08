import { AdminPackCatalogs } from "@/components/stitch/orgcat/AdminPackCatalogs";

export const metadata = { title: "کاتالوگ‌های فصلی سبدهای آماده | 60Online", robots: { index: false, follow: false } };

export default function Page() {
  return <div className="container-wide py-6"><AdminPackCatalogs /></div>;
}

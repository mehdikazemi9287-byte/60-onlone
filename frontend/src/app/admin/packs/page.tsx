import Link from "next/link";
import { AdminPacks } from "@/components/admin/CommerceAdmin";

export const metadata = { title: "مدیریت سبدهای آماده | 60Online", robots: { index: false, follow: false } };

export default function Page() {
  return (
    <div className="container-wide py-6">
      <p className="mb-3 text-sm"><Link href="/admin/packs/catalogs" className="font-bold text-mm-blue">کاتالوگ‌های فصلی سبدهای آماده (یلدا، نوروز، …) و درخواست‌های کاتالوگ ←</Link></p>
      <AdminPacks />
    </div>
  );
}

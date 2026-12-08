import { AdminBulkQueue } from "@/components/bulk/AdminBulk";
export const metadata = { title: "صف سفارش عمده و استعلام‌ها | 60Online", robots: { index: false, follow: false } };
export default function Page() { return <div className="container-wide py-6"><AdminBulkQueue /></div>; }

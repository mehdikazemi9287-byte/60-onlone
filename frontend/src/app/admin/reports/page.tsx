// Stitch 68 platform ledger/report view; same API (/admin/reports/overview) the old AdminDirectory kind="reports" used.
import AdminLedger from "@/components/stitch/ops/AdminLedger";
export const metadata = { title: "گزارش‌های مالی و مدیریتی | 60Online", robots: { index: false, follow: false } };
export default function Page(){return <AdminLedger/>}

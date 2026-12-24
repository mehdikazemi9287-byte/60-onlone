import BulkUpload from "@/components/organization/BulkUpload";
// Stitch 182/183 — org panel only (PanelShell gates purchasing roles; the server enforces organization prices too).
export const metadata = { title: "ثبت سفارش عمده با فایل اکسل — پنل سازمانی", robots: { index: false, follow: false } };
export default function Page() { return <BulkUpload />; }

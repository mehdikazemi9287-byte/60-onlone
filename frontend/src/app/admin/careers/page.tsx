import { AdminCareers } from "@/components/careers/AdminCareers";

export const metadata = { title: "درخواست‌های همکاری و استخدام | 60Online", robots: { index: false, follow: false } };

export default function Page() {
  return <div className="container-wide py-6"><AdminCareers /></div>;
}

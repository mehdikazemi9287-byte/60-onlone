import { StaffBenefits } from "@/components/stitch/staff-benefits/StaffBenefits";
export const metadata = { title: "مزایای من | 60Online", robots: { index: false, follow: false } };
// Stitch 81/82/84. The previous MyBenefits (components/procurement/Benefits.tsx) stays in place unused here; OrgBenefits still uses that file.
export default function Page() { return <div className="container-page py-6"><StaffBenefits /></div>; }

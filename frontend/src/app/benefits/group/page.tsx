import { GroupOrderPage } from "@/components/stitch/orgcat/GroupOrder";

// Stitch 85 — staff group order with colleagues (backend: migration 0089, app/api/v1/orgcat.py). Private page.
export const metadata = { title: "سفارش گروهی همکاران | 60Online", robots: { index: false, follow: false } };
export default function Page() { return <GroupOrderPage />; }

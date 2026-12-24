import { SellerShell } from "@/components/seller/SellerShell";
export const metadata = { robots: { index: false, follow: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <SellerShell>{children}</SellerShell>; }

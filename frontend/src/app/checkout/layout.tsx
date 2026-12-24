import type { Metadata } from "next";
import { PRIVATE_PAGE } from "@/lib/seo";
export const metadata: Metadata = { title: "تسویه‌حساب", ...PRIVATE_PAGE };
// Stitch 162/163 (2026-12-07): warm cream canvas behind cart and checkout.
export default function Layout({ children }: { children: React.ReactNode }) { return <div className="bg-warm-cream">{children}</div>; }

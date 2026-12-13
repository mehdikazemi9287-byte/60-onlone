import type { Metadata } from "next";
import { PRIVATE_PAGE } from "@/lib/seo";

// Invite links are personal: never indexed.
export const metadata: Metadata = { title: "پیوستن با کد دعوت", ...PRIVATE_PAGE };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

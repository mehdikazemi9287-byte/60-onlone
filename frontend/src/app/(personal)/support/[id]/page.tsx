// Stitch 87 — one ticket's conversation. Implementation: components/stitch/support/SupportConversation.tsx
import { notFound } from "next/navigation";
import SupportConversation from "@/components/stitch/support/SupportConversation";

export const metadata = { title: "گفتگوی تیکت پشتیبانی | شصت‌آنلاین", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const raw = (await params).id;
  if (!/^\d{1,12}$/.test(raw)) notFound();
  return <SupportConversation id={Number(raw)} />;
}

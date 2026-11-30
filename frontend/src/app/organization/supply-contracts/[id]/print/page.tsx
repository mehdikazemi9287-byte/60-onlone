import { RecurringContract } from "@/components/stitch/logistics/Contracts";

export const metadata = { title: "پیش‌نویس قرارداد تأمین دوره‌ای | 60Online", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RecurringContract id={id} />;
}

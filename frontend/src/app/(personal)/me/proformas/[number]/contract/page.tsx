import { ProformaContract } from "@/components/stitch/logistics/Contracts";

export const metadata = { title: "پیش‌نویس قرارداد پیش‌فاکتور | 60Online", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  return <ProformaContract number={number} />;
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import type { ChainDetail } from "@/lib/network";

// Validate the public route on the server, before serving a client-side error page.
const detail = cache(async (slug: string): Promise<ChainDetail> => {
  const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
  const res = await fetch(`${origin}/api/v1/network/chains/${encodeURIComponent(slug)}`, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error("دریافت اطلاعات شبکه ناموفق بود");
  return res.json();
});

type Params = Promise<{ slug: string }>;
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const data = await detail((await params).slug);
  return {
    title: `شعب ${data.name} در شبکهٔ شصت‌آنلاین`,
    description: `شعبه‌های ${data.name} که با شصت‌آنلاین طرف قرارداد هستند، به تفکیک استان.`,
    alternates: { canonical: `/network/chain/${encodeURIComponent(data.slug)}` },
  };
}

export default async function Layout({ children, params }: { children: React.ReactNode; params: Params }) {
  await detail((await params).slug);
  return children;
}

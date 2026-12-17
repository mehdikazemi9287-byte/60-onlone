import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const name = decodeURIComponent(slug);
  return {
    title: `شعب ${name} در شبکهٔ شصت‌آنلاین`,
    description: `شعبه‌های ${name} که با شصت‌آنلاین طرف قرارداد هستند، به تفکیک استان.`,
    alternates: { canonical: `/network/chain/${slug}` },
  };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}

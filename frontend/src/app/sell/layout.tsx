import HamkariLink from "@/components/hamkari/HamkariLink";
export const metadata = { title: "ساخت غرفه", description: "غرفهٔ رایگان بساز و به سازمان‌ها و مشتری‌های سراسر ایران بفروش.",
  alternates: { canonical: "https://60online.ir/sell" } };
export default function Layout({ children }: { children: React.ReactNode }) { return <>{children}<HamkariLink /></>; }

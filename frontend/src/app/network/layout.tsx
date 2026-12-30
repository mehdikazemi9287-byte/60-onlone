import HamkariLink from "@/components/hamkari/HamkariLink";
export const metadata = {
  title: "شبکهٔ فروشگاه‌های طرف قرارداد",
  description: "شعبه‌های فروشگاه‌های زنجیره‌ای که با شصت‌آنلاین قرارداد فعال دارند، به تفکیک استان، شهر و حوزه.",
  alternates: { canonical: "https://60online.ir/network" },
};
export default function Layout({ children }: { children: React.ReactNode }) { return <>{children}<HamkariLink /></>; }

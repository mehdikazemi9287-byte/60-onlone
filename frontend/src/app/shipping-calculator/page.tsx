import type { Metadata } from "next";
import ShippingCalculator from "@/components/stitch/logistics/ShippingCalculator";

// Stitch 54 — public shipping cost estimator. Main text is server-rendered; the calculator calls the public
// POST /api/v1/shipping/quote (no internal carrier cost is returned). All prices are labelled «برآورد».
export const metadata: Metadata = {
  title: "محاسبه‌گر وزن و هزینهٔ حمل | شصت‌آنلاین",
  description: "برآورد وزن قابل‌محاسبه، حجم و هزینهٔ ارسال بسته‌ها با شرکت‌های حمل فعال شصت‌آنلاین بر اساس مبدأ، مقصد و ابعاد بسته.",
  alternates: { canonical: "/shipping-calculator" },
};

export default function Page() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 md:pt-10" dir="rtl">
      <header className="mb-6 rounded-2xl border border-line bg-white p-5 md:p-7">
        <p className="mb-1 inline-flex rounded-full bg-mm-blue/10 px-2.5 py-0.5 text-[11px] font-bold text-mm-blue">ابزار لجستیک</p>
        <h1 className="text-xl font-black leading-9 text-neutral-900 md:text-2xl">محاسبه‌گر وزن بار و هزینهٔ حمل شصت‌آنلاین</h1>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-neutral-600">
          مبدأ، مقصد و ابعاد بسته‌ها را وارد کنید تا وزن قابل‌محاسبه (بیشینهٔ وزن واقعی و وزن حجمی) و هزینهٔ ارسال با هر شرکت حمل فعال
          محاسبه شود. مبالغ برآورد است و هزینهٔ قطعی هنگام صدور بارنامه تعیین می‌شود.
        </p>
      </header>
      <ShippingCalculator />
    </main>
  );
}

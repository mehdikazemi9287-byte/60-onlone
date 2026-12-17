import { Suspense } from "react";
// Stitch 2026-12-13 «پک‌ها» page; the previous PackStudio component is kept in the repo, only the route switched.
import { PacksPage } from "@/components/packs/PacksPage";
export const metadata = { title: "پک‌های یلدا و خانوار و پک‌ساز", description: "پک‌های آماده‌ی یلدا، خانوار و مناسبتی از کالاهای واقعی شصت‌آنلاین؛ یا در پک‌ساز پک اختصاصی خودت را بساز و پس از تأیید به سبد خرید اضافه کن.",
  alternates: { canonical: "https://60online.ir/pack-builder" } };
export default function Page() {
  return (
    <div className="bg-[#F9F9F9]">
      <div className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 md:py-8 lg:px-8" dir="rtl">
        <Suspense><PacksPage /></Suspense>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import BulkLandingStitch from "@/components/bulk/BulkLandingStitch";

// /bulk — «سفارش عمده و مراسم»: one door for ولیمه، عروسی، نذری، افطاری، بسته‌ی پرسنل و هر خرید عمده.
// Intro is server-rendered; the form is a client island (docs/specs/BULK-ORDER-SCENARIO-2026-12-07-FA.md, stage 1).
// 2026-12-13: layout of Stitch _7 (components/bulk/BulkLandingStitch.tsx); the previous layout is kept in
// components/bulk/BulkLandingV1.tsx. Form, API and flow unchanged.
// 2026-12-08 wave 2: look of Stitch 156 (desktop) / 157 (mobile), warm palette; the approved flow is unchanged.
// Not taken from the design: the public list of items with tiered prices (prices are never shown to visitors here;
// the server prices each line after sign-in), «تخفیف پلکانی تا ۱۸٪», «پاسخ در کمتر از ۲ ساعت» and the phone number.
export const metadata: Metadata = {
  title: { absolute: "سفارش عمده برای مراسم و مجموعه‌ها | شصت‌آنلاین" },
  description: "خرید عمده برای ولیمه، عروسی، نذری، افطاری، هیئت و بسته‌ی پرسنل: فهرست را بنویسید، قیمت را همان لحظه یا پس از استعلام ببینید و با شماره‌ی پیگیری دنبال کنید.",
  alternates: { canonical: "/bulk" },
};

export default function BulkPage() {
  return <BulkLandingStitch />;
}

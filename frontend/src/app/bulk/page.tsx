import type { Metadata } from "next";
import BulkOrder from "@/components/bulk/BulkOrder";

// /bulk — «سفارش عمده و مراسم»: one door for ولیمه، عروسی، نذری، افطاری، بسته‌ی پرسنل و هر خرید عمده.
// Intro is server-rendered; the form is a client island (docs/specs/BULK-ORDER-SCENARIO-2026-12-07-FA.md, stage 1).
export const metadata: Metadata = {
  title: { absolute: "سفارش عمده برای مراسم و مجموعه‌ها | شصت‌آنلاین" },
  description: "خرید عمده برای ولیمه، عروسی، نذری، افطاری، هیئت و بسته‌ی پرسنل: فهرست را بنویسید، قیمت را همان لحظه یا پس از استعلام ببینید و با شماره‌ی پیگیری دنبال کنید.",
  alternates: { canonical: "/bulk" },
};

const STEPS: [string, string][] = [
  ["فهرست بنویسید", "کالا را از فروشگاه انتخاب کنید یا نامش را بنویسید؛ برند دلخواه و تعداد را هم بگویید."],
  ["قیمت را ببینید", "کالاهای قیمت‌دار همان لحظه حساب می‌شوند؛ برای بقیه استعلام می‌گیریم."],
  ["با شماره‌ی پیگیری دنبال کنید", "هر تغییر در پرونده‌تان را در همین سایت می‌بینید."],
];

export default function BulkPage() {
  return (
    <main dir="rtl" className="container-page max-w-5xl py-8">
      <h1 className="text-2xl md:text-3xl font-black leading-relaxed">سفارش عمده برای مراسم و مجموعه‌ها</h1>
      <p className="mt-3 text-gray-600 leading-8">
        برای ولیمه، عروسی، نذری، افطاری، ختم، هیئت و مسجد، یا بسته‌ی پرسنل، فهرست خریدتان را یک‌جا ثبت کنید.
        انبار نداریم و هر سفارش مستقیم از تأمین‌کننده‌ی طرف قرارداد تهیه می‌شود.
      </p>
      <ol className="mt-6 grid gap-3 sm:grid-cols-3">
        {STEPS.map(([t, d], i) => (
          <li key={t} className="card p-4">
            <p className="font-bold">{["۱", "۲", "۳"][i]}. {t}</p>
            <p className="mt-1 text-sm text-gray-600 leading-7">{d}</p>
          </li>
        ))}
      </ol>
      <BulkOrder />
    </main>
  );
}

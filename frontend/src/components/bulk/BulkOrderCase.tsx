"use client";

// Customer view of one «سفارش عمده» case (GET /bulk-orders/<code>, owner-only). Staff view reuses the table via props.
import Link from "next/link";
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { CaseExtras } from "@/components/bulk/CaseExtras";
import { useAuth } from "@/lib/auth-context";
import { faDate, formatPrice, toPersianNum } from "@/lib/utils";

export type CaseLine = { line_no: number; title_fa: string; product_slug: string | null; brand_preference: string | null;
  substitution_fa: string; quantity: number; unit: string | null; price_kind: string; price_kind_fa: string;
  price_source: string | null; unit_price_minor: number | null; line_total_minor: number | null };
export type BulkCase = { tracking_code: string; buyer_kind_fa: string; group_name: string | null; occasion_fa: string;
  need_date: string | null; city: string | null; note: string | null; status: string; status_fa: string;
  shop?: { slug: string | null; title: string } | null; staff_message: string | null; created_at: string; lines: CaseLine[];
  summary: { all_priced: boolean; total_minor: number | null; priced_subtotal_minor: number; inquiry_count: number; excludes: string };
  events: { event_type: string; to_status: string | null; message: string | null; created_at: string }[];
  customer?: { phone: string | null; full_name: string | null } };

export function CaseTable({ c }: { c: BulkCase }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr className="text-gray-500 text-xs"><th className="p-2 text-start">کالا</th><th className="p-2">تعداد</th>
          <th className="p-2">نوع قیمت</th><th className="p-2">قیمت واحد</th><th className="p-2">جمع</th></tr></thead>
        <tbody className="divide-y">
          {c.lines.map((l) => (
            <tr key={l.line_no}>
              <td className="p-2">{l.product_slug ? <Link className="text-blue-700" href={"/products/" + l.product_slug}>{l.title_fa}</Link> : l.title_fa}
                <span className="block text-xs text-gray-500">{[l.brand_preference && "برند: " + l.brand_preference, l.substitution_fa].filter(Boolean).join(" · ")}</span></td>
              <td className="p-2 text-center">{toPersianNum(l.quantity)}{l.unit ? " " + l.unit : ""}</td>
              <td className="p-2 text-center">{l.price_kind_fa}</td>
              <td className="p-2 text-center">{l.unit_price_minor !== null ? formatPrice(l.unit_price_minor) : "در انتظار استعلام"}</td>
              <td className="p-2 text-center">{l.line_total_minor !== null ? formatPrice(l.line_total_minor) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 rounded-xl bg-gray-50 p-3 text-sm dark:bg-white/5">
        {c.summary.all_priced ? <p className="font-bold">جمع اقلام: {formatPrice(c.summary.total_minor ?? 0)}</p>
          : <p>{toPersianNum(c.summary.inquiry_count)} ردیف در انتظار استعلام است؛ جمع کل بعد از اعلام همه‌ی قیمت‌ها نمایش داده می‌شود.</p>}
        <p className="text-gray-600 mt-1">{c.summary.excludes}</p>
      </div>
    </div>
  );
}

export default function BulkOrderCase({ code }: { code: string }) {
  const { token, user, loading } = useAuth();
  const [c, setC] = useState<BulkCase | null>(null), [err, setErr] = useState("");
  useEffect(() => {
    if (!token) return;
    apiRequest<{ bulk_order: BulkCase }>("/bulk-orders/" + encodeURIComponent(code), { token })
      .then((r) => setC(r.bulk_order)).catch((e) => setErr(e.message));
  }, [token, code]);
  if (loading) return <p>در حال بررسی ورود…</p>;
  if (!user) return <Link className="btn-warm inline-block" href={"/login?next=" + encodeURIComponent("/bulk/" + code)}>ورود برای دیدن پرونده</Link>;
  if (err) return <p role="alert" className="text-red-800">{err}</p>;
  if (!c) return <p>در حال دریافت…</p>;
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-black">پرونده‌ی {c.tracking_code}</h1>
      <div className="rounded-2xl border border-warm-beige bg-white p-4 grid gap-2 sm:grid-cols-2 text-sm">
        <p><b>وضعیت:</b> {c.status_fa}</p>
        <p><b>مناسبت:</b> {c.occasion_fa}{c.group_name ? " — " + c.group_name : ""}</p>
        <p><b>خریدار:</b> {c.buyer_kind_fa}</p>
        {c.shop && <p><b>غرفه:</b> {c.shop.title}</p>}
        {c.need_date && <p><b>تاریخ نیاز:</b> {faDate(c.need_date)}</p>}
        {c.city && <p><b>شهر:</b> {c.city}</p>}
        <p><b>ثبت:</b> {faDate(c.created_at)}</p>
        {c.note && <p className="sm:col-span-2"><b>توضیحات شما:</b> {c.note}</p>}
      </div>
      {c.staff_message && <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900"><b>پیام همکاران ما:</b> {c.staff_message}</p>}
      <section className="rounded-2xl border border-warm-beige bg-white p-4"><h2 className="mb-3 font-black text-mm-navy">اقلام و قیمت</h2><CaseTable c={c} /></section>
      {token && <CaseExtras code={code} token={token} closed={["closed", "cancelled"].includes(c.status)} />}
      <section className="rounded-2xl border border-warm-beige bg-white p-4">
        <h2 className="mb-3 font-black text-mm-navy">تاریخچه</h2>
        <ol className="space-y-2 text-sm">
          {c.events.filter((e) => e.event_type !== "line_priced").map((e, i) => (
            <li key={i} className="flex flex-wrap gap-3"><span className="text-gray-500">{faDate(e.created_at)}</span><span>{e.message}</span></li>
          ))}
        </ol>
      </section>
      <Link className="text-blue-700" href="/bulk">بازگشت به سفارش عمده</Link>
    </div>
  );
}

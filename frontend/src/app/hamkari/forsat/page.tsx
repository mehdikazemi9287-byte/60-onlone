import type { Metadata } from "next";
import Link from "next/link";
import { serverOpportunities } from "@/lib/agency-server";
import { ContractGuide, OpportunityCard } from "@/components/agency/OpportunityBits";
import { MyApplications, TellMe } from "@/components/agency/AgencyClient";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { absolute: "فرصت‌های نمایندگی در استان‌ها | ۶۰آنلاین" },
  description: "فرصت‌های باز نمایندگی ۶۰آنلاین در استان‌ها: فروشگاه تحویل‌دهنده، نمایندهٔ فروش سازمانی و پخش استانی، با شرایط و مزیت‌های هر کدام.",
  alternates: { canonical: "/hamkari/forsat" },
};

export default async function Page({ searchParams }: { searchParams: Promise<{ province?: string | string[] }> }) {
  const raw = (await searchParams).province, wanted = typeof raw === "string" ? raw : "";
  const all = await serverOpportunities();
  const province = all?.provinces.find((p) => p.slug === wanted);
  const items = (all?.items ?? []).filter((o) => !province || o.province.slug === province.slug);
  return (
    <div dir="rtl" className="bg-neutral-50"><div className="mx-auto grid w-full max-w-[1200px] gap-6 px-4 py-8 md:px-10 md:py-12">
      <Link href="/hamkari" className="text-sm underline">بازگشت به راه‌های همکاری</Link>
      <header><h1 className="text-2xl font-black leading-[1.6] text-neutral-900 md:text-[32px]">فرصت‌های نمایندگی</h1>
        <p className="mt-1 text-sm leading-7 text-neutral-600">در شهر خودتان سفارش‌های ۶۰آنلاین را تحویل دهید یا به سازمان‌ها بفروشید. شرایط نهایی در قرارداد نوشته می‌شود.</p></header>
      <form className="flex flex-wrap items-end gap-3"><label className="text-sm font-bold">استان<select name="province" defaultValue={province?.slug ?? ""} className="mt-1 block min-h-11 rounded-xl border border-line bg-white px-3 text-sm">
        <option value="">همهٔ استان‌ها</option>{all?.provinces.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</select></label>
        <button className="min-h-11 rounded-xl border border-mm-navy px-5 text-sm font-bold text-mm-navy">نمایش</button></form>
      {items.length ? <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">{items.map((o) => <li key={o.id}><OpportunityCard o={o} /></li>)}</ul>
        : <div className="grid gap-3 rounded-2xl border border-line bg-white p-6"><p className="text-sm">{province ? `در استان ${province.name} فرصت بازی نیست.` : "اکنون فرصت بازی نیست. استان خود را انتخاب کنید تا خبرتان کنیم."}</p>{province && <TellMe province={province} />}</div>}
      <MyApplications />
      <ContractGuide />
    </div></div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { serverOpportunity } from "@/lib/agency-server";
import { ContractGuide } from "@/components/agency/OpportunityBits";
import { ApplyForm } from "@/components/agency/AgencyClient";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params, o = (await serverOpportunity(id))?.opportunity;
  if (!o) return { title: "فرصت یافت نشد", robots: { index: false } };
  return { title: { absolute: `${o.title} | ۶۰آنلاین` }, description: `${o.kind_fa} در استان ${o.province.name}${o.cities ? ` (${o.cities})` : ""}؛ شرایط، مزیت‌ها و ثبت درخواست.`,
    alternates: { canonical: `/hamkari/forsat/${o.id}` }, ...(o.status === "closed" ? { robots: { index: false } } : {}) };
}

export default async function Page({ params }: Props) {
  const data = await serverOpportunity((await params).id);
  if (!data) notFound();
  const o = data.opportunity, card = "rounded-2xl border border-line bg-white p-5 md:p-6";
  const facts: [string, string][] = [["نوع", o.kind_fa], ["استان", o.province.name], ["شهرها", o.cities ?? "همهٔ استان"], ["دستهٔ کالا", o.goods ?? "اعلام نشده"],
    ["انحصار", o.exclusive ? "انحصاری، با قرارداد جدا و مدت‌دار" : "غیرانحصاری"], ["پورسانت", o.commission ?? "در قرارداد مشخص می‌شود"]];
  return (
    <div dir="rtl" className="bg-neutral-50"><div className="mx-auto grid w-full max-w-[1000px] gap-5 px-4 py-8 md:py-12">
      <Link href="/hamkari/forsat" className="text-sm underline">بازگشت به فرصت‌ها</Link>
      <h1 className="text-2xl font-black leading-[1.6] text-neutral-900 md:text-[30px]">{o.title}</h1>
      <dl className={`grid gap-3 text-sm sm:grid-cols-2 ${card}`}>{facts.map(([k, v]) => <div key={k} className="flex gap-2"><dt className="shrink-0 text-neutral-500">{k}:</dt><dd className="font-bold">{v}</dd></div>)}</dl>
      <div className="grid gap-5 md:grid-cols-2">
        <section className={card}><h2 className="text-base font-black">چه می‌خواهیم</h2><dl className="mt-3 grid gap-2 text-sm">{o.needs.map((n) => <div key={n.code} className="flex gap-2"><dt className="shrink-0 text-neutral-500">{n.label}:</dt><dd>{n.value ?? "لازم نیست"}</dd></div>)}</dl></section>
        {o.offers.length > 0 && <section className={card}><h2 className="text-base font-black">چه می‌دهیم</h2><ul className="mt-3 grid list-disc gap-2 ps-5 text-sm">{o.offers.map((x) => <li key={x.code}>{x.label}</li>)}</ul></section>}
      </div>
      <ApplyForm o={o} provinces={data.provinces} />
      <ContractGuide />
    </div></div>
  );
}

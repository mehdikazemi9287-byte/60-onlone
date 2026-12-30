import Link from "next/link";
import { MapPin } from "lucide-react";
import type { Opportunity } from "@/lib/agency";

export function OpportunityCard({ o }: { o: Opportunity }) {
  return (
    <Link href={`/hamkari/forsat/${o.id}`} className="flex h-full flex-col gap-2 rounded-2xl border border-line bg-white p-5 transition hover:border-mm-navy">
      <span className="text-xs font-bold text-petrol">{o.kind_fa}</span>
      <b className="text-[15px] leading-7 text-neutral-900">{o.title}</b>
      <span className="inline-flex items-center gap-1 text-sm text-neutral-600"><MapPin className="h-4 w-4" aria-hidden />{o.province.name}{o.cities ? `: ${o.cities}` : ""}</span>
      {o.goods && <span className="text-sm text-neutral-600">{o.goods}</span>}
    </Link>
  );
}

const GUIDE: [string, string][] = [
  ["مدت", "شروع، پایان و شرط تمدید نوشته شود."],
  ["محدوده", "شهرها دقیق نوشته شوند و معلوم باشد انحصاری است یا نه."],
  ["پورسانت", "درصد، زمان پرداخت و حالت مرجوعی مشخص باشد."],
  ["تعهد دو طرف", "کار شما و کار ۶۰آنلاین جدا فهرست شود."],
  ["فسخ", "شرط و مهلت پایان دادن به قرارداد روشن باشد."],
];
export function ContractGuide() {
  return (
    <section aria-labelledby="contract-guide" className="rounded-2xl border border-line bg-white p-5 md:p-6">
      <h2 id="contract-guide" className="text-base font-black text-neutral-900">پیش از امضای قرارداد</h2>
      <dl className="mt-3 grid gap-3 text-sm leading-7 sm:grid-cols-2">{GUIDE.map(([t, d]) => <div key={t}><dt className="font-bold text-neutral-900">{t}</dt><dd className="text-neutral-600">{d}</dd></div>)}</dl>
    </section>
  );
}

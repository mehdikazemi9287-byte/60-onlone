import Link from "next/link";
import NetworkMap from "@/components/network/NetworkMap";
import { BranchCard, TruncatedNote } from "@/components/network/BranchList";
import { groupBy } from "@/lib/network";
import { toPersianNum } from "@/lib/utils";
import { provinceDetail } from "./province-data";
import { serverOpportunities } from "@/lib/agency-server";
import { OpportunityCard } from "@/components/agency/OpportunityBits";
import { TellMe } from "@/components/agency/AgencyClient";

export default async function ProvincePage({ params }: { params: Promise<{ province: string }> }) {
  const slug = (await params).province, data = await provinceDetail(slug);
  // A province without an active store shows its open agency opportunities, or «به من خبر بده» (spec 2026-12-25, 9-3).
  const open = data.branches.length ? null : await serverOpportunities(slug).then((r) => r?.items ?? null).catch(() => null);
  const points = data.branches.filter((b) => b.latitude != null && b.longitude != null)
    .map((b) => ({ lat: b.latitude!, lng: b.longitude!, label: `${b.title} — ${b.city ?? ""}` }));

  return (
    <div className="internal-page container-page py-6 md:py-8" dir="rtl">
      <Link href="/network" className="text-sm underline">بازگشت به شبکهٔ فروشگاه‌ها</Link>
      <h1 className="mb-1 mt-3 text-xl md:text-2xl font-black text-neutral-900">استان {data.name}</h1>
      <p className="mb-5 text-sm text-neutral-600">
        مرکز استان: {data.capital} · {data.branches.length ? `${toPersianNum(data.branches.length)} شعبهٔ طرف قرارداد در ${toPersianNum(data.cities.length)} شهر` : "هنوز شعبهٔ طرف قراردادی در این استان ثبت نشده است."}
      </p>
      <NetworkMap center={data.center} zoom={points.length ? 8 : 7} points={points} label={`نقشهٔ استان ${data.name}`} />
      {points.length === 0 && data.branches.length > 0 && (
        <p className="mt-2 text-xs text-neutral-500">برای شعبه‌های این استان هنوز مختصات ثبت نشده است.</p>
      )}
      {open && <section aria-labelledby="agency-h" className="mt-6 rounded-2xl border border-line bg-white p-5">
        <h2 id="agency-h" className="mb-3 text-lg font-black">{open.length ? `فرصت نمایندگی در استان ${data.name}` : `نمایندهٔ ۶۰آنلاین در استان ${data.name} شوید`}</h2>
        {open.length ? <ul className="grid gap-3 sm:grid-cols-2">{open.map((o) => <li key={o.id}><OpportunityCard o={o} /></li>)}</ul>
          : <><p className="mb-3 text-sm text-neutral-600">اکنون فرصت بازی در این استان نیست.</p><TellMe province={{ slug, name: data.name }} /></>}
      </section>}
      <TruncatedNote truncated={data.truncated} />
      <div className="mt-6 space-y-6">
        {groupBy(data.branches, (b) => b.city ?? "—").map(([city, items]) => (
          <section key={city}>
            <h2 className="mb-2 text-lg font-black">{city} <span className="text-sm font-normal text-neutral-500">({toPersianNum(items.length)})</span></h2>
            <ul className="grid gap-3 sm:grid-cols-2">{items.map((b) => <BranchCard key={b.id} b={b} />)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}

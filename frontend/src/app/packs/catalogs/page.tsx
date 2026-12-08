import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, CalendarDays, FileStack, Layers, Package, Search, ShieldCheck } from "lucide-react";
import { site } from "@/lib/server-catalog";
import { serverPackCatalogs } from "@/lib/orgcat-server";
import { CatalogFlipbookButton } from "@/components/stitch/orgcat/CatalogFlipbook";
import { CatalogRequestForm } from "@/components/stitch/orgcat/CatalogRequestForm";
import { toPersianNum } from "@/lib/utils";

// Stitch 57 (desktop) / 59 (mobile) archive + 58 flipbook modal. Server-rendered from GET /storefront/pack-catalogs
// (backend migration 0090): only admin-published catalogs and, inside them, only published + visible packs.
// Search (?q=) and year (?year=) filter the real published list server-side (2026-12-04 fidelity pass).
// Hidden (no API): PDF download/file size/page count, «ارسال آنی PDF به واتساپ/ایمیل».

const SEASONS: { code: string; label: string }[] = [
  { code: "yalda", label: "یلدا و زمستان" }, { code: "nowruz", label: "نوروز و بهار" }, { code: "ramadan", label: "ماه رمضان" },
  { code: "mehr", label: "بازگشایی مدارس و مهر" }, { code: "summer", label: "تابستان" }, { code: "winter", label: "زمستان" },
  { code: "other", label: "سایر مناسبت‌ها" },
];
const canonical = `${site}/packs/catalogs`;

export const metadata: Metadata = {
  title: "آرشیو کاتالوگ‌های فصلی سبدهای آماده‌ی مناسبتی",
  description: "کاتالوگ‌های فصلی سبدهای آماده‌ی یلدا، نوروز و سایر مناسبت‌ها از سبدهای آماده‌ی منتشرشدهٔ شصت‌آنلاین؛ ورق‌زدن آنلاین و درخواست کاتالوگ برای سازمان‌ها.",
  alternates: { canonical },
  openGraph: { title: "آرشیو کاتالوگ‌های فصلی سبدهای آماده", url: canonical, images: ["/brand/60online-app-icon.png"] },
};

export default async function Page({ searchParams }: { searchParams: Promise<{ season?: string; q?: string; year?: string }> }) {
  const { season: raw, q: rawQ, year: rawYear } = await searchParams;
  const season = SEASONS.some((s) => s.code === raw) ? raw : undefined;
  const data = await serverPackCatalogs(season);
  const all = data?.items ?? [];
  const years = Array.from(new Set(all.map((c) => c.year_label).filter((y): y is string => !!y))).sort().reverse();
  const q = (rawQ ?? "").trim().slice(0, 80);
  const year = rawYear && years.includes(rawYear) ? rawYear : undefined;
  const items = all.filter((c) => (!year || c.year_label === year)
    && (!q || [c.title_fa, c.description_fa ?? "", c.season_fa, ...c.packs.map((p) => p.title_fa)].join(" ").includes(q)));
  const qs = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams(); const v = { season, q: q || undefined, year, ...extra };
    Object.entries(v).forEach(([k, x]) => { if (x) u.set(k, x); });
    const t = u.toString(); return `/packs/catalogs${t ? "?" + t : ""}`;
  };
  const seasons = data?.seasons?.length ? data.seasons : SEASONS;
  const jsonLd = items.length ? {
    "@context": "https://schema.org", "@type": "ItemList", name: "کاتالوگ‌های فصلی سبدهای آماده‌ی شصت‌آنلاین", url: canonical,
    itemListElement: items.map((c, i) => ({
      "@type": "ListItem", position: i + 1, name: c.title_fa,
      item: { "@type": "Collection", name: c.title_fa, ...(c.description_fa ? { description: c.description_fa } : {}),
        hasPart: c.packs.map((p) => ({ "@type": "Product", name: p.title_fa, url: `${site}/packs/${encodeURIComponent(p.slug)}` })) },
    })),
  } : null;

  return (
    <div dir="rtl" className="pb-12">
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />}
      <section className="bg-gradient-to-b from-[#EAF1F9] to-transparent">
        <div className="container-page flex flex-col gap-5 py-8 md:flex-row md:items-center md:justify-between md:py-10">
          <div className="max-w-3xl">
            <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-mm-blue/10 px-3 py-1 text-xs font-bold text-mm-blue">
              <FileStack className="h-3.5 w-3.5" aria-hidden />مرکز کاتالوگ‌های فصلی ۶۰ آنلاین
            </p>
            <h1 className="text-2xl font-black leading-[1.6] text-neutral-900 md:text-[32px]">آرشیو کاتالوگ‌های فصلی سبدهای آماده‌ی مناسبتی</h1>
            <p className="mt-2 text-sm leading-7 text-neutral-600 md:text-base md:leading-8">
              کاتالوگ‌های مناسبتی (یلدا، نوروز، رمضان و …) که از سبدهای آماده‌ی منتشرشدهٔ شصت‌آنلاین ساخته شده‌اند. هر کاتالوگ را آنلاین ورق بزنید،
              اقلام واقعی هر سبد آماده را ببینید و برای خرید سازمانی، درخواست کاتالوگ و استعلام ثبت کنید.
            </p>
          </div>
          <a href="#catalog-request" className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-[0_1px_6px_rgba(17,24,39,0.06)] ring-1 ring-line transition hover:ring-mm-navy">
            <img src="/brand/60online-app-icon.png" alt="نشان شصت‌آنلاین" width={48} height={48} className="h-12 w-12 rounded-xl" />
            <span>
              <b className="block text-sm text-neutral-900">درخواست کاتالوگ برای سازمان</b>
              <span className="block text-xs text-neutral-500">ثبت درخواست و تماس کارشناس فروش سازمانی</span>
            </span>
          </a>
        </div>
      </section>

      <div className="container-page space-y-8">
        <div className="space-y-3 rounded-2xl bg-white p-3 shadow-[0_1px_6px_rgba(17,24,39,0.05)] ring-1 ring-line md:p-4">
          <form action="/packs/catalogs" method="get" role="search" className="flex gap-2">
            {season && <input type="hidden" name="season" value={season} />}
            {year && <input type="hidden" name="year" value={year} />}
            <label className="relative flex-1"><span className="sr-only">جستجو در کاتالوگ‌ها</span>
              <Search className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-neutral-400" aria-hidden />
              <input name="q" defaultValue={q} maxLength={80} placeholder="جستجو در عنوان کاتالوگ‌ها، مناسبت یا نام سبد آماده…" className="min-h-11 w-full rounded-xl bg-[#F3F7FC] pr-9 pl-3 text-sm outline-none focus:ring-2 focus:ring-mm-blue" /></label>
            <button className="min-h-11 rounded-xl bg-mm-navy px-4 text-sm font-bold text-white">جستجو</button>
          </form>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {years.length > 0 && (
              <nav aria-label="سال انتشار" className="flex flex-wrap items-center gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-neutral-600"><CalendarDays className="h-4 w-4" aria-hidden />سال انتشار:</span>
                <Link href={qs({ year: undefined })} className={pill(!year)} aria-current={!year ? "page" : undefined}>همه</Link>
                {years.map((y) => <Link key={y} href={qs({ year: y })} className={pill(year === y)} aria-current={year === y ? "page" : undefined}>{y}</Link>)}
              </nav>)}
            <nav aria-label="فیلتر مناسبت" className="flex flex-wrap items-center gap-2">
              <span className="flex items-center gap-1.5 text-xs font-bold text-neutral-600"><Layers className="h-4 w-4" aria-hidden />دسته‌بندی مناسبت:</span>
              <Link href={qs({ season: undefined })} className={pill(!season)} aria-current={!season ? "page" : undefined}>همهٔ مناسبت‌ها</Link>
              {seasons.map((s) => (
                <Link key={s.code} href={qs({ season: s.code })} className={pill(season === s.code)} aria-current={season === s.code ? "page" : undefined}>{s.label}</Link>
              ))}
            </nav>
          </div>
        </div>

        <section aria-labelledby="catalogs-title">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 id="catalogs-title" className="flex items-center gap-2 text-lg font-black text-neutral-900 md:text-xl">
              <span className="h-6 w-1.5 rounded-full bg-mm-navy" aria-hidden />کاتالوگ‌های مناسبتی
              {items.length > 0 && <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-bold text-neutral-600">{toPersianNum(items.length)} کاتالوگ</span>}
            </h2>
            <p className="flex items-center gap-1.5 text-xs text-neutral-500"><ShieldCheck className="h-4 w-4" aria-hidden />فقط سبدهای آماده‌ی منتشرشده با اقلام واقعی کاتالوگ</p>
          </div>
          {data === null ? (
            <p role="alert" className="rounded-2xl bg-amber-50 p-6 text-center text-sm text-amber-900">فهرست کاتالوگ‌ها اکنون در دسترس نیست؛ کمی بعد دوباره سر بزنید.</p>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line-strong bg-neutral-50 p-8 text-center">
              <BookOpen className="mx-auto h-8 w-8 text-neutral-400" aria-hidden />
              <p className="mt-2 text-sm font-bold text-neutral-700">{q || year ? "کاتالوگی با این جستجو یا سال پیدا نشد." : season ? "برای این مناسبت هنوز کاتالوگی منتشر نشده است." : "هنوز کاتالوگ فصلی منتشر نشده است."}</p>
              <p className="mt-1 text-xs text-neutral-500">سبدهای آماده‌ی منتشرشده را در بخش <Link href="/pack-builder" className="font-bold text-mm-blue">سبدت رو خودت بچین</Link> ببینید یا درخواست کاتالوگ ثبت کنید.</p>
            </div>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((c) => (
                <li key={c.slug} id={c.slug} className="flex flex-col overflow-hidden rounded-2xl bg-white shadow-[0_1px_6px_rgba(17,24,39,0.06)] ring-1 ring-line">
                  <div className="relative aspect-[16/10] bg-gradient-to-br from-[#EAF1F9] to-[#F7F3E8]">
                    {c.cover_image_url
                      ? <img src={c.cover_image_url} alt={`جلد ${c.title_fa}`} className="h-full w-full object-contain p-4" loading="lazy" />
                      : <div className="flex h-full items-center justify-center"><img src="/brand/60online-app-icon.png" alt="" width={64} height={64} className="h-16 w-16 rounded-2xl opacity-80" /></div>}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-3 pt-10 text-white">
                      <p className="text-[11px] opacity-90">{c.season_fa}</p>
                      <h3 className="text-base font-black leading-7">{c.title_fa}</h3>
                    </div>
                    <div className="absolute right-3 top-3 flex gap-1.5">
                      <span className="rounded-full bg-[#7A4B12] px-2.5 py-0.5 text-[11px] font-bold text-white">{c.season_fa}</span>
                      {c.year_label && <span className="rounded-full bg-mm-navy px-2.5 py-0.5 text-[11px] font-bold text-white">{c.year_label}</span>}
                    </div>
                  </div>
                  <div className="flex flex-1 flex-col gap-3 p-4">
                    {c.description_fa && <p className="line-clamp-3 text-sm leading-7 text-neutral-600">{c.description_fa}</p>}
                    <ul className="text-xs leading-6 text-neutral-600">
                      {c.packs.slice(0, 3).map((p) => <li key={p.slug} className="flex items-center gap-1.5"><Package className="h-3.5 w-3.5 text-mm-blue" aria-hidden /><Link href={`/packs/${p.slug}`} className="hover:text-mm-blue">{p.title_fa}</Link></li>)}
                      {c.packs.length > 3 && <li className="text-neutral-400">و {toPersianNum(c.packs.length - 3)} سبد آماده‌ی دیگر</li>}
                    </ul>
                    <div className="mt-auto flex items-center justify-between rounded-xl bg-[#F3F7FC] px-3 py-2 text-xs">
                      <span className="flex items-center gap-1.5 font-bold text-brand-navy"><BookOpen className="h-4 w-4" aria-hidden />{toPersianNum(c.pack_count)} سبد آماده</span>
                      {c.published_at && <span className="flex items-center gap-1 text-neutral-500"><CalendarDays className="h-3.5 w-3.5" aria-hidden />{new Date(c.published_at).toLocaleDateString("fa-IR")}</span>}
                    </div>
                    <CatalogFlipbookButton slug={c.slug} title={c.title_fa} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <CatalogRequestForm catalogs={all.map((c) => ({ slug: c.slug, title_fa: c.title_fa }))} seasons={seasons} />
      </div>
    </div>
  );
}

function pill(active: boolean) {
  return `inline-flex min-h-9 items-center rounded-full px-3 text-xs font-bold transition ${active ? "bg-mm-navy text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`;
}

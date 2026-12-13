"use client";
// Stitch 74 (desktop) / 75 (mobile) search & category listing. Logic is the same as components/catalog/CatalogBrowser:
// GET /api/v1/storefront/products (group=family, page_size 24) with q/category/brand/size/price/availability/in_stock/official/attr.*,
// facets + attribute_facets from the same response, taxonomy from /categories tree. The URL is the single source of truth.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowDownUp, ArrowLeft, Building2, ChevronLeft, ChevronRight, Info, LayoutGrid, ListFilter, Search, Truck } from "lucide-react";
import { catalog, categories } from "@/lib/api";
import type { Product } from "@/lib/types";
import type { AttributeFacet, Facets, PackSummary, TaxNode } from "@/lib/storefront";
import { readAttrParams, type FilterState } from "@/components/catalog/AttributeFilters";
import { categoryIcon } from "@/components/layout/categoryIcon";
import { cn, toPersianNum } from "@/lib/utils";
import { SearchProductCard } from "./SearchProductCard";
import { useModeAccess } from "@/lib/shopping-mode";
import { SearchActiveChips, SearchFilterAside, SearchFilterSheet, type CatOption, type ExtraState } from "./SearchFilters";

type Flat = CatOption & { path: { slug: string; name: string }[] };
const flatten = (nodes: TaxNode[], depth = 0, parents: { slug: string; name: string }[] = [], out: Flat[] = []) => {
  for (const n of nodes) {
    const path = [...parents, { slug: n.slug, name: n.name_fa }];
    out.push({ slug: n.slug, name: n.name_fa, depth, path });
    flatten(n.children, depth + 1, path, out);
  }
  return out;
};

/** Page numbers with ellipses: 1 … p-1 p p+1 … last. */
function pageList(page: number, pages: number): (number | "…")[] {
  const set = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  const sorted = [...set].sort((a, b) => a - b), out: (number | "…")[] = [];
  sorted.forEach((n, i) => { if (i && n - sorted[i - 1] > 1) out.push("…"); out.push(n); });
  return out;
}

/** Server-fetched first page (no filters, page 1, default sort, anonymous) + taxonomy, so a category page's title,
 *  sub-categories and product cards are in the first HTML (SEO). Signed-in viewers still refetch (wholesale view). */
export type CatalogInitial = {
  tree: TaxNode[]; items: Product[]; packs: PackSummary[]; facets: Facets | null; attribute_facets: AttributeFacet[]; total: number; pages: number;
};

export function SearchCatalog({ categorySlug, initial }: { categorySlug?: string; initial?: CatalogInitial }) {
  const orgBuyer = useModeAccess().org;
  const params = useSearchParams(), router = useRouter(), path = usePathname();
  const q = params.get("q") || "", cat = categorySlug || params.get("cat") || "";
  const brand = params.get("brand") || "", avail = params.get("availability") || "", size = params.get("size") || "";
  const minPrice = params.get("min_price") || "", maxPrice = params.get("max_price") || "";
  const inStock = params.get("in_stock") === "1", official = params.get("official") === "1";
  const attrKey = [...params.entries()].filter(([k]) => k.startsWith("attr.")).map(([k, v]) => k + "=" + v).sort().join("&");
  const attrs = useMemo(() => readAttrParams(new URLSearchParams(attrKey)), [attrKey]);
  const page = Math.max(1, Number(params.get("page")) || 1);
  const sort = params.get("sort") || "relevance"; // without a query the backend ranks by merchandising (buyable, photo, price)
  const [items, setItems] = useState<Product[]>(initial?.items ?? []), [packs, setPacks] = useState<PackSummary[]>(initial?.packs ?? []), [facets, setFacets] = useState<Facets | null>(initial?.facets ?? null);
  const [tree, setTree] = useState<TaxNode[]>(initial?.tree ?? []), [pages, setPages] = useState(initial?.pages ?? 1), [total, setTotal] = useState(initial?.total ?? 0);
  const [attrFacets, setAttrFacets] = useState<AttributeFacet[]>(initial?.attribute_facets ?? []);
  // The server data matches only the unfiltered first page; any filter/page/sort/query fetches as before.
  const plain = !q && !brand && !avail && !size && !minPrice && !maxPrice && !inStock && !official && !attrKey && page === 1 && sort === "relevance";
  const [initialUsable] = useState(() => !!initial && plain);
  const [loading, setLoading] = useState(!initialUsable), [error, setError] = useState(""), [query, setQuery] = useState(q);
  function change(values: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(values)) v ? next.set(k, v) : next.delete(k);
    router.push(path + "?" + next.toString());
  }
  useEffect(() => { setQuery(q); }, [q]);
  useEffect(() => { if (initial) return; let on = true; categories.tree().then((t) => on && setTree(t)).catch(() => {}); return () => { on = false; }; }, [initial]);
  const firstRun = useRef(true);
  useEffect(() => {
    let on = true;
    const first = firstRun.current;
    if (first) {
      firstRun.current = false;
      // Anonymous visitor on the unfiltered first page: the server-rendered list is exactly what we would fetch.
      let signedIn = false;
      try { signedIn = !!window.localStorage.getItem("60online_token"); } catch {}
      if (initialUsable && !signedIn) return;
    }
    if (!(first && initialUsable)) setLoading(true); // signed-in refetch keeps the server list on screen
    setError("");
    catalog.list({ q: q || undefined, category: cat || undefined, brand: brand || undefined, availability: avail || undefined,
                   size: size || undefined, min_price: minPrice ? Number(minPrice) : undefined, max_price: maxPrice ? Number(maxPrice) : undefined,
                   page, page_size: 24, sort, group: "family",
                   in_stock: inStock ? "1" : undefined, official: official ? "1" : undefined,
                   attrs: Object.fromEntries(Object.entries(attrs).map(([c, t]) => ["attr." + c, t.join(",")])) })
      .then((x) => { if (!on) return; setItems(x.items); setPacks(x.packs); setFacets(x.facets ?? null); setAttrFacets(x.attribute_facets); setTotal(x.total); setPages(Math.max(1, x.pages)); })
      .catch((e) => on && setError(e.message))
      .finally(() => on && setLoading(false));
    return () => { on = false; };
  }, [q, cat, brand, avail, size, minPrice, maxPrice, page, sort, inStock, official, attrs]);

  const filterState: FilterState = { attrs, brand, minPrice, maxPrice, inStock, official, purchasable: avail === "purchasable" };
  const extra: ExtraState = { size, cat, categoryLocked: !!categorySlug };
  const flat = useMemo(() => flatten(tree), [tree]);
  const current = flat.find((c) => c.slug === cat);
  const name = current?.name;
  const subNodes = useMemo(() => {
    const find = (nodes: TaxNode[]): TaxNode | undefined => { for (const n of nodes) { if (n.slug === cat) return n; const f = find(n.children); if (f) return f; } };
    return cat ? find(tree)?.children ?? [] : tree;
  }, [tree, cat]);
  const parentHref = current && current.path.length > 1 ? `/category/${current.path[current.path.length - 2].slug}` : categorySlug ? "/category" : null;
  const qs = q ? `?q=${encodeURIComponent(q)}` : "";
  const title = name || (q ? `نتایج «${q}»` : "جستجوی کالا");
  const sorts: [string, string][] = [["relevance", q ? "مرتبط‌ترین" : "پیشنهادی"], ["newest", "جدیدترین"], ["price_asc", "ارزان‌ترین"], ["price_desc", "گران‌ترین"], ["name", "نام"], ["bestselling", "پرفروش‌ترین"]];
  const panelProps = { facets, attrFacets, state: filterState, extra, cats: flat, change, loading };
  const from = (page - 1) * 24 + 1, to = Math.min(total, page * 24);

  return (
    <div className="bg-warm-cream pb-10" dir="rtl">
      {/* Breadcrumb band (desktop) / title banner (mobile) */}
      <div className="border-b border-line bg-white">
        <div className="container-page flex flex-col gap-3 py-4 md:flex-row md:items-center md:justify-between">
          <nav aria-label="مسیر" className="hidden flex-wrap items-center gap-1.5 text-xs text-mm-muted md:flex">
            <Link href="/" className="hover:text-mm-blue">شصت‌آنلاین</Link><ChevronLeft className="h-3.5 w-3.5" />
            <Link href="/category" className="hover:text-mm-blue">دسته‌بندی‌ها</Link>
            {current?.path.map((c, i) => <span key={c.slug} className="inline-flex items-center gap-1.5"><ChevronLeft className="h-3.5 w-3.5" />
              {i === current.path.length - 1 ? <span className="font-bold text-mm-text">{c.name}</span> : <Link href={`/category/${c.slug}`} className="hover:text-mm-blue">{c.name}</Link>}</span>)}
            {!current && <><ChevronLeft className="h-3.5 w-3.5" /><span className="font-bold text-mm-text">{q ? "نتایج جستجو" : "جستجوی کالا"}</span></>}
          </nav>
          <form role="search" aria-label="جستجو در نتایج" className="relative w-full md:w-96" onSubmit={(e) => { e.preventDefault(); change({ q: query, page: "1", sort: "" }); }}>
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-mm-muted" />
            <input aria-label="جستجوی کالا" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={name ? `جستجو در ${name}` : q ? "جستجو در نتایج یا عبارت تازه" : "نام کالا، برند، مدل، وزن یا کد کالا"}
              className="h-12 w-full rounded-xl bg-mm-bg pl-20 pr-11 text-sm text-mm-text ring-1 ring-line placeholder:text-mm-muted focus:bg-white focus:outline-none focus:ring-2 focus:ring-mm-blue md:h-11" />
            <button className="absolute left-1.5 top-1/2 h-9 -translate-y-1/2 rounded-lg bg-mm-navy px-4 text-xs font-bold text-white hover:bg-mm-blue">جستجو</button>
          </form>
        </div>
      </div>

      <div className="container-page space-y-4 py-4 md:space-y-6 md:py-6">
        {/* Mobile banner (Stitch 75 hero) — real title + live count only */}
        <section className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-petrol to-ink p-5 text-white md:hidden">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold">
            {(() => { const I = current ? categoryIcon(current.slug, current.name) : Search; return <I className="h-3.5 w-3.5" />; })()}{current ? "دسته‌بندی" : q ? "نتایج جستجو" : "کاتالوگ کالا"}</span>
          <p aria-hidden className="mt-2 text-[22px] font-black leading-9">{title}</p>
          <p className="mt-1 text-xs text-white/80" aria-live="polite">{error ? "قیمت‌ها فقط از پیشنهادهای تأییدشده" : loading ? "در حال دریافت…" : `${toPersianNum(total)} کالا · قیمت‌ها فقط از پیشنهادهای تأییدشده`}</p>
          {parentHref && <Link href={parentHref} className="absolute left-4 top-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15" aria-label="بازگشت به دستهٔ بالاتر"><ArrowLeft className="h-5 w-5" /></Link>}
        </section>

        {/* Category chips card */}
        <div className="md:rounded-xl md:border md:border-warm-beige md:bg-white md:p-4 md:shadow-sm">
          <h1 className="sr-only md:not-sr-only md:mb-3 md:block md:text-2xl md:font-black md:text-mm-text">{title}</h1>
          <div className="flex flex-wrap items-center justify-between gap-3">
            {subNodes.length > 0 && (
              <div className="-mx-4 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" aria-label="زیردسته‌ها">
                <span className="hidden shrink-0 text-xs font-bold text-mm-muted md:inline">{cat ? "زیردسته‌ها:" : "دسته‌های اصلی:"}</span>
                <span className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-mm-navy px-4 text-xs font-bold text-white md:min-h-9 md:rounded-full" aria-current="page">
                  <LayoutGrid className="h-4 w-4" />{name ? `همهٔ ${name}` : "همه اقلام"}</span>
                {subNodes.map((n) => {
                  const I = categoryIcon(n.slug, n.name_fa);
                  return <Link key={n.slug} href={`/category/${n.slug}${qs}`}
                    className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-white px-4 text-xs font-bold text-mm-text ring-1 ring-line hover:bg-warm-peach md:min-h-9 md:rounded-full md:bg-mm-bg md:ring-0">
                    <I className="h-4 w-4 text-mm-blue" />{n.name_fa}<span className="text-[10px] font-normal text-mm-muted">{toPersianNum(n.product_count)}</span></Link>;
                })}
              </div>
            )}
            <p className="hidden items-center gap-1.5 rounded-lg bg-mm-bg px-3 py-1.5 text-[11px] text-mm-muted md:flex">
              <Info className="h-4 w-4 shrink-0 text-mm-blue" />قیمت‌ها فقط از پیشنهادهای تأییدشدهٔ فروشندگان نمایش داده می‌شود.</p>
          </div>
        </div>

        <div className="md:grid md:grid-cols-[17rem_minmax(0,1fr)] md:items-start md:gap-6 lg:grid-cols-[18.5rem_minmax(0,1fr)]">
          <SearchFilterAside {...panelProps} />

          <section className="min-w-0 space-y-4 md:space-y-5" aria-label="کالاها">
            {/* Sort bar */}
            <div className="flex items-center gap-2 md:flex-wrap md:justify-between md:rounded-xl md:border md:border-warm-beige md:bg-white md:p-3.5 md:shadow-sm">
              <SearchFilterSheet {...panelProps} total={total} />
              <label className="relative inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-3 text-sm font-bold text-mm-text shadow-sm ring-1 ring-line md:hidden">
                <ArrowDownUp className="h-4 w-4 text-mm-blue" aria-hidden />
                <select aria-label="مرتب‌سازی" value={sort} onChange={(e) => change({ sort: e.target.value, page: "1" })} className="appearance-none bg-transparent font-bold focus:outline-none">
                  {sorts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <span className="shrink-0 text-xs text-mm-muted md:hidden" aria-hidden>{error ? "" : loading ? "…" : `${toPersianNum(total)} کالا`}</span>
              <div className="hidden items-center gap-2 md:flex" role="group" aria-label="مرتب‌سازی">
                <ListFilter className="h-4 w-4 text-mm-muted" aria-hidden />
                <span className="text-xs font-bold text-mm-muted">مرتب‌سازی بر اساس:</span>
                {sorts.map(([v, l]) => (
                  <button key={v} type="button" onClick={() => change({ sort: v, page: "1" })} aria-pressed={sort === v}
                    className={cn("rounded-lg px-3 py-1.5 text-xs font-bold transition", sort === v ? "bg-mm-navy text-white shadow-sm" : "text-mm-muted hover:bg-mm-bg hover:text-mm-text")}>{l}</button>
                ))}
              </div>
              <p className="hidden text-xs text-mm-muted md:block" aria-live="polite">
                {error ? null : loading ? "در حال دریافت…" : <>نمایش <b className="text-mm-blue">{toPersianNum(total)}</b> کالا</>}</p>
            </div>

            <SearchActiveChips attrFacets={attrFacets} state={filterState} extra={extra} change={change} />

            {error ? <p role="alert" className="rounded-xl bg-danger-50 p-5 text-danger-700">{error}</p>
              : loading ? (
                <div className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-3" role="status" aria-label="در حال دریافت کالاها">
                  {Array.from({ length: 6 }, (_, i) => <div key={i} className="rounded-xl bg-white p-3 md:p-4">
                    <div className="skeleton mb-3 aspect-square rounded-lg md:aspect-auto md:h-52" /><div className="skeleton mb-2 h-4 w-3/4 rounded" /><div className="skeleton h-4 w-1/2 rounded" /></div>)}
                </div>
              ) : items.length ? (
                <div className="grid grid-cols-2 gap-3 md:gap-5 xl:grid-cols-3">{items.map((p) => <SearchProductCard key={p.id} product={p} />)}</div>
              ) : (
                <div className="rounded-xl border border-line bg-white p-8 text-center text-sm text-mm-muted">
                  {avail ? "در حال حاضر کالای قابل خرید آنلاین در این بخش نیست؛ فیلتر را بردارید تا کالاهای قابل استعلام را ببینید." : "کالایی برای این جستجو یافت نشد. املای دیگری را امتحان کنید یا درخواست تأمین ثبت کنید."}
                  <div className="mt-4"><Link href={`/requests/new${qs}`} className="inline-flex min-h-11 items-center rounded-lg bg-mm-navy px-5 text-sm font-bold text-white hover:bg-mm-blue">ثبت درخواست تأمین کالا</Link></div>
                </div>
              )}

            {!loading && !error && pages > 1 && (
              <nav aria-label="صفحه‌بندی" className="flex flex-col-reverse items-center justify-between gap-3 rounded-xl bg-white p-3 ring-1 ring-line md:flex-row">
                <span className="text-xs text-mm-muted">نمایش {toPersianNum(from)} تا {toPersianNum(to)} از {toPersianNum(total)} کالا</span>
                <div className="flex items-center gap-1.5">
                  <button type="button" disabled={page <= 1} onClick={() => change({ page: String(page - 1) })} aria-label="صفحهٔ قبلی"
                    className="flex h-10 w-10 items-center justify-center rounded-lg ring-1 ring-line disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
                  {pageList(page, pages).map((n, i) => n === "…" ? <span key={"e" + i} className="px-1 text-mm-muted">…</span> : (
                    <button key={n} type="button" onClick={() => change({ page: String(n) })} aria-current={n === page ? "page" : undefined} aria-label={`صفحهٔ ${toPersianNum(n)}`}
                      className={cn("h-10 min-w-10 rounded-lg px-2 text-sm font-bold tabular-nums", n === page ? "bg-mm-navy text-white" : "text-mm-text ring-1 ring-line hover:bg-mm-bg")}>{toPersianNum(n)}</button>
                  ))}
                  <button type="button" disabled={page >= pages} onClick={() => change({ page: String(page + 1) })} aria-label="صفحهٔ بعدی"
                    className="flex h-10 w-10 items-center justify-center rounded-lg ring-1 ring-line disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                </div>
              </nav>
            )}

            {!loading && packs.length > 0 && (
              <section aria-label="سبدهای آماده‌ی مرتبط">
                <h2 className="mb-3 text-lg font-black text-mm-text">سبدهای آماده‌ای که این کالا را دارند</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{packs.map((p) => (
                  <Link key={p.slug} href={`/packs/${p.slug}`} className="rounded-xl border border-line bg-white p-4 shadow-sm hover:border-mm-blue">
                    <span className="text-[11px] font-bold text-mm-muted">{p.kind_fa}{p.tier_fa ? ` · ${p.tier_fa}` : ""}</span>
                    <p className="mt-1 font-bold text-mm-text">{p.title_fa}</p>
                    <p className="mt-1 text-xs text-mm-muted">{toPersianNum(p.item_count)} قلم · {p.availability === "quote_only" ? "قیمت با استعلام" : "قابل سفارش"}</p>
                  </Link>))}</div>
              </section>
            )}

            {/* B2B CTA (static copy; routes to the existing organizational purchase page) — purchasing roles only (D-2026-11-29-2) */}
            {orgBuyer && <section className="flex flex-col gap-3 rounded-xl border border-honey/50 bg-honey-tint p-4 md:flex-row md:items-center md:justify-between md:p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-mm-navy text-honey"><Truck className="h-5 w-5" /></span>
                <div><h2 className="text-base font-black text-mm-text">خرید عمده یا فاکتور رسمی لازم دارید؟</h2>
                  <p className="mt-1 text-xs leading-6 text-mm-muted">برای خرید سازمانی، استعلام قیمت عمده و صدور فاکتور رسمی از بخش سازمانی اقدام کنید.</p></div>
              </div>
              <Link href="/business" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-mm-navy px-5 text-sm font-bold text-white hover:bg-mm-blue">
                <Building2 className="h-4 w-4" />خرید سازمانی و عمده</Link>
            </section>}
          </section>
        </div>
      </div>
    </div>
  );
}

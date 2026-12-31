import { publicCache } from "@/lib/public-cache";
import Link from "next/link";
import {
  ChevronLeft,
  LayoutGrid,
  List,
  SearchX,
  Bell,
  Boxes,
} from "lucide-react";
import { formatPrice } from "@/lib/utils";
import { site } from "@/lib/server-catalog";
import { Notify } from "./Notify";
import { Filters } from "./Filters";
import { hero } from "./hero";
import {
  type Params,
  type Node,
  type Item,
  type Results,
  type Attribute,
  query,
  url,
  sorts,
} from "./contracts";
import { ProductPhoto } from "../ProductPhoto";
import { TEST_COLOR, TestTag } from "../TestTag";
import s from "./catalog.module.css";

const format = (v: number) => v.toLocaleString("fa-IR");
const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";
const root = "/catalog/infra";

const cached = publicCache<unknown>(256);
async function read<T>(path: string): Promise<T> {
  const res = await fetch(origin + "/api/v1" + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(9000),
  });
  if (!res.ok) throw Error("دریافت اطلاعات فروشگاه ناموفق بود");
  const data = await res.json();
  if (!Array.isArray(path.endsWith("/schema") ? data?.attributes : data?.items))
    throw new Error("Incomplete public catalog response");
  return data;
}
function trail(items: Node[], slug: string): Node[] {
  for (const n of items) {
    if (n.slug === slug) return [n];
    const children = trail(n.children, slug);
    if (children.length) return [n, ...children];
  }
  return [];
}
function Card({ item: p }: { item: Item }) {
  const price =
    p.allowed_channels?.includes("retail") &&
    p.price_minor &&
    p.price_minor > 0 &&
    p.purchasable &&
    p.in_stock
      ? p.price_minor
      : null;
  const old =
    price && p.original_price_minor && p.original_price_minor > price
      ? p.original_price_minor
      : null;
  const discount =
    price && old
      ? ((1 - price / old) * 100).toLocaleString("fa-IR", {
          maximumFractionDigits: 2,
        }) + "٪"
      : null;
  const inquiry = p.inquiry_only || p.price_status === "pending" || p.id < 0;
  return (
    <article
      className={s.card}
      style={p.test_good ? { border: `1.5px dashed ${TEST_COLOR}` } : undefined}
    >
      <div className={s.photo}>
        <ProductPhoto
          src={p.image_url}
          alt={p.title_fa}
          slug={p.category_slug}
          category={p.category_name_fa}
          color={p.test_good ? TEST_COLOR : undefined}
        />
        {discount && <b>{discount}</b>}
      </div>
      <div className={s.info}>
        <h2>
          <Link href={"/products/" + encodeURIComponent(p.slug)}>
            {p.title_fa}
          </Link>
        </h2>
        <div className={s.swatches}>
          {(p.colors ?? (p.color ? [p.color] : [])).map((color) => (
            <span key={color} title={color}>
              <i style={{ backgroundColor: color }} />
              {color}
            </span>
          ))}
        </div>
        <div className={s.price}>
          {price ? (
            <>
              {old && (
                <div>
                  <del>{formatPrice(old)}</del> <em>{discount}</em>
                </div>
              )}
              <strong>{formatPrice(price)}</strong>
            </>
          ) : p.test_price_minor ? (
            <strong style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {formatPrice(p.test_price_minor)}
              <TestTag
                good={p.test_good}
                label={p.test_good ? "تست" : "قیمت تست"}
              />
            </strong>
          ) : p.source_price_minor ? (
            <>
              <small style={{ display: "block" }}>قیمت فهرست تأمین‌کننده</small>
              <strong>{formatPrice(p.source_price_minor)}</strong>
            </>
          ) : inquiry ? (
            <span>استعلام قیمت</span>
          ) : p.in_stock ? (
            <span>قیمت در دسترس نیست</span>
          ) : (
            <span>
              ناموجود · <Notify slug={p.slug} />
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
export async function Catalog({
  slug,
  input,
}: {
  slug?: string;
  input: Params;
}) {
  // Never retain searches or filter combinations in the shared cache.
  const share = Boolean(slug) && Object.keys(input).length === 0;
  function get<T>(path: string): Promise<T> {
    return share ? cached(path, () => read<T>(path)) as Promise<T> : read<T>(path);
  }
  const p = query(input);
  if (slug) p.delete("category");
  const category = slug || p.get("category") || "";
  const encoded = encodeURIComponent(category);
  const path = slug ? "/category/" + encoded : "/search";
  const [tree, children] = await Promise.all([
    get<{ items: Node[] }>(root + "/menu"),
    category
      ? get<{ items: Node[] }>(root + "/category/" + encoded + "/children")
      : null,
  ]);
  const chain = trail(tree.items, category);
  const current = chain.at(-1);
  const name =
    current?.name_fa ||
    (p.get("q") ? "نتایج جستجو برای «" + p.get("q") + "»" : "همه کالاها");
  const crumbs = (
    <nav className={s.crumbs} aria-label="مسیر صفحه">
      <Link href="/">خانه</Link>
      <ChevronLeft size={14} />
      <Link href="/category">دسته‌بندی کالاها</Link>
      {chain.map((n) => (
        <span key={n.id}>
          <ChevronLeft size={14} />
          <Link href={"/category/" + encodeURIComponent(n.slug)}>
            {n.name_fa}
          </Link>
        </span>
      ))}
      {!category && (p.get("sort") || p.get("q")) && (
        <span>
          <ChevronLeft size={14} />
          {hero(p.get("sort") || "relevance", "", undefined, p.get("q") || "").title}
        </span>
      )}
    </nav>
  );
  if (current?.status === "coming_soon")
    return (
      <div className={s.shell}>
        {crumbs}
        <section className={s.soon}>
          <div className={s.icon}>
            <Bell size={32} />
          </div>
          <h1>{name}، به‌زودی</h1>
          <p>شماره موبایل خود را برای اطلاع از عرضهٔ اولین کالا ثبت کنید.</p>
          <form
            method="post"
            action={
              (process.env.NEXT_PUBLIC_API_URL ?? "") +
              "/api/v1" +
              root +
              "/category/" +
              encoded
            }
          >
            <input
              name="phone"
              type="tel"
              dir="ltr"
              autoComplete="tel"
              required
              aria-label="شماره موبایل"
              placeholder="شماره موبایل"
            />
            <button className={s.submit}>خبرم کن</button>
          </form>
          <Link href="/category">دیدن دسته‌های دیگر ←</Link>
        </section>
      </div>
    );
  const args = new URLSearchParams(p);
  args.delete("view");
  args.set("page_size", "24");
  if (category) args.set("category", category);
  const upper = new URLSearchParams(args);
  for (const key of ["page", "min_price", "max_price"]) upper.delete(key);
  upper.set("sort", "price_desc");
  upper.set("page_size", "1");
  const [data, schema] = await Promise.all([
    get<Results>(root + "/products?" + args),
    category
      ? get<{ attributes: Attribute[] }>("/categories/" + encoded + "/schema")
      : null,
  ]);
  if (data.items.some((i) => i.currency !== "IRR"))
    throw Error("واحد پول پشتیبانی نمی‌شود");
  const max =
    data.price_hidden || !data.total
      ? null
      : ((i) => i?.price_minor ?? i?.test_price_minor)(
          (await get<Results>(root + "/products?" + upper)).items[0],
        );
  const list = p.get("view") === "list";
  const sort = p.get("sort") || "relevance";
  const pages = Array.from(
    new Set([1, data.page - 1, data.page, data.page + 1, data.total_pages]),
  ).filter((n) => n > 0 && n <= data.total_pages);
  const ld = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    numberOfItems: data.total,
    itemListElement: data.items.map((row, i) => ({
      "@type": "ListItem",
      position: (data.page - 1) * 24 + i + 1,
      name: row.title_fa,
      url: site + "/products/" + encodeURIComponent(row.slug),
    })),
  };
  const top = hero(sort, category, current?.name_fa, p.get("q") || "");
  return (
    <div className={s.shell}>
      {crumbs}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(ld).replace(/</g, "\\u003c"),
        }}
      />
      <div
        className={s.banner}
        style={{ background: `linear-gradient(to left, ${top.tone})` }}
      >
        <div>
          <h1>{top.title}</h1>
          <p>{top.line}</p>
          <span>{format(data.total)} کالا</span>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {top.art ? <img src={top.art} alt="" /> : <Boxes aria-hidden />}
      </div>
      <div className={s.layout}>
        <Filters
          key={path + p.toString()}
          path={path}
          encoded={p.toString()}
          max={max ? Math.ceil(max / 10) : null}
          schema={schema?.attributes ?? []}
          facets={data.facets}
          childrenList={(children?.items ?? tree.items).map(
            ({ slug, name_fa, product_count }) => ({
              slug,
              name_fa,
              product_count,
            }),
          )}
        />
        <section className={s.results} aria-label="نتایج">
          <div className={s.toolbar}>
            <nav aria-label="مرتب‌سازی">
              {Object.entries(sorts).map(([v, label]) => (
                <Link
                  aria-current={v === sort ? "true" : undefined}
                  key={v}
                  href={url(path, p, { sort: v })}
                >
                  {label}
                </Link>
              ))}
            </nav>
            <div className={s.line}>
              {[
                [LayoutGrid, "grid", "شبکه"],
                [List, "list", "فهرست"],
              ].map(([Icon, v, label]) => (
                <Link
                  key={String(v)}
                  aria-label={String(label)}
                  aria-current={
                    (list ? "list" : "grid") === v ? "true" : undefined
                  }
                  href={url(path, p, { view: String(v) })}
                >
                  <Icon size={19} />
                </Link>
              ))}
            </div>
          </div>
          <div className={s.chips}>
            {[
              ["in_stock", "1", "فقط موجود"],
              ["sort", "discount", "پر تخفیف‌ها"],
            ].map(([k, v, t]) => (
              <Link
                key={k}
                aria-current={p.get(k) === v ? "true" : undefined}
                href={url(path, p, { [k]: p.get(k) === v ? "" : v })}
              >
                {t}
              </Link>
            ))}
          </div>
          {data.items.length ? (
            <div className={list ? s.list : s.grid}>
              {data.items.map((i) => (
                <Card item={i} key={i.id} />
              ))}
            </div>
          ) : (
            <div role="status" className={s.empty}>
              <SearchX size={38} />
              {p.get("in_stock") === "1" ? (
                <>
                  <h2>فعلاً کالای آمادهٔ خرید نداریم</h2>
                  <p>
                    در این فهرست هنوز کالایی با قیمت و موجودی تأییدشده نیست.
                    فیلتر «فقط موجود» را بردارید تا کالاهای همین فهرست را ببینید
                    و استعلام بگیرید.
                  </p>
                  <Link href={url(path, p, { in_stock: "" })}>
                    دیدن کالاهای قابل استعلام
                  </Link>
                  <Link href="/requests/new">ثبت درخواست تأمین</Link>
                </>
              ) : (
                <>
                  <h2>کالایی پیدا نشد</h2>
                  <p>عبارت جستجو یا فیلترها را تغییر دهید.</p>
                </>
              )}
              <Link href={url(path, new URLSearchParams(p.get("sort") ? { sort: p.get("sort")! } : {}), {})}>
                حذف فیلترها
              </Link>
            </div>
          )}
          {data.total_pages > 1 && (
            <nav aria-label="صفحه‌بندی" className={s.pages}>
              {pages.map((n) => (
                <Link
                  key={n}
                  aria-current={n === data.page ? "page" : undefined}
                  href={url(path, p, { page: String(n) })}
                >
                  {format(n)}
                </Link>
              ))}
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}

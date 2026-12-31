"use client";
import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, X } from "lucide-react";
import { type Attribute, type Results, type Node, url } from "./contracts";
import s from "./catalog.module.css";

type Props = {
  path: string;
  encoded: string;
  facets: Results["facets"];
  childrenList: Pick<Node, "name_fa" | "slug" | "product_count">[];
  schema: Attribute[];
  max: number | null;
};
// «۲۵۰ گرم» before «۱ کیلوگرم», «۴ گیگابایت» before «۱۶ گیگابایت».
const digits = (v: string) =>
  v.replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/٫/g, ".");
const size = (v: string) => {
  const n = parseFloat(digits(v));
  return Number.isNaN(n) ? null : n * (/کیلوگرم|ترابایت|(^|\s)لیتر/.test(v) ? 1000 : 1);
};
const bySize = (a: string, b: string) => {
  const x = size(a);
  const y = size(b);
  return x !== null && y !== null ? x - y : a.localeCompare(b, "fa");
};

// What shoppers look for first; the rest keeps its order.
const FIRST = ["رم", "حافظهٔ داخلی", "پردازنده", "سری پردازنده", "اندازه", "وزن", "حجم"];
const rank = (k: string) => {
  const i = FIRST.indexOf(k.slice(5));
  return i < 0 ? FIRST.length : i;
};

export function Filters({
  path,
  encoded,
  facets,
  childrenList,
  schema,
  max,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [term, setTerm] = useState("");
  const p = new URLSearchParams(encoded);
  const [low, setLow] = useState(
    p.has("min_price") ? String(Number(p.get("min_price")) / 10) : "",
  );
  const [high, setHigh] = useState(
    p.has("max_price") ? String(Number(p.get("max_price")) / 10) : "",
  );
  const limit = Math.max(max || 0, Number(high) || 0, Number(low) || 0);
  const reset = new URLSearchParams();
  for (const k of ["q", "category"]) if (p.get(k)) reset.set(k, p.get(k)!);
  function go(form: HTMLFormElement, scroll: boolean) {
    const next = new URLSearchParams();
    for (const key of ["q", "category", "sort", "view"])
      if (p.get(key)) next.set(key, p.get(key)!);
    new FormData(form).forEach((v, k) => next.append(k, String(v)));
    if (low) next.set("min_price", String(Math.round(Number(low) * 10)));
    if (high) next.set("max_price", String(Math.round(Number(high) * 10)));
    setOpen(false);
    start(() => router.push(url(path, next, {}), { scroll }));
  }
  function apply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    go(e.currentTarget, true);
  }
  // Desktop: a tick filters at once. On phones the panel covers the list, so choices wait for the button.
  function tick(e: FormEvent<HTMLFormElement>) {
    const box = e.target as HTMLInputElement;
    if (box.type === "checkbox" && !open) go(e.currentTarget, false);
  }
  function group(key: string, title: string, attr?: Attribute) {
    const values = facets[key] || {};
    const keys = Array.from(
      new Set([...Object.keys(values), ...p.getAll(key)]),
    );
    if (!keys.length) return null;
    if (key.startsWith("spec.")) keys.sort(bySize);
    // Brands with the most goods first; the search box finds the rest.
    if (key === "brand") keys.sort((a, b) => (values[b] ?? 0) - (values[a] ?? 0));
    return (
      <details key={key} open={key === "brand" || p.has(key)}>
        <summary>{title}</summary>
        {key === "brand" && (
          <input
            type="text"
            aria-label="جستجو در برندها"
            placeholder="نام برند"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        )}
        <div className={s.options}>
          {keys.map((v) => (
            <label
              key={v}
              hidden={
                key === "brand" &&
                !v.toLocaleLowerCase().includes(term.trim().toLocaleLowerCase())
              }
            >
              <input
                type="checkbox"
                name={key}
                defaultChecked={p.getAll(key).includes(v)}
                value={v}
              />
              {attr?.options.find((o) => o.code === v)?.label_fa ?? v}
              <small>{(values[v] ?? 0).toLocaleString("fa-IR")}</small>
            </label>
          ))}
        </div>
      </details>
    );
  }
  return (
    <aside className={s.sidebar}>
      <button
        className={s.mobile}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <SlidersHorizontal size={17} /> فیلترها
      </button>
      <form onSubmit={apply} onChange={tick} aria-busy={pending} className={open ? s.expanded : ""}>
        <div className={s.line}>
          <strong>فیلترها</strong>
          <Link href={url(path, reset, {})}>حذف همه</Link>
          <button
            type="button"
            aria-label="بستن"
            className={s.mobile}
            onClick={() => setOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        {childrenList.length > 0 && (
          <details>
            <summary>زیردسته‌ها</summary>
            <div className={s.options}>
              {childrenList.map((c) => (
                <Link
                  key={c.slug}
                  href={url("/category/" + encodeURIComponent(c.slug), p, {
                    category: "",
                  })}
                >
                  {c.name_fa} ({c.product_count.toLocaleString("fa-IR")})
                </Link>
              ))}
            </div>
          </details>
        )}
        <details open>
          <summary>محدوده قیمت (تومان)</summary>
          <div dir="ltr" className={s.range}>
            <input
              aria-label="کف قیمت"
              type="range"
              min={0}
              max={limit}
              disabled={!limit}
              value={Number(low)}
              onChange={(e) =>
                setLow(String(Math.min(+e.target.value, high ? +high : limit)))
              }
            />
            <input
              aria-label="سقف قیمت"
              type="range"
              min={0}
              max={limit}
              disabled={!limit}
              value={high ? +high : limit}
              onChange={(e) =>
                setHigh(String(Math.max(+e.target.value, Number(low))))
              }
            />
          </div>
          <div className={s.line}>
            <input
              type="number"
              step="0.1"
              min={0}
              max={high || undefined}
              aria-label="از قیمت"
              placeholder="از"
              value={low}
              onChange={(e) => setLow(e.target.value)}
            />
            <input
              type="number"
              min={low || 0}
              step="0.1"
              aria-label="تا قیمت"
              placeholder="تا"
              value={high}
              onChange={(e) => setHigh(e.target.value)}
            />
          </div>
        </details>
        {group("brand", "برند")}
        {group("color", "رنگ")}
        {group("seller_type", "نوع فروشنده")}
        {Object.entries({ in_stock: "فقط موجود", fast: "تحویل سریع" }).map(
          ([k, label]) => (
            <label key={k}>
              <input
                type="checkbox"
                defaultChecked={p.get(k) === "1"}
                name={k}
                value="1"
              />
              {label}
              <small>{(facets[k]?.["1"] ?? 0).toLocaleString("fa-IR")}</small>
            </label>
          ),
        )}
        {schema
          .filter((a) => a.is_filterable)
          .map((a) => group("attr." + a.code, a.name_fa, a))}
        {Array.from(
          new Set([...Object.keys(facets), ...Array.from(p.keys())]),
        )
          .filter((k) => k.startsWith("spec."))
          .sort((a, b) => rank(a) - rank(b))
          .map((k) => group(k, k.slice(5)))}
        <button className={s.submit}>{pending ? "در حال اعمال…" : "اعمال فیلترها"}</button>
      </form>
    </aside>
  );
}

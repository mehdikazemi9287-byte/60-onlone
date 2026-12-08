"use client";
// Stitch 74 «فیلترهای پیشرفته» side panel + Stitch 75 mobile bottom sheet.
// Same URL contract as components/catalog/AttributeFilters (attr.<code>, brand, size, min/max price, in_stock, official,
// availability=purchasable). Only facets returned by /api/v1/storefront/products are shown.
import { useEffect, useId, useRef, useState } from "react";
import { BadgeCheck, PackageCheck, ShoppingCart, SlidersHorizontal, X } from "lucide-react";
import type { AttributeFacet, Facets } from "@/lib/storefront";
import { tomanToMinor, type FilterState } from "@/components/catalog/AttributeFilters";
import { latinDigits } from "@/lib/shops";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";

type Change = (values: Record<string, string>) => void;
export type CatOption = { slug: string; name: string; depth: number };
export type ExtraState = { size: string; cat: string; categoryLocked: boolean };

const NUMERIC = new Set(["number", "integer", "measure"]);
const cleanNum = (v: string) => latinDigits(v).replace(/[٫]/g, ".").replace(/[,،٬\s]/g, "");
const rangeLabel = (tok: string, unit: string | null) => {
  const [lo, hi] = tok.split("..");
  const u = unit ? ` ${unit}` : "";
  if (lo && hi) return `${toPersianNum(lo)} تا ${toPersianNum(hi)}${u}`;
  return lo ? `حداقل ${toPersianNum(lo)}${u}` : `حداکثر ${toPersianNum(hi)}${u}`;
};
const plainToman = (minor: number) => formatPrice(minor).replace(" تومان", "");

const section = "space-y-3 border-t border-line pt-4 first:border-0 first:pt-0";
const heading = "block text-sm font-black text-mm-text";
const row = "flex min-h-9 cursor-pointer items-center gap-2.5 text-[13px] text-mm-text hover:text-mm-blue";
const box = "h-4 w-4 shrink-0 accent-[#034EA2]";
const input = "h-10 w-full min-w-0 rounded-lg border border-line bg-warm-cream px-2 text-sm text-mm-text focus:border-mm-blue focus:bg-white focus:outline-none";
const applyBtn = "h-10 shrink-0 rounded-lg bg-petrol px-3 text-xs font-bold text-white hover:bg-ink";

function NumberRange({ f, tokens, onApply }: { f: AttributeFacet; tokens: string[]; onApply: (tok: string) => void }) {
  const cur = tokens.find((t) => t.includes("..")) ?? "";
  const [lo, setLo] = useState(cur.split("..")[0] ?? ""), [hi, setHi] = useState(cur.split("..")[1] ?? "");
  const [err, setErr] = useState("");
  useEffect(() => { setLo(cur.split("..")[0] ?? ""); setHi(cur.split("..")[1] ?? ""); }, [cur]);
  const id = useId();
  return (
    <form className="grid gap-1" onSubmit={(e) => {
      e.preventDefault();
      const a = cleanNum(lo), b = cleanNum(hi);
      if ((a && !Number.isFinite(Number(a))) || (b && !Number.isFinite(Number(b)))) return setErr("فقط عدد وارد کنید");
      if (a && b && Number(a) > Number(b)) return setErr("کمینه از بیشینه بزرگ‌تر است");
      setErr(""); onApply(a || b ? `${a}..${b}` : "");
    }}>
      <div className="flex items-end gap-2">
        <label className="grid min-w-0 flex-1 gap-1 text-[11px] font-bold text-mm-muted" htmlFor={id + "lo"}>از
          <input id={id + "lo"} inputMode="decimal" value={lo} onChange={(e) => setLo(e.target.value)} placeholder={f.min ? toPersianNum(f.min) : ""} className={input} /></label>
        <label className="grid min-w-0 flex-1 gap-1 text-[11px] font-bold text-mm-muted" htmlFor={id + "hi"}>تا
          <input id={id + "hi"} inputMode="decimal" value={hi} onChange={(e) => setHi(e.target.value)} placeholder={f.max ? toPersianNum(f.max) : ""} className={input} /></label>
        <button className={applyBtn}>اعمال</button>
      </div>
      {f.unit && <span className="text-[11px] text-mm-muted">واحد: {f.unit}</span>}
      {err && <span role="alert" className="text-[11px] text-danger-700">{err}</span>}
    </form>
  );
}

type BodyProps = { facets: Facets | null; attrFacets: AttributeFacet[]; state: FilterState; extra: ExtraState; cats: CatOption[]; change: Change; loading: boolean };

function FilterBody({ facets, attrFacets, state, extra, cats, change, loading }: BodyProps) {
  const [pFrom, setPFrom] = useState(""), [pTo, setPTo] = useState("");
  const setAttr = (code: string, toks: string[]) => change({ ["attr." + code]: toks.join(","), page: "1" });
  const toggle = (code: string, v: string) => {
    const cur = state.attrs[code] ?? [];
    setAttr(code, cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]);
  };
  const conditions: { key: string; on: boolean; label: string; Icon: typeof ShoppingCart; set: (v: boolean) => void }[] = [
    { key: "stock", on: state.inStock, label: "فقط کالاهای موجود", Icon: PackageCheck, set: (v) => change({ in_stock: v ? "1" : "", page: "1" }) },
    { key: "buy", on: state.purchasable, label: "فقط قابل خرید آنلاین", Icon: ShoppingCart, set: (v) => change({ availability: v ? "purchasable" : "", page: "1" }) },
    { key: "official", on: state.official, label: "فروشندهٔ رسمی", Icon: BadgeCheck, set: (v) => change({ official: v ? "1" : "", page: "1" }) },
  ];
  return (
    <div className="min-w-0 space-y-4">
      {(facets?.price_range || state.minPrice || state.maxPrice) && (
        <fieldset className={section}>
          <legend className={heading}>محدودهٔ قیمت (تومان)</legend>
          {facets?.price_range && (
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-warm-cream p-2"><span className="block text-[10px] text-mm-muted">کمترین قیمت</span><b className="text-xs tabular-nums text-mm-text">{plainToman(facets.price_range.min)}</b></div>
              <div className="rounded-lg bg-warm-cream p-2"><span className="block text-[10px] text-mm-muted">بیشترین قیمت</span><b className="text-xs tabular-nums text-mm-blue">{plainToman(facets.price_range.max)}</b></div>
            </div>
          )}
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); change({ min_price: tomanToMinor(pFrom), max_price: tomanToMinor(pTo), page: "1" }); }}>
            <label className="grid min-w-0 flex-1 gap-1 text-[11px] font-bold text-mm-muted">از
              <input inputMode="numeric" value={pFrom} onChange={(e) => setPFrom(e.target.value)} className={input}
                placeholder={facets?.price_range ? plainToman(facets.price_range.min) : ""} /></label>
            <label className="grid min-w-0 flex-1 gap-1 text-[11px] font-bold text-mm-muted">تا
              <input inputMode="numeric" value={pTo} onChange={(e) => setPTo(e.target.value)} className={input}
                placeholder={facets?.price_range ? plainToman(facets.price_range.max) : ""} /></label>
            <button className={applyBtn}>اعمال</button>
          </form>
          <p className="text-[11px] text-mm-muted">فقط کالاهای دارای قیمت تأییدشده.</p>
        </fieldset>
      )}

      <fieldset className={section}>
        <legend className={heading}>وضعیت و شرایط خرید</legend>
        <div className="space-y-2">
          {conditions.map(({ key, on, label, Icon, set }) => (
            <label key={key} className={cn("flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 transition", on ? "bg-warm-peach" : "bg-warm-cream/70 hover:bg-warm-cream")}>
              <span className="flex items-center gap-2.5 text-[13px] font-medium text-mm-text"><input type="checkbox" className={box} checked={on} onChange={(e) => set(e.target.checked)} />{label}</span>
              <Icon className="h-4 w-4 text-mm-blue" aria-hidden />
            </label>
          ))}
        </div>
      </fieldset>

      {!extra.categoryLocked && cats.length > 0 && (
        <fieldset className={section}>
          <legend className={heading}>دسته‌بندی</legend>
          <select aria-label="دسته‌بندی" value={extra.cat} onChange={(e) => change({ cat: e.target.value, page: "1" })} className={input}>
            <option value="">همه دسته‌ها</option>
            {cats.map((c) => <option key={c.slug} value={c.slug}>{"— ".repeat(c.depth)}{c.name}</option>)}
          </select>
        </fieldset>
      )}

      {facets && (facets.brands.length > 0 || state.brand) && (
        <fieldset className={section}>
          <legend className={heading}>برندها</legend>
          <div className="max-h-52 space-y-0.5 overflow-y-auto pl-1">
            <label className={row}><input type="radio" name="brand-filter" className={box} checked={!state.brand} onChange={() => change({ brand: "", page: "1" })} /> همه برندها</label>
            {facets.brands.map((b) => (
              <label key={b.value} className={row}><input type="radio" name="brand-filter" className={box} checked={state.brand === b.value} onChange={() => change({ brand: b.value, page: "1" })} />
                <span className="min-w-0 flex-1 truncate">{b.value}</span><span className="text-[11px] tabular-nums text-mm-muted">{toPersianNum(b.count)}</span></label>
            ))}
          </div>
        </fieldset>
      )}

      {facets?.sizes && (facets.sizes.length > 1 || extra.size) && (
        <fieldset className={section}>
          <legend className={heading}>اندازه و وزن</legend>
          <div className="flex flex-wrap gap-1.5">
            {[{ value: "", count: 0 }, ...facets.sizes].map((s) => {
              const on = extra.size === s.value;
              return <button key={s.value || "all"} type="button" onClick={() => change({ size: s.value, page: "1" })} aria-pressed={on}
                className={cn("rounded-full px-3 py-1.5 text-xs font-bold", on ? "bg-petrol text-white" : "bg-warm-cream text-mm-text hover:bg-warm-peach")}>
                {s.value ? `${s.value} (${toPersianNum(s.count)})` : "همه اندازه‌ها"}</button>;
            })}
          </div>
        </fieldset>
      )}

      {loading && !attrFacets.length && <p className="text-xs text-mm-muted" aria-live="polite">در حال دریافت فیلترها…</p>}
      {attrFacets.map((f) => {
        const toks = state.attrs[f.code] ?? [];
        return (
          <fieldset key={f.code} className={section}>
            <legend className={heading}>{f.name_fa}</legend>
            <div className="max-h-56 space-y-0.5 overflow-y-auto pl-1">
              {f.values.map((v) => (
                <label key={v.value} className={row}>
                  <input type="checkbox" className={box} checked={toks.includes(v.value)} onChange={() => toggle(f.code, v.value)} />
                  <span className="min-w-0 flex-1 truncate">{toPersianNum(v.label_fa)}</span>
                  <span className="text-[11px] tabular-nums text-mm-muted" aria-label={`${toPersianNum(v.count)} کالا`}>{toPersianNum(v.count)}</span>
                </label>
              ))}
            </div>
            {NUMERIC.has(f.data_type) && (
              <NumberRange f={f} tokens={toks} onApply={(tok) => setAttr(f.code, [...toks.filter((t) => !t.includes("..")), ...(tok ? [tok] : [])])} />
            )}
          </fieldset>
        );
      })}
    </div>
  );
}

/** Params cleared by «حذف همه». */
export function clearAllValues(state: FilterState, extra: ExtraState): Record<string, string> {
  return { ...Object.fromEntries(Object.keys(state.attrs).map((c) => ["attr." + c, ""])), brand: "", size: "", min_price: "", max_price: "",
    in_stock: "", official: "", availability: "", ...(extra.categoryLocked ? {} : { cat: "" }), page: "1" };
}

export function activeCount(state: FilterState, extra: ExtraState) {
  return Object.values(state.attrs).reduce((n, t) => n + t.length, 0)
    + [state.brand, state.minPrice || state.maxPrice, state.inStock, state.official, state.purchasable, extra.size].filter(Boolean).length;
}

/** Active-filter chips; each removes one token. */
export function SearchActiveChips({ attrFacets, state, extra, change }: { attrFacets: AttributeFacet[]; state: FilterState; extra: ExtraState; change: Change }) {
  const chips: { key: string; label: string; remove: () => void }[] = [];
  const byCode = new Map(attrFacets.map((f) => [f.code, f]));
  for (const [code, toks] of Object.entries(state.attrs)) {
    const f = byCode.get(code);
    for (const t of toks) {
      const lbl = t.includes("..") ? rangeLabel(t, f?.unit ?? null) : toPersianNum(f?.values.find((v) => v.value === t)?.label_fa ?? t);
      chips.push({ key: code + t, label: `${f?.name_fa ?? code}: ${lbl}`, remove: () => change({ ["attr." + code]: toks.filter((x) => x !== t).join(","), page: "1" }) });
    }
  }
  if (state.brand) chips.push({ key: "brand", label: `برند: ${state.brand}`, remove: () => change({ brand: "", page: "1" }) });
  if (extra.size) chips.push({ key: "size", label: `اندازه: ${extra.size}`, remove: () => change({ size: "", page: "1" }) });
  if (state.minPrice || state.maxPrice) chips.push({ key: "price", label: "بازهٔ قیمت", remove: () => change({ min_price: "", max_price: "", page: "1" }) });
  if (state.inStock) chips.push({ key: "stock", label: "فقط موجود", remove: () => change({ in_stock: "", page: "1" }) });
  if (state.official) chips.push({ key: "official", label: "فروشندهٔ رسمی", remove: () => change({ official: "", page: "1" }) });
  if (state.purchasable) chips.push({ key: "avail", label: "قابل خرید آنلاین", remove: () => change({ availability: "", page: "1" }) });
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="فیلترهای فعال">
      {chips.map((c) => (
        <button key={c.key} type="button" onClick={c.remove} aria-label={`حذف فیلتر ${c.label}`}
          className="inline-flex max-w-full items-center gap-1 rounded-full bg-petrol px-3 py-1.5 text-xs font-bold text-white hover:bg-ink">
          <span className="truncate">{c.label}</span><X className="h-3 w-3" aria-hidden />
        </button>
      ))}
      <button type="button" onClick={() => change(clearAllValues(state, extra))} className="px-2 text-xs font-bold text-mm-blue hover:underline">حذف همه</button>
    </div>
  );
}

/** Desktop side card (md+). */
export function SearchFilterAside(props: BodyProps) {
  const n = activeCount(props.state, props.extra);
  return (
    <aside className="hidden md:block" aria-label="فیلترها">
      <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-xl border border-line bg-white shadow-sm">
        <div className="flex items-center justify-between rounded-t-xl bg-warm-cream px-5 py-4">
          <h2 className="flex items-center gap-2 text-base font-black text-mm-text"><SlidersHorizontal className="h-5 w-5 text-mm-blue" />فیلترهای پیشرفته</h2>
          {n > 0 && <button type="button" onClick={() => props.change(clearAllValues(props.state, props.extra))} className="text-xs font-bold text-mm-blue hover:underline">حذف همه</button>}
        </div>
        <div className="p-5"><FilterBody {...props} /></div>
      </div>
    </aside>
  );
}

/** Mobile trigger + bottom sheet (focus-trapped dialog). */
export function SearchFilterSheet(props: BodyProps & { total: number }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null), sheet = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const n = activeCount(props.state, props.extra);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    sheet.current?.querySelector<HTMLElement>("button, input")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setOpen(false); return; }
      if (e.key !== "Tab" || !sheet.current) return;
      const els = [...sheet.current.querySelectorAll<HTMLElement>("button, input, select, a[href]")].filter((x) => !x.hasAttribute("disabled"));
      if (!els.length) return;
      const first = els[0], last = els[els.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; document.removeEventListener("keydown", onKey); trigger.current?.focus(); };
  }, [open]);
  return (
    <>
      <button ref={trigger} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}
        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-mm-text shadow-sm ring-1 ring-line md:hidden">
        <SlidersHorizontal className="h-4 w-4 text-mm-blue" />فیلترها
        {n > 0 && <span className="rounded-full bg-honey px-2 text-[11px] font-black text-mm-deep">{toPersianNum(n)}</span>}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 md:hidden" dir="rtl">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} aria-hidden />
          <div ref={sheet} role="dialog" aria-modal="true" aria-labelledby={titleId}
            className="absolute inset-x-0 bottom-0 flex max-h-[85vh] flex-col rounded-t-2xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 id={titleId} className="flex items-center gap-2 text-base font-black text-mm-text"><SlidersHorizontal className="h-5 w-5 text-mm-blue" />فیلترها</h2>
              <div className="flex items-center gap-1">
                {n > 0 && <button type="button" onClick={() => props.change(clearAllValues(props.state, props.extra))} className="min-h-11 px-2 text-xs font-bold text-mm-blue">حذف همه</button>}
                <button type="button" onClick={() => setOpen(false)} aria-label="بستن فیلترها" className="flex min-h-11 min-w-11 items-center justify-center rounded-lg"><X className="h-5 w-5" /></button>
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden p-4"><FilterBody {...props} /></div>
            <div className="border-t border-line p-3">
              <button type="button" onClick={() => setOpen(false)} className="min-h-12 w-full rounded-xl bg-mm-blue font-bold text-white">
                {props.loading ? "در حال به‌روزرسانی…" : `نمایش ${toPersianNum(props.total)} کالا`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

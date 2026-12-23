"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronLeft, LayoutGrid } from "lucide-react";
import { categories } from "@/lib/api";
import type { TaxNode } from "@/lib/storefront";
import { cn, toPersianNum } from "@/lib/utils";
import { categoryIcon } from "./categoryIcon";

let treeRequest: Promise<TaxNode[]> | null = null;
export function useTaxonomy() {
  const [tree, setTree] = useState<TaxNode[] | null>(null);
  useEffect(() => {
    let off = false;
    treeRequest ??= categories.menu()
      .catch(() => categories.tree().then((t) => t.filter((n) => n.product_count > 0)))
      .catch(() => { treeRequest = null; return []; });
    treeRequest.then((t) => !off && setTree(t));
    return () => { off = true; };
  }, []);
  return tree;
}

export const soon = (n: TaxNode) => n.status === "coming_soon" || !n.product_count;
export const tint = (color?: string, alpha = "1A") => (color ?? "#0A2735") + alpha;

export function SoonTag() {
  return <span className="shrink-0 rounded-full bg-[#F2F1EC] px-1.5 py-px text-[10px] font-medium leading-4 text-[#5C6B75]">به‌زودی</span>;
}

function Leaf({ node }: { node: TaxNode }) {
  return <Link href={`/category/${node.slug}`} className={cn("group/leaf flex min-h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] transition hover:bg-white hover:font-bold hover:text-ink", soon(node) ? "text-[#5C6B75]" : "text-ink-soft")}>
    <span className="truncate">{node.name_fa}</span>{soon(node) && <SoonTag />}</Link>;
}

/** Real product pictures of the open department (no picture → no tile). */
function Pictures({ node }: { node: TaxNode }) {
  const all = [...node.children, ...node.children.flatMap((c) => c.children)].filter((c) => c.image_url && !soon(c) && !c.group);
  const shown = all.filter((c, i) => all.findIndex((x) => x.image_url === c.image_url) === i).slice(0, 5);
  if (!shown.length) return null;
  return <ul className="mt-auto grid grid-cols-5 gap-3 pt-4">{shown.map((c) => <li key={c.slug}>
    <Link href={`/category/${c.slug}`} className="flex flex-col items-center gap-1.5 rounded-2xl bg-white p-2 text-center text-[11px] font-bold leading-4 text-ink shadow-[0_2px_10px_rgba(10,39,53,0.06)] transition hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(10,39,53,0.12)]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={c.image_url!} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = "hidden"; }} className="h-16 w-full rounded-xl object-contain" />
      <span className="line-clamp-1">{c.name_fa}</span></Link></li>)}</ul>;
}

/** Desktop mega-menu: every department on the right, the hovered one's groups and pictures beside it. */
export function MegaMenu() {
  const tree = useTaxonomy();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const out = (e: MouseEvent) => root.current && !root.current.contains(e.target as Node) && setOpen(false);
    window.addEventListener("keydown", esc); window.addEventListener("mousedown", out);
    return () => { window.removeEventListener("keydown", esc); window.removeEventListener("mousedown", out); };
  }, [open]);
  const hover = (v: boolean) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(v), v ? 120 : 180); };
  const current = tree?.[active];

  return (
    <div ref={root} className="relative" onMouseEnter={() => hover(true)} onMouseLeave={() => hover(false)}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="mega-menu"
        className={cn("flex h-9 flex-shrink-0 items-center gap-2 rounded-full px-4 text-[13px] font-bold text-white transition",
          open ? "bg-[#FF6D41]" : "bg-[#0A2735] hover:bg-[#004E72]")}>
        <LayoutGrid className="h-4 w-4" strokeWidth={1.75} />دسته‌بندی کالاها<ChevronDown className={cn("h-3.5 w-3.5 transition", open && "rotate-180")} />
      </button>
      {open && (
        <div id="mega-menu" role="region" aria-label="دسته‌بندی کالاها"
          className="absolute right-0 top-[calc(100%+10px)] z-[70] flex h-[min(560px,calc(100vh-150px))] w-[min(94vw,1120px)] overflow-hidden rounded-3xl border border-line bg-white shadow-[0_24px_60px_rgba(10,39,53,0.18)]">
          {tree === null ? <p role="status" className="p-8 text-sm text-ink-muted">در حال بارگذاری دسته‌ها…</p>
            : !tree.length ? <p className="p-8 text-sm text-ink-muted">دسته‌ها دریافت نشد؛ صفحه را دوباره باز کنید.</p>
            : <>
              <ul className="w-64 shrink-0 overflow-y-auto border-l border-line bg-white p-2">
                {tree.map((n, i) => {
                  const Icon = categoryIcon(n.slug, n.name_fa);
                  return <li key={n.slug}>
                    <Link href={`/category/${n.slug}`} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)}
                      style={i === active ? { background: tint(n.color), color: "#0A2735" } : undefined}
                      className={cn("flex min-h-10 items-center gap-2.5 rounded-xl px-2 text-[13px] transition", i === active ? "font-bold" : "text-ink-soft hover:text-ink")}>
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ background: i === active ? n.color ?? "#0A2735" : tint(n.color), color: i === active ? "#fff" : n.color ?? "#0A2735" }}>
                        <Icon className="h-4 w-4" strokeWidth={1.8} /></span>
                      <span className="flex-1 truncate">{n.name_fa}</span>
                      {soon(n) ? <SoonTag /> : <ChevronLeft className={cn("h-3.5 w-3.5", i === active ? "opacity-100" : "opacity-30")} />}
                    </Link></li>;
                })}
              </ul>
              {current && <div className="flex min-w-0 flex-1 flex-col overflow-y-auto p-5" style={{ background: `linear-gradient(160deg, ${tint(current.color, "24")}, ${tint(current.color, "0D")} 45%, #fff)` }}>
                <div className="mb-4 flex items-center justify-between gap-3">
                  <Link href={`/category/${current.slug}`} className="flex items-center gap-2 text-[17px] font-black text-ink">
                    {current.name_fa}
                    <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold text-white" style={{ background: current.color ?? "#0A2735" }}>
                      {soon(current) ? "خبرم کن" : "دیدن همه"}<ArrowLeft className="h-3.5 w-3.5" /></span></Link>
                  {!soon(current) && <span className="text-xs text-ink-soft">{toPersianNum(current.product_count)} کالا</span>}
                </div>
                {current.children.some((c) => c.children.length) ? (
                  <div className="columns-3 gap-6">
                    {current.children.map((c) => <div key={c.slug + c.name_fa} className="mb-5 break-inside-avoid">
                      {c.group ? <p className="mb-1 border-r-[3px] pr-2 text-[13px] font-black text-ink" style={{ borderColor: current.color }}>{c.name_fa}</p>
                        : <Link href={`/category/${c.slug}`} className="mb-1 flex items-center gap-1 border-r-[3px] pr-2 text-[13px] font-black text-ink hover:underline" style={{ borderColor: current.color }}>{c.name_fa}<ChevronLeft className="h-3.5 w-3.5" /></Link>}
                      <ul>{c.children.map((s) => <li key={s.slug}><Leaf node={s} /></li>)}</ul>
                    </div>)}
                  </div>
                ) : <ul className="grid grid-cols-3 gap-x-6 gap-y-1">{current.children.map((c) => <li key={c.slug}><Leaf node={c} /></li>)}</ul>}
                <Pictures node={current} />
              </div>}
            </>}
        </div>
      )}
    </div>
  );
}

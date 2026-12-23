"use client";
// One card shape for a group of categories, shared by the desktop menu and /category, so both read as one table:
// tinted head (picture, name, count) and even two-column rows (name on the right, count on the left).
import { useState } from "react";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { TaxNode } from "@/lib/storefront";
import { cn, toPersianNum } from "@/lib/utils";
import { categoryIcon } from "./categoryIcon";

export const soon = (n: TaxNode) => n.status === "coming_soon" || !n.product_count;
export const tint = (color?: string, alpha = "1A") => (color ?? "#0A2735") + alpha;

export function SoonTag() {
  return <span className="shrink-0 rounded-full bg-[#F2F1EC] px-1.5 py-px text-[10px] font-medium leading-4 text-[#5C6B75]">به‌زودی</span>;
}

/** Real product picture of a category, or its icon on the department colour. */
export function NodeThumb({ node, color, className }: { node: TaxNode; color?: string; className: string }) {
  const [failed, setFailed] = useState(false);
  const Icon = categoryIcon(node.slug, node.name_fa);
  return (
    <span className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white shadow-[0_1px_4px_rgba(10,39,53,0.08)]", className)} style={{ color: color ?? "#0A2735" }}>
      {node.image_url && !failed
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={node.image_url} alt="" loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-contain p-1" />
        : <Icon className="h-1/2 w-1/2" strokeWidth={1.6} aria-hidden="true" />}
    </span>
  );
}

function Row({ node, color, compact }: { node: TaxNode; color?: string; compact?: boolean }) {
  return (
    <Link href={`/category/${node.slug}`} title={node.name_fa}
      className={cn("group/row flex min-w-0 items-center gap-2 rounded-lg px-2 text-[#304A59] transition-colors hover:bg-[#F6F4EF] hover:text-[#0A2735]", compact ? "min-h-8 text-[12.5px]" : "min-h-10 text-[13px]")}>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full transition-transform group-hover/row:scale-150" style={{ background: soon(node) ? "#CBD2D6" : color }} />
      <span className="min-w-0 flex-1 truncate">{node.name_fa}</span>
      {soon(node) ? <SoonTag /> : !compact && <span className="hidden shrink-0 text-[11px] tabular-nums text-[#5C6B75] md:inline">{toPersianNum(node.product_count)}</span>}
    </Link>
  );
}

export function GroupCard({ node, color, compact }: { node: TaxNode; color?: string; compact?: boolean }) {
  const head = (
    <>
      <NodeThumb node={node} color={color} className={compact ? "h-10 w-10" : "h-14 w-14"} />
      <span className="min-w-0 flex-1">
        <b className={cn("block truncate font-black text-[#0A2735]", compact ? "text-[13px]" : "text-[15px]")}>{node.name_fa}</b>
        <small className="block text-[11px] leading-5 text-[#304A59]">{soon(node) ? "به‌زودی" : `${toPersianNum(node.product_count)} کالا`}</small>
      </span>
    </>
  );
  const cls = cn("flex items-center gap-3", compact ? "p-2.5" : "p-3");
  const style = { background: `linear-gradient(100deg, ${tint(color, "2E")}, ${tint(color, "12")})` };
  return (
    <section className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-[#E9E5DC] transition-shadow hover:shadow-[0_8px_24px_rgba(10,39,53,0.08)]">
      {node.group ? <div className={cls} style={style}>{head}</div>
        : <Link href={`/category/${node.slug}`} className={cls} style={style}>{head}<ChevronLeft className="h-4 w-4 shrink-0" style={{ color }} aria-hidden="true" /></Link>}
      <ul className={cn("grid grid-cols-2 gap-x-1", compact ? "p-1.5" : "p-2")}>
        {node.children.map((c) => <li key={c.slug} className="min-w-0"><Row node={c} color={color} compact={compact} /></li>)}
      </ul>
    </section>
  );
}

/** A category without sub-groups: one even tile. */
export function LeafTile({ node, color, compact }: { node: TaxNode; color?: string; compact?: boolean }) {
  return (
    <Link href={`/category/${node.slug}`}
      className={cn("flex h-full min-w-0 items-center gap-3 rounded-2xl bg-white ring-1 ring-[#E9E5DC] transition hover:-translate-y-0.5 hover:shadow-[0_8px_24px_rgba(10,39,53,0.08)]", compact ? "p-2.5" : "p-3")}>
      <span className="rounded-xl p-1" style={{ background: tint(color, "1F") }}><NodeThumb node={node} color={color} className={compact ? "h-10 w-10" : "h-12 w-12"} /></span>
      <span className="min-w-0 flex-1">
        <b className={cn("line-clamp-2 font-bold leading-5 text-[#0A2735]", compact ? "text-[12.5px]" : "text-[14px]")}>{node.name_fa}</b>
        {soon(node) ? <SoonTag /> : <small className="block text-[11px] leading-5 tabular-nums text-[#5C6B75]">{toPersianNum(node.product_count)} کالا</small>}
      </span>
    </Link>
  );
}

export function CategoryGrid({ node, compact }: { node: TaxNode; compact?: boolean }) {
  const groups = node.children.filter((c) => c.children.length);
  const leaves = node.children.filter((c) => !c.children.length);
  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {groups.length > 0 && <div className={cn("grid", compact ? "gap-3" : "gap-4 sm:grid-cols-2", groups.length === 2 || groups.length === 4 ? compact && "grid-cols-2" : compact ? "grid-cols-3" : "xl:grid-cols-3")}>
        {groups.map((g) => <GroupCard key={g.slug + g.name_fa} node={g} color={node.color} compact={compact} />)}</div>}
      {leaves.length > 0 && <div className={cn("grid", compact ? "grid-cols-3 gap-3" : "grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3")}>
        {leaves.map((l) => <LeafTile key={l.slug} node={l} color={node.color} compact={compact} />)}</div>}
    </div>
  );
}

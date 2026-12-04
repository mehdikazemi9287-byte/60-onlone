"use client";
// Marketplace product card for the homepage rails (Stitch 65/66 product tiles + Stitch 08/12 card language):
// fixed square image box, brand line, 2-line title, price area, one action. Everything comes from the real
// product row: price only when the seller's price is verified (purchasable), otherwise «قیمت پس از استعلام»
// with an inquiry action. No invented discount, rating or stock badge.
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Layers, MessageSquareText, ShoppingCart } from "lucide-react";
import { ApiError, cart as cartApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { Product } from "@/lib/types";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";

const BTN = "inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-[13px] font-bold transition";
export const PRIMARY_BTN = `${BTN} bg-mm-blue text-white hover:bg-mm-navy`;
export const QUIET_BTN = `${BTN} border border-[#D5DEE7] bg-white text-mm-navy hover:border-mm-blue hover:text-mm-blue`;

export function AddToCart({ p, label = "افزودن به سبد", className }: { p: Product; label?: string; className?: string }) {
  const { token } = useAuth();
  const router = useRouter(), path = usePathname();
  const [state, setState] = useState<"idle" | "busy" | "done" | string>("idle");
  if ((p.variant_count ?? 1) > 1) return <Link href={`/products/${p.slug}`} className={cn(PRIMARY_BTN, className)}>انتخاب مدل</Link>;
  const add = async () => {
    if (!token) { router.push(`/login?next=${encodeURIComponent(path || "/")}`); return; }
    setState("busy");
    try { await cartApi.add(token, p.id, 1); setState("done"); setTimeout(() => setState("idle"), 2000); }
    catch (e) { setState(e instanceof ApiError ? e.message : "افزودن ناموفق بود"); setTimeout(() => setState("idle"), 3500); }
  };
  const msg = state === "done" ? "به سبد اضافه شد" : state === "busy" ? "در حال افزودن…" : state === "idle" ? label : state;
  const failed = state !== "idle" && state !== "busy" && state !== "done";
  return (
    <button type="button" onClick={add} disabled={state === "busy"} aria-live="polite"
      className={cn(PRIMARY_BTN, failed && "bg-danger-50 text-danger-700 hover:bg-danger-50", state === "done" && "bg-[#1F7A4D] hover:bg-[#1F7A4D]", className)}>
      {state === "idle" && <ShoppingCart className="h-4 w-4" aria-hidden />}<span className="line-clamp-1">{msg}</span>
    </button>);
}

export function ProductImg({ src, alt }: { src?: string | null; alt: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-contain" />
    : <span className="block h-full w-full rounded-md bg-[#F3F5F8]" aria-hidden />;
}

export function priceOf(p: Product): string | null {
  return p.purchasable && p.price_minor ? `${p.price_from ? "از " : ""}${formatPrice(p.price_minor)}` : null;
}

/** `rowOnMobile` (Stitch 66): below md the card is a horizontal row — photo on the start side, text and price beside
 * it, a compact action; from md up it is the normal vertical tile. */
export function HomeProductCard({ p, className, rowOnMobile = false }: { p: Product; className?: string; rowOnMobile?: boolean }) {
  const href = `/products/${p.slug}`;
  const price = priceOf(p);
  const variants = p.variant_count ?? 1;
  const row = rowOnMobile;
  return (
    <article className={cn("group relative flex h-full rounded-lg bg-white p-3 ring-1 ring-[#E9EDF2] transition hover:shadow-[0_6px_20px_rgba(17,24,39,0.10)] hover:ring-[#D5DEE7]",
      row ? "flex-row gap-3 md:flex-col md:gap-0" : "flex-col", className)}>
      <Link href={href} className={cn("relative block aspect-square shrink-0 overflow-hidden rounded-md bg-white p-2", row && "w-24 max-md:self-start max-md:bg-[#F7F9FC] md:w-auto")} tabIndex={-1} aria-hidden>
        <span className="block h-full w-full transition duration-300 group-hover:scale-[1.04]"><ProductImg src={p.image_url} alt="" /></span>
        {variants > 1 && <span className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-1 rounded-full bg-[#F3F6FA] px-2 py-0.5 text-[11px] font-bold text-mm-navy"><Layers className="h-3 w-3" aria-hidden />{toPersianNum(variants)} مدل</span>}
      </Link>
      <div className={cn("flex min-w-0 flex-1 flex-col", row && "md:flex-none")}>
      <span className={cn("mt-2 line-clamp-1 min-h-[18px] text-[11px] text-mm-muted md:text-xs", row && "max-md:mt-0")}>{p.brand || p.category?.name || " "}</span>
      <h3 className={cn("mt-0.5 text-[13px] font-bold leading-[21px] text-mm-text md:min-h-[44px] md:text-sm md:leading-[22px]", !row && "min-h-[42px]")}>
        <Link href={href} className="line-clamp-2 hover:text-mm-blue">{p.name}</Link>
      </h3>
      <div className={cn("mt-2 flex flex-col justify-end", row ? "md:min-h-[44px]" : "min-h-[44px]")}>
        {price
          ? <b className="text-left text-[15px] font-black tabular-nums text-mm-text md:text-base">{price}</b>
          : <><span className="text-left text-[13px] font-bold text-mm-navy">قیمت پس از استعلام</span>
              <span className="text-left text-[11px] text-mm-muted">قیمت روز را فروشنده اعلام می‌کند</span></>}
      </div>
      <div className="mt-2.5">
        {price
          ? <AddToCart p={p} />
          : <Link href={`/requests/new?slug=${encodeURIComponent(p.slug)}&quantity=1`} aria-label={`استعلام قیمت ${p.name}`} className={QUIET_BTN}><MessageSquareText className="h-4 w-4" aria-hidden />استعلام قیمت</Link>}
      </div>
      </div>
    </article>);
}

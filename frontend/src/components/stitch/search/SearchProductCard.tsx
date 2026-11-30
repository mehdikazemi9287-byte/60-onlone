"use client";
// Stitch 74/75 listing card (search/category only). The shared ProductCard (used elsewhere) stays untouched.
// Every value comes from the storefront API row; a missing value is simply not shown.
import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Check, Clock, Eye, Heart, Loader2, Plus, ShoppingCart, Star } from "lucide-react";
import type { Product } from "@/lib/types";
import { useAuth } from "@/lib/auth-context";
import { cart as cartApi, ApiError } from "@/lib/api";
import { useWishlist } from "@/lib/wishlist";
import { useModeAccess } from "@/lib/shopping-mode";
import { isTinyImage } from "@/components/product/ProductCard";
import { cn, formatPrice, toPersianNum } from "@/lib/utils";

/** Backend may now return `coming_soon` (LAUNCH V1 category sale lock); the shared type does not list it yet. */
export const isComingSoon = (p: Product) => (p.availability as string | undefined) === "coming_soon";

function AddButton({ productId }: { productId: number }) {
  const { token } = useAuth();
  const router = useRouter(), pathname = usePathname();
  const [state, setState] = useState<"idle" | "loading" | "added">("idle");
  const [error, setError] = useState<string | null>(null);
  const add = async (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (!token) { router.push(`/login?next=${encodeURIComponent(pathname)}`); return; }
    setState("loading"); setError(null);
    try {
      await cartApi.add(token, productId, 1);
      setState("added"); setTimeout(() => setState("idle"), 2000);
    } catch (err) {
      setState("idle");
      setError(err instanceof ApiError ? err.message : "افزودن به سبد ناموفق بود");
      setTimeout(() => setError(null), 3000);
    }
  };
  const label = error ? "خطا" : state === "added" ? "افزوده شد" : "افزودن به سبد خرید";
  const Icon = state === "loading" ? Loader2 : state === "added" ? Check : null;
  return (
    <span className="relative flex shrink-0 md:flex-1">
      {/* mobile: round + (Stitch 75) */}
      <button type="button" onClick={add} disabled={state === "loading"} aria-label={label}
        className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white shadow-sm transition md:hidden",
          error ? "bg-danger-600" : state === "added" ? "bg-success-600" : "bg-mm-blue active:scale-95")}>
        {Icon ? <Icon className={cn("h-5 w-5", state === "loading" && "animate-spin")} /> : <Plus className="h-5 w-5" strokeWidth={2.5} />}
      </button>
      {/* desktop: full-width button (Stitch 74) */}
      <button type="button" onClick={add} disabled={state === "loading"}
        className={cn("hidden h-11 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-bold text-white shadow-sm transition md:flex",
          error ? "bg-danger-600" : state === "added" ? "bg-success-600" : "bg-mm-navy hover:bg-mm-blue", state === "loading" && "cursor-wait opacity-70")}>
        {Icon ? <Icon className={cn("h-4 w-4", state === "loading" && "animate-spin")} /> : <ShoppingCart className="h-4 w-4" />}{label}
      </button>
      {error && <span role="alert" className="absolute bottom-full left-0 z-10 mb-1 w-44 rounded-lg border border-danger-50 bg-white p-2 text-[11px] text-danger-600 shadow-lg">{error}</span>}
    </span>
  );
}

export function SearchProductCard({ product }: { product: Product }) {
  // Journey 2026-11-30: organization-only wording only for a purchasing member; everyone else gets a neutral label.
  const orgBuyer = useModeAccess().org;
  const wishlist = useWishlist();
  const [imageFailed, setImageFailed] = useState(false);
  const soon = isComingSoon(product);
  const hasImage = !!product.image_url && !product.image_url.includes("picsum.photos") && !imageFailed;
  const discountPct = !soon && product.original_price_minor && product.price_minor != null && product.original_price_minor > product.price_minor
    ? Math.round((1 - product.price_minor / product.original_price_minor) * 100) : 0;
  const multi = (product.variant_count ?? 1) > 1;
  const priceHidden = (product as { price_hidden?: boolean }).price_hidden;
  const canAdd = !soon && product.purchasable && product.stock !== 0 && !multi;
  const liked = wishlist.has(product.slug);

  return (
    <Link href={`/products/${product.slug}`}
      className="group flex h-full flex-col rounded-xl border border-line bg-white p-2.5 shadow-sm transition hover:shadow-md md:p-4">
      <div className="relative flex aspect-square w-full items-center justify-center overflow-hidden rounded-lg bg-mm-bg md:aspect-auto md:h-52">
        {hasImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image_url} alt={product.name} onError={() => setImageFailed(true)}
            onLoad={(e) => { if (isTinyImage(e.currentTarget)) setImageFailed(true); }}
            className={cn("h-full w-full object-contain p-3 transition-transform duration-300 group-hover:scale-105 md:p-4", soon && "opacity-60 grayscale")} />
        ) : (
          <span className="flex flex-col items-center gap-1.5 px-3 text-center" aria-hidden>
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-base font-black text-mm-navy ring-1 ring-line">{(product.brand || product.name).slice(0, 1)}</span>
            <span className="line-clamp-1 text-[11px] text-mm-muted">{product.category?.name ?? ""}</span>
          </span>
        )}
        {soon ? (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-mm-navy px-2.5 py-1 text-[11px] font-bold text-white"><Clock className="h-3 w-3" />به‌زودی</span>
        ) : discountPct > 0 ? (
          <span className="absolute right-2 top-2 rounded-full bg-honey px-2.5 py-1 text-[11px] font-black text-mm-deep">٪{toPersianNum(discountPct)} تخفیف</span>
        ) : null}
        <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); wishlist.toggle(product.slug); }}
          aria-label={liked ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها"} aria-pressed={liked}
          className={cn("absolute left-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow-sm backdrop-blur-sm transition hover:text-danger-600",
            liked ? "text-danger-600" : "text-mm-muted")}>
          <Heart className="h-4 w-4" fill={liked ? "currentColor" : "none"} />
        </button>
      </div>

      <div className="mt-3 flex flex-1 flex-col">
        <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-mm-muted">
          <span className="truncate">{[product.brand, product.category?.name].filter(Boolean).join(" · ")}</span>
          {product.rating != null && product.rating > 0 && (
            <span className="inline-flex shrink-0 items-center gap-0.5 text-honey-hover"><Star className="h-3 w-3" fill="currentColor" />{toPersianNum(product.rating.toFixed(1))}
              {product.review_count ? <span className="text-mm-muted">({toPersianNum(product.review_count)})</span> : null}</span>
          )}
        </div>
        <h3 className="line-clamp-2 min-h-12 text-sm font-bold leading-6 text-mm-text md:text-[15px]">{product.name}</h3>
        {multi && (
          <span className="mt-1.5 w-fit rounded-md bg-mm-bg px-2 py-0.5 text-[11px] font-semibold text-mm-muted">
            {toPersianNum(product.variant_count!)} مدل/اندازه{product.variant_labels?.length ? `: ${product.variant_labels[0]} تا ${product.variant_labels[product.variant_labels.length - 1]}` : ""}
          </span>
        )}
        <div className="flex-1" />

        <div className="mt-3 rounded-lg bg-mm-bg/70 px-2.5 py-2 md:bg-transparent md:p-0">
          {soon ? (
            <p className="text-xs leading-5 text-mm-muted"><b className="text-mm-navy">به‌زودی</b> — فروش این دسته هنوز آغاز نشده است.</p>
          ) : priceHidden ? (
            <span className="inline-flex w-fit rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-mm-muted ring-1 ring-line">{orgBuyer ? "قیمت فقط برای مشتریان سازمانی" : "برای خرید شخصی عرضه نمی‌شود"}</span>
          ) : product.price_minor != null ? (
            <div className="flex flex-col items-start md:items-end">
              {discountPct > 0 && <span className="text-[11px] text-mm-muted line-through tabular-nums">{formatPrice(product.original_price_minor!)}</span>}
              <span className="text-base font-black tabular-nums text-mm-blue md:text-lg">{product.price_from ? "از " : ""}{formatPrice(product.price_minor)}</span>
            </div>
          ) : product.list_price_minor ? (
            <div className="flex flex-col items-start md:items-end">
              <span className="text-[10px] font-bold text-mm-muted">آخرین قیمت اعلامی تأمین‌کننده</span>
              <span className="text-base font-black tabular-nums text-mm-navy">{product.price_from || multi ? "از " : ""}{formatPrice(product.list_price_minor)}</span>
            </div>
          ) : (
            <span className="inline-flex w-fit rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-mm-muted ring-1 ring-line">قیمت با استعلام</span>
          )}
          {!soon && product.stock != null && product.stock > 0 && product.stock < 10 && (
            <p className="mt-1 text-[11px] font-bold text-danger-600">تنها {toPersianNum(product.stock)} عدد باقی مانده</p>
          )}
        </div>

        <div className="mt-3 flex items-center gap-2">
          {soon ? (
            <span className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line bg-mm-bg text-xs font-bold text-mm-muted"><Clock className="h-4 w-4" />به‌زودی</span>
          ) : canAdd ? (
            <><span className="flex-1 truncate text-[11px] text-mm-muted md:hidden">{product.category?.name ?? ""}</span><AddButton productId={product.id} /></>
          ) : product.purchasable && multi ? (
            <span className="flex h-11 flex-1 items-center justify-center rounded-lg bg-mm-navy text-xs font-bold text-white">انتخاب اندازه</span>
          ) : product.stock === 0 && product.price_minor != null ? (
            <span className="flex h-11 flex-1 items-center justify-center rounded-lg bg-mm-bg text-xs font-bold text-mm-muted">در حال حاضر ناموجود</span>
          ) : product.price_minor == null ? (
            <span className="flex h-11 flex-1 items-center justify-center rounded-lg border border-mm-navy px-2 text-center text-xs font-bold text-mm-navy group-hover:bg-mm-navy group-hover:text-white">
              {product.org_only ? (orgBuyer ? "ویژه خرید سازمانی" : "جزئیات کالا") : product.list_price_minor ? "انتخاب و استعلام" : "درخواست قیمت روز"}</span>
          ) : <span className="flex-1" />}
          <span aria-hidden title="مشاهدهٔ جزئیات" className="hidden h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-mm-bg text-mm-navy transition group-hover:bg-honey-tint md:flex"><Eye className="h-4 w-4" /></span>
        </div>
      </div>
    </Link>
  );
}

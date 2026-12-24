"use client";
// Wishlist tab of Stitch screen 89. The wishlist is stored only in this browser (lib/wishlist.ts, localStorage);
// each saved slug is resolved through the real catalog API. «افزودن همه به سبد» (Stitch 030) adds every buyable item once and
// keeps the list. No backend wishlist exists, so share / recurring baskets from Stitch are not rendered (see docs/design/stitch/impl/personal-tools/REPORT.md).
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpDown, BadgeCheck, Filter, Heart, Contact, Info, Mail, Phone, ShoppingCart, User } from "lucide-react";
import { addresses as addressesApi, cart as cartApi, catalog } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { ProductCard } from "@/components/product/ProductCard";
import { useWishlist } from "@/lib/wishlist";
import type { Product } from "@/lib/types";
import { cn, toPersianNum } from "@/lib/utils";
import { WishlistAddressFrame } from "./WishlistAddressFrame";
import { SoonBadge, pBtnPrimary, pCard } from "./PersonalShell";

/** Stitch 176/177 «اطلاعات حساب کاربری»: only the fields GET /auth/me returns (name, mobile, email).
 *  National ID, birth date and refund card have no backend field → not shown; profile editing → «به‌زودی». */
function AccountInfo() {
  const { user } = useAuth();
  if (!user) return null;
  const rows: { icon: typeof User; label: string; value: string | null | undefined; ltr?: boolean; verified?: boolean }[] = [
    { icon: User, label: "نام و نام خانوادگی", value: user.full_name },
    { icon: Phone, label: "شماره موبایل", value: user.phone ? toPersianNum(user.phone) : null, ltr: true },
    { icon: Mail, label: "ایمیل", value: user.email, ltr: true },
  ];
  return (
    <section aria-labelledby="acct-info-h" className={cn(pCard, "mt-6 p-4 md:p-6")}>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warm-sand text-petrol" aria-hidden><Contact className="h-5 w-5" /></span>
          <div>
            <h2 id="acct-info-h" className="text-base font-black text-ink">اطلاعات حساب کاربری</h2>
            <p className="mt-0.5 text-xs text-mm-muted">مشخصاتی که برای صدور فاکتور و پیگیری سفارش به کار می‌رود.</p>
          </div>
        </div>
        <span className="flex items-center gap-2 text-xs font-bold text-mm-muted">ویرایش اطلاعات <SoonBadge /></span>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((r) => (
          <div key={r.label} className="rounded-xl bg-warm-cream p-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-bold text-mm-muted"><r.icon className="h-3.5 w-3.5" aria-hidden />{r.label}</dt>
            <dd className="mt-1 truncate text-sm font-bold text-ink" dir={r.ltr && r.value ? "ltr" : undefined} style={r.ltr ? { textAlign: "right" } : undefined}>
              {r.value || <span className="font-normal text-mm-muted">ثبت نشده</span>}
              {r.label === "شماره موبایل" && r.value && <BadgeCheck className="ms-1 inline h-4 w-4 text-emerald-700" aria-label="ثبت‌شده" />}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type FilterId = "all" | "discount" | "available";
const FILTERS: { id: FilterId; label: string; test: (p: Product) => boolean }[] = [
  { id: "all", label: "همهٔ اقلام", test: () => true },
  { id: "discount", label: "دارای تخفیف", test: (p) => !!p.original_price_minor && p.price_minor != null && p.original_price_minor > p.price_minor },
  { id: "available", label: "قابل خرید و موجود", test: (p) => !!p.purchasable && p.price_minor != null && p.stock !== 0 },
];

export function WishlistView() {
  const wishlist = useWishlist();
  const { token } = useAuth();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [addrCount, setAddrCount] = useState<number | null>(null);
  const [filter, setFilter] = useState<FilterId>("all");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const slugKey = wishlist.slugs.join("|");

  useEffect(() => {
    let cancelled = false;
    if (wishlist.slugs.length === 0) { setProducts([]); return; }
    setProducts(null);
    Promise.all(wishlist.slugs.map((slug) => catalog.get(slug).then((res) => res.product).catch(() => null)))
      .then((items) => { if (!cancelled) setProducts(items.filter((item): item is Product => item !== null)); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slugKey]);

  useEffect(() => {
    if (!token) { setAddrCount(null); return; }
    addressesApi.list(token).then((r) => setAddrCount(r.items.length)).catch(() => setAddrCount(null));
  }, [token]);

  const visible = useMemo(() => {
    if (!products) return [];
    const order = new Map(wishlist.slugs.map((s, i) => [s, i]));
    const f = FILTERS.find((x) => x.id === filter)!;
    return products.filter(f.test).sort((a, b) => {
      const d = (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0);
      return sort === "newest" ? -d : d;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, filter, sort, slugKey]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map((f) => [f.id, products ? products.filter(f.test).length : 0])), [products]);

  // Same rule as the product card's own button: a product with several variants must be chosen on its page.
  const buyable = useMemo(() => (products ?? []).filter((p) => FILTERS[2].test(p) && (p.variant_count ?? 1) <= 1), [products]);
  const addAll = async () => {
    if (!token) { window.location.href = "/login?next=/wishlist"; return; }
    setAdding(true); setAddMsg(null);
    const failed: string[] = [];
    for (const p of buyable) { try { await cartApi.add(token, p.id, 1); } catch { failed.push(p.name); } }
    const done = buyable.length - failed.length;
    setAddMsg({ ok: !failed.length, text: `${toPersianNum(done)} کالا به سبد اضافه شد.${failed.length ? ` اضافه نشد: ${failed.join("، ")}` : ""}` });
    setAdding(false);
  };

  return (
    <WishlistAddressFrame active="wishlist" wishlistCount={wishlist.slugs.length} addressCount={addrCount}>
      {products === null ? (
        <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4" aria-label="در حال بارگذاری علاقه‌مندی‌ها">
          {Array.from({ length: Math.min(Math.max(wishlist.slugs.length, 2), 4) }).map((_, i) => <div key={i} className="h-80 animate-pulse rounded-lg bg-black/5" />)}
        </div>
      ) : products.length === 0 ? (
        <div className={cn(pCard, "px-6 py-16 text-center")}>
          <Heart className="mx-auto mb-3 h-12 w-12 text-mm-muted/40" aria-hidden />
          <p className="font-bold text-mm-text">علاقه‌مندی‌های شما خالی است</p>
          <p className="mb-5 mt-1 text-sm text-mm-muted">با زدن نشان قلب روی هر کالا، آن را اینجا نگه دارید.</p>
          <Link href="/category" className={pBtnPrimary}>مشاهدهٔ دسته‌بندی‌ها</Link>
        </div>
      ) : (
        <>
          {/* Filter bar */}
          <div className={cn(pCard, "mb-4 flex flex-col gap-3 p-3 md:flex-row md:items-center md:justify-between md:px-4")}>
            <div className="flex items-center gap-2 overflow-x-auto">
              <span className="flex shrink-0 items-center gap-1 text-sm font-bold text-mm-text"><Filter className="h-4 w-4" aria-hidden />فیلتر کالاها:</span>
              {FILTERS.map((f) => (
                <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
                  className={cn("min-h-9 shrink-0 rounded-full px-3 text-xs font-bold transition",
                    filter === f.id ? "bg-petrol text-white" : "bg-warm-sand text-petrol hover:bg-warm-beige")}>
                  {f.label} ({toPersianNum(counts[f.id] ?? 0)})
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-mm-muted">
              <ArrowUpDown className="h-4 w-4" aria-hidden />مرتب‌سازی:
              <select value={sort} onChange={(e) => setSort(e.target.value as "newest" | "oldest")}
                className="min-h-9 rounded-xl border border-warm-beige bg-white px-2 text-xs font-bold text-petrol">
                <option value="newest">جدیدترین نشان‌شده‌ها</option>
                <option value="oldest">قدیمی‌ترین نشان‌شده‌ها</option>
              </select>
            </label>
          </div>

          {buyable.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <button type="button" onClick={addAll} disabled={adding} className={cn(pBtnPrimary, "disabled:opacity-60")}>
                <ShoppingCart className="h-4 w-4" aria-hidden />{adding ? "در حال افزودن…" : `افزودن همهٔ موجودها به سبد (${toPersianNum(buyable.length)})`}</button>
              {addMsg && <p role={addMsg.ok ? "status" : "alert"} className={cn("text-xs font-bold", addMsg.ok ? "text-success-700" : "text-danger-700")}>{addMsg.text} <Link href="/cart" className="underline underline-offset-4">دیدن سبد</Link></p>}
            </div>
          )}
          {visible.length ? (
            // Own grid (not ProductGrid): one column below 480px so the shared ProductCard's price + add-to-cart row is not clipped.
            <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 md:grid-cols-3 md:gap-5 lg:grid-cols-4">
              {visible.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          ) : (
            <p className={cn(pCard, "p-8 text-center text-sm text-mm-muted")}>کالایی با این فیلتر در فهرست شما نیست.</p>
          )}

          {products.length < wishlist.slugs.length && (
            <p className="mt-4 text-xs text-mm-muted">{toPersianNum(wishlist.slugs.length - products.length)} کالای نشان‌شده دیگر در کاتالوگ در دسترس نیست و نمایش داده نمی‌شود.</p>
          )}
          <p className="mt-4 flex items-start gap-2 rounded-xl border border-sun/60 bg-sun-soft p-3 text-xs leading-6 text-mm-muted">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            فهرست علاقه‌مندی فعلاً فقط روی همین مرورگر نگه داشته می‌شود و با ورود از دستگاه دیگر منتقل نمی‌شود.
          </p>
        </>
      )}
      <AccountInfo />
    </WishlistAddressFrame>
  );
}

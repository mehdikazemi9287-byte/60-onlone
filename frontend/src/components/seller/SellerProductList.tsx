"use client";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { STATUS_TONE, type SellerProduct } from "@/lib/seller-products";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton } from "@/components/stitch/ops/OpsUi";

function List() {
  const { token, loading } = useAuth(), sent = useSearchParams().get("sent");
  const [rows, setRows] = useState<SellerProduct[] | null>(null), [error, setError] = useState(""), [noShop, setNoShop] = useState(false);
  useEffect(() => { if (token) apiRequest<{ items: SellerProduct[] }>("/supplier/products", { token, cache: "no-store" }).then((r) => setRows(r.items)).catch((e: ApiError) => e.status === 403 ? setNoShop(true) : setError(e.message)); }, [token]);
  if (!loading && !token) return <EmptyState><Link className="font-bold underline" href="/login?next=/supplier/products">ورود به پنل فروشنده</Link></EmptyState>;
  if (noShop) return <EmptyState>هنوز غرفه ندارید. <Link className="font-bold underline" href="/sell">ساخت غرفه</Link></EmptyState>;
  return <div className="flex flex-col gap-4" dir="rtl">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-xl font-black text-neutral-900 md:text-2xl">کالاهای فرستاده‌شده</h1><p className="mt-1 text-sm text-neutral-600">کالای تأییدشده را از «قیمت و موجودی» به‌روز کنید.</p></div><OpsButton primary href="/supplier/products/new">کالای جدید</OpsButton></header>
    {sent && <Alert ok>کالا رسید و در صف بررسی است.</Alert>}{error && <Alert>{error}</Alert>}
    {!rows ? !error && <EmptyState>در حال دریافت…</EmptyState> : !rows.length ? <EmptyState>هنوز کالایی نفرستاده‌اید.</EmptyState>
      : <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{rows.map((x) => <li key={x.id} className="flex gap-3 rounded-2xl border border-line bg-white p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={x.photos[0]?.thumb} alt="" width={80} height={80} className="h-20 w-20 shrink-0 rounded-xl border border-line object-contain" />
        <div className="min-w-0 flex-1 text-sm"><b className="block text-neutral-900">{x.title_fa}</b><p className="text-xs leading-6 text-neutral-500">{x.category_fa} · {formatPrice(x.price_minor)} · موجودی {toPersianNum(x.stock_quantity)}</p>
          <Chip tone={STATUS_TONE[x.status]}>{x.status_fa}</Chip>{x.review_note && x.status !== "approved" && <p className="mt-1 text-xs leading-6 text-danger-700">{x.review_note}</p>}
          {x.status === "needs_changes" && <Link href={`/supplier/products/${x.id}`} className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-mm-navy underline">اصلاح و ارسال دوباره</Link>}</div></li>)}</ul>}
  </div>;
}
export function SellerProductList() { return <Suspense fallback={null}><List /></Suspense>; }

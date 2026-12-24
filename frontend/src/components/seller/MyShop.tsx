"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { shops, HEALTH_LABEL, type Shop, type ShopBalance } from "@/lib/shops";
import { formatPrice } from "@/lib/utils";
import { BoothEditor, PayoutBox } from "@/components/seller/BoothEditor";
import { SellerTools } from "@/components/seller/SellerTools";

export function MyShop() {
  const { token, loading } = useAuth();
  const [mine, setMine] = useState<{ shop: Shop; balance: ShopBalance } | null>(null), [error, setError] = useState(""), [none, setNone] = useState(false);
  useEffect(() => { if (token) shops.mine(token).then(setMine).catch((e) => e instanceof ApiError && (e.status === 403 || e.status === 404) ? setNone(true) : setError("بارگذاری غرفه ناموفق بود. صفحه را دوباره باز کنید.")); }, [token]);
  if (!loading && !token) return <p className="py-10 text-center"><Link className="font-bold underline" href="/login?next=/supplier/shop">ورود به پنل فروشنده</Link></p>;
  if (none) return <p className="py-10 text-center">هنوز غرفه ندارید. <Link className="font-bold underline" href="/sell">ساخت غرفه</Link></p>;
  if (!token || !mine) return <p className="py-10 text-center text-neutral-500">{error || "در حال بارگذاری…"}</p>;
  const { shop, balance } = mine, holdDays = balance.hold_days;
  return (
      <div className="space-y-6">
        <h1 className="text-xl md:text-2xl font-black text-neutral-900">غرفهٔ من: {shop.title}</h1>
        {shop.onboarding_stage !== "approved" && (
          <p className="rounded-xl bg-amber-50 p-4 text-amber-800">
            {shop.onboarding_stage === "rejected" ? "درخواست غرفه رد شد. با پشتیبانی تماس بگیر." : "درخواست غرفه ثبت شده و در انتظار بررسی است."}
          </p>
        )}
        <dl className="grid gap-4 sm:grid-cols-4">
          <Stat label="قابل تسویه" value={formatPrice(balance.ready_minor)} />
          <Stat label={`در امانت (${holdDays.toLocaleString("fa-IR")} روز بعد از تحویل)`} value={formatPrice(balance.held_minor)} />
          <Stat label="تسویه‌شده" value={formatPrice(balance.settled_minor)} />
          <Stat label="سلامت حساب" value={HEALTH_LABEL[shop.health_status ?? "good"]} />
        </dl>
        <p className="text-sm text-neutral-600">
          کارمزد پایه: {((shop.commission_rate_bps ?? 0) / 100).toLocaleString("fa-IR")}٪ ·{" "}
          {shop.url && <Link className="underline" href={shop.url}>دیدن صفحهٔ غرفه</Link>} ·{" "}
          <Link className="underline" href="/supplier/offers">مدیریت کالاها و قیمت‌ها</Link>
        </p>
        {shop.onboarding_stage === "approved" && <><PayoutBox token={token} shop={shop} readyMinor={balance.ready_minor} onShop={(next) => setMine({ ...mine, shop: next })} /><BoothEditor token={token} /></>}
        {shop.onboarding_stage === "approved" && <SellerTools token={token} isBrand={shop.kind === "brand"} />}
      </div>
    );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-neutral-200 p-4">
      <dt className="text-xs text-neutral-500">{label}</dt>
      <dd className="mt-1 font-black text-neutral-900">{value}</dd>
    </div>
  );
}

"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { cart } from "@/lib/api";
import type { Cart } from "@/lib/types";
import { basket, save, transfer, type Line } from "@/lib/guest-basket";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { CartEmptyState } from "@/components/stitch/cart-checkout/CartEmptyState";

export function GuestBasket({
  token,
  onMerged,
}: {
  token?: string;
  onMerged?: (cart: Cart) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function merge() {
    if (!token || busy) return;
    setBusy(true);
    setError("");
    try {
      await transfer(token);
    } catch {
      setError("انتقال کامل نشد. موجودی کالا و تعداد را بررسی کنید.");
    } finally {
      try {
        onMerged?.(await cart.get(token));
      } catch {
        setError("برای دریافت سبد صفحه را تازه کنید.");
      }
      setBusy(false);
    }
  }
  const [lines, setLines] = useState<Line[]>([]);
  useEffect(() => {
    const refresh = () => setLines(basket());
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("60online:cart-changed", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("60online:cart-changed", refresh);
    };
  }, []);
  if (!lines.length)
    return token ? (
      error ? (
        <p role="alert">{error}</p>
      ) : null
    ) : (
      <CartEmptyState guest />
    );
  function change(id: number, delta: number) {
    save(
      basket()
        .map((i) => (i.id === id ? { ...i, quantity: i.quantity + delta } : i))
        .filter((i) => i.quantity > 0),
    );
  }
  return (
    <div className="mx-auto max-w-3xl rounded-xl bg-white p-5 text-st-navy">
      {lines.map((row) => (
        <article
          key={row.id}
          className="flex flex-wrap items-center justify-between gap-3 border-b py-4"
        >
          <strong>{row.name}</strong>
          <span>{formatPrice(row.price * row.quantity)}</span>
          <div className="flex items-center rounded-lg border">
            <button
              disabled={busy}
              className="h-11 w-11"
              aria-label="افزایش"
              onClick={() => change(row.id, 1)}
            >
              +
            </button>
            {toPersianNum(row.quantity)}
            <button
              disabled={busy}
              className="h-11 w-11"
              aria-label="کاهش یا حذف"
              onClick={() => change(row.id, -1)}
            >
              {row.quantity === 1 ? "حذف" : "−"}
            </button>
          </div>
        </article>
      ))}
      <p className="my-4">
        جمع کالاها{" "}
        {formatPrice(lines.reduce((sum, i) => sum + i.price * i.quantity, 0))}
      </p>
      <p className="mb-4 text-sm">
        قیمت و موجودی هنگام پرداخت دوباره بررسی می‌شود.
      </p>
      {error && <p role="alert">{error}</p>}
      {token ? (
        <button
          disabled={busy}
          className="rounded-xl bg-st-orange px-5 py-3 font-bold"
          onClick={merge}
        >
          انتقال کالاهای مهمان به سبد شخصی
        </button>
      ) : (
        <Link
          className="inline-block rounded-xl bg-st-orange px-5 py-3 font-bold"
          href="/login?next=/cart"
        >
          ادامه برای پرداخت
        </Link>
      )}
    </div>
  );
}

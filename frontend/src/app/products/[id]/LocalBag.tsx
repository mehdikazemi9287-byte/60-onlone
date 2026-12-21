"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { basket, save, transfer, type Line } from "@/lib/guest-basket";
import { formatPrice, toPersianNum } from "@/lib/utils";
import { setShoppingMode } from "@/lib/shopping-mode";

export function localAdd(
  id: number,
  name: string,
  price: number | null,
  quantity: number,
) {
  if (
    !price ||
    price <= 0 ||
    id <= 0 ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1
  )
    throw Error("افزودن این کالا ممکن نیست");
  const lines = basket();
  const line = lines.find((i) => i.id === id);
  if (line) {
    line.quantity += quantity;
    line.price = price;
  } else lines.push({ id, name, price, quantity });
  save(lines);
}
export function LocalBag({
  slug,
  token,
}: {
  slug: string;
  token: string | null;
}) {
  const router = useRouter();
  const [lines, setLines] = useState<Line[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const refresh = () => setLines(basket());
    refresh();
    window.addEventListener("60online:cart-changed", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("60online:cart-changed", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  async function checkout() {
    if (!token || busy) return;
    try {
      setBusy(true);
      setShoppingMode("personal");
      await transfer(token);
      router.push("/cart");
    } catch {
      setError("انتقال کامل نشد. موجودی و تعداد را بررسی کنید.");
      setBusy(false);
    }
  }
  if (!lines.length) return null;
  return (
    <section
      id="guest-cart"
      className="my-4 scroll-mt-44 rounded-2xl border bg-white p-5 text-sm"
    >
      <h2 className="font-bold">سبد مهمان</h2>
      {lines.map((i) => (
        <div
          key={i.id}
          className="flex flex-wrap items-center justify-between gap-2 border-b py-3"
        >
          <span>
            {i.name} × {toPersianNum(i.quantity)}
          </span>
          <strong>{formatPrice(i.price * i.quantity)}</strong>
          <button
            disabled={busy}
            onClick={() => save(basket().filter((row) => row.id !== i.id))}
          >
            حذف از سبد
          </button>
        </div>
      ))}
      <p className="py-3">قیمت و موجودی در سبد شخصی دوباره بررسی می‌شود.</p>
      {error && <p role="alert">{error}</p>}
      {token ? (
        <button
          disabled={busy}
          className="rounded-lg bg-st-orange px-5 py-3"
          onClick={checkout}
        >
          انتقال به سبد شخصی
        </button>
      ) : (
        <Link
          className="inline-block rounded-lg bg-st-orange px-5 py-3"
          href={
            "/login?next=" +
            encodeURIComponent(
              "/products/" + encodeURIComponent(slug) + "#guest-cart",
            )
          }
        >
          ادامه برای پرداخت
        </Link>
      )}
    </section>
  );
}

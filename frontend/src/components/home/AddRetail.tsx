"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { cart } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { addGuest } from "@/lib/guest-basket";
import { setShoppingMode } from "@/lib/shopping-mode";
import type { Product } from "@/lib/types";
export function AddRetail({ product }: { product: Product }) {
  const { token, loading } = useAuth();
  const [state, setState] = useState<"idle" | "pending" | "done" | "error">(
    "idle",
  );
  async function add() {
    setState("pending");
    try {
      if (token) {
        setShoppingMode("personal");
        await cart.add(token, product.id, 1);
      } else addGuest(product);
      setState("done");
    } catch {
      setState("error");
    }
  }
  return (
    <div aria-live="polite">
      {state === "done" ? (
        <Link
          className="block p-2 text-center font-bold text-st-blue"
          href="/cart"
        >
          مشاهده سبد خرید
        </Link>
      ) : (
        <button
          className="mt-1 min-h-11 w-full rounded-lg bg-st-orange px-1 text-xs font-bold text-st-navy"
          disabled={loading || state === "pending"}
          onClick={add}
        >
          {state === "pending" ? "در حال افزودن…" : "افزودن به سبد"}
        </button>
      )}
      {state === "error" && (
        <p role="alert">افزودن انجام نشد. دوباره تلاش کنید.</p>
      )}
    </div>
  );
}

export function RetryHome() {
  const router = useRouter();
  return <button className="font-bold underline" onClick={()=>router.refresh()}>تلاش دوباره</button>;
}

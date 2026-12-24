import { cart } from "./api";
import type { Product } from "./types";

const key = "60online:guest-retail:v1";
export type Line = {
  id: number;
  name: string;
  quantity: number;
  price: number;
};
export function basket(): Line[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(data)
      ? data.filter(
          (row) =>
            row &&
            typeof row.name === "string" &&
            [row.id, row.quantity, row.price].every(
              (n) => Number.isSafeInteger(n) && n > 0,
            ),
        )
      : [];
  } catch {
    return [];
  }
}
export function save(lines: Line[]) {
  localStorage.setItem(key, JSON.stringify(lines));
  window.dispatchEvent(new Event("60online:cart-changed"));
}
export function addGuest(p: Product) {
  if (!p.purchasable || !p.price_minor || p.price_minor < 1 || p.org_only)
    throw Error("کالا قابل خرید نیست");
  const lines = basket();
  const line = lines.find((i) => i.id === p.id);
  if (line) {
    line.quantity++;
    line.price = p.price_minor;
  } else
    lines.push({ id: p.id, name: p.name, quantity: 1, price: p.price_minor });
  save(lines);
}

// Serialize transfers across React remounts. The server validates price and stock.
let transferring: Promise<void> | undefined;
export function transfer(token: string) {
  return (transferring ??= (async () => {
    for (const line of basket()) {
      if (
        (localStorage.getItem("60online_shopping_mode") || "personal") !==
        "personal"
      )
        throw Error("حالت خرید تغییر کرد");
      await cart.add(token, line.id, line.quantity);
      save(
        basket()
          .map((i) =>
            i.id === line.id
              ? { ...i, quantity: i.quantity - line.quantity }
              : i,
          )
          .filter((i) => i.quantity > 0),
      );
    }
  })().finally(() => {
    transferring = undefined;
  }));
}

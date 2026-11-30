"use client";

// Live panels release (2026-11-28): one order list per shopping mode, used by /orders, /benefits/orders,
// /business/orders and /organization/store-orders. Body = Stitch 90/91 list (2026-11-29), filtered by mode.
import OrdersList from "@/components/stitch/account/OrdersList";

export default function OrdersPage({ mode = "personal" }: { mode?: "personal" | "staff" | "org" }) {
  return <OrdersList mode={mode} />;
}

"use client";

// Stitch 90/91 order detail (2026-11-29) at the live (personal) route (2026-11-28). Also re-exported by
// /benefits/orders/[n], /business/orders/[n] and /organization/store-orders/[n]; OrderDetail picks the base path.
import OrderDetail from "@/components/stitch/account/OrderDetail";

export default function OrderDetailPage() {
  return <OrderDetail />;
}

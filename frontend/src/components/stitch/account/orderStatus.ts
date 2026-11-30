// Order status vocabulary for the personal panel (Stitch 79/90/91).
// Real backend values (orders.status CHECK): pending, paid, fulfilling, delivered, cancelled, refunded.
// "processing"/"shipped" are kept only as fallbacks for the older frontend type union.
import { SHIP_STATUS_FA } from "@/lib/commerce";

export type StatusTone = "wait" | "active" | "done" | "stop";

export const ORDER_STATUS: Record<string, { label: string; tone: StatusTone }> = {
  pending: { label: "در انتظار پرداخت", tone: "wait" },
  paid: { label: "پرداخت‌شده", tone: "active" },
  fulfilling: { label: "در حال آماده‌سازی و ارسال", tone: "active" },
  processing: { label: "در حال پردازش", tone: "active" },
  shipped: { label: "ارسال شده", tone: "active" },
  delivered: { label: "تحویل داده شده", tone: "done" },
  cancelled: { label: "لغو شده", tone: "stop" },
  refunded: { label: "بازپرداخت شده", tone: "stop" },
};

export const TONE_CLASS: Record<StatusTone, { chip: string; dot: string }> = {
  wait: { chip: "bg-honey-tint text-mm-deep", dot: "bg-honey" },
  active: { chip: "bg-mm-blue/10 text-mm-blue", dot: "bg-mm-blue" },
  done: { chip: "bg-mm-mint text-success-700", dot: "bg-success-500" },
  stop: { chip: "bg-danger-50 text-danger-700", dot: "bg-danger-500" },
};

export function statusInfo(status: string) {
  return ORDER_STATUS[status] ?? { label: status, tone: "wait" as StatusTone };
}

export const ACTIVE_STATUSES = ["pending", "paid", "fulfilling", "processing", "shipped"];
export const DONE_STATUSES = ["delivered"];
export const STOPPED_STATUSES = ["cancelled", "refunded"];

export type OrderTab = "all" | "active" | "delivered" | "stopped";
export function matchesTab(status: string, tab: OrderTab) {
  if (tab === "all") return true;
  if (tab === "active") return ACTIVE_STATUSES.includes(status);
  if (tab === "delivered") return DONE_STATUSES.includes(status);
  return STOPPED_STATUSES.includes(status);
}

/** Shipment shape of GET /me/orders/:id/tracking. */
export type Shipment = {
  tracking_number: string;
  direction: "forward" | "return";
  status: string;
  deliver_by_at: string | null;
  delivered_at: string | null;
  events: { status: string; occurred_at: string; location: string | null }[];
};

export type TimelineStep = { key: string; label: string; state: "done" | "current" | "todo"; at: string | null };

const SHIPPED_EVENTS = ["picked_up", "in_transit", "out_for_delivery", "delivered"];
const DISPATCHED_FO = ["dispatched", "delivered"];

/**
 * Builds the progress steps ONLY from real data: order.status, order.placed_at,
 * fulfillment-order statuses and forward-shipment events. A step with no recorded
 * time shows no time. Returns null for cancelled/refunded orders (no forward progress).
 */
export function buildTimeline(input: {
  status: string;
  placedAt: string | null;
  fulfillmentStatuses?: string[];
  shipments?: Shipment[];
}): TimelineStep[] | null {
  const { status } = input;
  if (STOPPED_STATUSES.includes(status)) return null;
  const forward = (input.shipments ?? []).filter((s) => s.direction === "forward");
  const events = forward.flatMap((s) => s.events);
  const firstEvent = (kinds: string[]) =>
    events.filter((e) => kinds.includes(e.status) && e.occurred_at).map((e) => e.occurred_at).sort()[0] ?? null;
  const fo = input.fulfillmentStatuses ?? [];

  const rank: Record<string, number> = { pending: 0, paid: 1, processing: 2, fulfilling: 2, shipped: 3, delivered: 4 };
  let reached = rank[status] ?? 0;
  const shipped = fo.some((s) => DISPATCHED_FO.includes(s)) || events.some((e) => SHIPPED_EVENTS.includes(e.status));
  if (reached === 2 && shipped) reached = 3;

  const deliveredAt = forward.map((s) => s.delivered_at).filter(Boolean).sort()[0] ?? firstEvent(["delivered"]);
  const steps: { key: string; label: string; at: string | null }[] = [
    { key: "placed", label: "ثبت سفارش", at: input.placedAt },
    { key: "paid", label: "تأیید پرداخت", at: null },
    { key: "preparing", label: "آماده‌سازی و بسته‌بندی", at: null },
    { key: "shipped", label: "تحویل به حمل‌ونقل", at: firstEvent(SHIPPED_EVENTS) },
    { key: "delivered", label: "تحویل نهایی", at: deliveredAt },
  ];
  return steps.map((s, i) => ({
    ...s,
    at: i <= reached ? s.at : null,
    state: i < reached || (i === reached && reached === 4) ? "done" : i === reached ? "current" : "todo",
  }));
}

export function shipStatusFa(s: string) {
  return SHIP_STATUS_FA[s] ?? s;
}

/** Jalali date+time; empty when missing/invalid. SQL timestamps are treated as UTC. */
export function faDateTime(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value.includes("T") ? value : value.replace(" ", "T") + "Z");
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString("fa-IR-u-ca-persian", { dateStyle: "medium", timeStyle: "short" });
}

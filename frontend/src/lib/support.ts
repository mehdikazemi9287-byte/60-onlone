/**
 * Support tickets client (Stitch 87). Backend: backend/app/api/v1/support_tickets.py (migration 0088).
 * Customer calls are owner-scoped; /admin/support/* is super-admin or the "support" staff role.
 * Tickets carry an order NUMBER and status only — never amounts — so nothing price-related travels here.
 */
import { apiRequest, newIdempotencyKey } from "./api";

export type TicketStatus = "open" | "waiting_customer" | "waiting_support" | "closed";
export type TicketPriority = "normal" | "high" | "urgent";
export type Option = { value: string; label: string };

export interface TicketOrderRef { order_number: string; status: string; channel: "personal" | "organization" }
export interface Ticket {
  id: number; number: string; category: string; category_label: string; subject: string;
  status: TicketStatus; status_label: string; priority: TicketPriority; priority_label: string;
  order: TicketOrderRef | null; created_at: string; updated_at: string; last_message_at: string; closed_at: string | null;
  assigned: boolean;
  // staff view only
  customer?: { id: number; full_name: string; phone: string | null } | null;
  assigned_to?: { id: number; full_name: string } | null;
}
export interface TicketMessage { id: number; author_role: "customer" | "staff"; author_name: string; body: string; created_at: string }
export interface TicketDetail { ticket: Ticket; messages: TicketMessage[]; created?: boolean }
export interface SupportMeta {
  categories: Option[]; priorities: Option[]; statuses: Option[];
  orders: { order_number: string; status: string; placed_at: string }[];
  limits: { subject_max: number; body_max: number; tickets_per_hour: number; max_open_tickets: number; messages_per_10_min: number };
}
export interface NewTicket { category: string; priority: string; subject: string; body: string; order_number?: string }
export interface QueueResult {
  items: Ticket[]; total: number; page: number; page_size: number;
  counts: Record<TicketStatus, number> & { mine_active: number; unassigned_active: number };
}

const post = (body?: unknown, key?: string) => ({
  method: "POST",
  ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  headers: key ? { "Idempotency-Key": key } : undefined,
});

export const support = {
  meta: (token: string) => apiRequest<SupportMeta>("/support/meta", { token }),
  list: (token: string, status?: string) =>
    apiRequest<{ items: Ticket[] }>("/support/tickets" + (status ? `?status=${encodeURIComponent(status)}` : ""), { token }),
  get: (token: string, id: number) => apiRequest<TicketDetail>(`/support/tickets/${id}`, { token }),
  /** `key` must be reused when retrying the SAME submission (network error), so it is never created twice. */
  create: (token: string, body: NewTicket, key: string) =>
    apiRequest<TicketDetail>("/support/tickets", { token, ...post(body, key) }),
  reply: (token: string, id: number, body: string, key: string) =>
    apiRequest<TicketDetail>(`/support/tickets/${id}/messages`, { token, ...post({ body }, key) }),
  close: (token: string, id: number) => apiRequest<TicketDetail>(`/support/tickets/${id}/close`, { token, ...post() }),
};

export const supportAdmin = {
  queue: (token: string, params: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
    return apiRequest<QueueResult>("/admin/support/tickets" + (q ? "?" + q : ""), { token });
  },
  agents: (token: string) => apiRequest<{ items: { id: number; full_name: string }[]; me: number }>("/admin/support/agents", { token }),
  get: (token: string, id: number) => apiRequest<TicketDetail>(`/admin/support/tickets/${id}`, { token }),
  reply: (token: string, id: number, body: string, key: string) =>
    apiRequest<TicketDetail>(`/admin/support/tickets/${id}/messages`, { token, ...post({ body }, key) }),
  assign: (token: string, id: number, assigned_user_id: number | null) =>
    apiRequest<TicketDetail>(`/admin/support/tickets/${id}/assign`, { token, ...post({ assigned_user_id }) }),
  priority: (token: string, id: number, priority: string) =>
    apiRequest<TicketDetail>(`/admin/support/tickets/${id}/priority`, { token, ...post({ priority }) }),
  close: (token: string, id: number) => apiRequest<TicketDetail>(`/admin/support/tickets/${id}/close`, { token, ...post() }),
  reopen: (token: string, id: number) => apiRequest<TicketDetail>(`/admin/support/tickets/${id}/reopen`, { token, ...post() }),
};

export { newIdempotencyKey };

/** Persian/Arabic-Indic digits → ASCII (identifiers only; free text is sent as typed). */
export function asciiDigits(v: string): string {
  return v.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

export function faTime(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("fa-IR-u-ca-persian", { dateStyle: "medium", timeStyle: "short" });
}

export function faClock(value: string | null | undefined): string {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
}

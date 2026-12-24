// «همکاری با ما / استخدام» — client for backend app/api/v1/careers.py (migration 0092).
// Public: POST /careers/applications (anonymous, JSON only, honeypot field "website", 429 per mobile/IP per day).
// Staff:  GET /admin/careers/applications?kind&status&category&page (30 per page), POST /admin/careers/applications/<id>/status.
// The category lists mirror careers_service.JOB_CATEGORIES / PARTNER_CATEGORIES; the server validates them.
import { apiRequest } from "./api";

export type CareersKind = "job" | "partner";
export type CareersStatus = "new" | "reviewing" | "contacted" | "rejected" | "accepted";

export const JOB_CATEGORIES: [string, string][] = [
  ["marketer", "بازاریاب (پورسانتی)"],
  ["sales", "کارشناس فروش"],
  ["support", "پشتیبانی مشتریان"],
  ["finance", "مالی و حسابداری"],
  ["warehouse", "انبار و لجستیک"],
  ["content", "محتوا و گرافیک"],
  ["tech", "فنی و نرم‌افزار"],
  ["other", "سایر"],
];
export const PARTNER_CATEGORIES: [string, string][] = [
  ["supplier", "تأمین‌کننده / فروشنده"],
  ["brand", "برند / تولیدکننده"],
  ["retail", "فروشگاه زنجیره‌ای / صنفی"],
  ["logistics", "لجستیک و حمل"],
  ["bulk_buyer", "سازمان / خریدار عمده"],
  ["other", "سایر"],
];
export const CAREERS_STATUS_FA: Record<CareersStatus, string> = {
  new: "جدید", reviewing: "در حال بررسی", contacted: "تماس گرفته شد", rejected: "رد شده", accepted: "پذیرفته شده",
};

export type CareersApplicationBody = {
  kind: CareersKind; category: string; full_name: string; mobile: string; email?: string; province?: string; city?: string;
  company_name?: string; message?: string; link_url?: string; privacy_consent: boolean; website?: string;
};

export type CareersApplication = {
  id: number; kind: CareersKind; kind_fa: string; category: string; category_fa: string; full_name: string; mobile: string;
  email: string | null; province: string | null; city: string | null; company_name: string | null; message: string | null;
  link_url: string | null; status: CareersStatus; status_fa: string; admin_note: string | null; reviewed_by_user_id: number | null;
  consented_at: string; created_at: string; updated_at: string;
};

export type CareersList = {
  items: CareersApplication[]; total: number; page: number; page_size: number; counts: Record<CareersStatus, number>;
};

export const careers = {
  apply: (body: CareersApplicationBody) =>
    apiRequest<{ received: boolean }>("/careers/applications", { method: "POST", body: JSON.stringify(body) }),
};

export const adminCareers = {
  list: (token: string, q: { kind?: string; status?: string; category?: string; page?: number }) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v) p.set(k, String(v));
    const qs = p.toString();
    return apiRequest<CareersList>(`/admin/careers/applications${qs ? `?${qs}` : ""}`, { token });
  },
  setStatus: (token: string, id: number, status: CareersStatus, note?: string) =>
    apiRequest<{ application: CareersApplication }>(`/admin/careers/applications/${id}/status`, {
      method: "POST", token, body: JSON.stringify({ status, note }),
    }),
};

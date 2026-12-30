/** «فرصت نمایندگی» — client types for backend app/api/v1/agency.py (migration 0121). */
export type Option = { code: string; label: string };
export type Province = { slug: string; name: string };
export type Opportunity = { id: number; kind: string; kind_fa: string; title: string; goods: string | null; province: Province; cities: string | null;
  exclusive: boolean; status: "draft" | "published" | "closed"; status_fa: string; needs: (Option & { value: string | null })[]; offers: Option[]; commission: string | null };
export type AgencyMeta = { kinds: Option[]; needs: Option[]; offers: Option[]; provinces: Province[] };
export type MyApplication = { id: number; opportunity_id: number | null; title: string; province: string; city: string | null; status: string; status_fa: string; note: string | null; created_at: string };

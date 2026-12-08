"use client";

// Admin curation of seasonal pack catalogs (/admin/packs/catalogs) + incoming catalog requests (leads).
// Backend: /admin/pack-catalogs*, /admin/pack-catalog-requests* (require_auth("admin"), audit-logged, migration 0090).
// Only published packs can be put into a catalog; the public page shows only packs still published at read time.

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUp, ArrowDown, BookOpen, Inbox, Plus, Save } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { adminPackCatalogs, type AdminCatalog, type CatalogRequestRow, type Season } from "@/lib/orgcat";
import { errText } from "@/lib/commerce";
import { toPersianNum } from "@/lib/utils";
import { Alert, Chip, EmptyState, OpsButton, OpsHero, OpsSection, T } from "@/components/stitch/ops/OpsUi";

type Candidate = { id: number; slug: string; title_fa: string; occasion: string | null };
type Draft = { id: number | null; slug: string; title_fa: string; season: string; year_label: string; description_fa: string;
  sort_order: number; pack_slugs: string[]; cover_pack_slug: string };
const STATUS_FA: Record<AdminCatalog["status"], string> = { draft: "پیش‌نویس", published: "منتشرشده", archived: "بایگانی" };
const REQ_FA: Record<CatalogRequestRow["status"], string> = { new: "تازه", contacted: "تماس گرفته شد", closed: "بسته شد" };
const empty: Draft = { id: null, slug: "", title_fa: "", season: "yalda", year_label: "", description_fa: "", sort_order: 0, pack_slugs: [], cover_pack_slug: "" };
const field = "mt-1 w-full rounded-xl border border-line px-3 py-2 text-sm font-normal";

export function AdminPackCatalogs() {
  const { token, loading } = useAuth();
  const [data, setData] = useState<{ items: AdminCatalog[]; packs: Candidate[]; seasons: Season[] } | null>(null);
  const [requests, setRequests] = useState<CatalogRequestRow[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    if (!token) return;
    adminPackCatalogs.list(token).then(setData).catch((e) => setMsg({ ok: false, text: errText(e) }));
    adminPackCatalogs.requests(token).then((r) => setRequests(r.items)).catch(() => setRequests([]));
  }, [token]);
  useEffect(() => { load(); }, [load]);

  if (loading) return <p className="p-6 text-sm">در حال بررسی حساب…</p>;
  if (!token) return <Alert>برای مدیریت کاتالوگ‌ها وارد شوید.</Alert>;

  const edit = (c: AdminCatalog) => setDraft({ id: c.id, slug: c.slug, title_fa: c.title_fa, season: c.season, year_label: c.year_label ?? "",
    description_fa: c.description_fa ?? "", sort_order: c.sort_order, pack_slugs: c.packs.map((p) => p.slug),
    cover_pack_slug: c.packs.find((p) => p.id === c.cover_pack_id)?.slug ?? "" });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !token) return;
    setBusy(true); setMsg(null);
    const body = { title_fa: draft.title_fa, season: draft.season, year_label: draft.year_label || null, description_fa: draft.description_fa || null,
      sort_order: draft.sort_order, pack_slugs: draft.pack_slugs, cover_pack_slug: draft.cover_pack_slug || null };
    try {
      if (draft.id) await adminPackCatalogs.update(token, draft.id, body);
      else await adminPackCatalogs.create(token, { ...body, slug: draft.slug });
      setDraft(null); setMsg({ ok: true, text: "کاتالوگ ذخیره شد." }); load();
    } catch (err) { setMsg({ ok: false, text: errText(err) }); } finally { setBusy(false); }
  }
  async function status(c: AdminCatalog, action: "publish" | "unpublish" | "archive") {
    if (!token) return;
    if (!confirm(`«${c.title_fa}»: ${action === "publish" ? "انتشار" : action === "unpublish" ? "توقف انتشار" : "بایگانی"}؟`)) return;
    try { await adminPackCatalogs.status(token, c.id, action); setMsg({ ok: true, text: "وضعیت کاتالوگ به‌روز شد." }); load(); }
    catch (err) { setMsg({ ok: false, text: errText(err) }); }
  }
  async function reqStatus(r: CatalogRequestRow, s: CatalogRequestRow["status"]) {
    if (!token) return;
    try { await adminPackCatalogs.requestStatus(token, r.id, s); load(); } catch (err) { setMsg({ ok: false, text: errText(err) }); }
  }
  const move = (i: number, d: number) => draft && setDraft({ ...draft, pack_slugs: (() => {
    const a = [...draft.pack_slugs]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; })() });
  const titleOf = (slug: string) => data?.packs.find((p) => p.slug === slug)?.title_fa ?? data?.items.flatMap((c) => c.packs).find((p) => p.slug === slug)?.title_fa ?? slug;

  return (
    <div className="space-y-5">
      <OpsHero icon={BookOpen} eyebrow="مدیریت سبدهای آماده" title="کاتالوگ‌های فصلی سبدهای آماده"
        desc={<>کاتالوگ‌های مناسبتی (یلدا، نوروز، …) را از سبدهای آماده‌ی منتشرشده بسازید و منتشر کنید. صفحهٔ عمومی: <Link href="/packs/catalogs" className="font-bold text-mm-blue">/packs/catalogs</Link></>}
        actions={<><OpsButton primary onClick={() => setDraft({ ...empty })}><Plus className="h-4 w-4" aria-hidden />کاتالوگ تازه</OpsButton><OpsButton href="/admin/packs">مدیریت سبدهای آماده</OpsButton></>} />
      {msg && <Alert ok={msg.ok}>{msg.text}</Alert>}

      {draft && data && (
        <OpsSection icon={Save} title={draft.id ? "ویرایش کاتالوگ" : "کاتالوگ تازه"}>
          <form onSubmit={save} className="space-y-4">
            <div className="grid gap-3 md:grid-cols-4">
              {!draft.id && <label className="text-xs font-bold">شناسهٔ نشانی (لاتین)
                <input required dir="ltr" pattern="[a-z0-9][a-z0-9-]{1,80}" value={draft.slug} onChange={(e) => setDraft({ ...draft, slug: e.target.value })} className={field} placeholder="yalda-1405" /></label>}
              <label className="text-xs font-bold">عنوان
                <input required minLength={3} maxLength={160} value={draft.title_fa} onChange={(e) => setDraft({ ...draft, title_fa: e.target.value })} className={field} /></label>
              <label className="text-xs font-bold">مناسبت
                <select value={draft.season} onChange={(e) => setDraft({ ...draft, season: e.target.value })} className={field}>
                  {data.seasons.map((s) => <option key={s.code} value={s.code}>{s.label}</option>)}</select></label>
              <label className="text-xs font-bold">سال (اختیاری)
                <input maxLength={20} value={draft.year_label} onChange={(e) => setDraft({ ...draft, year_label: e.target.value })} className={field} placeholder="۱۴۰۵" /></label>
              <label className="text-xs font-bold">ترتیب نمایش
                <input type="number" min={0} value={draft.sort_order} onChange={(e) => setDraft({ ...draft, sort_order: Number(e.target.value) || 0 })} className={field} /></label>
            </div>
            <label className="block text-xs font-bold">توضیح کوتاه (اختیاری)
              <textarea maxLength={1000} rows={2} value={draft.description_fa} onChange={(e) => setDraft({ ...draft, description_fa: e.target.value })} className={field} /></label>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-bold">سبدهای آماده‌ی منتشرشده (برای افزودن انتخاب کنید)</p>
                <ul className="max-h-72 space-y-1 overflow-y-auto rounded-xl border border-line p-2 text-sm">
                  {data.packs.length === 0 && <li className="p-2 text-xs text-neutral-500">سبد آماده‌ی منتشرشده‌ای نیست.</li>}
                  {data.packs.filter((p) => !draft.pack_slugs.includes(p.slug)).map((p) => (
                    <li key={p.slug}><button type="button" className="w-full rounded-lg px-2 py-1.5 text-right hover:bg-neutral-50"
                      onClick={() => setDraft({ ...draft, pack_slugs: [...draft.pack_slugs, p.slug] })}>+ {p.title_fa}{p.occasion ? <span className="text-xs text-neutral-400"> · {p.occasion}</span> : null}</button></li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-2 text-xs font-bold">ترتیب سبدهای آماده‌ی کاتالوگ ({toPersianNum(draft.pack_slugs.length)})</p>
                <ol className="space-y-1 rounded-xl border border-line p-2 text-sm">
                  {draft.pack_slugs.length === 0 && <li className="p-2 text-xs text-neutral-500">هنوز سبد آماده‌ای انتخاب نشده.</li>}
                  {draft.pack_slugs.map((slug, i) => (
                    <li key={slug} className="flex items-center gap-2 rounded-lg bg-neutral-50 px-2 py-1.5">
                      <span className="min-w-0 flex-1 truncate">{toPersianNum(i + 1)}. {titleOf(slug)}</span>
                      <label className="flex items-center gap-1 text-[11px]"><input type="radio" name="cover" checked={draft.cover_pack_slug === slug}
                        onChange={() => setDraft({ ...draft, cover_pack_slug: slug })} />جلد</label>
                      <button type="button" aria-label="بالا" onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></button>
                      <button type="button" aria-label="پایین" onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></button>
                      <button type="button" className="text-xs text-danger-700" onClick={() => setDraft({ ...draft, pack_slugs: draft.pack_slugs.filter((x) => x !== slug),
                        cover_pack_slug: draft.cover_pack_slug === slug ? "" : draft.cover_pack_slug })}>برداشتن</button>
                    </li>
                  ))}
                </ol>
                <label className="mt-2 flex items-center gap-1 text-[11px]"><input type="radio" name="cover" checked={!draft.cover_pack_slug}
                  onChange={() => setDraft({ ...draft, cover_pack_slug: "" })} />بدون جلد تصویری</label>
              </div>
            </div>
            <div className="flex gap-2"><OpsButton primary type="submit" disabled={busy}><Save className="h-4 w-4" aria-hidden />ذخیره</OpsButton><OpsButton onClick={() => setDraft(null)}>انصراف</OpsButton></div>
          </form>
        </OpsSection>
      )}

      <OpsSection icon={BookOpen} title="کاتالوگ‌ها">
        {!data ? <EmptyState>در حال بارگذاری…</EmptyState> : data.items.length === 0 ? <EmptyState>هنوز کاتالوگی ساخته نشده است.</EmptyState> : (
          <div className={T.wrap}><table className={T.table}>
            <thead className={T.thead}><tr><th className={T.th}>کاتالوگ</th><th className={T.th}>مناسبت</th><th className={T.th}>سبدهای آماده (قابل نمایش)</th><th className={T.th}>وضعیت</th><th className={T.th} /></tr></thead>
            <tbody>{data.items.map((c) => (
              <tr key={c.id} className={T.tr}>
                <td className={T.td}><b>{c.title_fa}</b><div className="text-xs text-neutral-500" dir="ltr">{c.slug}</div></td>
                <td className={T.td}>{c.season_fa}{c.year_label ? ` · ${c.year_label}` : ""}</td>
                <td className={T.td}>{toPersianNum(c.packs.length)} ({toPersianNum(c.visible_pack_count)})</td>
                <td className={T.td}><Chip tone={c.status === "published" ? "mint" : c.status === "archived" ? "danger" : "honey"}>{STATUS_FA[c.status]}</Chip></td>
                <td className={T.td}><div className="flex flex-wrap gap-1.5">
                  <button className="rounded-lg border border-line px-2 py-1 text-xs" onClick={() => edit(c)}>ویرایش</button>
                  {c.status !== "published" && <button className="rounded-lg bg-mm-navy px-2 py-1 text-xs text-white" onClick={() => status(c, "publish")}>انتشار</button>}
                  {c.status === "published" && <button className="rounded-lg border border-line px-2 py-1 text-xs" onClick={() => status(c, "unpublish")}>توقف انتشار</button>}
                  {c.status !== "archived" && <button className="rounded-lg border border-line px-2 py-1 text-xs text-danger-700" onClick={() => status(c, "archive")}>بایگانی</button>}
                </div></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </OpsSection>

      <OpsSection icon={Inbox} title="درخواست‌های کاتالوگ سازمان‌ها" desc="از فرم صفحهٔ کاتالوگ‌ها؛ ارسال خودکار وجود ندارد و پیگیری با تماس کارشناس است.">
        {!requests ? <EmptyState>در حال بارگذاری…</EmptyState> : requests.length === 0 ? <EmptyState>درخواستی ثبت نشده است.</EmptyState> : (
          <div className={T.wrap}><table className={T.table}>
            <thead className={T.thead}><tr><th className={T.th}>سازمان</th><th className={T.th}>تماس</th><th className={T.th}>مناسبت / تعداد</th><th className={T.th}>تاریخ</th><th className={T.th}>وضعیت</th></tr></thead>
            <tbody>{requests.map((r) => (
              <tr key={r.id} className={T.tr}>
                <td className={T.td}><b>{r.organization_name}</b>{r.catalog_title && <div className="text-xs text-neutral-500">{r.catalog_title}</div>}{r.message && <div className="text-xs text-neutral-500">{r.message}</div>}</td>
                <td className={T.td}>{r.contact_name}<div className="text-xs" dir="ltr">{r.phone}{r.email ? ` · ${r.email}` : ""}</div></td>
                <td className={T.td}>{r.occasion_fa ?? r.occasion}{r.quantity_estimate ? ` · ${toPersianNum(r.quantity_estimate)} بسته` : ""}</td>
                <td className={T.td}>{new Date(r.created_at).toLocaleDateString("fa-IR")}</td>
                <td className={T.td}><select value={r.status} onChange={(e) => reqStatus(r, e.target.value as CatalogRequestRow["status"])} className="rounded-lg border border-line px-2 py-1 text-xs">
                  {(Object.keys(REQ_FA) as CatalogRequestRow["status"][]).map((s) => <option key={s} value={s}>{REQ_FA[s]}</option>)}</select></td>
              </tr>))}</tbody>
          </table></div>
        )}
      </OpsSection>
    </div>
  );
}

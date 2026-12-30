"use client";
// Signed-in parts of «فرصت نمایندگی»: the application form, the person's own applications and «به من خبر بده».
import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type { MyApplication, Opportunity, Province } from "@/lib/agency";
import { faDate } from "@/lib/utils";

const field = "mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-normal";
const btn = "inline-flex min-h-11 items-center justify-center rounded-xl bg-mm-navy px-5 text-sm font-bold text-white disabled:opacity-60";

export function ApplyForm({ o, provinces }: { o: Opportunity; provinces: Province[] }) {
  const { user, token, loading } = useAuth(), path = usePathname();
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [done, setDone] = useState(false);
  if (o.status !== "published") return <p className="rounded-2xl border border-line bg-white p-5 text-sm">این فرصت بسته شده است. <Link href="/hamkari/forsat" className="font-bold underline">فرصت‌های باز</Link></p>;
  if (done) return <p role="status" className="rounded-2xl bg-mm-mint p-5 text-sm leading-7 text-success-700">درخواست شما ثبت شد. وضعیت آن را در <Link href="/hamkari/forsat#mine" className="font-bold underline">درخواست‌های من</Link> می‌بینید.</p>;
  if (loading) return <p className="text-sm">در حال بررسی ورود…</p>;
  if (!user || !token) return <p className="rounded-2xl border border-line bg-white p-5 text-sm leading-7">برای ثبت درخواست و دیدن وضعیت آن <Link href={"/login?next=" + encodeURIComponent(path)} className="font-bold underline">با شمارهٔ موبایل وارد شوید</Link>.</p>;
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true); setError("");
    try { await apiRequest("/agency/applications", { token, method: "POST", body: JSON.stringify({ ...f, opportunity_id: o.id, privacy_consent: f.privacy_consent === "on" }) }); setDone(true); }
    catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-line bg-white p-5 text-sm font-bold md:grid-cols-2 md:p-6">
      <h2 className="text-base font-black text-neutral-900 md:col-span-2">ثبت درخواست</h2>
      <label>نام و نام خانوادگی<input name="full_name" required minLength={2} maxLength={120} autoComplete="name" className={field} /></label>
      <label>موبایل<input name="mobile" type="tel" dir="ltr" required autoComplete="tel" className={field} /></label>
      <label>نام مجموعه (اختیاری)<input name="company_name" maxLength={160} className={field} /></label>
      <label>استان<select name="province" required defaultValue={o.province.slug} className={field}>{provinces.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}</select></label>
      <label>شهر<input name="city" required minLength={2} maxLength={80} className={field} /></label>
      <label>سابقه (اختیاری)<input name="experience" maxLength={1000} className={field} /></label>
      <label className="md:col-span-2">توضیح (اختیاری)<textarea name="message" rows={3} maxLength={2000} className={field} /></label>
      <label className="flex items-start gap-2 font-normal leading-7 md:col-span-2"><input type="checkbox" name="privacy_consent" required className="mt-1.5" />با تماس کارشناس و نگهداری این اطلاعات برای بررسی درخواست موافقم.</label>
      {error && <p role="alert" className="rounded-xl bg-danger-50 p-3 font-normal text-danger-700 md:col-span-2">{error}</p>}
      <div className="md:col-span-2"><button className={btn} disabled={busy}>{busy ? "در حال ثبت…" : "ثبت درخواست"}</button></div>
    </form>
  );
}

export function MyApplications() {
  const { token } = useAuth(), [items, setItems] = useState<MyApplication[]>([]);
  useEffect(() => { if (token) apiRequest<{ items: MyApplication[] }>("/agency/applications", { token, cache: "no-store" }).then((r) => setItems(r.items)).catch(() => {}); }, [token]);
  if (!items.length) return null;
  return (
    <section id="mine" aria-labelledby="mine-h" className="scroll-mt-32 rounded-2xl border border-line bg-white p-5">
      <h2 id="mine-h" className="text-base font-black text-neutral-900">درخواست‌های من</h2>
      <ul className="mt-2 divide-y divide-line text-sm">{items.map((a) => (
        <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span>{a.title}</span><span className="text-neutral-500">{faDate(a.created_at)}</span><b>{a.status_fa}</b>
          {a.note && <p className="w-full text-neutral-600">{a.note}</p>}</li>))}</ul>
    </section>
  );
}

export function TellMe({ province }: { province: Province }) {
  const { token } = useAuth(), router = useRouter(), path = usePathname();
  const [state, setState] = useState<"" | "busy" | "done" | "failed">("");
  const ask = useCallback(async () => {
    if (!token) { router.push("/login?next=" + encodeURIComponent(path)); return; }
    setState("busy");
    try { await apiRequest("/agency/waiting", { token, method: "POST", body: JSON.stringify({ province: province.slug }) }); setState("done"); } catch { setState("failed"); }
  }, [token, router, path, province.slug]);
  if (state === "done") return <p role="status" className="text-sm text-success-700">ثبت شد؛ فرصت تازهٔ استان {province.name} را در اعلان‌های حسابتان خبر می‌دهیم.</p>;
  return <div className="flex flex-wrap items-center gap-3"><button type="button" onClick={ask} disabled={state === "busy"} className={btn}>به من خبر بده</button>{state === "failed" && <span role="alert" className="text-sm text-danger-700">انجام نشد؛ دوباره بزنید.</span>}</div>;
}

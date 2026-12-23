"use client";
// «کالای جدید» for a shop: photos, name, brand, category, price and stock on one page. Photos are made smaller in the browser first.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ApiError, apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { latinDigits } from "@/lib/shops";
import type { SellerProduct } from "@/lib/seller-products";
import { Alert, EmptyState, OpsButton, OpsSection } from "@/components/stitch/ops/OpsUi";

type Cat = { slug: string; name_fa: string; department_fa: string | null };
const MAX = 4, EMPTY = { title_fa: "", brand: "", model: "", category_slug: "", unit: "عدد", description_fa: "", price: "", stock: "" };
const number = (v: string) => { const t = latinDigits(v).replace(/[,،٬\s]/g, ""); return /^\d+$/.test(t) ? Number(t) : NaN; };

async function shrink(file: File): Promise<string> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new Error("این فایل عکس نیست یا باز نمی‌شود."); });
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export function SellerProductForm({ id }: { id?: number }) {
  const { token, loading } = useAuth(), router = useRouter();
  const [f, setF] = useState(EMPTY), [specs, setSpecs] = useState<[string, string][]>([["", ""]]), [cats, setCats] = useState<Cat[]>([]), [kept, setKept] = useState<SellerProduct["photos"]>([]), [photos, setPhotos] = useState<string[]>([]);
  const [note, setNote] = useState(""), [error, setError] = useState(""), [bad, setBad] = useState(""), [blocked, setBlocked] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!token) return;
    apiRequest<{ items: Cat[] }>("/supplier/products/categories", { token }).then((r) => setCats(r.items)).catch((e: ApiError) => setBlocked(e.status === 403 ? "برای گذاشتن کالا اول غرفه بسازید." : e.message));
    if (id) apiRequest<{ items: SellerProduct[] }>("/supplier/products", { token }).then((r) => {
      const x = r.items.find((y) => y.id === id && y.status === "needs_changes");
      if (!x) { setBlocked("این کالا قابل ویرایش نیست."); return; }
      setF({ title_fa: x.title_fa, brand: x.brand, model: x.model ?? "", category_slug: x.category_slug, unit: x.unit, description_fa: x.description_fa ?? "", price: String(x.price_minor / 10), stock: String(x.stock_quantity) });
      setSpecs([...Object.entries(x.specs), ["", ""]]); setKept(x.photos); setNote(x.review_note ?? "");
    }).catch((e: Error) => setError(e.message));
  }, [token, id]);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const add = async (files: FileList | null) => {
    setError("");
    try { const room = MAX - kept.length - photos.length; const next = await Promise.all(Array.from(files ?? []).slice(0, room).map(shrink)); setPhotos((p) => [...p, ...next]); if ((files?.length ?? 0) > room) setError("حداکثر ۴ عکس."); }
    catch (e) { setError((e as Error).message); }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBad(""); setError("");
    const price = number(f.price), stock = number(f.stock);
    if (!(price > 0)) { setBad("price_minor"); setError("قیمت را به تومان و با عدد بنویسید."); return; }
    if (!(stock >= 0)) { setBad("stock_quantity"); setError("موجودی را با عدد بنویسید."); return; }
    if (!kept.length && !photos.length) { setBad("photos"); setError("دست‌کم یک عکس بگذارید."); return; }
    setBusy(true);
    try {
      await apiRequest("/supplier/products" + (id ? `/${id}` : ""), { token: token!, method: id ? "PUT" : "POST", body: JSON.stringify({ title_fa: f.title_fa, brand: f.brand, model: f.model || null, category_slug: f.category_slug, unit: f.unit, description_fa: f.description_fa,
        price_minor: price * 10, stock_quantity: stock, specs: Object.fromEntries(specs.filter(([k, v]) => k.trim() && v.trim())), keep_photos: kept.map((p) => p.id), photos: photos.map((p) => p.split(",")[1]) }) });
      router.push("/supplier/products?sent=1");
    } catch (x) { setBad(String(x instanceof ApiError ? x.details?.field ?? "" : "")); setError((x as Error).message); setBusy(false); window.scrollTo({ top: 0, behavior: "smooth" }); }
  };
  if (!loading && !token) return <EmptyState>برای گذاشتن کالا وارد شوید. <Link className="font-bold underline" href="/login?next=/supplier/products/new">ورود</Link></EmptyState>;
  if (blocked) return <Alert>{blocked} {blocked.includes("غرفه") && <Link className="font-bold underline" href="/sell">ساخت غرفه</Link>}</Alert>;
  const cls = (k: string) => `mt-1 h-11 w-full rounded-xl border bg-white px-3 ${bad === k ? "border-danger-500" : "border-line"}`;
  const label = "block text-sm font-bold text-neutral-800";
  const groups = Array.from(new Set(cats.map((c) => c.department_fa ?? "سایر")));
  return <form onSubmit={submit} className="mx-auto flex max-w-3xl flex-col gap-4" dir="rtl">
    <header><h1 className="text-xl font-black text-neutral-900 md:text-2xl">{id ? "اصلاح کالا" : "کالای جدید"}</h1><p className="mt-1 text-sm leading-7 text-neutral-600">بعد از ارسال، کارشناس شصت‌آنلاین کالا را بررسی و منتشر می‌کند. اگر کالا از قبل روی سایت هست، فقط از <Link className="font-bold underline" href="/supplier/offers">قیمت و موجودی</Link> قیمت بگذارید.</p></header>
    {note && <Alert><b>برای اصلاح برگشته:</b> {note}</Alert>}{error && <Alert>{error}</Alert>}
    <OpsSection id="photos" title="عکس‌ها" desc="۱ تا ۴ عکس واقعی از خود کالا؛ عکس اول روی سایت اصلی است.">
      <div className="flex flex-wrap gap-3">
        {[...kept.map((p) => ({ key: p.id, src: p.thumb, drop: () => setKept((x) => x.filter((y) => y.id !== p.id)) })), ...photos.map((src, i) => ({ key: "n" + i, src, drop: () => setPhotos((x) => x.filter((_, j) => j !== i)) }))].map((p) =>
          <figure key={p.key} className="w-28">{/* eslint-disable-next-line @next/next/no-img-element */}<img src={p.src} alt="" width={112} height={112} className="h-28 w-28 rounded-xl border border-line object-contain" /><button type="button" onClick={p.drop} className="min-h-10 w-full text-xs font-bold text-danger-700">برداشتن</button></figure>)}
        {kept.length + photos.length < MAX && <label className={`flex h-28 w-28 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed text-xs font-bold text-mm-navy focus-within:border-mm-navy ${bad === "photos" ? "border-danger-500" : "border-line-strong"}`}>افزودن عکس<input type="file" accept="image/png,image/jpeg,image/webp" multiple className="sr-only" onChange={(e) => { void add(e.target.files); e.target.value = ""; }} /></label>}
      </div></OpsSection>
    <OpsSection id="what" title="مشخصات کالا"><div className="grid gap-4 md:grid-cols-2">
      <label className={label + " md:col-span-2"}>نام کالا<input required maxLength={300} value={f.title_fa} onChange={set("title_fa")} placeholder="مثلاً برنج طارم ۵ کیلویی" className={cls("title_fa")} /></label>
      <label className={label}>برند<input required maxLength={150} value={f.brand} onChange={set("brand")} className={cls("brand")} /></label>
      <label className={label}>مدل یا اندازه (اختیاری)<input maxLength={300} value={f.model} onChange={set("model")} className={cls("model")} /></label>
      <label className={label}>دسته<select required value={f.category_slug} onChange={set("category_slug")} className={cls("category_slug")}><option value="">انتخاب کنید</option>{groups.map((g) => <optgroup key={g} label={g}>{cats.filter((c) => (c.department_fa ?? "سایر") === g).map((c) => <option key={c.slug} value={c.slug}>{c.name_fa}</option>)}</optgroup>)}</select></label>
      <label className={label}>واحد فروش<input required maxLength={50} value={f.unit} onChange={set("unit")} className={cls("unit")} /></label>
      <label className={label + " md:col-span-2"}>توضیح (اختیاری)<textarea rows={4} maxLength={5000} value={f.description_fa} onChange={set("description_fa")} className="mt-1 w-full rounded-xl border border-line bg-white p-3" /></label>
      <div className="md:col-span-2"><p className={label}>مشخصات فنی (اختیاری)</p>{specs.map(([k, v], i) => <div key={i} className="mt-2 grid grid-cols-2 gap-2"><input aria-label="عنوان مشخصه" placeholder="مثلاً وزن" maxLength={80} value={k} onChange={(e) => setSpecs((x) => x.map((y, j) => j === i ? [e.target.value, y[1]] : y))} className={cls("specs")} />
        <input aria-label="مقدار مشخصه" placeholder="مثلاً ۵ کیلو" maxLength={300} value={v} onChange={(e) => setSpecs((x) => x.map((y, j) => j === i ? [y[0], e.target.value] : y))} className={cls("specs")} /></div>)}
        {specs.length < 30 && <button type="button" onClick={() => setSpecs((x) => [...x, ["", ""]])} className="mt-2 min-h-11 text-sm font-bold text-mm-navy">افزودن مشخصهٔ دیگر</button>}</div></div></OpsSection>
    <OpsSection id="price" title="قیمت و موجودی"><div className="grid gap-4 md:grid-cols-2">
      <label className={label}>قیمت هر {f.unit || "واحد"} (تومان)<input required inputMode="numeric" value={f.price} onChange={set("price")} className={cls("price_minor")} />{number(f.price) > 0 && <small className="mt-1 block font-normal text-neutral-500">{number(f.price).toLocaleString("fa-IR")} تومان</small>}</label>
      <label className={label}>موجودی<input required inputMode="numeric" value={f.stock} onChange={set("stock")} className={cls("stock_quantity")} /></label></div></OpsSection>
    <div className="flex flex-wrap gap-2"><OpsButton type="submit" primary disabled={busy}>{busy ? "در حال ارسال…" : "ارسال برای بررسی"}</OpsButton><OpsButton href="/supplier/products">انصراف</OpsButton></div>
  </form>;
}

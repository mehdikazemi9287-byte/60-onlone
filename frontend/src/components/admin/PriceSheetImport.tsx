"use client";
import { useEffect, useRef, useState } from "react";
import { apiRequest } from "@/lib/api";
import c from "../content/content.module.css";
import t from "./panel.module.css";

interface Row { sheet: string; row: number; name: string; price_minor: number | null; old_price_minor: number | null; new_stock: number | null; action: "create" | "update" | "wait" | null; error: string | null; note: string | null }
interface Result { rows: Row[]; total: number; valid: number; waiting: number; invalid: number; preview_token: string | null; confirmed: boolean }
interface Supplier { id: number; display_name: string; status: string; is_demo?: boolean }

const toman = (rial: number | null) => (rial === null ? "—" : `${(rial / 10).toLocaleString("fa-IR")} تومان`);

async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}

/** Owner's price sheet: choose the seller and the xlsx, preview, then confirm that same file. */
export default function PriceSheetImport({ token }: { token: string }) {
  const [open, setOpen] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplier, setSupplier] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  useEffect(() => {
    if (!open) return;
    apiRequest<{ suppliers: Supplier[] }>("/admin/suppliers?status=active&limit=200", { token })
      .then((r) => setSuppliers(r.suppliers.filter((s) => !s.is_demo)))
      .catch((e) => setError(e instanceof Error ? e.message : "فهرست فروشنده‌ها خوانده نشد"));
  }, [open, token]);

  async function send(confirm: boolean) {
    if (sending.current || !file || !supplier) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      setResult(await apiRequest<Result>("/admin/catalog/price-sheet", {
        method: "POST", token,
        body: JSON.stringify({ xlsx_base64: await toBase64(file), supplier_id: Number(supplier), ...(confirm ? { preview_token: result?.preview_token } : {}) }),
      }));
    } catch (e) {
      setResult(null);
      setError(e instanceof Error ? e.message : "بررسی فایل ناموفق بود");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <details id="price-sheet" open={open} onToggle={(e) => setOpen(e.currentTarget.open)} aria-busy={busy} className={`${c.panel} ${t.fold} space-y-4 scroll-mt-24`}>
      <summary>ورود قیمت از فایل اکسل</summary>
      <p className="text-sm">فقط ردیف‌هایی که قیمت دارند خوانده می‌شوند. اول پیش‌نمایش ببینید؛ تا تأیید نکنید چیزی ثبت نمی‌شود. قیمت بدون موجودی ثبت می‌شود ولی کالا قابل خرید نمی‌شود. قیمت و موجودی هر ۲۴ ساعت باید دوباره تأیید شود.</p>
      <label className="block">
        فروشنده
        <select className="block w-full border rounded-xl p-3" value={supplier} disabled={busy} onChange={(e) => { setSupplier(e.target.value); setResult(null); }}>
          <option value="">انتخاب کنید</option>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}
        </select>
      </label>
      <label className="block">
        فایل اکسل قیمت
        <input className="block my-2 max-w-full" type="file" accept=".xlsx" disabled={busy} onChange={(e) => { setFile(e.target.files?.[0] ?? null); setResult(null); setError(""); }} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="btn-primary" disabled={busy || !file || !supplier} onClick={() => void send(false)}>{busy ? "در حال بررسی…" : "پیش‌نمایش"}</button>
      {result && (
        <div className="space-y-3">
          <p role="status">
            {result.confirmed ? `ثبت شد: ${result.valid.toLocaleString("fa-IR")} قیمت` : `درست: ${result.valid.toLocaleString("fa-IR")} · نادرست: ${result.invalid.toLocaleString("fa-IR")}`}{result.waiting > 0 && ` · ثبت نمی‌شود (استعلامی): ${result.waiting.toLocaleString("fa-IR")}`}
          </p>
          {!result.total && <p>در این فایل هنوز قیمتی نوشته نشده است.</p>}
          {result.rows.map((r) => (
            <div className="border-b py-2" key={`${r.sheet}-${r.row}`}>
              <p>{r.name}: {toman(r.price_minor)}{r.old_price_minor !== null && ` (قبلی ${toman(r.old_price_minor)})`}{r.new_stock !== null && ` · موجودی ${r.new_stock.toLocaleString("fa-IR")}`}</p>
              {r.note && <p className="text-sm">{r.note}</p>}
              {r.error && <p role="alert">برگهٔ {r.sheet}، ردیف {r.row.toLocaleString("fa-IR")}: {r.error}</p>}
            </div>
          ))}
          {!result.confirmed && <button type="button" className="btn-primary" disabled={busy || !result.preview_token} onClick={() => void send(true)}>تأیید و ثبت همین قیمت‌ها</button>}
        </div>
      )}
    </details>
  );
}

"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest } from "@/lib/api";

function Editor({
  path,
  title,
  children,
}: {
  path: string;
  title: string;
  children: ReactNode;
}) {
  const { token } = useAuth();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!token || busy) return;
    setBusy(true);
    try {
      const data = new FormData(e.currentTarget);
      const file = data.get("file");
      if (file instanceof File) {
        data.delete("file");
        if (file.size) {
          if (file.size > 1000000) throw Error("حداکثر یک مگابایت");
          const reader = new FileReader();
          data.set(
            "file",
            await new Promise<string>((resolve, reject) => {
              reader.onload = () =>
                resolve(String(reader.result).split(",")[1]);
              reader.onerror = () => reject(Error("خطای خواندن فایل"));
              reader.readAsDataURL(file);
            }),
          );
        }
      }
      const result = await apiRequest<Record<string, unknown>>(
        "/admin/infra/" + path,
        {
          token,
          method: "POST",
          body: JSON.stringify(Object.fromEntries(data)),
        },
      );
      setMessage("ثبت شد " + JSON.stringify(result));
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="grid gap-3 rounded-xl border p-5" onSubmit={submit}>
      <h2 className="font-bold">{title}</h2>
      {children}
      <button disabled={busy} className="rounded bg-slate-800 p-2 text-white">
        {title}
      </button>
      <output>{message}</output>
    </form>
  );
}
function Field({
  name,
  label,
  type = "text",
  optional = false,
}: {
  name: string;
  label: string;
  type?: string;
  optional?: boolean;
}) {
  return (
    <label>
      {label}{" "}
      <input
        className="rounded border p-2"
        name={name}
        type={type}
        required={!optional && type !== "checkbox"}
      />
    </label>
  );
}
export default function Infra() {
  const { user } = useAuth();
  if (user?.role !== "admin") return <p>ورود مدیر لازم است</p>;
  return (
    <main dir="rtl" className="container-wide grid gap-5 py-6">
      <h1>مدیریت زیرساخت فروش</h1>
      <a href="/admin/taxonomy">مدیریت دسته‌ها</a>
      <Editor path="define" title="تعریف مشخصه">
        <Field name="category" label="شناسه دسته" />
        <Field name="code" label="کد لاتین" />
        <Field name="name" label="نام" />
        <select name="kind" aria-label="نوع">
          <option value="text">متن</option>
          <option value="number">عدد</option>
          <option value="boolean">بله یا خیر</option>
          <option value="enum">انتخابی</option>
        </select>
        <Field name="unit" label="واحد" optional />
        <Field name="options" label="گزینه‌ها با ویرگول" optional />
        <Field name="filter" type="checkbox" label="قابل فیلتر" />
        <Field name="tile" type="checkbox" label="کاشی کلیدی" />
      </Editor>
      <Editor path="values" title="ثبت یا ویرایش مشخصه کالا">
        <Field name="master" label="شناسه کالای مرجع" />
        <Field name="code" label="کد" />
        <Field name="value" label="مقدار" />
      </Editor>
      <Editor path="values" title="ورود گروهی">
        <label>
          CSV یا XLSX با ستون‌های master,code,value{" "}
          <input required type="file" name="file" accept=".csv,.xlsx" />
        </label>
      </Editor>
      <Editor path="listing" title="مشخصات عرضه عمومی">
        <Field name="product" label="شناسه کالا" />
        <Field name="color" label="رنگ" />
        <Field name="seller_type" label="نوع فروشنده" />
        <Field name="fast" type="checkbox" label="تحویل سریع" />
        <Field name="list_minor" label="قیمت فهرست عمومی به واحد خرد" />
      </Editor>
      <Leads />
      <Editor path="levels" title="تعریف سطح">
        <Field name="name" label="نام سطح" />
      </Editor>
      <Editor path="prices" title="ثبت قیمت سازمانی">
        <Field name="product" label="شناسه کالا" />
        <Field name="level" label="سطح" />
        <Field name="amount_minor" label="قیمت به واحد خرد" />
      </Editor>
      <Editor path="access" title="ثبت دسترسی">
        <Field name="organization" label="شناسه سازمان" />
        <Field name="level" label="سطح" />
        <Field
          name="membership"
          label="شناسه عضویت کارمند، برای کل سازمان خالی بگذارید"
          optional
        />
        <Field name="enabled" type="checkbox" label="فعال" />
      </Editor>
    </main>
  );
}

function Leads() {
  const { token } = useAuth();
  const [items, setItems] = useState<
    { id: number; name: string; status: string }[]
  >([]);
  const [detail, setDetail] = useState("");
  async function load(id?: number) {
    if (!token) return;
    try {
      if (id) {
        const data = await apiRequest<{
          lead: Record<string, string>;
          history: Record<string, string>[];
        }>("/admin/infra/leads/" + id, { token });
        setDetail(JSON.stringify(data, null, 2));
      } else
        setItems(
          (
            await apiRequest<{ items: typeof items }>("/admin/infra/leads", {
              token,
            })
          ).items,
        );
    } catch (e) {
      setDetail((e as Error).message);
    }
  }
  return (
    <section className="grid gap-3">
      <button onClick={() => load()}>نمایش و به‌روزرسانی سرنخ‌ها</button>
      {items.map((i) => (
        <button key={i.id} onClick={() => load(i.id)}>
          {i.id} — {i.name} — {i.status}
        </button>
      ))}
      <pre className="whitespace-pre-wrap">{detail}</pre>
      <Editor path="follow" title="ثبت پیگیری">
        <Field name="lead" label="شناسه سرنخ" />
        <Field name="owner" label="شناسه مدیر مسئول" />
        <select name="status" aria-label="وضعیت">
          <option value="new">جدید</option>
          <option value="contact">در تماس</option>
          <option value="quoted">پیش‌فاکتور شد</option>
          <option value="closed">بسته شد</option>
          <option value="rejected">رد شد</option>
        </select>
        <Field name="note" label="یادداشت داخلی" optional />
      </Editor>
      <Editor path="convert" title="تبدیل به سازمان احرازشده">
        <Field name="lead" label="شناسه سرنخ" />
        <Field name="organization" label="نام سازمان" />
        <Field name="national_id" label="شناسه ملی" />
        <label>
          <input type="checkbox" required name="verified" /> احراز هویت سازمان
          را تأیید می‌کنم
        </label>
      </Editor>
    </section>
  );
}

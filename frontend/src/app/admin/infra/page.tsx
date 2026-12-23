"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest } from "@/lib/api";
import { adminDate, statusFa } from "@/lib/admin-labels";
import c from "@/components/content/content.module.css";
import a from "@/components/admin/admin.module.css";
import t from "@/components/admin/panel.module.css";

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
      setMessage(result.id ? `ثبت شد؛ شناسهٔ ${result.id}` : "ثبت شد.");
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className={`${c.panel} ${t.fold}`}>
      <summary>{title}</summary>
      <form onSubmit={submit}>
        <div className={t.formGrid}>{children}</div>
        <button disabled={busy} className={`${a.primary} mt-4`}>ثبت</button>{" "}
        <output>{message}</output>
      </form>
    </details>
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
    <label className={type === "checkbox" ? t.check : undefined}>
      {label}{" "}
      <input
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
    <section dir="rtl" className={c.editor}>
      <header className={c.toolbar}>
        <div>
          <h1>ابزارهای فنی کاتالوگ</h1>
          <p>این فرم‌ها با شناسهٔ عددی کار می‌کنند و برای تیم فنی‌اند. مشخصات کالا را از صفحهٔ «کالاها» ویرایش کنید.</p>
        </div>
      </header>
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
        <Field name="list_minor" label="قیمت فهرست عمومی به ریال" />
      </Editor>
      <Leads />
      <Editor path="levels" title="تعریف سطح">
        <Field name="name" label="نام سطح" />
      </Editor>
      <Editor path="prices" title="ثبت قیمت سازمانی">
        <Field name="product" label="شناسه کالا" />
        <Field name="level" label="سطح" />
        <Field name="amount_minor" label="قیمت به ریال" />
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
    </section>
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
        const line = (row: Record<string, string>) =>
          Object.entries(row).filter(([, v]) => v !== null && v !== "").map(([k, v]) => (k === "status" ? statusFa(v) : k.endsWith("_at") ? adminDate(v) : v)).join(" · ");
        setDetail([line(data.lead), ...data.history.map(line)].join("\n"));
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
    <section className={c.panel}>
      <h2>درخواست‌های عمده</h2>
      <button className={a.secondary} onClick={() => load()}>نمایش درخواست‌ها</button>
      {items.map((i) => (
        <button className={a.secondary} key={i.id} onClick={() => load(i.id)}>
          {i.id} — {i.name} — {statusFa(i.status)}
        </button>
      ))}
      <pre className="whitespace-pre-wrap">{detail}</pre>
      <Editor path="follow" title="ثبت پیگیری">
        <Field name="lead" label="شناسه درخواست" />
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
        <Field name="lead" label="شناسه درخواست" />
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

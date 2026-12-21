"use client";
import { useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import s from "../../org/portal.module.css";
const states: Record<string, string> = {
  new: "جدید",
  contact: "در تماس",
  quoted: "پیش‌فاکتور شد",
  closed: "بسته شد",
  rejected: "رد شد",
};
const choices = Object.entries(states).map(([v, n]) => (
  <option key={v} value={v}>
    {n}
  </option>
));
type Named = {
  id: number;
  name: string;
  sku?: string;
  organization_id?: number;
};
type Options = Record<
  "owners" | "products" | "levels" | "organizations" | "members",
  Named[]
>;
type Lead = Named & {
  tracking: string;
  status: string;
  phone: string;
  occasion: string;
  wanted: string;
  quantity: number;
  need_date: string;
  description: string;
  owner_id: number;
  note: string;
};
type Detail = {
  lead: Lead;
  history: { id: number; status: string; note: string; created_at: string }[];
};
function Pick({
  items,
  name,
  title,
  value,
}: {
  items: Named[];
  name: string;
  title: string;
  value?: number;
}) {
  return (
    <label>
      {title}
      <select required name={name} defaultValue={value || ""}>
        <option value="">انتخاب کنید</option>
        {items.map((i) => (
          <option key={i.id} value={i.id}>
            {i.name} {i.sku}
          </option>
        ))}
      </select>
    </label>
  );
}
export default function Leads() {
  const { token } = useAuth();
  const [filter, change] = useState(""),
    [id, select] = useState(0),
    [org, choose] = useState(0),
    [q, search] = useState(""),
    [version, reload] = useState(0);
  const [data, set] = useState<{
      items: Lead[];
      options: Options;
      detail?: Detail;
      key: string;
    }>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [notice, show] = useState("");
  const key = JSON.stringify([id, q, version]);
  useEffect(() => {
    if (!token) return;
    let active = true;
    const get = <T,>(url: string) =>
      apiRequest<T>("/admin/infra/" + url, { token });
    Promise.all([
      get<{ items: Lead[] }>("leads"),
      get<Options>("lead-options?q=" + encodeURIComponent(q)),
      id ? get<Detail>("leads/" + id) : undefined,
    ])
      .then(([list, options, detail]) => {
        if (active) {
          set({ ...list, options, detail, key });
          fail("");
        }
      })
      .catch(() => {
        if (active) fail("دریافت اطلاعات ناموفق بود.");
      });
    return () => {
      active = false;
    };
  }, [id, key, q, token]);
  function save(path: string) {
    return async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      if (!token || busy) return;
      lock(true);
      show("");
      fail("");
      const fields = Object.fromEntries(new FormData(e.currentTarget));
      try {
        await apiRequest("/admin/infra/" + path, {
          method: "POST",
          token,
          body: JSON.stringify({
            ...fields,
            membership:
              fields.membership === "0" ? undefined : fields.membership,
          }),
        });
        show("ذخیره شد.");
        reload((v) => v + 1);
      } catch {
        fail("ذخیره نشد. اطلاعات و مجوز را بررسی کنید.");
      } finally {
        lock(false);
      }
    };
  }
  if (!token || !data || data.key !== key)
    return error ? (
      <button onClick={() => reload((v) => v + 1)}>{error} تلاش دوباره</button>
    ) : (
      <p>در حال دریافت…</p>
    );
  const { items, options: o, detail } = data,
    l = detail?.lead;
  const level = <Pick items={o.levels} name="level" title="سطح خرید" />;
  const submit = (
    <button className={s.primary} disabled={busy}>
      ذخیره
    </button>
  );
  const rows = items.filter((i) => !filter || i.status === filter);
  return (
    <div className={s.frame}>
      <h1>درخواست‌های عمده و مراسم</h1>
      <div role="status" className="sticky top-16 z-10 bg-white">
        {error || notice}
      </div>
      <div className={s.fields}>
        <section className={s.panel}>
          <label>
            وضعیت
            <select
              value={filter}
              onChange={(e) => {
                change(e.target.value);
                select(0);
              }}
            >
              <option value="">همه</option>
              {choices}
            </select>
          </label>
          {!rows.length && "درخواستی یافت نشد."}
          {rows.map((i) => (
            <div key={i.id} className={s.row}>
              <button
                aria-pressed={id === i.id}
                className={s.secondary}
                onClick={() => select(i.id)}
              >
                {i.name} · {states[i.status]} · {i.tracking}
              </button>
            </div>
          ))}
        </section>
        {l && (
          <section className={s.panel}>
            <h2>
              {l.name} · {l.phone}
            </h2>
            <p>
              {l.occasion} · {l.wanted} · {l.quantity} عدد · {l.need_date}
            </p>
            <p>{l.description}</p>
            <form onSubmit={save("follow")}>
              <input type="hidden" name="lead" value={l.id} />
              <Pick
                name="owner"
                title="مسئول"
                items={o.owners}
                value={l.owner_id}
              />
              <label>
                وضعیت
                <select name="status" defaultValue={l.status}>
                  {choices}
                </select>
              </label>
              <label>
                یادداشت
                <textarea name="note" defaultValue={l.note || ""} />
              </label>
              {submit}
            </form>
            <details>
              <summary>سوابق پیگیری</summary>
              {detail?.history.map((h) => (
                <p key={h.id}>
                  {h.created_at} · {states[h.status]} · {h.note}
                </p>
              ))}
            </details>
            {!l.organization_id && (
              <form onSubmit={save("convert")}>
                <h2>تبدیل به سازمان</h2>
                <label>
                  نام حقوقی
                  <input name="organization" required />
                </label>
                <label>
                  شناسه ملی
                  <input name="national_id" pattern="[0-9]{11}" required />
                </label>
                <label>
                  <input type="checkbox" name="verified" required />
                  هویت سازمان را بررسی و تأیید کردم
                </label>
                <button disabled={busy} className={s.secondary}>
                  ایجاد سازمان
                </button>
              </form>
            )}
          </section>
        )}
      </div>
      <form className={s.panel} onSubmit={save("levels")}>
        <label>
          نام سطح خرید جدید
          <input required name="name" />
        </label>
        {submit}
      </form>
      <div className={s.fields}>
        <section className={s.panel}>
          <h2>قیمت سطح</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              search(String(new FormData(e.currentTarget).get("q") || ""));
            }}
          >
            <label>
              نام یا کد کالا
              <input name="q" defaultValue={q} />
            </label>
            <button className={s.secondary}>جستجو</button>
          </form>
          <form onSubmit={save("prices")}>
            {level}
            <Pick items={o.products} name="product" title="کالا" />
            <label>
              قیمت (ریال)
              <input type="number" name="amount_minor" required min={1} />
            </label>
            {submit}
          </form>
        </section>
        <form className={s.panel} onSubmit={save("access")}>
          <h2>دسترسی خرید</h2>
          <label>
            سازمان
            <select
              required
              name="organization"
              value={org || ""}
              onChange={(e) => choose(+e.target.value)}
            >
              <option value="">انتخاب کنید</option>
              {o.organizations.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </select>
          </label>
          {level}
          <label>
            دامنه دسترسی
            <select key={org} name="membership" required defaultValue="">
              <option value="">انتخاب کنید</option>
              <option value="0">سطح سازمان</option>
              {o.members
                .filter((i) => i.organization_id === org)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    کارمند · {i.name}
                  </option>
                ))}
            </select>
          </label>
          <label>
            عملیات
            <select required name="enabled" defaultValue="">
              <option value="">انتخاب کنید</option>
              <option value="on">فعال</option>
              <option value="off">غیرفعال</option>
            </select>
          </label>
          {submit}
        </form>
      </div>
    </div>
  );
}

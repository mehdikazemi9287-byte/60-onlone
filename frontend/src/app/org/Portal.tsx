"use client";
import { HydrationNotice } from "@/components/HydrationNotice";
import { useEffect, useState, useRef, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { Building2, PackageCheck, Search } from "lucide-react";
import { OtpForm } from "@/components/stitch/auth/LoginForms";
import { useAuth } from "@/lib/auth-context";
import { apiRequest, ApiError } from "@/lib/api";
import { formatPrice, toPersianNum as fa } from "@/lib/utils";
import s from "./portal.module.css";

type Named = { id: number; name: string };
type Org = Named & {
  role: "organization_admin" | "procurement_agent" | "employee";
  levels: Named[];
};
type Product = {
  id: number;
  title_fa: string;
  image_url: string | null;
  sku: string;
  amount_minor: number;
  currency: string;
  quantity_available: number | null;
};
type Order = Pick<Product, "id" | "title_fa" | "amount_minor" | "currency"> & {
  quantity: number;
  level_name: string;
  created_at: string;
};
type Paged<T> = { items: T[]; page: number; total: number; pages: number };
const roles = {
  organization_admin: "مدیر سازمان",
  procurement_agent: "عامل خرید",
  employee: "کارمند",
};
const bulk = (
  <Link className="font-bold underline" href="/bulk/request">
    ثبت درخواست عمده
  </Link>
);
function usePrivate<T>(token: string, path: string) {
  const [value, setValue] = useState<{
    path: string;
    data?: T;
    status?: number;
  }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    apiRequest<T>("/buying/" + path, { token })
      .then((data) => {
        if (live) setValue({ path, data });
      })
      .catch((e) => {
        if (live)
          setValue({ path, status: e instanceof ApiError ? e.status : 500 });
      });
    return () => {
      live = false;
    };
  }, [path, token, attempt]);
  const current = value?.path === path ? value : null;
  const message =
    current?.status === 403 ? (
      <div className={s.note}>
        عضویت فعال با سطح خرید مجاز پیدا نشد. برای بررسی دسترسی با مدیر سازمان
        تماس بگیرید. {bulk}
      </div>
    ) : current?.status ? (
      <div className={s.error} role="alert">
        دریافت اطلاعات انجام نشد.{" "}
        <button
          onClick={() => {
            setValue(undefined);
            retry((a) => a + 1);
          }}
        >
          تلاش دوباره
        </button>
      </div>
    ) : (
      <p className={s.note} role="status">
        در حال دریافت اطلاعات…
      </p>
    );
  return { data: current?.data, message };
}
export default function Portal() {
  const { user, token, loading } = useAuth();
  return (
    <div className={s.frame}>
      <HydrationNotice />
      {!loading && token && user ? (
        <Account key={user.id} token={token} />
      ) : (
        <div className={s.gate}>
          <section className={s.intro}>
            <div className={s.symbol}>
              <Building2 size={30} />
            </div>
            <h1>درگاه خرید سازمانی</h1>
            <p>
              با شماره موبایل ثبت‌شده در سازمان وارد شوید تا کالاهای مجاز را
              ببینید و سفارش‌های خود را پیگیری کنید.
            </p>
            <div>
              برای مراسم یا خرید عمده درخواست دارید؟
              <br />
              {bulk} ←
            </div>
          </section>
          <section className={s.login}>
            <h2>ورود با شماره موبایل</h2>
            <OtpForm onDone={() => {}} />
          </section>
        </div>
      )}
    </div>
  );
}
function Account({ token }: { token: string }) {
  const { data, message } = usePrivate<{ items: Org[] }>(token, "me");
  const [id, choose] = useState(0);
  if (!data) return message;
  const org = data.items.find((o) => o.id === id) ?? data.items[0];
  if (!org) return bulk;
  return (
    <>
      <header className={s.banner}>
        <div>
          <h1>{org.name}</h1>
          <p>
            {roles[org.role]} · {org.levels.map((l) => l.name).join("، ")}
          </p>
        </div>
        {org.role !== "employee" && (
          <nav className={s.line}>
            <Link href="/organization/members">اعضا</Link>
            <Link href="/organization/credit">اعتبار</Link>
            <Link href="/organization/statement">صورت‌حساب</Link>
            <Link href="/organization/orders">سفارش‌های پنل</Link>
          </nav>
        )}
      </header>
      {data.items.length > 1 && (
        <div className={s.panel}>
          <label>
            سازمان
            <select value={org.id} onChange={(e) => choose(+e.target.value)}>
              {data.items.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {org.levels.length ? (
        <Workspace key={org.id} token={token} org={org} />
      ) : (
        <History key={org.id} token={token} oid={org.id} />
      )}
    </>
  );
}
function Workspace({ org, token }: { org: Org; token: string }) {
  const [orders, tab] = useState(false);
  const [level, select] = useState(org.levels[0].id);
  const [receipt, save] = useState<number>();
  return (
    <>
      <div className={s.tabs}>
        <button aria-pressed={!orders} onClick={() => tab(false)}>
          کالاها
        </button>
        <button aria-pressed={orders} onClick={() => tab(true)}>
          سفارش‌ها
        </button>
      </div>
      {receipt && (
        <div role="status" className={s.success}>
          <PackageCheck className="inline" /> سفارش شماره {fa(receipt)} ثبت شد.{" "}
          <button className="underline" onClick={() => tab(true)}>
            مشاهده سفارش‌ها
          </button>
        </div>
      )}
      {orders ? (
        <History token={token} oid={org.id} />
      ) : (
        <>
          {org.levels.length > 1 && (
            <div className={s.panel}>
              <label>
                سطح خرید
                <select value={level} onChange={(e) => select(+e.target.value)}>
                  {org.levels.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          <Products
            key={level}
            token={token}
            oid={org.id}
            level={level}
            receipt={save}
          />
        </>
      )}
    </>
  );
}
function Pages({
  page,
  pages,
  go,
}: {
  page: number;
  pages: number;
  go: (n: number) => void;
}) {
  return pages > 1 ? (
    <nav className={s.pager}>
      <button disabled={page <= 1} onClick={() => go(page - 1)}>
        قبلی
      </button>
      {fa(page)} از {fa(pages)}
      <button disabled={page >= pages} onClick={() => go(page + 1)}>
        بعدی
      </button>
    </nav>
  ) : null;
}
function History({ token, oid }: { token: string; oid: number }) {
  const [page, go] = useState(1);
  const { data, message } = usePrivate<Paged<Order>>(
    token,
    oid + "/orders?page=" + page,
  );
  if (!data) return message;
  return (
    <div className={s.panel}>
      {!data.items.length && <p>سفارشی ثبت نشده است.</p>}
      {data.items.map((o) => (
        <article key={o.id} className={s.row}>
          <h3>
            سفارش {fa(o.id)} · {o.title_fa}
          </h3>
          <div className={s.line}>
            <span>
              {o.level_name} · {fa(o.quantity)} عدد · قیمت واحد{" "}
              {formatPrice(o.amount_minor, o.currency)}
            </span>
            <time>{new Date(o.created_at).toLocaleDateString("fa-IR")}</time>
          </div>
        </article>
      ))}
      <Pages page={page} pages={data.pages} go={go} />
    </div>
  );
}
type Context = {
  token: string;
  oid: number;
  level: number;
  receipt: (id: number) => void;
};
function Products(ctx: Context) {
  const [page, go] = useState(1),
    [q, search] = useState(""),
    [category, choose] = useState("");
  const { data, message } = usePrivate<
    Paged<Product> & { categories: { slug: string; name_fa: string }[] }
  >(
    ctx.token,
    ctx.oid +
      "/" +
      ctx.level +
      "/products?" +
      new URLSearchParams({ q, category, page: String(page) }),
  );
  return (
    <>
      <form
        className={s.panel}
        onSubmit={(e) => {
          e.preventDefault();
          search(String(new FormData(e.currentTarget).get("q") || ""));
          go(1);
        }}
      >
        <div className={s.fields}>
          <label>
            جستجوی کالا
            <div className="flex gap-2">
              <input name="q" maxLength={150} placeholder="نام یا کد کالا" />
              <button aria-label="جستجو" className={s.secondary}>
                <Search size={20} />
              </button>
            </div>
          </label>
          <label>
            دسته
            <select
              disabled={!data}
              value={category}
              onChange={(e) => {
                choose(e.target.value);
                go(1);
              }}
            >
              <option value="">همه دسته‌ها</option>
              {data?.categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name_fa}
                </option>
              ))}
            </select>
          </label>
        </div>
      </form>
      {!data ? (
        message
      ) : !data.items.length ? (
        <p className={s.note}>کالایی با این شرایط یافت نشد.</p>
      ) : (
        <>
          <div className={s.grid}>
            {data.items.map((p) => (
              <Purchase key={p.id} {...ctx} p={p} />
            ))}
          </div>
          <Pages page={page} pages={data.pages} go={go} />
        </>
      )}
    </>
  );
}
function Purchase({ p, oid, level, token, receipt }: Context & { p: Product }) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const key = useRef<{ qty: number; value: string } | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const quantity = Number(new FormData(e.currentTarget).get("quantity"));
    setBusy(true);
    setError("");
    try {
      if (key.current?.qty !== quantity)
        key.current = { qty: quantity, value: crypto.randomUUID() };
      const result = await apiRequest<{ order_id: number }>("/buying/orders", {
        token,
        method: "POST",
        headers: { "Idempotency-Key": key.current.value },
        body: JSON.stringify({
          organization: oid,
          level,
          product: p.id,
          quantity,
        }),
      });
      key.current = null;
      receipt(result.order_id);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch {
      setError(
        "ثبت سفارش تأیید نشد. برای بررسی، سفارش‌ها را ببینید یا دوباره تلاش کنید.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className={s.item}>
      {p.image_url && (
        <Image
          unoptimized
          width={300}
          height={180}
          src={p.image_url}
          alt={p.title_fa}
        />
      )}
      <h3>{p.title_fa}</h3>
      <span>
        {p.sku} ·{" "}
        {p.quantity_available == null
          ? "موجودی اعلام نشده"
          : p.quantity_available
            ? "موجودی " + fa(p.quantity_available)
            : "ناموجود"}
      </span>
      <strong>{formatPrice(p.amount_minor, p.currency)}</strong>
      <form onSubmit={submit}>
        <label>
          تعداد
          <input
            required
            type="number"
            name="quantity"
            min={1}
            max={Math.min(p.quantity_available ?? 1000000, 1000000)}
            defaultValue={1}
          />
        </label>
        <button
          className={s.primary}
          disabled={busy || p.quantity_available === 0}
        >
          {busy ? "در حال ثبت…" : "ثبت سفارش"}
        </button>
      </form>
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
    </article>
  );
}

"use client";
import { HydrationNotice } from "@/components/HydrationNotice";
import { useEffect, useState, useRef, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Building2, PackageCheck, Search } from "lucide-react";
import { OtpForm } from "@/components/stitch/auth/LoginForms";
import { useAuth } from "@/lib/auth-context";
import { useAccountContexts, useSelectedOrganization } from "@/lib/account-contexts";
import { apiRequest, ApiError } from "@/lib/api";
import { formatPrice, toPersianNum as fa } from "@/lib/utils";
import s from "./portal.module.css";

type Named = { id: number; name: string };
type Org = Named & {
  role: "organization_admin" | "procurement_agent" | "employee";
  levels: (Named & { min_qty: number })[];
};
type Tier = { level: number; name: string; min_qty: number; amount_minor: number };
type Supply = {
  supplier_name: string;
  documents_checked: boolean;
  sale_unit: string | null;
  sale_unit_fa: string | null;
  units_per_pack: number | null;
  ship_scope: "country" | "provinces" | null;
  ship_provinces: string[];
  origin_province: string;
  origin_city: string;
  lead_time_days: number | null;
};
type Product = {
  id: number;
  slug: string;
  title_fa: string;
  image_url: string | null;
  sku: string;
  brand_fa: string | null;
  tiers: Tier[];
  supply: Supply | null;
  currency: string;
  quantity_available: number | null;
};
type Order = Pick<Product, "id" | "title_fa" | "currency"> & {
  amount_minor: number;
  status: keyof typeof states;
  staff_note: string | null;
  quantity: number;
  level_name: string;
  created_at: string;
};
type Mine = {
  kind: "order" | "inquiry";
  kind_fa: string;
  ref: string;
  title: string;
  quantity: number;
  line_count: number;
  status_fa: string;
  note: string | null;
  created_at: string;
};
type Paged<T> = { items: T[]; page: number; total: number; pages: number };
const states = {
  new: "ثبت شد؛ در انتظار تماس کارشناس",
  confirmed: "تأیید شد",
  shipped: "ارسال شد",
  delivered: "تحویل شد",
  cancelled: "لغو شد",
};
const roles = {
  organization_admin: "مدیر سازمان",
  procurement_agent: "مأمور خرید",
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
  // Inside the organization panel its own selector decides; the page must not show another organization's prices.
  const panels = useAccountContexts().data?.org_panels ?? [];
  const panel = useSelectedOrganization(panels).selected;
  if (!data) return message;
  const org = panels.length
    ? data.items.find((o) => String(o.id) === panel)
    : (data.items.find((o) => o.id === id) ?? data.items[0]);
  if (!org)
    return (
      <p className={s.note}>
        برای این سازمان هنوز سطح خریدی فعال نشده است. {bulk}
      </p>
    );
  return (
    <>
      <header className={s.banner}>
        <div>
          <h1>{org.name}</h1>
          <p>
            {roles[org.role]} · {org.levels.map((l) => l.name).join("، ")}
          </p>
        </div>
      </header>
      {!panels.length && data.items.length > 1 && (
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
  const [view, tab] = useState<"goods" | "orders" | "mine">("goods");
  const [receipt, save] = useState<number>();
  return (
    <>
      <div className={s.tabs}>
        <button aria-pressed={view === "goods"} onClick={() => tab("goods")}>
          کالاها
        </button>
        <button aria-pressed={view === "orders"} onClick={() => tab("orders")}>
          سفارش‌ها
        </button>
        <button aria-pressed={view === "mine"} onClick={() => tab("mine")}>
          درخواست‌های من
        </button>
      </div>
      {receipt && (
        <div role="status" className={s.success}>
          <PackageCheck className="inline" /> سفارش شماره {fa(receipt)} ثبت شد.{" "}
          <button className="underline" onClick={() => tab("orders")}>
            مشاهده سفارش‌ها
          </button>
        </div>
      )}
      {view === "orders" ? (
        <History token={token} oid={org.id} />
      ) : view === "mine" ? (
        <Requests token={token} oid={org.id} />
      ) : (
        <Products token={token} oid={org.id} receipt={save} />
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
          <p>
            <b>{states[o.status] ?? o.status}</b>
            {o.staff_note && " · " + o.staff_note}
          </p>
        </article>
      ))}
      <Pages page={page} pages={data.pages} go={go} />
    </div>
  );
}
/** The viewer's own purchase orders and price inquiries, each with its kind and status. */
function Requests({ token, oid }: { token: string; oid: number }) {
  const { data, message } = usePrivate<{ items: Mine[] }>(token, oid + "/requests");
  if (!data) return message;
  return (
    <div className={s.panel}>
      {!data.items.length && <p>هنوز درخواستی ثبت نکرده‌اید.</p>}
      {data.items.map((r) => (
        <article key={r.kind + r.ref} className={s.row}>
          <h3>
            {r.kind_fa}{" "}
            {r.kind === "inquiry" ? (
              <Link className="underline" href={"/bulk/" + r.ref}>
                <bdi>{r.ref}</bdi>
              </Link>
            ) : (
              fa(r.ref)
            )}{" "}
            · {r.title}
            {r.line_count > 1 && ` و ${fa(r.line_count - 1)} کالای دیگر`}
          </h3>
          <div className={s.line}>
            <b>{r.status_fa}</b>
            {r.line_count === 1 && <span>{fa(r.quantity)} عدد</span>}
            <time>{new Date(r.created_at).toLocaleDateString("fa-IR")}</time>
          </div>
          {r.note && <p>{r.note}</p>}
        </article>
      ))}
    </div>
  );
}
type Context = {
  token: string;
  oid: number;
  receipt: (id: number) => void;
};
function Products(ctx: Context) {
  const [page, go] = useState(1),
    [q, search] = useState(""),
    [category, choose] = useState(""),
    [show, setShow] = useState("all"),
    [brand, setBrand] = useState(""),
    [origin, setOrigin] = useState("");
  const { data, message } = usePrivate<
    Paged<Product> & {
      categories: { slug: string; name_fa: string }[];
      brands: string[];
      origins: string[];
      credit: boolean;
    }
  >(
    ctx.token,
    ctx.oid +
      "/products?" +
      new URLSearchParams({ q, category, show, brand, origin, page: String(page) }),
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
                setBrand("");
                setOrigin("");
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
          <Filter label="برند" all="همه برندها" value={brand} items={data?.brands} set={(v) => { setBrand(v); go(1); }} />
          <Filter label="استان مبدأ" all="همه استان‌ها" value={origin} items={data?.origins} set={(v) => { setOrigin(v); go(1); }} />
          <label>
            نمایش
            <select
              value={show}
              onChange={(e) => {
                setShow(e.target.value);
                choose("");
                setBrand("");
                setOrigin("");
                go(1);
              }}
            >
              <option value="all">همه کالاها</option>
              <option value="priced">فقط قیمت‌دار</option>
              <option value="inquiry">فقط نیازمند استعلام</option>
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
              p.tiers.length ? (
                <Purchase key={p.id} {...ctx} p={p} credit={data.credit} />
              ) : (
                <Inquiry key={p.id} oid={ctx.oid} p={p} />
              )
            ))}
          </div>
          <Pages page={page} pages={data.pages} go={go} />
        </>
      )}
    </>
  );
}
function Filter({ label, all, value, items, set }: { label: string; all: string; value: string; items?: string[]; set: (v: string) => void }) {
  return (
    <label>
      {label}
      <select disabled={!items} value={value} onChange={(e) => set(e.target.value)}>
        <option value="">{all}</option>
        {items?.map((x) => <option key={x}>{x}</option>)}
      </select>
    </label>
  );
}
/** Name, brand and supplier; never the supplier's phone. */
function Title({ p }: { p: Product }) {
  return (
    <>
      {p.image_url && (
        <Image unoptimized width={300} height={180} src={p.image_url} alt={p.title_fa} />
      )}
      <h3>{p.title_fa}</h3>
      <span>{[p.brand_fa, p.sku].filter(Boolean).join(" · ")}</span>
      {p.supply && (
        <span>
          تأمین‌کننده: {p.supply.supplier_name}{" "}
          {p.supply.documents_checked && <b className={s.badge}>مدارک بررسی‌شده</b>}
        </span>
      )}
    </>
  );
}
/** What the supplier recorded; anything missing is said to be missing. */
function Delivery({ p }: { p: Product }) {
  const x = p.supply;
  const ship = !x?.ship_scope ? "اعلام نشده" : x.ship_scope === "country" ? "سراسر کشور" : x.ship_provinces.join("، ");
  return (
    <dl className={s.facts}>
      <dt>مبدأ</dt>
      <dd>{x ? [...new Set([x.origin_province, x.origin_city])].join("، ") : "اعلام نشده"}</dd>
      <dt>محدودهٔ ارسال</dt>
      <dd>{ship}</dd>
      <dt>مهلت تأمین</dt>
      <dd>{x?.lead_time_days != null ? (x.lead_time_days ? fa(x.lead_time_days) + " روز" : "همان روز") : "اعلام نشده"}</dd>
    </dl>
  );
}
/** No price for this organization: the button opens the request form with the good, quantity and organization filled in. */
function Inquiry({ p, oid }: { p: Product; oid: number }) {
  const router = useRouter();
  return (
    <article className={s.item}>
      <Title p={p} />
      <Delivery p={p} />
      <strong>قیمت پس از استعلام</strong>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const qty = String(new FormData(e.currentTarget).get("quantity"));
          router.push("/bulk/request?" + new URLSearchParams({ org: String(oid), item: p.slug, qty }));
        }}
      >
        <label>
          تعداد
          <input required type="number" name="quantity" min={1} max={1000000} defaultValue={1} />
        </label>
        <button className={s.primary}>استعلام قیمت</button>
      </form>
    </article>
  );
}
function Purchase({ p, oid, token, receipt, credit }: Context & { p: Product; credit: boolean }) {
  // Price and quantity are per base unit; a pack size only rounds the quantity to whole packs.
  const base = p.supply?.sale_unit === "kg" ? "کیلوگرم" : "عدد";
  const per = p.supply?.units_per_pack || 1;
  const least = Math.ceil((p.tiers[0]?.min_qty ?? 1) / per) * per;
  const [qty, setQty] = useState(String(least));
  // Shown only as a preview: the server works out the price from the quantity again.
  const active = [...p.tiers].reverse().find((t) => t.min_qty <= Number(qty));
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
          product: p.id,
          quantity,
        }),
      });
      key.current = null;
      receipt(result.order_id);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 422 ? cause.message : "ثبت سفارش تأیید نشد. برای بررسی، سفارش‌ها را ببینید یا دوباره تلاش کنید.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className={s.item}>
      <Title p={p} />
      <strong>
        هر {base} {formatPrice((active ?? p.tiers[0]).amount_minor, p.currency)}
      </strong>
      {per > 1 && (
        <span>
          هر {p.supply?.sale_unit_fa} {fa(per)} {base}
        </span>
      )}
      <span>
        {p.quantity_available == null
          ? "موجودی اعلام نشده"
          : p.quantity_available
            ? "موجودی " + fa(p.quantity_available)
            : "تأمین پس از سفارش"}
      </span>
      <table className={s.tiers}>
        <caption>قیمت هر {base} بر اساس تعداد</caption>
        <tbody>
          {p.tiers.map((t, i) => (
            <tr key={t.level} data-active={t === active || undefined}>
              <th scope="row">
                {p.tiers[i + 1]
                  ? fa(t.min_qty) + " تا " + fa(p.tiers[i + 1].min_qty - 1)
                  : fa(t.min_qty) + " به بالا"}
              </th>
              <td>{formatPrice(t.amount_minor, p.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Delivery p={p} />
      {credit && <span className={s.badge}>خرید اعتباری</span>}
      <strong>
        {active && Number.isInteger(Number(qty))
          ? "جمع: " + formatPrice(active.amount_minor * Number(qty), p.currency)
          : `حداقل سفارش: ${fa(least)} ${base}`}
      </strong>
      <form onSubmit={submit}>
        <label>
          تعداد
          <input
            required
            type="number"
            name="quantity"
            min={least}
            step={per}
            max={1000000}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </label>
        <button className={s.primary} disabled={busy || !active}>
          {busy ? "در حال ثبت…" : "ثبت درخواست خرید"}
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

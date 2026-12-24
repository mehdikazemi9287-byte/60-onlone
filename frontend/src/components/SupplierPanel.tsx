"use client";
import Link from "next/link";
import SupplierRFQs from "./SupplierRFQs";
import { FormEvent, useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest } from "@/lib/api";
import { cn, faDate, toPersianNum } from "@/lib/utils";
import { Boxes, CheckCircle2, ClipboardList, FileSpreadsheet, FileText, Headphones, Hourglass, LayoutDashboard, MapPin, Package, Pencil, Search, Store, Truck, UserRound, Wallet } from "lucide-react";
import { Alert, Chip, EmptyState, Kpi, OpsButton, OpsHero, OpsSection, Soon, T } from "@/components/stitch/ops/OpsUi";
type Offer = {
  id: number;
  product_name: string;
  selling_price_minor: number;
  stock_quantity: number;
  stock_reserved: number;
  city: string;
  status: string;
  last_price_confirmed_at?: string;
  last_inventory_confirmed_at?: string;
};
type Order = {
  id: number;
  order_number: string;
  status: string;
  created_at: string;
  shipping_city?: string | null;
  shipping_province?: string | null;
  rejection_reason?: string | null;
};
// Persian labels for fulfillment-order statuses (backend fulfillment_engine.VALID_TRANSITIONS).
const FO_STATUS_FA: Record<string, string> = {
  pending_assignment: "در انتظار تخصیص",
  assigned: "در انتظار پذیرش شما",
  accepted: "پذیرفته‌شده",
  preparing: "در حال آماده‌سازی",
  ready: "آماده‌ی تحویل",
  dispatched: "ارسال‌شده",
  delivered: "تحویل‌شده",
  rejected: "ردشده",
  cancelled: "لغوشده",
  failed: "ناموفق",
};
type OrderAction = "accept" | "reject" | "prepare" | "ready" | "dispatch" | "deliver";
// Only transitions the backend allows a supplier to make from each status.
const FO_ACTIONS: Record<string, { action: OrderAction; label: string }[]> = {
  assigned: [
    { action: "accept", label: "پذیرش سفارش" },
    { action: "reject", label: "رد سفارش" },
  ],
  accepted: [{ action: "prepare", label: "شروع آماده‌سازی" }],
  preparing: [{ action: "ready", label: "آماده‌ی تحویل شد" }],
  ready: [
    { action: "dispatch", label: "ارسال شد" },
    { action: "deliver", label: "تحویل حضوری انجام شد" },
  ],
  dispatched: [{ action: "deliver", label: "تحویل مشتری شد" }],
};
function SupplierOrderCard({
  order,
  token,
  onChanged,
}: {
  order: Order;
  token: string;
  onChanged: (o: Order) => void;
}) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [rejecting, setRejecting] = useState(false),
    [reason, setReason] = useState("");
  async function run(action: OrderAction) {
    if (action === "reject") {
      if (!reason.trim()) {
        setMessage("دلیل رد سفارش را بنویسید.");
        return;
      }
      if (!window.confirm("سفارش " + order.order_number + " رد شود؟ این کار برگشت‌پذیر نیست و سفارش به تأمین‌کننده‌ی دیگری سپرده می‌شود.")) return;
    }
    setBusy(true);
    setMessage("");
    try {
      const res = await apiRequest<{ fulfillment_order: Order }>(
        "/supplier/orders/" + order.id + "/" + action,
        {
          token,
          method: "POST",
          body: JSON.stringify(action === "reject" ? { reason: reason.trim() } : {}),
        },
      );
      setRejecting(false);
      setReason("");
      setMessage("ثبت شد.");
      onChanged({ ...order, ...res.fulfillment_order, order_number: order.order_number });
    } catch (e) {
      setMessage((e as Error).message || "ثبت انجام نشد؛ دوباره تلاش کنید.");
    } finally {
      setBusy(false);
    }
  }
  const actions = FO_ACTIONS[order.status] ?? [];
  const place = [order.shipping_province, order.shipping_city].filter(Boolean).join("، ");
  return (
    <article className="space-y-3 rounded-2xl border border-line bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-black text-neutral-900">سفارش {order.order_number}</p>
        <Chip tone={order.status === "assigned" ? "honey" : ["rejected", "cancelled", "failed"].includes(order.status) ? "danger" : order.status === "delivered" ? "mint" : "navy"}>
          {FO_STATUS_FA[order.status] ?? "نامشخص"}</Chip>
      </div>
      {place && <p className="flex items-center gap-1.5 text-sm text-neutral-600"><MapPin className="h-4 w-4" aria-hidden />مقصد: {place}</p>}
      {order.created_at && <p className="text-xs text-neutral-500">ثبت: {toPersianNum(faDate(order.created_at))}</p>}
      {order.status === "rejected" && order.rejection_reason && (
        <p className="rounded-xl bg-danger-50 p-2 text-sm text-danger-700">دلیل رد: {order.rejection_reason}</p>
      )}
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((a) =>
            a.action === "reject" ? (
              <button
                key={a.action}
                type="button"
                className="min-h-10 rounded-xl border border-danger-500/40 px-3 text-sm font-bold text-danger-700"
                disabled={busy}
                onClick={() => setRejecting((v) => !v)}
              >
                {a.label}
              </button>
            ) : (
              <button
                key={a.action}
                type="button"
                className="min-h-10 rounded-xl bg-mm-navy px-4 text-sm font-bold text-white disabled:opacity-50"
                disabled={busy}
                onClick={() => run(a.action)}
              >
                {a.label}
              </button>
            ),
          )}
        </div>
      )}
      {rejecting && (
        <div className="space-y-2">
          <label className="block text-sm font-bold">
            دلیل رد (الزامی)
            <textarea
              className="mt-1 block w-full rounded-xl border border-line bg-white p-2"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="rounded-xl bg-red-700 px-3 py-1 text-white"
            disabled={busy || !reason.trim()}
            onClick={() => run("reject")}
          >
            تأیید رد سفارش
          </button>
        </div>
      )}
      {busy && <p role="status" className="text-xs text-neutral-500">در حال ثبت…</p>}
      {message && <p role="status" className="text-xs font-bold text-brand-navy">{message}</p>}
    </article>
  );
}
type Summary = {
  unbatched_minor: number;
  in_batch_minor: number;
  settled_minor: number;
};
const OFFER_STATUS_FA: Record<string, { label: string; tone: "mint" | "honey" | "danger" | "navy" }> = {
  active: { label: "فعال و در حال فروش", tone: "mint" },
  paused: { label: "متوقف‌شده", tone: "honey" },
  inactive: { label: "غیرفعال", tone: "honey" },
  pending: { label: "در انتظار بررسی", tone: "navy" },
  rejected: { label: "ردشده", tone: "danger" },
  suspended: { label: "تعلیق‌شده", tone: "danger" },
};
function offerStatus(o: Offer) {
  if (o.status === "active" && o.stock_quantity - o.stock_reserved <= 0) return { label: "ناموجود", tone: "danger" as const };
  return OFFER_STATUS_FA[o.status] ?? { label: "وضعیت نامشخص", tone: "navy" as const };
}
function confirmedAt(v?: string) { const d = faDate(v ?? null); return d ? toPersianNum(d) : "ثبت نشده"; }
// Stitch 71: one table row per offer; price/stock correction opens inline under the row.
function OfferRow({
  offer,
  token,
  refresh,
}: {
  offer: Offer;
  token: string;
  refresh: () => void;
}) {
  const [open, setOpen] = useState(false),
    [price, setPrice] = useState(""),
    [stock, setStock] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function save(e: FormEvent, kind: "price" | "stock") {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const value = Number(kind === "price" ? price : stock);
      if (!Number.isSafeInteger(value) || value < 0)
        throw new Error("عدد صحیح معتبر وارد کنید");
      await apiRequest("/supplier/offers/" + offer.id + "/" + kind, {
        token,
        method: "PATCH",
        body: JSON.stringify(
          kind === "price"
            ? { selling_price_minor: value }
            : { stock_quantity: value },
        ),
      });
      setMessage("اصلاح ثبت شد؛ تأیید فروش مستقل است.");
      refresh();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const st = offerStatus(offer);
  const available = offer.stock_quantity - offer.stock_reserved;
  return (
    <>
      <tr className={T.tr}>
        <td className={T.td}>
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF1F9] text-mm-blue"><Package className="h-5 w-5" aria-hidden /></span>
            <div className="min-w-0">
              <p className="font-black text-neutral-900">{offer.product_name}</p>
              <p className="text-[11px] text-neutral-500">{offer.city} · تأیید قیمت: {confirmedAt(offer.last_price_confirmed_at)}</p>
            </div>
          </div>
        </td>
        <td className={cn(T.td, "text-center")}>
          <p className={cn("font-black tabular-nums", available <= 0 ? "text-danger-700" : "text-neutral-900")}>{toPersianNum(offer.stock_quantity)}</p>
          <p className="text-[11px] text-neutral-500">رزرو {toPersianNum(offer.stock_reserved)}</p>
        </td>
        <td className={cn(T.td, "whitespace-nowrap")}>
          <span className="font-black tabular-nums text-neutral-900">{offer.selling_price_minor.toLocaleString("fa-IR")}</span> <span className="text-[11px] text-neutral-500">ریال</span>
        </td>
        <td className={T.td}><Chip tone={st.tone}>{st.label}</Chip></td>
        <td className={T.td}>
          <button type="button" aria-expanded={open} aria-label={"اصلاح قیمت و موجودی " + offer.product_name}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line text-brand-navy hover:border-mm-navy"
            onClick={() => setOpen((v) => !v)}><Pencil className="h-4 w-4" aria-hidden /></button>
        </td>
      </tr>
      {open && (
        <tr className="bg-neutral-50">
          <td colSpan={5} className="px-3 py-3">
            <p className="mb-2 text-[11px] text-neutral-500">تأیید قیمت: {confirmedAt(offer.last_price_confirmed_at)} · تأیید موجودی: {confirmedAt(offer.last_inventory_confirmed_at)}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <form className="flex items-end gap-2" onSubmit={(e) => save(e, "price")}>
                <label className="min-w-0 flex-1 text-xs font-bold">
                  قیمت جدید (ریال)
                  <input className="mt-1 block h-10 w-full rounded-xl border border-line bg-white px-2" type="number" required min={0} step={1}
                    value={price} onChange={(e) => setPrice(e.target.value)} />
                </label>
                <button className="h-10 rounded-xl bg-mm-navy px-3 text-xs font-bold text-white disabled:opacity-50" disabled={busy || price === ""}>ثبت قیمت</button>
              </form>
              <form className="flex items-end gap-2" onSubmit={(e) => save(e, "stock")}>
                <label className="min-w-0 flex-1 text-xs font-bold">
                  موجودی کل واقعی
                  <input className="mt-1 block h-10 w-full rounded-xl border border-line bg-white px-2" type="number" required min={offer.stock_reserved} step={1}
                    value={stock} onChange={(e) => setStock(e.target.value)} />
                </label>
                <button className="h-10 rounded-xl bg-mm-navy px-3 text-xs font-bold text-white disabled:opacity-50" disabled={busy || stock === ""}>ثبت موجودی</button>
              </form>
            </div>
            {message && <p role="status" className="mt-2 text-xs font-bold text-brand-navy">{message}</p>}
          </td>
        </tr>
      )}
    </>
  );
}
type OfferFilter = "all" | "active" | "out" | "other";
function OffersTable({ offers, token, refresh }: { offers: Offer[]; token: string; refresh: () => void }) {
  const [q, setQ] = useState(""), [f, setF] = useState<OfferFilter>("all");
  const isOut = (o: Offer) => o.stock_quantity - o.stock_reserved <= 0;
  const counts = {
    all: offers.length,
    active: offers.filter((o) => o.status === "active" && !isOut(o)).length,
    out: offers.filter(isOut).length,
    other: offers.filter((o) => o.status !== "active").length,
  };
  const needle = q.trim().toLowerCase();
  const rows = offers.filter((o) => (f === "all" || (f === "active" ? o.status === "active" && !isOut(o) : f === "out" ? isOut(o) : o.status !== "active"))
    && (!needle || o.product_name.toLowerCase().includes(needle)));
  const tabs: [OfferFilter, string][] = [["all", "همه کالاها"], ["active", "موجودی فعال"], ["out", "ناموجود"], ["other", "غیرفعال/در بررسی"]];
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <label className="relative block md:w-80">
          <span className="sr-only">جستجو در کالاهای من</span>
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی نام کالا…"
            className="h-10 w-full rounded-xl border border-line bg-neutral-50 pr-9 pl-3 text-sm" />
        </label>
        <div className="flex flex-wrap items-center gap-2 text-xs" role="group" aria-label="فیلتر وضعیت">
          <span className="font-bold text-neutral-600">فیلتر وضعیت:</span>
          {tabs.map(([k, label]) => (
            <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}
              className={cn("rounded-full px-3 py-1 font-bold", f === k ? "bg-mm-navy text-white" : "bg-[#EAF1F9] text-brand-navy")}>
              {label} ({toPersianNum(counts[k])})
            </button>
          ))}
        </div>
      </div>
      <div className={T.wrap}>
        <table className={cn(T.table, "min-w-[720px]")}>
          <thead className={T.thead}>
            <tr>
              <th className={T.th}>شرح محصول</th>
              <th className={cn(T.th, "text-center")}>موجودی انبار</th>
              <th className={T.th}>قیمت فروش</th>
              <th className={T.th}>وضعیت عرضه</th>
              <th className={T.th}>عملیات</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => <OfferRow key={o.id} offer={o} token={token} refresh={refresh} />)}
            {!rows.length && <tr><td colSpan={5} className="p-4 text-center text-sm text-neutral-500">کالایی با این فیلتر نیست.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
export default function SupplierPanel() { const {user}=useAuth(); return <SupplierPanelBody key={user?.id??"guest"}/>; }
function SupplierPanelBody() {
  const { user, token, loading } = useAuth();
  const [offers, setOffers] = useState<Offer[]>([]),
    [orders, setOrders] = useState<Order[]>([]),
    [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState(""),
    [name, setName] = useState(""),
    [info, setInfo] = useState<{ status?: string; is_demo?: boolean; locations: number } | null>(null),
    [page, setPage] = useState(1),
    [reload, setReload] = useState(0),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!token || user?.role !== "supplier") return;
    setError("");
    setOffers([]); setOrders([]); setSummary(null); setName(""); setInfo(null);
    let active = true;
    setBusy(true);
    Promise.all([
      apiRequest<{ supplier: { display_name: string; status?: string; is_demo?: boolean }; locations?: unknown[] }>("/supplier/me", {
        token,
      }),
      apiRequest<{ offers: Offer[] }>(
        "/supplier/offers?limit=25&offset=" + (page - 1) * 25,
        { token },
      ),
      apiRequest<{ fulfillment_orders: Order[] }>(
        "/supplier/orders?limit=25&offset=" + (page - 1) * 25,
        { token },
      ),
      apiRequest<Summary>("/supplier/payables/summary", { token }),
    ])
      .then(([me, o, orders, s]) => {
        if (active) {
          setName(me.supplier.display_name);
          setInfo({ status: me.supplier.status, is_demo: me.supplier.is_demo, locations: me.locations?.length ?? 0 });
          setOffers(o.offers);
          setOrders(orders.fulfillment_orders);
          setSummary(s);
        }
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [token, user?.role, page, reload]);
  if (loading) return <p className="p-8" role="status">در حال بررسی ورود…</p>;
  if (!user)
    return (
      <main className="container-page py-12" dir="rtl">
        <OpsHero icon={Store} eyebrow="پرتال تأمین‌کنندگان" title="پنل تأمین‌کننده" desc="برای مدیریت کالا، قیمت، موجودی و سفارش‌های تأمین وارد شوید."
          actions={<OpsButton primary href="/login?next=/supplier">ورود به حساب تأمین‌کننده</OpsButton>} />
      </main>
    );
  if (user.role !== "supplier")
    return (
      <main className="container-page py-12" dir="rtl">
        <OpsHero icon={Store} title="پنل تأمین‌کننده" desc="این بخش به حساب متصل به تأمین‌کننده نیاز دارد."
          actions={<OpsButton href="/requests/new">ارتباط با پشتیبانی</OpsButton>} />
      </main>
    );
  const awaiting = orders.filter((o) => o.status === "assigned").length;
  const inProgress = orders.filter((o) => ["accepted", "preparing", "ready", "dispatched"].includes(o.status)).length;
  const STATUS_FA: Record<string, string> = { active: "فعال", inactive: "غیرفعال", suspended: "متوقف", pending: "در انتظار بررسی" };
  // Stitch 71 (desktop) / 72 (mobile) supplier portal — same API calls and actions as before, restyled.
  return (
    <main className="container-page py-6 md:py-8" dir="rtl">
      <div className="grid items-start gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="بخش‌های پنل تأمین‌کننده" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:sticky lg:top-28 lg:mx-0 lg:flex-col lg:gap-1 lg:overflow-visible lg:rounded-2xl lg:border lg:border-line lg:bg-white lg:p-3">
          <div className="mb-2 hidden border-b border-line pb-3 lg:block">
            <p className="flex items-center gap-2 text-sm font-black text-brand-navy"><Store className="h-4 w-4" aria-hidden />پرتال تأمین‌کنندگان B2B</p>
            {name && <p className="mt-2 truncate text-xs font-bold text-neutral-800">{name}</p>}
            {info?.status && <p className="mt-1"><Chip tone={info.status === "active" ? "mint" : "honey"}>{STATUS_FA[info.status] ?? "وضعیت نامشخص"}</Chip></p>}
          </div>
          {([
            ["/supplier", "پیشخوان وضعیت و شاخص‌ها", LayoutDashboard],
            ["#supplier-orders", "سفارش‌های تأمین", Truck],
            ["#supplier-offers", "کالاها و قیمت‌گذاری", Package],
            ["/supplier/rfqs", "استعلام‌های قیمت (RFQ)", ClipboardList],
            ["/supplier/offers", "پیشنهادهای فروش", FileText],
            ["/supplier/catalog", "بارگذاری فایل کالا", FileSpreadsheet],
            ["#supplier-settlement", "حواله‌ها و تسویه", Wallet],
            ["/support", "تیکت و پشتیبانی", Headphones],
            ["/account", "حساب من", UserRound],
          ] as const).map(([href, label, Icon], i) => (
            <Link key={href} href={href} aria-current={i === 0 ? "page" : undefined}
              className={cn("flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-3 text-sm font-bold",
                i === 0 ? "bg-mm-navy text-white" : "bg-white text-brand-navy ring-1 ring-line hover:ring-mm-navy lg:ring-0 lg:hover:bg-neutral-50")}>
              <Icon className="h-4 w-4" aria-hidden />{label}
            </Link>
          ))}
        </nav>
        <div className="flex min-w-0 flex-col gap-5">
          <OpsHero icon={Store} eyebrow="پرتال تأمین‌کنندگان" title={`پنل تأمین‌کننده ${name}`}
            desc={info ? <span className="flex flex-wrap items-center gap-2">
              {info.status && <Chip tone={info.status === "active" ? "mint" : "honey"}>وضعیت حساب: {STATUS_FA[info.status] ?? info.status}</Chip>}
              <span className="text-xs text-neutral-500">{toPersianNum(info.locations)} شعبه/انبار ثبت‌شده</span>
            </span> : undefined}
            actions={<>
              <OpsButton primary href="/supplier/catalog"><FileSpreadsheet size={16} aria-hidden />بارگذاری فایل کالا، قیمت و موجودی</OpsButton>
              <OpsButton href="/supplier/shipments">مرسوله‌ها و اسناد حمل</OpsButton>
              <OpsButton href="/account">حساب من</OpsButton>
            </>} />
          {info?.is_demo && <p className="rounded-xl bg-honey-tint p-3 text-sm text-[#6B4E10]">این حساب تأمین‌کنندهٔ آزمایشی است و داده‌های آن واقعی نیست.</p>}
          {error && <Alert>{error}<button type="button" className="mr-4 underline" onClick={()=>setReload(v=>v+1)}>تلاش مجدد</button></Alert>}
          {busy && <p role="status" className="text-sm text-neutral-500">در حال دریافت…</p>}
          <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="شاخص‌های پنل">
            <Kpi feature icon={Wallet} label="در انتظار صورت تسویه" busy={busy && !summary} value={summary ? summary.unbatched_minor.toLocaleString("fa-IR") : null} unit="ریال" note={summary ? "بدهی تحویل‌شده، هنوز در دستهٔ تسویه نیست" : "اطلاعات تسویه دریافت نشد."} />
            <Kpi icon={Hourglass} tone="honey" label="در صورت تسویه" busy={busy && !summary} value={summary ? summary.in_batch_minor.toLocaleString("fa-IR") : null} unit="ریال" note="منتظر ثبت پرداخت مالی" />
            <Kpi icon={Truck} tone="honey" label="سفارش منتظر پذیرش شما" busy={busy} value={toPersianNum(awaiting)} note={`در این صفحه · ${toPersianNum(inProgress)} سفارش در جریان`} />
            <Kpi icon={Boxes} label="پیشنهادهای این صفحه" busy={busy} value={toPersianNum(offers.length)} note="کالاهای ثبت‌شدهٔ شما" />
          </section>
          <div className="grid items-start gap-5 xl:grid-cols-2">
            <OpsSection id="supplier-rfqs" icon={ClipboardList} title="استعلام‌های قیمت سازمانی (RFQ)"
              action={<OpsButton href="/supplier/rfqs">مشاهدهٔ همه</OpsButton>}>
              <SupplierRFQs token={token!} />
            </OpsSection>
            <OpsSection id="supplier-orders" icon={Truck} title="نوبت انبار و بارگیری سفارش‌ها" desc="فقط انتقال‌های مجاز هر وضعیت نمایش داده می‌شود.">
              {!busy && !orders.length && !error && <EmptyState>سفارشی در این صفحه ثبت نشده است.</EmptyState>}
              <div className="space-y-3">
                {orders.map((o) => (
                  <SupplierOrderCard
                    key={o.id}
                    order={o}
                    token={token!}
                    onChanged={(next) =>
                      setOrders((list) => list.map((x) => (x.id === next.id ? next : x)))
                    }
                  />
                ))}
              </div>
            </OpsSection>
          </div>
          <OpsSection id="supplier-offers" icon={Package} title="کالاهای فعال من و قیمت‌گذاری" desc="قیمت به ریال؛ تأیید فروش مستقل از ثبت اصلاح است."
            action={<OpsButton href="/supplier/catalog"><FileSpreadsheet size={15} aria-hidden />بارگذاری دسته‌جمعی</OpsButton>}>
            {!busy && !offers.length && !error && <EmptyState>پیشنهادی در این صفحه ثبت نشده است.</EmptyState>}
            {offers.length > 0 && <OffersTable offers={offers} token={token!} refresh={() => setReload((v) => v + 1)} />}
          </OpsSection>
          <div className="grid items-stretch gap-5 xl:grid-cols-3">
          <OpsSection className="xl:col-span-2" id="supplier-settlement" icon={Wallet} title="گردش مالی و تسویهٔ دوره‌ای" desc="ارقام از دفتر تسویهٔ سامانه؛ واریز بانکی بیرون از سامانه انجام و با شمارهٔ پیگیری ثبت می‌شود.">
            {summary ? <dl className="grid gap-3 sm:grid-cols-3">
              {([["در انتظار صورت تسویه", summary.unbatched_minor, Hourglass], ["در صورت تسویه", summary.in_batch_minor, FileText], ["تسویه‌شدهٔ ثبت‌شده", summary.settled_minor, CheckCircle2]] as const).map(([label, v, Icon]) => (
                <div key={label} className="rounded-xl bg-neutral-50 p-3">
                  <dt className="flex items-center gap-1.5 text-xs text-neutral-500"><Icon className="h-4 w-4" aria-hidden />{label}</dt>
                  <dd className="mt-1 text-lg font-black tabular-nums text-neutral-900">{v.toLocaleString("fa-IR")} <span className="text-xs font-normal text-neutral-500">ریال</span></dd>
                </div>))}
            </dl> : !busy && <EmptyState>اطلاعات دفتر تسویه دریافت نشد.</EmptyState>}
            <div className="mt-3"><Soon title="درخواست واریز فوری (تسویهٔ خارج از نوبت)" text="سامانه اتصال بانکی ندارد و درخواست واریز فوری هنوز API ندارد؛ تسویه‌ها طبق دسته‌های تسویهٔ مالی انجام می‌شود." /></div>
          </OpsSection>
            <aside className="flex flex-col justify-between gap-4 rounded-2xl bg-gradient-to-bl from-mm-navy to-mm-deep p-5 text-white" aria-labelledby="supplier-support-title">
              <div>
                <p className="flex items-center gap-2 text-xs text-white/70"><Headphones className="h-4 w-4" aria-hidden />امور غرفه‌داران و زنجیرهٔ تأمین</p>
                <h2 id="supplier-support-title" className="mt-2 text-lg font-black">پشتیبانی قراردادها و سفارش‌های تأمین</h2>
                <p className="mt-2 text-xs leading-6 text-white/75">برای مغایرت بارنامه، تأخیر تحویل یا اصلاح فاکتور، تیکت ثبت کنید؛ پاسخ کارشناس در همین حساب می‌آید.</p>
              </div>
              <Link href="/support" className="inline-flex min-h-10 items-center justify-center rounded-xl bg-white px-4 text-sm font-bold text-mm-navy">ثبت تیکت پشتیبانی</Link>
            </aside>
          </div>
          <nav className="flex items-center justify-between rounded-2xl border border-line bg-white p-3" aria-label="صفحه‌بندی">
            <button className="min-h-10 rounded-xl border border-line px-4 text-sm font-bold disabled:opacity-40"
              disabled={page <= 1 || busy}
              onClick={() => setPage((v) => v - 1)}
            >
              صفحه قبل
            </button>
            <span className="text-sm font-bold tabular-nums">{toPersianNum(page)}</span>
            <button className="min-h-10 rounded-xl border border-line px-4 text-sm font-bold disabled:opacity-40"
              disabled={busy || (offers.length < 25 && orders.length < 25)}
              onClick={() => setPage((v) => v + 1)}
            >
              صفحه بعد
            </button>
          </nav>
        </div>
      </div>
    </main>
  );
}

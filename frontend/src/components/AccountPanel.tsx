"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth-context";
import { apiRequest } from "@/lib/api";

type Tier = {
  id: number;
  name_fa: string;
  min_lifetime_coins: number;
  benefit_note_fa?: string | null;
  coins_to_next_tier?: number;
};
type CoinEntry = {
  id: number;
  amount_coins: number;
  entry_type: string;
  created_at: string;
  note?: string;
};
type Loyalty = {
  balance_coins: number;
  tier: Tier | null;
  recent_entries: CoinEntry[];
};
export default function AccountPanel(props: {section?: string}) {
 const {token}=useAuth();
 return <AccountPanelBody key={token ?? "guest"} {...props}/>;
}
function AccountPanelBody({
  section = "account",
}: {
  section?: string;
}) {
  const { user, token, loading, logout } = useAuth();
  const [loyalty, setLoyalty] = useState<Loyalty | null>(null),
    [tiers, setTiers] = useState<Tier[]>([]);
  const [entries, setEntries] = useState<CoinEntry[]>([]),
    [page, setPage] = useState(1),
    [total, setTotal] = useState(0),
    [error, setError] = useState("");
  useEffect(() => {
    if (!token) return;
    setError("");
    if (section === "60coin" || section === "60club") {
      apiRequest<Loyalty>("/me/loyalty", { token })
        .then(setLoyalty)
        .catch((e) => setError(e.message));
      apiRequest<{ items: Tier[] }>("/loyalty/tiers", { token })
        .then((r) => setTiers(r.items))
        .catch((e) => setError(e.message));
    }
  }, [token, section, user?.role]);
  useEffect(() => {
    if (!token || section !== "60coin") return;
    apiRequest<{ items: CoinEntry[]; total: number }>(
      "/me/loyalty/transactions?page=" + page,
      { token },
    )
      .then((r) => {
        setEntries(r.items);
        setTotal(r.total);
      })
      .catch((e) => setError(e.message));
  }, [token, section, page]);
  const titles: Record<string, string> = {
    account: "حساب من",
    "60coin": "60Coin",
    "60club": "60Club",
  };
  if (loading) return <p className="p-8">در حال بررسی ورود…</p>;
  if (!user)
    return (
      <main className="container-page py-12">
        <h1 className="text-2xl">{titles[section]}</h1>
        <Link className="btn-primary mt-5 inline-block" href={"/login?next="+encodeURIComponent("/"+section)}>
          ورود به حساب
        </Link>
      </main>
    );
  return (
    <main className="container-page max-w-5xl py-8" dir="rtl">
      <h1 className="text-2xl font-bold">{titles[section]}</h1>
      {error && (
        <p role="alert" className="border rounded-xl p-4">
          {error}
        </p>
      )}
      {section === "account" && <div className="space-y-6">
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#edf2eb] p-6"><div><p className="text-xs font-bold text-[#6B767D]">حساب کاربری شما</p><h2 className="mt-2 text-xl font-black text-brand-navy">{user.full_name}</h2><p className="mt-2 text-sm text-neutral-600" dir="ltr">{user.email}</p></div><button type="button" className="min-h-11 rounded-xl border border-neutral-300 bg-white px-4 text-sm font-bold" onClick={logout}>خروج از حساب</button></section>
        <div className="grid gap-4 sm:grid-cols-2">{[{href:"/orders",title:"سفارش‌های شخصی",description:"شماره سفارش، وضعیت پرداخت و پیگیری سفارش‌های مجاز حساب شما."},{href:"/requests",title:"درخواست‌های تأمین",description:"استعلام‌ها و درخواست‌های شخصی ثبت‌شده برای این حساب."},{href:"/me/proformas",title:"پیش‌فاکتورهای شخصی",description:"مشاهده و پیگیری اسناد خرید شخصی."},{href:"/notifications",title:"اعلان‌ها",description:"پیام‌ها و تغییرات مربوط به حساب شما."}].map(i=><Link key={i.href} href={i.href} className="rounded-2xl border border-neutral-200 bg-white p-5 hover:border-brand-blue"><h3 className="text-base font-bold text-brand-navy">{i.title}</h3><p className="mt-2 text-sm leading-7 text-neutral-600">{i.description}</p><span className="mt-3 block text-xs font-bold text-brand-blue">مشاهده و پیگیری ←</span></Link>)}</div>
      </div>}
      {(section === "60coin" || section === "60club") && loyalty && (
        <section className="space-y-5">
          <p>
            مانده کوین:{" "}
            <strong>{loyalty.balance_coins.toLocaleString("fa-IR")}</strong>
          </p>
          <p>
            سطح ثبت‌شده: {loyalty.tier?.name_fa ?? "سطحی تخصیص داده نشده است"}
          </p>
          {section === "60club" ? (
            <div>
              {tiers.length === 0 ? (
                <p>سطح فعالی تعریف نشده است.</p>
              ) : (
                tiers.map((t) => (
                  <article key={t.id} className="border rounded-xl p-4 my-3">
                    <h2 className="font-bold">{t.name_fa}</h2>
                    <p>
                      حداقل امتیاز کسب‌شده:{" "}
                      {t.min_lifetime_coins.toLocaleString("fa-IR")}
                    </p>
                    {t.benefit_note_fa && <p>{t.benefit_note_fa}</p>}
                  </article>
                ))
              )}
            </div>
          ) : (
            <>
              {!entries.length && <p>گردش کوین ثبت نشده است.</p>}
              <ul>
                {entries.map((e) => (
                  <li key={e.id} className="border-b py-3">
                    {e.amount_coins.toLocaleString("fa-IR")} کوین ·{" "}
                    {new Date(e.created_at).toLocaleDateString("fa-IR")}{" "}
                    {e.note && <p>{e.note}</p>}
                  </li>
                ))}
              </ul>
              <nav className="flex justify-between">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  قبلی
                </button>
                <span>{page}</span>
                <button
                  disabled={page * 25 >= total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  بعدی
                </button>
              </nav>
            </>
          )}
        </section>
      )}
    </main>
  );
}

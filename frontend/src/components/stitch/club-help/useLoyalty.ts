"use client";
// Same data flow as the old AccountPanel (60club/60coin sections): /me/loyalty, /loyalty/tiers and
// /me/loyalty/transactions — all require auth. Nothing here is computed beyond what the API returns.
import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";

export type Tier = {
  id: number;
  name_fa: string;
  min_lifetime_coins: number;
  benefit_note_fa?: string | null;
  coins_to_next_tier?: number;
  lifetime_coins?: number;
  next_tier?: { id: number; name_fa: string; min_lifetime_coins: number } | null;
};
export type CoinEntry = {
  id: number;
  amount_coins: number;
  entry_type: string;
  created_at: string;
  note?: string | null;
  reference?: string;
  source?: string | null;
  order_id?: number | null;
  expires_at?: string | null;
};
export type Loyalty = { balance_coins: number; tier: Tier | null; recent_entries: CoinEntry[] };

export const PAGE_SIZE = 25; // backend default page_size for /me/loyalty/transactions

export function useLoyalty(token: string | null, withHistory: boolean) {
  const [loyalty, setLoyalty] = useState<Loyalty | null>(null);
  const [tiers, setTiers] = useState<Tier[] | null>(null);
  const [entries, setEntries] = useState<CoinEntry[] | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!token) return;
    setError("");
    apiRequest<Loyalty>("/me/loyalty", { token }).then(setLoyalty).catch((e) => setError(e.message));
    apiRequest<{ items: Tier[] }>("/loyalty/tiers", { token })
      .then((r) => setTiers(r.items))
      .catch((e) => { setTiers([]); setError(e.message); });
  }, [token, round]);

  useEffect(() => {
    if (!token || !withHistory) return;
    apiRequest<{ items: CoinEntry[]; total: number }>("/me/loyalty/transactions?page=" + page, { token })
      .then((r) => { setEntries(r.items); setTotal(r.total); })
      .catch((e) => { setEntries([]); setError(e.message); });
  }, [token, withHistory, page]);

  return { loyalty, tiers, entries, page, setPage, total, error, reload: () => setRound((n) => n + 1) };
}

export const fa = (n: number) => n.toLocaleString("fa-IR");

export const ENTRY_LABEL: Record<string, { label: string; tone: string }> = {
  earn: { label: "دریافت سکه", tone: "bg-[#E6F4EC] text-[#2F6B4F]" },
  redeem: { label: "استفاده از سکه", tone: "bg-[#FDECEF] text-[#B42318]" },
  expire: { label: "انقضا", tone: "bg-[#EEF2F6] text-mm-muted" },
  adjustment: { label: "تعدیل", tone: "bg-honey-tint text-[#8A6516]" },
};
export const SOURCE_LABEL: Record<string, string> = {
  purchase: "پاداش خرید",
  campaign: "کمپین",
  activity: "فعالیت",
  referral: "معرفی",
  redemption: "استفاده در سفارش",
  expiry: "انقضای سکه",
  manual_adjustment: "تعدیل دستی",
};

/** The ledger stores amounts already signed (redeem/expire are negative); shown as-is. */
export function signedText(n: number) {
  return (n > 0 ? "+" : n < 0 ? "−" : "") + fa(Math.abs(n));
}

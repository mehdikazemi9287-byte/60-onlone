"use client";
// One search box for the panel; the server answers only for the parts this role may read (GET /admin/search).
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, Search } from "lucide-react";
import { apiRequest } from "@/lib/api";

type Group = { key: string; label: string; items: { id: number; title: string; note: string | null; href: string }[] };

export function AdminSearch({ token }: { token: string }) {
  const [q, setQ] = useState(""), [found, setFound] = useState<{ q: string; groups: Group[] } | null>(null), [error, setError] = useState("");
  const text = q.trim().replace(/\s+/g, " ");
  useEffect(() => {
    setError("");
    if (text.length < 2) { setFound(null); return; }
    const c = new AbortController();
    const wait = setTimeout(() => {
      apiRequest<{ q: string; groups: Group[] }>("/admin/search?q=" + encodeURIComponent(text), { token, signal: c.signal, cache: "no-store" })
        .then(setFound).catch((e: Error) => { if (!c.signal.aborted) { setFound(null); setError(e.message); } });
    }, 300);
    return () => { clearTimeout(wait); c.abort(); };
  }, [text, token]);
  return <section className="rounded-2xl border border-line bg-white p-3 shadow-[0_1px_6px_rgba(17,24,39,0.05)]" aria-label="جست‌وجو در پنل">
    <label className="flex items-center gap-3 px-2"><Search size={18} aria-hidden="true" className="shrink-0 text-neutral-500" />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label="جست‌وجو در پنل" placeholder="نام کالا، شمارهٔ سفارش، نام مشتری…"
        className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none" /></label>
    <div aria-live="polite">
      {error ? <p className="border-t border-line p-3 text-xs text-danger-700">{error}</p>
        : text.length >= 2 && found?.q !== text ? <p className="border-t border-line p-3 text-xs text-neutral-500">در حال جست‌وجو…</p>
        : found && !found.groups.length ? <p className="border-t border-line p-3 text-xs text-neutral-500">چیزی پیدا نشد.</p>
        : found && <div className="grid gap-4 border-t border-line p-3 md:grid-cols-2">{found.groups.map((g) => <div key={g.key} className="min-w-0">
          <h3 className="mb-1 text-xs font-black text-neutral-600">{g.label}</h3>
          <ul className="divide-y divide-line">{g.items.map((x) => <li key={x.id}><Link href={x.href} className="flex items-center justify-between gap-3 py-2 text-sm font-bold text-neutral-900">
            <span className="min-w-0"><span className="block truncate">{x.title}</span>{x.note && <small className="block truncate font-normal text-neutral-500">{x.note}</small>}</span>
            <ChevronLeft size={15} aria-hidden="true" className="shrink-0" /></Link></li>)}</ul></div>)}</div>}
    </div>
  </section>;
}

"use client";
// Instant answer to a click: a thin bar until the next page is on screen, and a plain sentence when the connection is slow.
import { Suspense, useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

function Bar() {
  const path = usePathname();
  const query = useSearchParams()?.toString();
  const [phase, setPhase] = useState<"off" | "on" | "slow">("off");

  useEffect(() => setPhase("off"), [path, query]);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.defaultPrevented && !(e.target as Element)?.closest?.("a")) return;
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element)?.closest?.("a");
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return;
      const to = new URL(a.href, location.href);
      if (to.origin !== location.origin || (to.pathname === location.pathname && to.search === location.search)) return;
      setPhase("on");
    };
    const submit = (e: SubmitEvent) => { if ((e.target as HTMLFormElement)?.method === "get" && !e.defaultPrevented) setPhase("on"); };
    const shown = () => setPhase("off"); // back/forward cache
    document.addEventListener("click", click, true);
    document.addEventListener("submit", submit);
    window.addEventListener("pageshow", shown);
    return () => { document.removeEventListener("click", click, true); document.removeEventListener("submit", submit); window.removeEventListener("pageshow", shown); };
  }, []);
  useEffect(() => {
    if (phase === "off") return;
    const t = setTimeout(() => setPhase(phase === "on" ? "slow" : "off"), phase === "on" ? 4000 : 20000);
    return () => clearTimeout(t);
  }, [phase]);

  if (phase === "off") return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-0 z-[100]">
      <div className="nav-progress h-[3px] bg-[#FF6D41]" />
      <span className="sr-only">در حال باز شدن صفحه</span>
      {phase === "slow" && <p className="mx-auto mt-3 w-fit rounded-full bg-[#0A2735] px-4 py-2 text-xs font-bold text-white shadow-lg">اتصال اینترنت کند است؛ صفحه در حال باز شدن است…</p>}
    </div>
  );
}

export function NavProgress() {
  return <Suspense fallback={null}><Bar /></Suspense>;
}

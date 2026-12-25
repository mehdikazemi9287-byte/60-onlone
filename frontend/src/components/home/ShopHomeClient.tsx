"use client";
// The two moving parts of the shop homepage: the main slider and the sideways product track.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn, toPersianNum } from "@/lib/utils";

export type ShopSlide = {
  key: string; title: string; body: string; label: string; link: string;
  /** background and text colour classes */
  tone: string;
  /** product photos, or one wide picture */
  photos: { src: string; alt: string }[]; wide?: string;
};

const ARROW = "absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 place-content-center rounded-full border border-[#E1E5EA] bg-white text-st-navy shadow-md hover:bg-st-bg md:grid";

export function ShopSlider({ slides }: { slides: ShopSlide[] }) {
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const n = slides.length;
  useEffect(() => {
    if (n < 2 || hold || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 6000);
    return () => clearInterval(t);
  }, [n, hold]);
  if (!n) return null;
  return (
    <section aria-label="پیشنهادهای اصلی" aria-roledescription="اسلایدر" className="relative overflow-hidden" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <div className="grid">
        {slides.map((s, k) => (
          <div key={s.key} aria-hidden={k !== i} inert={k !== i} className={cn("col-start-1 row-start-1 transition-opacity duration-500", s.tone, k === i ? "opacity-100" : "pointer-events-none opacity-0")}>
            <div className="mx-auto flex h-full w-full max-w-[1280px] flex-col items-center gap-5 px-4 pb-10 pt-6 sm:px-6 md:h-[300px] md:flex-row md:justify-between md:py-6 lg:px-8">
              <div className="flex w-full flex-col items-start gap-2 md:w-[42%] md:gap-3 md:pr-8">
                <p className="text-balance text-[26px] font-black leading-[1.45] md:text-[38px]">{s.title}</p>
                {s.body && <p className="text-[14px] leading-7 md:text-[16px]">{s.body}</p>}
                <Link href={s.link} className="mt-1 inline-flex min-h-11 items-center gap-1 rounded-full bg-st-navy px-6 text-[14px] font-bold text-white hover:opacity-90">{s.label}<ChevronLeft className="h-4 w-4" /></Link>
              </div>
              {s.wide
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={s.wide} alt="" loading={k ? "lazy" : "eager"} className="h-36 w-full rounded-3xl object-cover md:h-[231px] md:w-[438px] md:ml-8" />
                : <div className="flex w-full justify-center gap-3 md:w-auto md:gap-4 md:pl-8">
                  {s.photos.map((p, j) => (
                    <span key={p.src} className={cn("grid h-[104px] w-[104px] place-content-center overflow-hidden rounded-3xl bg-white p-2 shadow-lg md:h-[200px] md:w-[200px] md:p-4", j === 1 && "md:-translate-y-3")}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.src} alt={p.alt} loading={k ? "lazy" : "eager"} className="h-[88px] w-[88px] object-contain md:h-[168px] md:w-[168px]" />
                    </span>))}
                </div>}
            </div>
          </div>))}
      </div>
      {n > 1 && <>
        <button type="button" aria-label="اسلاید قبلی" onClick={() => setI((i + n - 1) % n)} className={cn(ARROW, "right-4")}><ChevronRight className="h-5 w-5" /></button>
        <button type="button" aria-label="اسلاید بعدی" onClick={() => setI((i + 1) % n)} className={cn(ARROW, "left-4")}><ChevronLeft className="h-5 w-5" /></button>
        <div className="absolute inset-x-0 bottom-1 flex justify-center">
          {slides.map((s, k) => (
            <button key={s.key} type="button" onClick={() => setI(k)} aria-label={`اسلاید ${toPersianNum(k + 1)}`} aria-current={k === i} className="grid h-8 min-w-6 place-content-center px-1">
              <span className={cn("block h-2 rounded-full bg-st-navy transition-all", k === i ? "w-6" : "w-2 opacity-35")} />
            </button>))}
        </div>
      </>}
    </section>);
}

/** Sideways track with arrows. Works by touch and without JavaScript too. */
export function ShopTrack({ children, label }: { children: ReactNode; label: string }) {
  const ref = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState({ start: true, end: false });
  const check = () => { const e = ref.current; if (e) { const x = Math.abs(e.scrollLeft); setAt({ start: x < 8, end: x + e.clientWidth > e.scrollWidth - 8 }); } };
  useEffect(() => { check(); window.addEventListener("resize", check); return () => window.removeEventListener("resize", check); }, []);
  const move = (d: 1 | -1) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: "smooth" });
  return (
    <div className="relative min-w-0 flex-1">
      <ul ref={ref} onScroll={check} aria-label={label} className="flex snap-x items-stretch gap-2 overflow-x-auto [scrollbar-width:none] md:gap-3 [&::-webkit-scrollbar]:hidden">{children}</ul>
      {!at.start && <button type="button" onClick={() => move(1)} aria-label={`${label}: قبلی`} className={cn(ARROW, "right-1")}><ChevronRight className="h-5 w-5" /></button>}
      {!at.end && <button type="button" onClick={() => move(-1)} aria-label={`${label}: بعدی`} className={cn(ARROW, "left-1")}><ChevronLeft className="h-5 w-5" /></button>}
    </div>);
}

"use client";
// The two moving parts of the shop homepage: the main slider and the sideways product track.
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { clsx } from "clsx";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn, toPersianNum } from "@/lib/utils";

export type ShopSlide = {
  key: string; badge: string; title: string; body: string; label: string; link: string;
  /** one wide picture, or product photos */
  image?: string; photos: { src: string; alt: string }[];
  /** transparent product art on a full-colour background */
  art?: string; tone?: string;
};

const ARROW = "absolute top-1/2 z-10 hidden h-8 w-8 -translate-y-1/2 place-content-center rounded-full border border-st-border bg-white text-st-navy hover:border-st-navy md:grid";

/** Main slider: geometry, colours and type sizes of the approved Stitch home (one cream canvas: the picture fades into the text side, owner 2026-12-29). */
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
    <section aria-label="پیشنهادهای اصلی" aria-roledescription="اسلایدر" className="relative overflow-hidden rounded-st-lg bg-[#F6F4EF] text-st-navy lg:rounded-none" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <div className="grid">
        {slides.map((s, k) => (
          <div key={s.key} aria-hidden={k !== i} inert={k !== i} className={cn("col-start-1 row-start-1 flex flex-col transition-opacity duration-500 md:relative md:block md:min-h-[340px] lg:min-h-[400px]", s.art && `bg-gradient-to-l ${s.tone} text-white`, k === i ? "opacity-100" : "pointer-events-none opacity-0")}>
            <div className="relative h-44 w-full md:absolute md:inset-y-0 md:left-[max(0px,calc((100%_-_1336px)_/_2))] md:h-auto md:w-[min(56%,748px)]">
              {s.art
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={s.art} alt="" loading={k ? "lazy" : "eager"} className="absolute inset-0 h-full w-full object-contain object-bottom" />
                : s.image
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={s.image} alt="" loading={k ? "lazy" : "eager"} className="absolute inset-0 h-full w-full object-cover object-bottom [mask-image:linear-gradient(to_bottom,#000_75%,transparent)] md:[mask-image:linear-gradient(to_right,transparent,#000_14%,#000_68%,transparent_94%)]" />
                : <div className="flex h-full items-center justify-center gap-3 md:gap-4">
                  {s.photos.map((p) => (
                    <span key={p.src} className="grid h-[104px] w-[104px] place-content-center overflow-hidden rounded-st-md bg-white p-2 md:h-[128px] md:w-[128px] xl:h-[176px] xl:w-[176px]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.src} alt={p.alt} loading={k ? "lazy" : "eager"} className="h-[88px] w-[88px] object-contain md:h-28 md:w-28 xl:h-40 xl:w-40" />
                    </span>))}
                </div>}
            </div>
            <div className="flex flex-1 flex-col justify-center gap-2 p-4 pb-12 md:absolute md:inset-y-0 md:right-[max(0px,calc((100%_-_1336px)_/_2))] md:w-[min(42%,560px)] md:gap-4 md:p-8">
              <div><span className="rounded-full bg-st-yellow px-3 py-1 text-st-label-sm text-st-navy md:px-4">{s.badge}</span></div>
              <p className={clsx("text-balance text-st-display-m md:text-st-display", s.art ? "text-white lg:text-[44px] lg:leading-[1.5]" : "text-st-navy")}>{s.title}</p>
              {s.body && <p className={clsx("max-w-md text-st-body md:text-st-label-lg", s.art ? "text-white/90" : "text-st-navy/80")}>{s.body}</p>}
              <div><Link href={s.link} className={clsx("inline-flex min-h-11 items-center justify-center rounded-st px-6 py-2 text-st-label-lg text-st-navy hover:opacity-90 md:px-8", s.art ? "bg-white" : "bg-st-orange")}>{s.label}</Link></div>
            </div>
          </div>))}
      </div>
      {n > 1 && <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 rounded-full bg-st-navy px-1 md:bottom-4">
        {slides.map((s, k) => (
          <button key={s.key} type="button" onClick={() => setI(k)} aria-label={`اسلاید ${toPersianNum(k + 1)}`} aria-current={k === i} className="grid h-6 min-w-6 place-content-center">
            <span className={cn("block h-2 rounded-full transition-all", k === i ? "w-6 bg-st-orange" : "w-2 bg-st-border opacity-70")} />
          </button>))}
      </div>}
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
      <ul ref={ref} onScroll={check} aria-label={label} className="flex snap-x items-stretch gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{children}</ul>
      {!at.start && <button type="button" onClick={() => move(1)} aria-label={`${label}: قبلی`} className={cn(ARROW, "-right-3")}><ChevronRight className="h-5 w-5" /></button>}
      {!at.end && <button type="button" onClick={() => move(-1)} aria-label={`${label}: بعدی`} className={cn(ARROW, "-left-3")}><ChevronLeft className="h-5 w-5" /></button>}
    </div>);
}

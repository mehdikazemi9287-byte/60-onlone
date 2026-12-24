"use client";

// Brand tile for the homepage «برندهای شصت‌آنلاین» section (owner request 2026-12-02: brands must show a logo
// and look better than a single letter in a circle).
// Visual priority: official logo (lib/brand-logos) → admin-approved official logo (API logo_url) → real product photo (API image_url) → monogram.
import { useState } from "react";
import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { brandLogo } from "@/lib/brand-logos";
import { cn, toPersianNum } from "@/lib/utils";

// Soft, muted tones (site palette + the muted honey accent) so brands without a logo/photo are not a wall of identical circles.
const TONES = ["from-honey-tint to-white text-mm-navy", "from-[#E8F0FB] to-white text-mm-blue", "from-[#E9F6EF] to-white text-[#1F7A4D]",
  "from-[#F7ECEC] to-white text-[#9B3B3B]", "from-[#EFEAF7] to-white text-[#5B4A8B]", "from-[#EAF4F6] to-white text-[#2D6E7A]"];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function BrandTile({ name, count, imageUrl, logoUrl }: { name: string; count: number; imageUrl: string | null; logoUrl?: string | null }) {
  const logo = brandLogo(name) ?? (logoUrl ? { src: logoUrl, source: "admin media library" } : null);
  const [broken, setBroken] = useState(false);
  const src = broken ? null : (logo?.src ?? imageUrl);
  return (
    <Link href={`/search?brand=${encodeURIComponent(name)}`} title={`کالاهای ${name}`}
      className="group relative flex w-[112px] shrink-0 flex-col items-center gap-2 overflow-hidden rounded-2xl bg-white px-2 pb-3 pt-4 text-center ring-1 ring-[#E9EDF2] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_24px_rgba(15,35,65,0.10)] hover:ring-honey/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-mm-blue md:w-auto">
      <span aria-hidden className="absolute inset-x-0 top-0 h-10 bg-gradient-to-b from-honey-tint/80 to-transparent" />
      <span className={cn("relative flex h-[68px] w-[68px] items-center justify-center overflow-hidden rounded-full bg-white shadow-[0_2px_8px_rgba(15,35,65,0.08)] ring-2 transition group-hover:ring-honey",
        logo ? "ring-mm-blue/15" : "ring-[#EEF0F3]")}>
        {src
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={src} alt={logo ? `لوگوی ${name}` : `نمونه کالای ${name}`} loading="lazy" decoding="async" onError={() => setBroken(true)}
              className={cn("h-full w-full object-contain", logo ? "p-1" : "p-1.5 transition duration-300 group-hover:scale-105")} />
          : <span className={cn("flex h-full w-full items-center justify-center bg-gradient-to-br text-xl font-black", TONES[hash(name) % TONES.length])}>{name.slice(0, 1)}</span>}
      </span>
      <b className="relative flex max-w-full items-center gap-1 text-[13px] font-extrabold text-mm-text">
        <span className="line-clamp-1">{name}</span>
        {logo && <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-mm-blue" aria-label="لوگوی رسمی" />}
      </b>
      <span className="relative rounded-full bg-[#F3F6FA] px-2 py-0.5 text-[11px] font-semibold text-mm-muted transition group-hover:bg-honey-tint group-hover:text-mm-navy">
        {toPersianNum(count)} کالا
      </span>
    </Link>
  );
}

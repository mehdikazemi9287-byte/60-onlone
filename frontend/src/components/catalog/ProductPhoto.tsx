"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { IconTile } from "./TestTag";

/** Product photo; when there is none, or it does not load, a coloured tile with the category icon (never another product's photo). */
export function ProductPhoto({ src, alt, slug = "", category = "", color, className }: { src?: string | null; alt: string; slug?: string; category?: string; color?: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const ref = useRef<HTMLImageElement>(null);
  // The server-rendered image may have failed before React attached onError.
  useEffect(() => { const el = ref.current; if (src && el?.complete && el.naturalWidth === 0) setFailed(src); }, [src]);
  if (!src || failed === src) return <IconTile slug={slug} name={category} color={color} />;
  return <Image ref={ref} unoptimized width={300} height={300} src={src} alt={alt} className={className} onError={() => setFailed(src)} />;
}

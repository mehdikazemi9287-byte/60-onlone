"use client";

// Product gallery (Stitch 08 desktop / 12 mobile). Only the product's real images are shown; broken or
// sub-200px source images are dropped so the gallery falls back to the explicit no-image state.
import { useEffect, useRef, useState } from "react";
import { Camera, ImageOff } from "lucide-react";
import { isTinyImage } from "@/components/product/ProductCard";
import { cn, toPersianNum } from "@/lib/utils";

export function ProductGallery({ images: source, title, className }: { images: string[]; title: string; className?: string }) {
  const [img, setImg] = useState(0);
  const [badImages, setBadImages] = useState<string[]>([]);
  const images = source.filter((u) => !badImages.some((b) => b.endsWith(u)));
  const dropImage = (src: string) => { setBadImages((b) => (b.includes(src) ? b : [...b, src])); setImg(0); };
  // Server-rendered images can finish loading before hydration (no onLoad), so re-check them after mount.
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.querySelectorAll("img").forEach((el) => {
      if (el.complete && (el.naturalWidth === 0 || isTinyImage(el))) dropImage(el.src);
    });
  });
  const check = (e: React.SyntheticEvent<HTMLImageElement>) => { if (isTinyImage(e.currentTarget)) dropImage(e.currentTarget.src); };
  const current = images[img];

  return (
    <section ref={ref} aria-label="تصاویر" className={cn("min-w-0", className)}>
      <div className="relative -mx-4 flex aspect-square items-center justify-center overflow-hidden bg-[#F6F4EF] sm:mx-0 sm:rounded-[14px] sm:border sm:border-[#E4E2DD]">
        {current ? <img src={current} alt={title} className="h-full w-full object-contain p-6"
            onError={(e) => dropImage(e.currentTarget.src)} onLoad={check} />
          : <span className="flex flex-col items-center gap-2 text-sm text-neutral-400"><ImageOff className="h-12 w-12" />تصویر معتبر ثبت نشده است</span>}
        {images.length > 1 && (
          <span className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-ink/80 px-3 py-1 text-xs font-bold text-white tabular-nums lg:hidden">
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />{toPersianNum(img + 1)} از {toPersianNum(images.length)}
          </span>
        )}
      </div>
      {images.length > 1 && (
        <>
          <div className="mt-3 flex justify-center gap-2 lg:hidden" role="tablist" aria-label="انتخاب تصویر">
            {images.map((u, i) => (
              <button key={u} type="button" role="tab" aria-selected={i === img} aria-label={`تصویر ${toPersianNum(i + 1)}`} onClick={() => setImg(i)}
                className="flex h-6 w-6 items-center justify-center">
                <span className={cn("block h-2 rounded-full transition-all", i === img ? "w-5 bg-ink" : "w-2 bg-neutral-300")} />
              </button>
            ))}
          </div>
          <div className="mt-4 hidden grid-cols-4 gap-2 lg:grid">
            {images.slice(0, 8).map((u, i) => (
              <button key={u} type="button" onClick={() => setImg(i)} aria-label={`تصویر ${toPersianNum(i + 1)}`}
                className={cn("aspect-square overflow-hidden rounded-[10px] bg-[#F6F4EF] p-1 transition-colors duration-150", i === img ? "border-2 border-[#0A2735]" : "border border-[#E4E2DD] hover:border-[#004E72]")}>
                <img src={u} alt="" className="h-full w-full object-contain" onError={(e) => dropImage(e.currentTarget.src)} onLoad={check} />
              </button>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

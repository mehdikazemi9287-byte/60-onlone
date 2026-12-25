/** Brand mark on brand pages: real logo file, or the first letter of the name. */
export function BrandMark({ name, logo, className = "h-20 w-20" }: { name: string; logo: string | null; className?: string }) {
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-white ring-1 ring-[#E9EDF2] ${className}`}>
      {logo
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={logo} alt={`لوگوی ${name}`} loading="lazy" decoding="async" className="h-full w-full object-contain p-2" />
        : <span aria-hidden className="text-3xl font-black text-mm-navy">{name.slice(0, 1)}</span>}
    </span>
  );
}

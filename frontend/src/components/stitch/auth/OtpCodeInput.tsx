"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";

const PERSIAN_ARABIC_TO_LATIN = new Map<string, string>(
  [..."۰۱۲۳۴۵۶۷۸۹"].map((d, i) => [d, String(i)] as [string, string]).concat(
    [..."٠١٢٣٤٥٦٧٨٩"].map((d, i) => [d, String(i)] as [string, string]),
  ),
);

/** Persian/Arabic-Indic digits → Latin digits. Converts only; never strips characters. */
export function toLatinDigits(value: string): string {
  return value.replace(/[۰-۹٠-٩]/g, (d) => PERSIAN_ARABIC_TO_LATIN.get(d) ?? d);
}

const toFa = (s: string) => s.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);

/**
 * Segmented one-time-code field (Stitch 73: row of digit boxes). A single real <input> sits on top
 * of the boxes so paste, SMS autofill (autocomplete="one-time-code") and screen readers keep working.
 * Persian digits are converted to Latin first, then anything that is not 0-9 is dropped.
 */
export function OtpCodeInput({
  id,
  value,
  onChange,
  length = 6,
  disabled,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  length?: number;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, length - 1);
  return (
    <div className="relative" dir="ltr" onClick={() => ref.current?.focus()}>
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${length}, minmax(0, 1fr))` }} aria-hidden>
        {Array.from({ length }, (_, i) => (
          <div
            key={i}
            className={cn(
              "flex h-12 items-center justify-center rounded-lg bg-[#EEF2F6] text-xl font-black text-mm-text transition md:h-[52px]",
              focused && i === active && "bg-white shadow-md ring-2 ring-mm-blue/60",
            )}
          >
            {value[i] ? toFa(value[i]) : focused && i === active ? <span className="h-5 w-px animate-pulse bg-mm-blue" /> : ""}
          </div>
        ))}
      </div>
      <input
        ref={ref}
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={length * 2}
        value={value}
        disabled={disabled}
        required
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => onChange(toLatinDigits(e.target.value).replace(/[^0-9]/g, "").slice(0, length))}
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-transparent caret-transparent opacity-0 outline-none"
        aria-describedby={`${id}-hint`}
      />
    </div>
  );
}

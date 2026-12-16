// Visual tokens for the Stitch 2026-12-13 «پک‌ها» page (screens _17 desktop / _10 mobile).
// Separate from studio-ui.ts and PackCard.UI on purpose: those are shared with other (protected) surfaces.
export const P = {
  navy: "#0A2735",
  orange: "#FF6D41",
  blue: "#004E72",
  yellow: "#F2C14E",
  warm: "#FAF8F4",
  line: "#E9E4DA",
  muted: "#5B6B75",
} as const;
export const pBtnPrimary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#FF6D41] px-4 text-sm font-bold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#FF6D41]/25 disabled:cursor-not-allowed disabled:opacity-50";
export const pBtnNavy = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#0A2735] px-4 text-sm font-bold text-white transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#004E72]/25 disabled:cursor-not-allowed disabled:opacity-50";
export const pBtnOutline = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#0A2735] bg-white px-4 text-sm font-bold text-[#0A2735] transition hover:bg-[#0A2735] hover:text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#004E72]/25 disabled:cursor-not-allowed disabled:opacity-50";
export const pCard = "rounded-2xl border border-[#E9E4DA] bg-white";

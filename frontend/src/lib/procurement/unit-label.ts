// Existing drafts and the procurement API keep the original unit value.
export function unitLabel(unit: string | null | undefined) {
  return unit === "پک" ? "سبد آماده" : unit;
}

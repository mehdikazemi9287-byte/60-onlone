import { categoryIcon } from "@/components/layout/categoryIcon";

/** Test goods are purple everywhere, so staff can tell them from real goods at a glance. */
export const TEST_COLOR = "#7C3AED";

/** Marks test goods (purple) and test prices of real goods (yellow); see backend services/test_catalog. */
export function TestTag({ label = "تست", good = false }: { label?: string; good?: boolean }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-bold leading-4 ${good ? "bg-[#7C3AED] !text-white" : "bg-[#F2C14E] text-[#0A2735]"}`}>{label}</span>;
}

// Same colours as the departments in the shop menu (backend services/menu_tree.json).
const COLORS: [string, string][] = [["supermarket", "#E8743B"], ["fresh", "#E8743B"], ["protein", "#E8743B"], ["nuts", "#E8743B"], ["dept-local", "#7A8B3C"], ["handicrafts", "#7A8B3C"], ["mobile", "#2F6FDE"], ["laptop", "#5B5BD6"],
  ["dept-digital", "#0E8FA8"], ["network", "#0E8FA8"], ["small-appliances", "#C2513D"], ["home-kitchen", "#B7792B"], ["beauty", "#D2477F"], ["fashion", "#8A4FBF"], ["auto", "#4A5A68"],
  ["dept-tools", "#9A6B1F"], ["books", "#2E8B6A"], ["office", "#2E8B6A"], ["sports", "#2B8FB5"], ["mother", "#E08A2E"], ["dept-medical", "#1F9D8B"], ["dept-pet", "#A0693C"], ["dept-gold", "#C79A1E"], ["gift", "#C23B5A"]];

/** A product without a photo shows its category icon, never somebody else's picture. */
export function IconTile({ slug, name, color, className = "h-full w-full" }: { slug: string; name: string; color?: string; className?: string }) {
  const Icon = categoryIcon(slug, name);
  const c = color ?? COLORS.find(([k]) => slug.startsWith(k))?.[1] ?? "#304A59";
  return <span aria-hidden="true" className={`flex items-center justify-center rounded-2xl ${className}`} style={{ background: c + "1F", color: c }}><Icon className="h-14 w-14" strokeWidth={1.3} /></span>;
}

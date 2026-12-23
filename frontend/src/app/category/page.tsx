import type { Metadata } from "next";
import { CategoryBrowser } from "@/components/stitch/category/CategoryBrowser";
import { serverMenu, site } from "@/lib/server-catalog";
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "دسته‌بندی کالاها",
  description: "همهٔ دسته‌های کالای شصت‌آنلاین از سوپرمارکت تا دیجیتال؛ دسته و زیردستهٔ موردنظر را انتخاب کنید و کالاها را ببینید.",
  alternates: { canonical: site + "/category" },
};

export default async function Page() {
  // Server copy of the taxonomy for the first HTML; if the call fails the client fetch still runs.
  const tree = await serverMenu().catch(() => undefined);
  return <CategoryBrowser initialTree={tree} />;
}

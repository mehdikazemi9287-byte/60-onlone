import { Suspense } from "react";
import BusinessCatalog from "./BusinessCatalog";
import { PRIVATE_PAGE } from "@/lib/seo";
// Organisation-only catalogue: never indexed (org prices stay private).
export const metadata={title:"کاتالوگ تأمین سازمانی | 60Online",...PRIVATE_PAGE};
export default function Page(){return <Suspense fallback={<p className="p-8">در حال دریافت کاتالوگ…</p>}><BusinessCatalog/></Suspense>;}

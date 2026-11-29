import { Suspense } from "react";
import { SearchCatalog } from "@/components/stitch/search/SearchCatalog";
import { CatalogLoading } from "@/components/catalog/CatalogLoading";
export const metadata = {
  title: "جستجوی کالا",
  robots: { index: false, follow: true },
};
export default function Search() {
  return (
    <Suspense fallback={<div className="container-page py-8"><CatalogLoading /></div>}>
      <SearchCatalog />
    </Suspense>
  );
}

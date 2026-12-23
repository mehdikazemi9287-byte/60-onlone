import { SellerProductForm } from "@/components/seller/SellerProductForm";
export const metadata = { title: "اصلاح کالا", robots: { index: false, follow: false } };
export default async function Page({ params }: { params: Promise<{ id: string }> }) { return <SellerProductForm id={Number((await params).id)} />; }

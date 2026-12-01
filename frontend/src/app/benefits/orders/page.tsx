import OrdersList from "@/components/account/OrdersList";
import { PRIVATE_PAGE } from "@/lib/seo";
export const metadata = { title: "سفارش‌های پرسنلی", ...PRIVATE_PAGE };
export default function Page(){return <OrdersList mode="staff"/>}

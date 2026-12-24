import PersonalShell from "@/components/account/PersonalShell";
import { PRIVATE_PAGE } from "@/lib/seo";
// Personal account area (orders, wishlist, addresses, notifications, …): out of search results.
export const metadata = { title: { default: "حساب کاربری", template: "%s | شصت‌آنلاین" }, ...PRIVATE_PAGE };
export default function Layout({children}:{children:React.ReactNode}){return <PersonalShell>{children}</PersonalShell>}

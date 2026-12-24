"use client";
import Link from "next/link";
import {useAuth} from "@/lib/auth-context";
export default function Layout({children}:{children:React.ReactNode}){const{token,loading}=useAuth();if(loading)return <p role="status">در حال بررسی حساب…</p>;if(!token)return <Link href="/login?next=/business/orders">ورود برای مشاهدهٔ خریدهای عمده</Link>;return <div key={token} dir="rtl"><header className="container-page py-6"><h1 className="text-xl font-bold">خریدهای عمدهٔ من</h1><nav className="flex gap-5 py-4"><Link href="/business/orders">سفارش‌های عمده</Link><Link href="/account">پنل شخصی</Link></nav></header>{children}</div>}

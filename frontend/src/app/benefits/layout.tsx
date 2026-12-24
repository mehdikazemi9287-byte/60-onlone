"use client";
import Link from "next/link";
import {useAuth} from "@/lib/auth-context";
export default function Layout({children}:{children:React.ReactNode}){const{token,loading}=useAuth();if(loading)return <p>در حال بررسی حساب…</p>;if(!token)return <Link href="/login?next=/benefits">ورود به مزایای پرسنلی</Link>;return <div key={token} dir="rtl"><header className="container-page py-6"><h1 className="text-xl font-bold">پنل پرسنلی</h1><nav className="flex flex-wrap gap-5 py-4"><Link href="/benefits">مزایای من</Link><Link href="/benefits/credit">اعتبار من</Link><Link href="/benefits/orders">سفارش‌های پرسنلی</Link><Link href="/account">پنل شخصی</Link></nav></header>{children}</div>}

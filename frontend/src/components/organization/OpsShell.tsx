"use client";
import Link from "next/link";
import {useAuth} from "@/lib/auth-context";
import {useAccountContexts} from "@/lib/account-contexts";
import s from "./panel.module.css";
export default function OpsShell({children}:{children:React.ReactNode}){
 const{token}=useAuth();return <Body key={token??"guest"}>{children}</Body>;
}
function Body({children}:{children:React.ReactNode}){
 const{user,loading}=useAuth(),access=useAccountContexts();
 return <main dir="rtl" className="container-page py-8"><header className={s.topline}><h1>عملیات داخلی</h1><Link href="/account">پنل شخصی</Link></header>{loading||access.loading?<p role="status">در حال بررسی مجوز عملیات…</p>:!user?<Link href="/login?next=/operations">ورود به حساب</Link>:access.error?<p role="alert">{access.error} <button onClick={access.retry}>تلاش مجدد</button></p>:!access.data?.ops?<p role="alert">مجوز فعال عملیات داخلی ندارید.</p>:<><nav className={s.toolbar} aria-label="ناوبری عملیات داخلی"><Link href="/operations">پرونده‌ها</Link><Link href="/operations/requests">درخواست‌ها</Link></nav>{children}</>}</main>;
}

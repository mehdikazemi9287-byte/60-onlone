"use client";
import Link from "next/link";
import {useAuth} from "@/lib/auth-context";
import {useAccountContexts} from "@/lib/account-contexts";
import {usePathname} from "next/navigation";
export default function PersonalShell({children}:{children:React.ReactNode}){const{token}=useAuth();return <Body key={token??"guest"}>{children}</Body>}
function Body({children}:{children:React.ReactNode}){
 const{user,loading}=useAuth(),access=useAccountContexts(),path=usePathname();
 if(loading)return <p role="status">در حال بررسی حساب…</p>;
 // /60club and /60coin have their own public guest landing (Stitch 95/96); every other personal page needs a session.
 if(!user&&(path==="/60club"||path==="/60coin"))return <>{children}</>;
 if(!user)return <main className="container-page py-12" dir="rtl"><h1>پنل شخصی</h1><Link href={"/login?next="+encodeURIComponent(path)}>ورود به حساب</Link></main>;
 return <div dir="rtl"><header className="container-page py-5"><h1 className="text-xl font-bold">پنل شخصی</h1><nav className="my-4 flex flex-wrap gap-4" aria-label="ناوبری پنل شخصی">{[["/account","حساب من"],["/orders","سفارش‌های شخصی"],["/me/addresses","نشانی‌ها"],["/requests","درخواست‌های شخصی"],["/me/proformas","پیش‌فاکتورها"],["/60coin","۶۰کوین"],["/notifications","اعلان‌ها"],["/account/invitations","دعوت‌نامه‌ها"]].map(([href,title])=><Link key={href} href={href} aria-current={path===href?"page":undefined}>{title}</Link>)}</nav>{access.error?<p role="alert">دریافت دسترسی سایر پنل‌ها ناموفق بود. <button onClick={access.retry}>تلاش مجدد</button></p>:access.data&&<nav className="flex flex-wrap gap-4" aria-label="تغییر پنل">{access.data.shopping_modes.org.allowed&&<Link href="/business/orders">سفارش‌های عمدهٔ من</Link>}{access.data.org_panels.length>0&&<Link href="/org">ورود به پنل سازمانی</Link>}{access.data.staff.length>0&&<Link href="/benefits">مزایای پرسنل</Link>}{access.data.ops&&<Link href="/operations">عملیات داخلی</Link>}{access.data.admin&&<Link href="/admin">مدیریت فروشگاه</Link>}{user.role==="supplier"&&<Link href="/supplier">پنل تأمین‌کننده</Link>}</nav>}</header>{children}</div>;
}

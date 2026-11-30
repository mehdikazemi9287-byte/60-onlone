"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {useAuth} from "@/lib/auth-context";
import {Building2,LayoutDashboard,ClipboardList,FolderOpen,Wallet,Users,Truck,History,ArrowLeft,ShieldCheck,LogIn,PackageCheck,GitBranch,Sparkles,Receipt,FileText,CreditCard,HeartHandshake,ListChecks,Repeat} from "lucide-react";
import {useAccountContexts,useSelectedOrganization,orgRouteAllowed} from "@/lib/account-contexts";
import s from "./panel.module.css";
export const navigation=[{href:"/organization/store-orders",title:"خریدهای فروشگاهی من برای سازمان",icon:Receipt},{href:"/org",title:"نمای کلی",icon:LayoutDashboard},{href:"/organization/compose",title:"سفارش سازمانی هوشمند",icon:Sparkles},{href:"/organization/workflow",title:"گردش سفارش",icon:GitBranch},{href:"/organization/requests",title:"درخواست‌های خرید",icon:ClipboardList},{href:"/organization/supply-contracts",title:"قراردادهای تأمین دوره‌ای",icon:Repeat},{href:"/organization/cases",title:"پرونده‌های خرید",icon:FolderOpen},{href:"/organization/orders",title:"سفارش‌های سازمانی",icon:PackageCheck},{href:"/organization/b2b-orders",title:"فاکتور و لغو سفارش",icon:Receipt},{href:"/organization/finance",title:"مالی و تعهدات",icon:Wallet},{href:"/organization/statement",title:"صورت‌حساب ماهانه",icon:FileText},{href:"/organization/credit",title:"اعتبار و صورت‌حساب هفتگی",icon:CreditCard},{href:"/organization/welfare",title:"طرح‌های رفاهی",icon:HeartHandshake},{href:"/organization/payment-policy",title:"سیاست پرداخت",icon:ShieldCheck},{href:"/organization/benefits",title:"مزایای کارکنان",icon:Users},{href:"/organization/delivery",title:"تحویل و مرجوعی",icon:Truck},{href:"/organization/workflow#history",title:"تاریخچه عملیات",icon:History},{href:"/organization/members",title:"کاربران و دسترسی‌ها",icon:Users},{href:"/organization/policy",title:"سیاست خرید و تأیید",icon:ShieldCheck},{href:"/organization/buying-rules",title:"فروشندگان ترجیحی و قواعد تأیید",icon:ListChecks,Repeat}];
export function Journey(){return <div className={s.steps}>{[["۰۱","ثبت درخواست","اقلام، مقصدها و موعد مورد نیاز"],["۰۲","بررسی و تأمین","پرونده و مسئول پیگیری مشخص"],["۰۳","تأیید پیشنهاد","بررسی نسخه، اعتبار و شرایط پیشنهاد"],["۰۴","تحویل و پیگیری","ارسال، رسید هر مقصد و پیگیری پرونده"]].map(([n,t,d])=><div className={s.step} key={n}><b>{n}</b><strong>{t}</strong><p>{d}</p></div>)}</div>}
export default function PanelShell({children}:{children:React.ReactNode}){const {token}=useAuth();return <OrganizationShell key={token??"guest"}>{children}</OrganizationShell>}
function OrganizationShell({children}:{children:React.ReactNode}){
 const path=usePathname(),{user,loading}=useAuth(),access=useAccountContexts();
 const orgs=access.data?.org_panels??[];const selection=useSelectedOrganization(orgs);
 const org=orgs.find(o=>String(o.org_id)===selection.selected);
 const title=navigation.find(n=>n.href===path)?.title??"پنل سازمانی";
 const nav=navigation.filter(n=>orgRouteAllowed(n.href.split("#")[0],org));
 let body:React.ReactNode;
 if(loading||access.loading)body=<p role="status">در حال بررسی عضویت و دسترسی…</p>;
 else if(!user)body=<section className={s.card}><h1>پنل سازمانی</h1><p>برای ورود به فضای سازمان، با حساب عضو سازمان وارد شوید.</p><Link className={s.primary} href={"/login?next="+encodeURIComponent(path)}>ورود به حساب</Link></section>;
 else if(access.error)body=<div className={s.error} role="alert">{access.error} <button onClick={access.retry}>تلاش مجدد</button></div>;
 else if(!org)body=<section className={s.card}><h1>نقش خرید سازمانی ندارید</h1><p>پنل سازمان برای مدیر، کارپرداز و مالی سازمان است؛ خرید شخصی به عضویت سازمانی نیاز ندارد.{(access.data?.staff.length??0)>0&&" مزایای پرسنلی شما در «مزایای پرسنل» است."}</p>{(access.data?.staff.length??0)>0&&<Link href="/benefits" className={s.primary}>مزایای پرسنل</Link>} <Link href="/account" className={(access.data?.staff.length??0)>0?undefined:s.primary}>رفتن به پنل شخصی</Link></section>;
 else if(!orgRouteAllowed(path,org))body=<section className={s.card}><h1>این بخش برای نقش شما مجاز نیست</h1><Link href="/org">نمای کلی سازمان</Link></section>;
 else body=<div key={selection.selected+":"+org.role+":"+org.procurement_role}>{children}</div>;
 return <div className={s.panel} dir="rtl"><aside className={s.sidebar}><div className={s.brand}><Building2 size={26}/><strong>پنل سازمانی</strong></div><nav className={s.nav} aria-label="ناوبری پنل سازمانی">{nav.map(n=><Link key={n.href} href={n.href} aria-current={n.href===path?"page":undefined}><n.icon/>{n.title}</Link>)}</nav></aside><div className={s.content}><div className={s.topline}><span>{title}</span><Link href="/account">پنل شخصی</Link></div>{orgs.length>0&&<label className={s.toolbar}>سازمان فعال<select aria-label="سازمان فعال پنل" value={selection.selected} onChange={e=>selection.setSelected(e.target.value)}>{orgs.map(o=><option key={o.org_id} value={o.org_id}>{o.name}</option>)}</select></label>}{body}</div></div>
}

"use client";
// 2026-12-08 wave 2 (Stitch 160/161): official logo, warm palette (panel.module.css .orgPanel), bulk-upload entry.
import {Fragment} from "react";
import Image from "next/image";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {useAuth} from "@/lib/auth-context";
import {Building2,LayoutDashboard,ClipboardList,FolderOpen,Wallet,Users,Truck,History,ArrowLeft,ShieldCheck,LogIn,PackageCheck,GitBranch,Sparkles,Receipt,FileText,CreditCard,HeartHandshake,ListChecks,Repeat,Bell,Plus,ChevronLeft,FileSpreadsheet} from "lucide-react";
import {useAccountContexts,useSelectedOrganization,orgRouteAllowed} from "@/lib/account-contexts";
import s from "./panel.module.css";
import {InOrgShell} from "./shellContext";
type NavItem={href:string;title:string;icon:typeof History};
export const navGroups:{title:string;items:NavItem[]}[]=[
 {title:"شروع",items:[{href:"/organization",title:"داشبورد",icon:LayoutDashboard},{href:"/org",title:"کالاها و قیمت‌های من",icon:PackageCheck}]},
 {title:"درخواست و خرید",items:[{href:"/organization/compose",title:"درخواست خرید جدید",icon:Sparkles},{href:"/organization/bulk-upload",title:"سفارش عمده با اکسل",icon:FileSpreadsheet},{href:"/organization/requests",title:"درخواست‌های خرید",icon:ClipboardList},{href:"/organization/cases",title:"پرونده‌های خرید",icon:FolderOpen},{href:"/organization/supply-contracts",title:"تأمین دوره‌ای",icon:Repeat}]},
 {title:"سفارش و تحویل",items:[{href:"/organization/orders",title:"سفارش‌های سازمان",icon:PackageCheck},{href:"/organization/store-orders",title:"خریدهای فروشگاهی من",icon:Receipt},{href:"/organization/workflow",title:"گردش سفارش",icon:GitBranch},{href:"/organization/delivery",title:"تحویل و مرجوعی",icon:Truck},{href:"/organization/network",title:"پوشش فروشگاه‌ها",icon:Truck}]},
 {title:"مالی",items:[{href:"/organization/finance",title:"مالی و تعهدات",icon:Wallet},{href:"/organization/b2b-orders",title:"فاکتور و لغو سفارش",icon:Receipt},{href:"/organization/statement",title:"صورت‌حساب ماهانه",icon:FileText},{href:"/organization/credit",title:"اعتبار سازمان",icon:CreditCard},{href:"/organization/payment-policy",title:"سیاست پرداخت",icon:ShieldCheck}]},
 {title:"کارکنان",items:[{href:"/organization/welfare",title:"طرح‌های رفاهی",icon:HeartHandshake},{href:"/organization/benefits",title:"مزایای کارکنان",icon:Users}]},
 {title:"مدیریت سازمان",items:[{href:"/organization/members",title:"اعضا و سطح خرید",icon:Users},{href:"/organization/policy",title:"قواعد تأیید خرید",icon:ShieldCheck},{href:"/organization/buying-rules",title:"فروشندگان ترجیحی",icon:ListChecks}]},
];
export const navigation=navGroups.flatMap(g=>g.items);
const ROLE_FA:Record<string,string>={organization_admin:"مدیر سازمان",organization_finance:"مالی سازمان",procurement_agent:"کارپرداز",employee:"کارمند"};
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
 else if(!orgRouteAllowed(path,org))body=<section className={s.card}><h1>این بخش برای نقش شما مجاز نیست</h1><Link href="/organization">داشبورد سازمان</Link></section>;
 else body=<InOrgShell.Provider value={true}><div key={selection.selected+":"+org.role+":"+org.procurement_role}>{children}</div></InOrgShell.Provider>;
 const roleFa=org?(ROLE_FA[org.role]??org.role):null;
 return <div className={`${s.panel} ${s.orgPanel}`} dir="rtl"><aside className={s.sidebar}><div className={`${s.brand} ${s.orgBrand}`}><span className={s.logoMark}><Image src="/brand/60online-app-icon.png" alt="" width={512} height={512}/></span><span><strong>پرتال سازمانی ۶۰</strong><small>سامانهٔ مدیریت تدارکات B2B</small></span></div><nav className={s.nav} aria-label="ناوبری پنل سازمانی">{navGroups.map(g=>{const items=g.items.filter(n=>nav.includes(n));return items.length?<Fragment key={g.title}><p className={s.navGroup}>{g.title}</p>{items.map(n=><Link key={n.href} href={n.href} aria-current={n.href===path?"page":undefined}><n.icon/>{n.title}</Link>)}</Fragment>:null})}</nav>{org&&<div className={s.orgCard}><small>سازمان فعال</small><strong>{org.name}</strong>{roleFa&&<span>{roleFa}</span>}</div>}{user&&<div className={s.orgCard} style={{display:"flex",alignItems:"center",gap:10,marginTop:8}}><span className={s.brandMark} aria-hidden style={{width:34,height:34,fontSize:13}}>{(user.full_name||"?").slice(0,1)}</span><span style={{minWidth:0,flex:1}}><strong style={{display:"block",fontSize:13}}>{user.full_name}</strong>{roleFa&&<small>{roleFa}</small>}</span></div>}</aside><div className={s.content}><div className={s.topline} style={{flexWrap:"wrap"}}><nav aria-label="مسیر" style={{display:"flex",gap:6,alignItems:"center"}}><span>سامانهٔ سازمانی</span><ChevronLeft size={14} aria-hidden/><b style={{color:"var(--navy)"}}>{title}</b></nav><span style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><Link href="/account">پنل شخصی</Link><Link href="/notifications" aria-label="اعلان‌ها" className={s.secondary} style={{minHeight:40,padding:"8px 10px"}}><Bell size={16} aria-hidden/></Link>{org&&orgRouteAllowed("/organization/compose",org)&&<Link href="/organization/compose" className={s.primary} style={{minHeight:40,color:"#fff"}}><Plus size={16} aria-hidden/>ثبت سفارش سازمانی جدید</Link>}</span></div>{orgs.length>0&&<label className={s.toolbar}>سازمان فعال<select aria-label="سازمان فعال پنل" value={selection.selected} onChange={e=>selection.setSelected(e.target.value)}>{orgs.map(o=><option key={o.org_id} value={o.org_id}>{o.name}</option>)}</select></label>}{body}</div></div>
}

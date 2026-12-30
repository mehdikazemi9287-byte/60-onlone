"use client";
import { createContext,useContext,useEffect,useState } from "react";
import Link from "next/link";
import NextImage from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { mfa as mfaApi, type AdminAccess } from "@/lib/api";
import { AdminMfa } from "./AdminMfa";
import { AdminAccessContext, DeskContext } from "@/lib/admin-access";
import { MANAGEMENT, desksFor } from "./desks";
import { Menu, X, ArrowUpLeft, LayoutDashboard, Package, Truck, Users, Building2, ClipboardList, Boxes, Wallet, FileText, Image, Bell, ShieldCheck, BarChart3, Settings2, History, Receipt, MessageSquareText, LifeBuoy, Handshake, TicketPercent, Search, Plug } from "lucide-react";
import s from "./admin.module.css";
import { DashThemeToggle, useDashTheme } from "@/components/ui/DashTheme";
type NavItem={label:string;href:string;icon:typeof Menu};
export const adminNavGroups:{title:string;items:NavItem[]}[] = [
 {title:"نمای کلی",items:[{label:"پیشخوان",href:"/admin",icon:LayoutDashboard},{label:"گزارش‌ها",href:"/admin/reports",icon:BarChart3}]},
 {title:"کالا و کاتالوگ",items:[{label:"کالاها",href:"/admin/catalog",icon:Package},{label:"بازبینی و انتشار",href:"/admin/catalog-review",icon:ShieldCheck},{label:"کالای فروشگاه‌ها",href:"/admin/seller-products",icon:Package},{label:"دسته‌بندی‌ها",href:"/admin/taxonomy",icon:Boxes},{label:"لوگوی برندها",href:"/admin/brand-logos",icon:Image},{label:"کتابخانهٔ عکس",href:"/admin/media",icon:Image},{label:"پک‌های آماده",href:"/admin/packs",icon:Boxes}]},
 {title:"تأمین، فروشگاه و قیمت",items:[{label:"درخواست غرفه",href:"/admin/shops",icon:Building2},{label:"تأمین‌کنندگان",href:"/admin/suppliers",icon:Truck},{label:"قیمت و موجودی تأمین‌کنندگان",href:"/admin/offers",icon:Receipt},{label:"محدودهٔ فروش",href:"/admin/launch",icon:Settings2},{label:"کدهای تخفیف",href:"/admin/discount-codes",icon:TicketPercent},{label:"تخفیف خرید گروهی",href:"/admin/group-discounts",icon:TicketPercent}]},
 {title:"سفارش و ارسال",items:[{label:"سفارش‌های شخصی",href:"/admin/orders",icon:Package},{label:"ارسال و لجستیک",href:"/admin/logistics",icon:Truck},{label:"ناوگان و رانندگان",href:"/admin/logistics/fleet",icon:Truck},{label:"مرجوعی‌ها",href:"/admin/returns",icon:Package}]},
 {title:"درخواست‌های خرید",items:[{label:"استعلام مشتریان",href:"/admin/inquiries",icon:Users},{label:"صف عمده و استعلام",href:"/admin/bulk",icon:ClipboardList},{label:"عمده و مراسم",href:"/admin/leads",icon:ClipboardList}]},
 {title:"سازمان‌ها و همکاران",items:[{label:"سفارش‌های سازمانی",href:"/admin/org-orders",icon:Package},{label:"قیمت پلکانی سازمان‌ها",href:"/admin/org-pricing",icon:Receipt},{label:"سازمان‌ها و قراردادها",href:"/admin/organizations",icon:Building2},{label:"پرونده‌های خرید سازمانی",href:"/admin/cases",icon:ClipboardList},{label:"حساب‌های سازمانی",href:"/admin/b2b",icon:Building2},{label:"شبکهٔ فروشگاه‌ها",href:"/admin/network",icon:Building2},{label:"همکاری و استخدام",href:"/admin/careers",icon:Handshake},{label:"فرصت‌های نمایندگی",href:"/admin/agency",icon:Handshake}]},
 {title:"مالی",items:[{label:"تسویهٔ تأمین‌کنندگان",href:"/admin/settlements",icon:Wallet},{label:"بازپرداخت و برداشت مشتری",href:"/admin/refunds",icon:Wallet},{label:"تسویهٔ همکاران فروش",href:"/admin/affiliates",icon:Wallet},{label:"صورتحساب مودیان",href:"/admin/moadian",icon:Receipt}]},
 {title:"مشتریان و ارتباط",items:[{label:"مشتریان",href:"/admin/customers",icon:Users},{label:"تیکت‌های پشتیبانی",href:"/admin/support",icon:LifeBuoy},{label:"نظرات مشتریان",href:"/admin/reviews",icon:MessageSquareText},{label:"جایزه‌های باشگاه",href:"/admin/club",icon:TicketPercent},{label:"اعلان‌ها",href:"/admin/notifications",icon:Bell},{label:"محتوای سایت",href:"/admin/content",icon:FileText},{label:"بنر و کمپین",href:"/admin/campaigns",icon:TicketPercent}]},
 {title:"مدیریت سیستم",items:[{label:"دسترسی‌ها و سیاست‌ها",href:"/admin/access",icon:ShieldCheck},{label:"کاربران و همکاران",href:"/admin/users",icon:Users},{label:"تنظیمات",href:"/admin/settings",icon:Settings2},{label:"تغییر رمز من",href:"/admin/password",icon:ShieldCheck},{label:"اتصال‌ها و خطاها",href:"/admin/technical",icon:Plug},{label:"ابزارهای فنی کاتالوگ",href:"/admin/infra",icon:Settings2},{label:"تاریخچهٔ تغییرات",href:"/admin/audit",icon:History}]},
];
export const adminNavigation = adminNavGroups.flatMap(g=>g.items);
// Which staff roles see each section (super-admin sees all). Mirrors backend app/core/staff_access.py;
// the backend is authoritative and still answers 403 for anything outside a role.
const SECTION_ROLES:Record<string,string[]>={
 "/admin/seller-products":["catalog","approver"],
 "/admin/shops":["catalog"],
 "/admin/my-work":["uploader","catalog"],
 "/admin/catalog":["catalog", "uploader", "approver"],
 "/admin/catalog-review":["catalog", "uploader", "approver"],
 "/admin/taxonomy":["catalog"],
 "/admin/brand-logos":["catalog", "designer"],
 "/admin/media":["content", "catalog", "uploader", "approver", "designer"],
 "/admin/packs":["marketing", "catalog"],
 "/admin/suppliers":["catalog"],
 "/admin/offers":["catalog"],
 "/admin/discount-codes":["marketing"],
 "/admin/group-discounts":["marketing","finance"],
 "/admin/club":["marketing","support"],
 "/admin/orders":["support", "logistics", "finance", "accountant", "tax"],
 "/admin/logistics":["logistics"],
 "/admin/returns":["support"],
 "/admin/inquiries":["support", "sales"],
 "/admin/bulk":["sales"],
 "/admin/leads":["sales"],
 "/admin/org-orders":["sales"],
 "/admin/cases":["support", "sales"],
 "/admin/b2b":["sales"],
 "/admin/careers":["support"],
 "/admin/agency":["support"],
 "/admin/settlements":["finance", "accountant"],
 "/admin/refunds":["finance", "accountant", "support"],
 "/admin/affiliates":["finance", "accountant"],
 "/admin/moadian":["finance", "tax"],
 "/admin/reports":["finance", "accountant", "tax", "marketing"],
 "/admin/customers":["support"],
 "/admin/support":["support"],
 "/admin/reviews":["support", "content"],
 "/admin/notifications":["marketing", "support"],
 "/admin/content":["content", "designer"],
 "/admin/campaigns":["content", "marketing"],
 "/admin/technical":["technical"],
 "/admin/audit":["technical"]};
// The dashboard is everyone's; the observer opens every section a team has, read-only.
const canSee=(href:string,a:AdminAccess)=>!a.closed_pages?.includes(href)&&(a.super_admin||href==="/admin"||(href in SECTION_ROLES&&a.staff_roles.includes("observer"))||(SECTION_ROLES[href]??[]).some(r=>a.staff_roles.includes(r)));
/** False when a staff member opens another team's address by hand. The server refuses the data anyway. */
const mayOpen=(path:string,a:AdminAccess)=>{
 if(a.super_admin||["/admin","/admin/password","/admin/mfa"].includes(path))return true;
 const section=[...Object.keys(SECTION_ROLES),...adminNavigation.map(n=>n.href)].filter(h=>h!=="/admin"&&(path===h||path.startsWith(h+"/"))).sort((x,y)=>y.length-x.length)[0];
 return !!section&&canSee(section,a);
};
const EditorState=createContext<(dirty:boolean)=>void>(()=>{});
export const useAdminEditorState=()=>useContext(EditorState);
export function AdminShell({children}:{children:React.ReactNode}) {
 const {user,token,loading,logout,adminAccess}=useAuth(),path=usePathname(),router=useRouter(); const [open,setOpen]=useState(false),[dirty,setDirty]=useState(false); const [theme,toggleTheme]=useDashTheme(); const [find,setFind]=useState("");
 const [deskCode,setDeskCode]=useState("");
 useEffect(()=>{try{setDeskCode(sessionStorage.getItem("60online_desk")??"")}catch{}},[]);
 const chooseDesk=(code:string)=>{setDeskCode(code);setFind("");try{sessionStorage.setItem("60online_desk",code)}catch{}};
 const [fetched,setFetched]=useState<AdminAccess|null>(null),[accessError,setAccessError]=useState(false);
 useEffect(()=>{setFetched(null);setAccessError(false);if(!token||adminAccess)return;let alive=true;mfaApi.status(token).then(r=>{if(alive)setFetched(r.admin_access)}).catch(()=>{if(alive)setAccessError(true)});return()=>{alive=false};},[token,adminAccess]);
 const access=adminAccess??fetched;
 const desks=desksFor(access);
 const desk=desks.find(d=>d.code===deskCode)??desks[0]??MANAGEMENT;
 const managing=desk.code==="management";
 const nav:NavItem[]=!access?[]:managing?adminNavigation.filter(n=>canSee(n.href,access)):desk.items.filter(n=>!access.closed_pages?.includes(n.href));
 const selected=nav.find(n=>n.href===path)??nav.find(n=>n.href!=="/admin"&&path.startsWith(n.href+"/"));
 if(loading||(user&&!access&&!accessError))return <div className={s.gate} role="status">در حال بررسی حساب و دسترسی مدیریت…</div>;
 if(!user)return <div className={s.gate}><ShieldCheck size={36}/><h1>پیشخوان مدیریت 60Online</h1><p>برای ادامه با حساب مجاز مدیریت وارد شوید.</p><Link className={s.primary} href={"/staff?next="+encodeURIComponent(path)}>ورود همکاران</Link><Link href="/">بازگشت به فروشگاه</Link></div>;
 if(!access?.is_staff)return <div className={s.gate} role="alert"><ShieldCheck size={36}/><h1>دسترسی مدیریتی لازم است</h1><p>حساب فعلی مجوز ورود به پیشخوان کسب‌وکار را ندارد.</p><Link className={s.primary} href="/account">حساب کاربری من</Link></div>;
 // Second factor: the first admin visit after deploy lands on enrollment; later visits on verification.
 if(access.mfa_required&&!access.mfa_verified)return <div className={s.gate} dir="rtl"><AdminMfa access={access}/><button onClick={()=>logout()}>خروج</button></div>;
 if(path==="/admin/content/preview")return <AdminAccessContext.Provider value={access}>{children}</AdminAccessContext.Provider>;
 const navLink=({label,href,icon:Icon}:NavItem)=><Link href={href} key={href} onClick={e=>{if(!leave()){e.preventDefault();return;}setDirty(false);setOpen(false)}} aria-current={selected?.href===href?"page":undefined} className={selected?.href===href?s.active:""}><Icon size={18}/><span>{label}</span></Link>;
 const leave=()=>!dirty||window.confirm("تغییرات ذخیره‌نشده کنار گذاشته شوند؟");
 return <AdminAccessContext.Provider value={access}><DeskContext.Provider value={desk.code}><EditorState.Provider value={setDirty}><div className={s.shell} dir="rtl" key={user.id} style={{"--desk":desk.accent} as React.CSSProperties}>
  {open&&<button className={s.scrim} aria-label="بستن ناوبری" onClick={()=>setOpen(false)}/>}
  <aside className={`${s.sidebar} ${open?s.open:""}`} aria-label="ناوبری مدیریت" id="admin-navigation"><div className={s.brand}><Link href="/admin" className={s.brandLink} onClick={e=>{if(!leave()){e.preventDefault();return;}setDirty(false);setOpen(false)}}><NextImage src="/brand/60online-mark.png" width={48} height={45} alt="شصت‌آنلاین" unoptimized/><span><span className={s.brandName}>شصت‌آنلاین</span><span className={s.deskName}>{desk.title}</span></span></Link><button onClick={()=>setOpen(false)} aria-label="بستن منو" className={s.mobile}><X size={20}/></button></div>
   {desks.length>1&&<label className={s.deskPick}>{access.super_admin||access.staff_roles.includes("observer")?"دیدن میز":"میز کار"}<select value={desk.code} onChange={e=>{if(!leave())return;setDirty(false);chooseDesk(e.target.value);setOpen(false);router.push("/admin")}}>{desks.map(d=><option key={d.code} value={d.code}>{d.short}</option>)}</select></label>}
   {managing&&<label className={s.navSearch}><Search size={16}/><input type="search" value={find} onChange={e=>setFind(e.target.value)} placeholder="پیدا کردن بخش…" aria-label="پیدا کردن بخش"/></label>}
   <nav>{managing?adminNavGroups.map(g=>{const items=nav.filter(n=>g.items.includes(n)&&(n.label+" "+g.title).includes(find.trim()));if(!items.length)return null;
     if(items.length<3&&items[0].href==="/admin")return <div key={g.title}>{items.map(navLink)}</div>;
     return <details key={g.title+(find.trim()?"-find":"")+(items.some(n=>n===selected)?"-on":"")} className={s.navFold} open={!!find.trim()||items.some(n=>n===selected)}><summary>{g.title}</summary>{items.map(navLink)}</details>}):nav.map(navLink)}
    {!managing&&<Link href="/admin/password" onClick={e=>{if(!leave())e.preventDefault();else setOpen(false)}} className={path==="/admin/password"?s.active:""}><ShieldCheck size={18}/><span>تغییر رمز من</span></Link>}</nav>
   <Link href="/" onClick={e=>{if(!leave())e.preventDefault()}} className={s.store}>مشاهده فروشگاه<ArrowUpLeft size={16}/></Link>
  </aside>
  <div className={s.body}><header className={s.topbar}><div><button className={s.mobile} onClick={()=>setOpen(true)} aria-label="بازکردن منو" aria-expanded={open} aria-controls="admin-navigation"><Menu size={22}/></button><span>{desk.title} / <b>{selected?.label??"پرونده"}</b></span></div><div><DashThemeToggle theme={theme} onToggle={toggleTheme}/><span className={s.identity}>{user.full_name||"مدیر"}</span><button onClick={()=>{if(leave())logout()}}>خروج</button></div></header><div className={s.content}>{!access.super_admin&&access.staff_roles.every(r=>r==="observer")&&<p className={s.readonly} role="note">حساب شما فقط مشاهده دارد؛ دکمه‌های ثبت و تغییر برای شما کار نمی‌کند.</p>}{mayOpen(path,access)?children:<section className={s.denied} role="alert"><ShieldCheck size={32}/><h1>این بخش برای نقش شما نیست</h1><p>اگر لازم دارید، از مدیر بخواهید نقشش را به شما بدهد.</p><Link className={s.primary} href="/admin">برگشت به {desk.title}</Link></section>}</div></div>
 </div></EditorState.Provider></DeskContext.Provider></AdminAccessContext.Provider>;
}

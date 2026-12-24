"use client";
import {usePathname} from "next/navigation";
// Stitch _5/_9 (2026-12-13): SiteHeader/SiteFooter replace Header/Footer (kept in the repo, unchanged).
import {SiteHeader as Header} from "./SiteHeader";
import {SiteFooter as Footer} from "./SiteFooter";
import {VambiShell} from "@/components/vambi/VambiShell";
export function PublicChrome({children}:{children:React.ReactNode}){const path=usePathname();if(path==="/vambi"||path.startsWith("/vambi/"))return <VambiShell>{children}</VambiShell>;if(["/admin","/supplier","/staff"].some(p=>path===p||path.startsWith(p+"/")))return <main className="flex-1">{children}</main>;return <><Header/><main className="flex-1">{children}</main><Footer/></>;}

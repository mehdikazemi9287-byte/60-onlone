"use client";
import {useCallback,useEffect,useState,useSyncExternalStore} from "react";
import {useAuth} from "@/lib/auth-context";
import {apiRequest} from "@/lib/api";
export type OrganizationContext={org_id:number;name:string;role:string;procurement_role:string|null};
export type AccountContexts={personal:boolean;staff:{org_id:number;name:string}[];org_panels:OrganizationContext[];ops:boolean;admin:boolean;shopping_modes:Record<"personal"|"staff"|"org",{allowed:boolean;reason:string|null;organization_id:number|null}>};
export function useAccountContexts(enabled=true){
 const{token,loading:authLoading}=useAuth();
 const[state,setState]=useState<{token:string;data:AccountContexts|null;error:string}|null>(null);
 const[revision,setRevision]=useState(0);
 const retry=useCallback(()=>setRevision(n=>n+1),[]);
 useEffect(()=>{if(!token||!enabled)return;const c=new AbortController();setState(null);
 apiRequest<AccountContexts>("/me/contexts",{token,signal:c.signal}).then(data=>{if(!c.signal.aborted)setState({token,data,error:""})}).catch(e=>{if(!c.signal.aborted)setState({token,data:null,error:e.message})});
 const refresh=()=>setRevision(n=>n+1);window.addEventListener("focus",refresh);
 return()=>{c.abort();window.removeEventListener("focus",refresh)};
 },[token,enabled,revision]);
 const current=enabled&&token&&state?.token===token?state:null;
 return{data:current?.data??null,error:current?.error??"",loading:authLoading||!!(enabled&&token&&!current),retry};
}
const EVENT="60online:active-organization";
function subscribe(cb:()=>void){window.addEventListener(EVENT,cb);window.addEventListener("storage",cb);return()=>{window.removeEventListener(EVENT,cb);window.removeEventListener("storage",cb)}}
export function useSelectedOrganization(orgs:OrganizationContext[]){
 const{user}=useAuth();const key=`60online_active_org:${user?.id??"guest"}`;
 const read=useCallback(()=>{try{return window.localStorage.getItem(key)??""}catch{return""}},[key]);
 const stored=useSyncExternalStore(subscribe,read,()=>"");
 const selected=orgs.some(o=>String(o.org_id)===stored)?stored:orgs[0]?String(orgs[0].org_id):"";
 const setSelected=useCallback((id:string)=>{if(!orgs.some(o=>String(o.org_id)===id))return;try{window.localStorage.setItem(key,id)}catch{}window.dispatchEvent(new Event(EVENT))},[orgs,key]);
 return{selected,setSelected};
}
export function orgRouteAllowed(path:string,org:OrganizationContext|undefined){
 if(!org)return false;
 const finance=["organization_admin","organization_finance"].includes(org.role);
 const admin=org.role==="organization_admin";
 if(["/organization/members","/organization/finance","/organization/statement","/organization/credit","/organization/payment-policy","/organization/welfare","/organization/benefits"].some(p=>path===p||path.startsWith(p+"/")))return finance;
 if(["/organization/policy","/organization/buying-rules"].some(p=>path===p||path.startsWith(p+"/")))return admin;
 if(path==="/organization/review")return admin||["organization_finance","procurement_agent"].includes(org.role)||["approver","procurement_officer"].includes(org.procurement_role??"");
 return !path.startsWith("/operations");
}

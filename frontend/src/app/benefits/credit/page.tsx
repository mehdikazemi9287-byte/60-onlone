"use client";
import {useEffect,useState} from "react";
import {useAuth} from "@/lib/auth-context";
import {apiRequest} from "@/lib/api";
type Credit = {
  total_available: string;
  total_reserved: string;
  currency: string;
  allocations: {
    id: number;
    status: string;
    available?: string;
    available_minor: number;
    expires_at?: string;
    organization_name?: string;
  }[];
};

export default function Page(){const{token}=useAuth();return <Body key={token??"guest"}/>}
function Body(){const{token}=useAuth();const[credit,setCredit]=useState<Credit|null>(null),[error,setError]=useState(""),[retry,setRetry]=useState(0);useEffect(()=>{if(!token)return;const c=new AbortController();setError("");setCredit(null);apiRequest<Credit>("/me/credit",{token,signal:c.signal}).then(setCredit).catch(e=>{if(!c.signal.aborted)setError(e.message)});return()=>c.abort()},[token,retry]);return <main className="container-page py-6 space-y-4"><h1>اعتبار پرسنلی</h1>{error?<p role="alert">{error}<button onClick={()=>setRetry(v=>v+1)}>تلاش مجدد</button></p>:credit?(          <section className="space-y-5">
            <p>
              اعتبار قابل استفاده ثبت‌شده:{" "}
              <strong>{credit.total_available} ریال</strong>
            </p>
            <p>اعتبار رزروشده: {credit.total_reserved} ریال</p>
            <p>استفاده از اعتبار تابع شرایط تخصیص و تأیید سبد است.</p>
            {!credit.allocations.length && <p>تخصیص اعتباری ثبت نشده است.</p>}
            {credit.allocations.map((a) => (
              <article className="border rounded-xl p-4" key={a.id}>
                <p>
                  تخصیص {a.id} · {a.organization_name}
                </p>
                <p>
                  مانده ثبت‌شده:{" "}
                  {a.available ?? a.available_minor.toLocaleString("fa-IR")}{" "}
                  ریال
                </p>
                <p>وضعیت: {a.status}</p>
                {a.expires_at && (
                  <p>
                    اعتبار تا:{" "}
                    {new Date(a.expires_at).toLocaleDateString("fa-IR")}
                  </p>
                )}
              </article>
            ))}
          </section>):<p role="status">در حال دریافت اعتبار…</p>}</main>}

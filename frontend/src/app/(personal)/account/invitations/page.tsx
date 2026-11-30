"use client";
import {OrgInvitations} from "@/components/account/OrgInvitations";
import {useAuth} from "@/lib/auth-context";
export default function Page(){const{token}=useAuth();return token?<main className="container-page py-6"><h1>دعوت‌نامه‌های سازمانی</h1><OrgInvitations key={token} token={token}/></main>:null}

"use client";
import { useAuth } from "@/lib/auth-context";
import { SystemWatch } from "./SystemWatch";
/** Gateway / SMS / e-mail status on the settings page (Stitch 058): read-only, keys stay on the server. */
export default function SettingsServices() { const { token } = useAuth(); return token ? <div className="mt-5" dir="rtl"><SystemWatch token={token} only="services" /></div> : null; }

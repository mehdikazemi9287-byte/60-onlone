import Link from "next/link";
import AdminDirectory from "@/components/admin/AdminDirectory";
import SettingsServices from "@/components/admin/SettingsServices";
export default function Page(){return <><Link className="btn-primary" href="/admin/launch">راه‌اندازی فروش تواضع و یلدا</Link><AdminDirectory kind="settings"/><SettingsServices/></>}

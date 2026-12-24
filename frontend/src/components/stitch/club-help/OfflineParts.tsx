"use client";
// Live connection indicator for /offline (Stitch 88 «وضعیت اتصال»). Uses only navigator.onLine and
// the browser's online/offline events. SSR default = offline, because the service worker serves this
// page only when a navigation fails, and the page must make sense without JS.
import { useEffect, useState } from "react";
import { Wifi, WifiOff } from "lucide-react";

export function ConnectionStatus() {
  const [online, setOnline] = useState(false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3">
      <span className={"flex h-11 w-11 shrink-0 items-center justify-center rounded-xl " + (online ? "bg-[#E6F4EC] text-[#2F6B4F]" : "bg-[#FDECEF] text-[#B42318]")}>
        {online ? <Wifi className="h-5 w-5" aria-hidden /> : <WifiOff className="h-5 w-5" aria-hidden />}
      </span>
      <div>
        <p className="text-base font-black text-mm-text">{online ? "مرورگر دوباره به اینترنت وصل است" : "مرورگر به اینترنت وصل نیست"}</p>
        <p className="mt-0.5 text-sm text-mm-muted">{online ? "برای ادامه، «تلاش دوباره» را بزنید." : "وضعیت با وصل‌شدن اینترنت خودکار به‌روز می‌شود."}</p>
      </div>
    </div>
  );
}

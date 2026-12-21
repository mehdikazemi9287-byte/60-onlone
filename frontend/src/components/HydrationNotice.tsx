"use client";

import { useEffect, useRef } from "react";
import styles from "./HydrationNotice.module.css";

export function HydrationNotice() {
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice.current) notice.current.hidden = true;
  }, []);

  // CSS and native form navigation still work when the JS chunks never arrive.
  return (
    <>
      <noscript>برای استفاده از همه امکانات صفحه، جاوااسکریپت را فعال کنید.</noscript>
      <div ref={notice} className={styles.notice} role="alert">
        صفحه کامل بارگذاری نشد، دوباره تلاش کنید
        <form method="get">
          <button type="submit" className="underline">بارگذاری مجدد</button>
        </form>
      </div>
    </>
  );
}

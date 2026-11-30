"use client";
import Link from "next/link";
import { useModeAccess } from "@/lib/shopping-mode";

/** A signed-in member who already has access is pointed to their ONE entry (server rule: GET /me/shopping-access). */
export function BusinessMemberHint() {
  const access = useModeAccess();
  if (access.loading || (!access.org && !access.staff)) return null;
  return (
    <p className="mt-4 rounded-lg bg-white px-4 py-3 text-sm leading-7 text-mm-text ring-1 ring-mm-blue/15">
      {access.org
        ? <>حساب شما{access.orgName ? ` در ${access.orgName}` : ""} به پنل سازمان دسترسی دارد. <Link href="/org" className="font-bold text-mm-blue underline underline-offset-2">رفتن به پنل سازمان</Link></>
        : <>شما پرسنل{access.orgName ? ` ${access.orgName}` : " یک سازمان"} هستید. <Link href="/benefits" className="font-bold text-mm-blue underline underline-offset-2">مزایای پرسنل</Link></>}
    </p>
  );
}

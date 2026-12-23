"use client";
import type { ReactNode } from "react";
import PanelShell from "@/components/organization/PanelShell";
import { useAccountContexts } from "@/lib/account-contexts";
import { useAuth } from "@/lib/auth-context";

/** One organization panel: purchasing roles get the panel menu around their price list; everyone else the plain page. */
export default function OrgFrame({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { data } = useAccountContexts();
  if (user && data?.org_panels.length) return <PanelShell>{children}</PanelShell>;
  return (
    <div dir="rtl" className="container-page py-8 md:py-14">
      {children}
    </div>
  );
}

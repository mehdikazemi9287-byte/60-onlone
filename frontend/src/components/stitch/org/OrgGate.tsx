"use client";

// /org entry: signed-out visitors see the Stitch _8 portal landing (sign-in + benefits);
// signed-in users get the unchanged PanelShell (which still does all membership/role checks).
import PanelShell from "@/components/organization/PanelShell";
import { useAuth } from "@/lib/auth-context";
import OrgPortalLanding from "./OrgPortalLanding";

export default function OrgGate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (!loading && !user) return <OrgPortalLanding />;
  return <PanelShell>{children}</PanelShell>;
}

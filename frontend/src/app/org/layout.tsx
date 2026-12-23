import type { ReactNode } from "react";
import OrgFrame from "./OrgFrame";
export default function Layout({ children }: { children: ReactNode }) {
  return <OrgFrame>{children}</OrgFrame>;
}

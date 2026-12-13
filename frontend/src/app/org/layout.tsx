// Signed-out visitors see the Stitch _8 portal landing; signed-in users get the unchanged PanelShell.
import OrgGate from "@/components/stitch/org/OrgGate";
export default function Layout({children}:{children:React.ReactNode}){return <OrgGate>{children}</OrgGate>}

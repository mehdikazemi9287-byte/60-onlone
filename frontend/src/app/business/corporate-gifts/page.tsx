import { B2BLandingPage, b2bMetadata } from "@/components/b2b/B2BLandingPage";
import { B2B_LANDINGS } from "@/lib/b2b-landings";

const p = B2B_LANDINGS["corporate-gifts"];
export const metadata = b2bMetadata(p);
export default function Page() { return <B2BLandingPage p={p} />; }

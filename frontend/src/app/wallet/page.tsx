// Stitch 70 — staff credit + 60Coin (no personal top-up wallet exists yet). AccountPanel is no longer used here.
import { StaffWallet } from "@/components/stitch/personal-tools/StaffWallet";
export const metadata = { robots: { index: false, follow: false } };
export default function Page() {
  return <StaffWallet />;
}

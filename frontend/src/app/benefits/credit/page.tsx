// /benefits/credit — live route since 2026-11-28 (panels release; /wallet redirects here).
// Body = Stitch 70 StaffWallet (2026-11-29): staff credit allocations + transactions + 60Coin; a superset of
// the plain credit list that was live here (same GET /me/credit data, plus /me/credit/transactions and /me/loyalty).
import { StaffWallet } from "@/components/stitch/personal-tools/StaffWallet";
export const metadata = { robots: { index: false, follow: false } };
export default function Page() {
  return <StaffWallet />;
}

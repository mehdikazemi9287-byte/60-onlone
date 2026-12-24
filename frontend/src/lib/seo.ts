import type { Metadata } from "next";
/** Private/transactional pages (account, cart, checkout, auth, panels): never in search results. */
export const PRIVATE_PAGE: Metadata = { robots: { index: false, follow: false } };
/** Google Search Console HTML-tag verification code, set at build time on the server (.env, never committed).
 *  Rendered as <meta name="google-site-verification"> only when present. */
export const GSC_VERIFICATION = process.env.NEXT_PUBLIC_GSC_VERIFICATION?.trim() || undefined;

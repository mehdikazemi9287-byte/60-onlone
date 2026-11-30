"use client";
// Stitch 89 (wishlist tab). Wishlist lives in this browser only (lib/wishlist.ts); products come from the catalog API.
import { WishlistView } from "@/components/stitch/personal-tools/WishlistView";

export default function WishlistPage() {
  return <WishlistView />;
}

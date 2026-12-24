import "server-only";
import type { PackCatalog, Season } from "./orgcat";

const origin = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:8000";

/** Published seasonal catalogs (only published + visible packs; backend pack_catalog_archive_service). null = backend unreachable. */
export async function serverPackCatalogs(season?: string): Promise<{ items: PackCatalog[]; seasons: Season[] } | null> {
  try {
    const res = await fetch(origin + "/api/v1/storefront/pack-catalogs" + (season ? "?season=" + encodeURIComponent(season) : ""),
      { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

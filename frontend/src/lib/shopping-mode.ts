"use client";
// Three shopping modes (owner decision 2026-11-19): personal is the default for everyone. Since D-2026-11-29-2 only
// the modes the server grants (GET /me/shopping-access) are offered; entitled users switch freely and the last
// choice is remembered on this device only. Switching changes no server state. Each mode has its OWN cart on the
// server (migration 0084): lib/api.ts sends the active mode as X-Shopping-Mode on cart/checkout calls, and the server
// decides whether the user may use it. Employer credit and the welfare wallet apply only to the «پرسنل سازمان» cart.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";

export type ShoppingMode = "personal" | "staff" | "org";
export const MODES: { key: ShoppingMode; label: string; short: string }[] = [
  { key: "personal", label: "شخصی", short: "شخصی" },
  { key: "staff", label: "پرسنل سازمان", short: "پرسنل" },
  { key: "org", label: "سازمانی و عمده", short: "سازمانی" },
];
const KEY = "60online_shopping_mode";
const EVENT = "60online:shopping-mode";

function read(): ShoppingMode {
  try { const v = window.localStorage.getItem(KEY); if (v === "staff" || v === "org") return v; } catch {}
  return "personal";
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}

export function setShoppingMode(mode: ShoppingMode) {
  try { window.localStorage.setItem(KEY, mode); } catch {}
  window.dispatchEvent(new Event(EVENT));
  // The header badge and cart views re-read the cart of the newly active mode.
  window.dispatchEvent(new Event("60online:cart-changed"));
}

/** Raw stored choice — use useShoppingMode() for what the UI should show. */
function useStoredMode(): ShoppingMode {
  return useSyncExternalStore(subscribe, read, () => "personal" as ShoppingMode);
}

/**
 * Effective mode (owner decision D-2026-11-29-2 «پیش‌فرض شخصی؛ سازمانی بعد از ورود»): personal unless the server
 * says this signed-in user may use the stored mode. Guests, ordinary customers and users whose access is still
 * loading or failed to load see personal (fail closed). A user who lost the entitlement is moved back to personal
 * silently; nothing is cleared — each mode keeps its own cart on the server.
 */
export function useShoppingMode(): [ShoppingMode, (m: ShoppingMode) => void] {
  const stored = useStoredMode();
  const access = useModeAccess();
  const effective: ShoppingMode = stored !== "personal" && !access.loading && access.modes.includes(stored) ? stored : "personal";
  useEffect(() => {
    if (stored !== "personal" && !access.loading && !access.failed && !access.modes.includes(stored)) setShoppingMode("personal");
  }, [stored, access.loading, access.failed, access.modes]);
  return [effective, useCallback((m: ShoppingMode) => setShoppingMode(m), [])];
}

type Access = {
  default_mode: ShoppingMode;
  allowed_modes: ShoppingMode[];
  organizations: { id: number; display_name: string; role: string; org_purchasing: boolean }[];
  panels: { organization: boolean; benefits: boolean };
};
export type ModeAccess = {
  loading: boolean;
  signedIn: boolean;
  /** Modes the server allows this user right now (GET /me/shopping-access); always includes "personal". */
  modes: ShoppingMode[];
  /** Active member of an active organization (any role) — «پرسنل سازمان» mode and /benefits. */
  staff: boolean;
  /** Active purchasing role (admin / procurement / finance) — «سازمانی و عمده» mode, org panel, bulk/RFQ. */
  org: boolean;
  orgName: string | null;
  openPrograms: number;
  /** The access check itself failed (network/server): org UI stays hidden, but the stored choice is kept. */
  failed: boolean;
};
type Loaded = Omit<ModeAccess, "loading" | "signedIn">;
const CLOSED: Loaded = { modes: ["personal"], staff: false, org: false, orgName: null, openPrograms: 0, failed: false };
const FAILED: Loaded = { ...CLOSED, failed: true };

let cache: { token: string; value: Promise<Loaded> } | null = null;
function load(token: string) {
  if (cache?.token === token) return cache.value;
  const value = Promise.all([
    apiRequest<Access>("/me/shopping-access", { token }),
    apiRequest<{ items: { status: string }[] }>("/me/benefits", { token }).then((r) => r.items).catch(() => [] as { status: string }[]),
  ]).then(([a, programs]): Loaded => {
    const modes = MODES.map((m) => m.key).filter((m) => m === "personal" || a.allowed_modes.includes(m));
    const buyer = a.organizations.find((o) => o.org_purchasing);
    return { modes, staff: a.panels.benefits, org: a.panels.organization, orgName: (buyer ?? a.organizations[0])?.display_name ?? null,
      openPrograms: programs.filter((p) => p.status === "open").length, failed: false };
  }).catch(() => { if (cache?.token === token) cache = null; return FAILED; }); // fail closed; retried on next mount
  cache = { token, value };
  return value;
}

/** What the signed-in user may actually use in each mode (read-only, from the server's own rule). */
export function useModeAccess(): ModeAccess {
  const { token, loading: authLoading } = useAuth();
  const [state, setState] = useState<{ token: string; value: Loaded } | null>(null);
  useEffect(() => {
    let off = false;
    if (!token) return;
    load(token).then((v) => !off && setState({ token, value: v }));
    return () => { off = true; };
  }, [token]);
  const ready = state && state.token === token ? state.value : null;
  if (authLoading || (token && !ready)) return { loading: true, signedIn: !!token, ...CLOSED };
  return { loading: false, signedIn: !!token, ...(token && ready ? ready : CLOSED) };
}

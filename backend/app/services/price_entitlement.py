"""Who may see organization (B2B) prices and organization buying activity — one server-side rule.

Owner requirement (2026-11-29): personal and organizational buying are separate worlds. An ordinary person must not
see organization prices, nor learn how or whether an organization buys. Every public catalog surface asks this
module, never the client.

  wholesale («عمده»/B2B) — offers whose effective channel excludes retail, their base price, and
                           offer_price_tiers channel='organization' with organization_id NULL:
                           only (a) an active member with a PURCHASING role (shopping_mode.MANAGER_ROLES:
                           organization_admin, procurement_agent, organization_finance) of an ACTIVE organization,
                           (b) platform staff (users.role='admin' or an active staff_role_assignments row),
                           (c) the supplier that owns the offer (its own data).
  contract («قرارداد»)    — offer_price_tiers with organization_id set, on ANY channel: only purchasing-role
                           members of THAT organization.
  exact stock             — the exact available quantity changes when an organization reserves a bulk order, so
                           it is shown only to viewers entitled to wholesale (and the owning supplier); everyone
                           else gets stock_state only.

A plain ``employee`` gets what the staff program gives (benefit/welfare packs, own credit, retail prices) — never
wholesale or contract price lists. Fails closed: no/invalid token, inactive user, suspended organization → public.
"""
from __future__ import annotations

from dataclasses import dataclass

from app.services.shopping_mode import MANAGER_ROLES

PURCHASING_ROLES = MANAGER_ROLES


@dataclass(frozen=True)
class PriceViewer:
    user_id: int | None = None
    purchasing_org_ids: tuple = ()
    platform_staff: bool = False
    supplier_ids: tuple = ()

    @property
    def wholesale(self) -> bool:
        """May see wholesale (organization-channel, non-contract) prices of any seller."""
        return bool(self.purchasing_org_ids) or self.platform_staff

    def sees_wholesale_of(self, supplier_id) -> bool:
        return self.wholesale or (supplier_id is not None and int(supplier_id) in self.supplier_ids)

    def sees_contract(self, organization_id) -> bool:
        return organization_id is not None and int(organization_id) in self.purchasing_org_ids


PUBLIC = PriceViewer()


def from_org_ids(org_ids) -> PriceViewer:
    """Internal callers that already resolved PURCHASING organization ids (never raw membership ids)."""
    return PriceViewer(purchasing_org_ids=tuple(int(o) for o in (org_ids or ())))


def purchasing_org_ids(conn, user_id: int) -> tuple:
    marks = ",".join("?" * len(PURCHASING_ROLES))
    return tuple(int(r[0]) for r in conn.execute(
        f"""SELECT m.organization_id FROM organization_memberships m
            JOIN organizations o ON o.id = m.organization_id AND o.status = 'active'
            JOIN users u ON u.id = m.user_id AND u.is_active = 1
            WHERE m.user_id = ? AND m.status = 'active' AND m.role IN ({marks}) ORDER BY m.organization_id""",
        (user_id, *PURCHASING_ROLES)))


def resolve(conn, user: dict | None, *, staff_mfa_ok: bool = True) -> PriceViewer:
    """``user`` as deps.authenticate_request leaves it (an admin still pending MFA is already demoted to customer).
    ``staff_mfa_ok`` = a staff-role holder has passed the second factor where the platform requires it."""
    if not user:
        return PUBLIC
    uid = int(user["id"])
    staff = user.get("role") == "admin" if isinstance(user, dict) else False
    if not staff and staff_mfa_ok:
        try:
            staff = conn.execute("SELECT 1 FROM staff_role_assignments WHERE user_id=? AND revoked_at IS NULL LIMIT 1",
                                 (uid,)).fetchone() is not None
        except Exception:  # table absent on an old schema → not staff (fail closed)
            staff = False
    try:
        from app.services.access_admin_service import supplier_accounts
        suppliers = tuple(int(a["id"]) for a in supplier_accounts(conn, uid))
    except Exception:
        suppliers = ()
    return PriceViewer(user_id=uid, purchasing_org_ids=purchasing_org_ids(conn, uid), platform_staff=staff,
                       supplier_ids=suppliers)


def from_request() -> PriceViewer:
    """Viewer of the current request; no or invalid token → PUBLIC (never an error on a public page)."""
    from flask import g, request
    from app.core.deps import authenticate_request, get_db
    from app.core.errors import ApiError
    if not request.headers.get("Authorization"):
        return PUBLIC
    try:
        authenticate_request()
    except ApiError:
        return PUBLIC
    from app.core.deps import _mfa_required
    mfa_ok = not _mfa_required("staff", True) or bool(getattr(g, "token_mfa", False))
    with get_db().read_transaction() as conn:
        return resolve(conn, dict(g.current_user), staff_mfa_ok=mfa_ok)

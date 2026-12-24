"""Read-only panel discovery; never grants membership, credit, or case access.

Merge 2026-11-30 (live panels release + D-2026-11-29-2): ONE source of truth for "which modes and panels a user
has" — ``shopping_mode`` (``access`` / ``entitlements``). ``GET /me/contexts`` (this module) and
``GET /me/shopping-access`` (``shopping_mode.entitlements``) are both built from it, so they always agree:

* ``shopping_modes``  == ``entitlements()["modes"]`` (org mode only for MANAGER_ROLES; staff for any active member)
* ``staff``           == the organizations behind ``panels.benefits`` (every active membership role is staff-eligible)
* ``org_panels``      == the organizations behind ``panels.organization``: purchasing roles only (MANAGER_ROLES).
  A plain ``employee`` gets the benefits panel, not the organization panel (fail-closed; price_entitlement).
"""
from app.core import staff_access
from app.services import organization_operations_service, shopping_mode


def for_user(conn, user: dict, *, mfa_verified: bool, mfa_enforce: str,
             admin_mfa_pending: bool = False) -> dict:
    uid = user["id"]
    rows = conn.execute(
        """SELECT m.organization_id, o.display_name, m.role, m.procurement_role
           FROM organization_memberships m
           JOIN organizations o ON o.id = m.organization_id
           WHERE m.user_id = ? AND m.status = 'active' AND o.status = 'active'
           ORDER BY o.display_name, o.id""", (uid,),
    ).fetchall()
    staff_roles = ("employee",) + tuple(shopping_mode.MANAGER_ROLES)  # same role sets as shopping_mode.access
    # current_user's role already reflects the admin MFA step-up guard.
    is_admin = user["role"] == "admin"
    scoped_staff = bool(staff_access.active_staff_roles(conn, uid))
    admin_panel = not admin_mfa_pending and (
        is_admin or (scoped_staff and (mfa_enforce != "all" or mfa_verified))
    )
    return {
        "personal": True,
        "staff": [{"org_id": r["organization_id"], "name": r["display_name"]} for r in rows if r["role"] in staff_roles],
        "org_panels": [
            {"org_id": r["organization_id"], "name": r["display_name"],
             "role": r["role"], "procurement_role": r["procurement_role"]}
            for r in rows if r["role"] in shopping_mode.MANAGER_ROLES
        ],
        # Platform/staff roles do not substitute for an explicit internal mandate.
        "ops": bool(organization_operations_service.list_scopes(conn, uid)),
        "admin": admin_panel,
        "shopping_modes": {mode: shopping_mode.access(conn, uid, mode) for mode in shopping_mode.MODES},
    }

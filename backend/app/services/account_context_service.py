"""Read-only panel discovery; never grants membership, credit, or case access."""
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
    # current_user's role already reflects the admin MFA step-up guard.
    is_admin = user["role"] == "admin"
    scoped_staff = bool(staff_access.active_staff_roles(conn, uid))
    admin_panel = not admin_mfa_pending and (
        is_admin or (scoped_staff and (mfa_enforce != "all" or mfa_verified))
    )
    return {
        "personal": True,
        "staff": [{"org_id": r["organization_id"], "name": r["display_name"]} for r in rows],
        "org_panels": [
            {"org_id": r["organization_id"], "name": r["display_name"],
             "role": r["role"], "procurement_role": r["procurement_role"]}
            for r in rows
        ],
        # Platform/staff roles do not substitute for an explicit internal mandate.
        "ops": bool(organization_operations_service.list_scopes(conn, uid)),
        "admin": admin_panel,
        "shopping_modes": {mode: shopping_mode.access(conn, uid, mode) for mode in shopping_mode.MODES},
    }

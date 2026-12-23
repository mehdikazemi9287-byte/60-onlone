-- Two narrower catalogue roles: uploader (بارگذار کالا) prepares products, approver (تأییدکننده) publishes them.
-- SQLite cannot change a CHECK in place. The old table is kept under a new name, nothing is dropped but its indexes.
ALTER TABLE staff_role_assignments RENAME TO staff_role_assignments_v0083;
DROP INDEX IF EXISTS ux_staff_role_active;
DROP INDEX IF EXISTS ix_staff_role_user;
CREATE TABLE staff_role_assignments (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users(id),
    role        TEXT    NOT NULL CHECK (role IN ('finance','support','catalog','marketing','content','logistics','uploader','approver')),
    granted_by  INTEGER REFERENCES users(id),
    granted_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    reason      TEXT,
    revoked_by  INTEGER REFERENCES users(id),
    revoked_at  TEXT
);
INSERT INTO staff_role_assignments (id, user_id, role, granted_by, granted_at, reason, revoked_by, revoked_at)
SELECT id, user_id, role, granted_by, granted_at, reason, revoked_by, revoked_at FROM staff_role_assignments_v0083;
CREATE UNIQUE INDEX ux_staff_role_active ON staff_role_assignments(user_id, role) WHERE revoked_at IS NULL;
CREATE INDEX ix_staff_role_user ON staff_role_assignments(user_id);

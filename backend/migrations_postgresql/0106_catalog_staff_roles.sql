-- PostgreSQL twin of migrations/0106_catalog_staff_roles.sql: the CHECK is widened in place, rows are untouched.
DO $$
DECLARE
    cname TEXT;
BEGIN
    SELECT conname INTO cname FROM pg_constraint
    WHERE conrelid = 'staff_role_assignments'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%logistics%' LIMIT 1;
    IF cname IS NOT NULL THEN
        EXECUTE 'ALTER TABLE staff_role_assignments DROP CONSTRAINT ' || quote_ident(cname);
    END IF;
END;
$$;
ALTER TABLE staff_role_assignments ADD CONSTRAINT staff_role_assignments_role_check
    CHECK (role IN ('finance','support','catalog','marketing','content','logistics','uploader','approver'));

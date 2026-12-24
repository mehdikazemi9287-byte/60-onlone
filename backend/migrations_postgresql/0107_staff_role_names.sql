-- PostgreSQL twin of migrations/0107_staff_role_names.sql: the CHECK is replaced in place, rows are untouched.
ALTER TABLE staff_role_assignments DROP CONSTRAINT IF EXISTS staff_role_assignments_role_check;
ALTER TABLE staff_role_assignments ADD CONSTRAINT staff_role_assignments_role_check CHECK (length(role) BETWEEN 2 AND 40);

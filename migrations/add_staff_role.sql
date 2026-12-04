-- LOCAL-ONLY migration for vtcbooth-local.
--
-- Staff is represented as role = 'admin' and is_staff = 1. The existing role
-- CHECK constraint remains unchanged, and no Staff account is created here.

ALTER TABLE users
ADD COLUMN is_staff INTEGER NOT NULL DEFAULT 0
  CHECK (is_staff IN (0, 1))
  CHECK (role <> 'superadmin' OR is_staff = 0);

-- Verification queries; existing Admin and Super Admin rows should report
-- is_staff = 0. Expected: 3 users, 2 Admins (1 active, 1 inactive),
-- 1 active Super Admin, 0 Staff, and 1 session.
SELECT COUNT(*) AS user_count
FROM users;

SELECT role, is_staff, is_active, COUNT(*) AS user_count
FROM users
GROUP BY role, is_staff, is_active
ORDER BY role, is_staff, is_active;

SELECT COUNT(*) AS session_count
FROM sessions;

SELECT COUNT(*) AS app_settings_count
FROM app_settings;

PRAGMA foreign_key_check;

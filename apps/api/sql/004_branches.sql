-- ORTOMED 08.56.3: registry of work locations and canonical branch assignment.
-- Apply once against the existing "ortomed" database after 001_auth.sql.
-- Existing central shop is retained with its stable identifier "central".
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS om_branches (
 id text PRIMARY KEY,
 name text NOT NULL,
 city text NOT NULL DEFAULT '',
 address text NOT NULL DEFAULT '',
 type text NOT NULL CHECK (type IN ('central','branch')),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT om_branches_id_valid CHECK (id = 'central' OR id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
 CONSTRAINT om_branches_central_type CHECK ((id='central')=(type='central'))
);
INSERT INTO om_branches (id,name,city,address,type,is_active)
VALUES ('central','ORTOMED — Depozit Central','Bălți','','central',true)
ON CONFLICT (id) DO NOTHING;
-- Upgrade known legacy labels (the previous form accepted arbitrary text).
UPDATE auth_users
 SET branch_id='central',updated_at=now()
 WHERE lower(trim(branch_id)) IN ('depozit central','ortomed — depozit central','ortomed - depozit central','central');
-- Do NOT silently rewrite unknown labels. Show a clear diagnostic if any remain.
DO $$
DECLARE missing text;
BEGIN
 SELECT string_agg(DISTINCT u.branch_id, ', ') INTO missing
 FROM auth_users u LEFT JOIN om_branches b ON b.id=u.branch_id
 WHERE u.branch_id IS NOT NULL AND b.id IS NULL;
 IF missing IS NOT NULL THEN
  RAISE EXCEPTION 'Unknown branch IDs in auth_users: %. Create matching locations or correct assignments before applying this migration.', missing;
 END IF;
END $$;
ALTER TABLE auth_users ADD CONSTRAINT auth_users_branch_fk
 FOREIGN KEY (branch_id) REFERENCES om_branches(id) ON UPDATE RESTRICT ON DELETE RESTRICT;
CREATE INDEX IF NOT EXISTS auth_users_branch_index ON auth_users(branch_id) WHERE branch_id IS NOT NULL;
COMMIT;

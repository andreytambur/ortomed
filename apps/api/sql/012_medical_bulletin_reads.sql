-- ORTOMED 08.58.2: per-recipient explicit read acknowledgement.
-- Run after 011_medical_bulletins.sql in PostgreSQL 16 / database ortomed.
BEGIN;
ALTER TABLE om_medical_bulletin_recipients
 ADD COLUMN IF NOT EXISTS read_at timestamptz;
CREATE INDEX IF NOT EXISTS om_medical_bulletin_unread_idx
 ON om_medical_bulletin_recipients(doctor_id, bulletin_id)
 WHERE read_at IS NULL;
COMMIT;

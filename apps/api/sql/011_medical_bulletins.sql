-- ORTOMED 08.58.1. Apply once after 010_medical_referrals.sql.
-- Messages only: Telegram integration is NOT enabled. No patient details should be entered.
BEGIN;
CREATE TABLE IF NOT EXISTS om_medical_bulletins (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 product_id uuid NOT NULL REFERENCES om_products(id) ON DELETE RESTRICT,
 variant_id uuid REFERENCES om_product_variants(id) ON DELETE RESTRICT,
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 3 AND 160),
 message text NOT NULL CHECK(length(trim(message)) BETWEEN 5 AND 2000),
 reason text NOT NULL CHECK(reason IN ('availability','new_product','low_stock','other')),
 priority text NOT NULL CHECK(priority IN ('normal','important','urgent')),
 expires_at date,
 created_by uuid NOT NULL REFERENCES auth_users(id) ON DELETE RESTRICT,
 archived_at timestamptz,
 archived_by uuid REFERENCES auth_users(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT om_bulletin_archive_pair CHECK ((archived_at IS NULL)=(archived_by IS NULL))
);
CREATE TABLE IF NOT EXISTS om_medical_bulletin_recipients (
 bulletin_id uuid NOT NULL REFERENCES om_medical_bulletins(id) ON DELETE RESTRICT,
 doctor_id uuid NOT NULL REFERENCES om_medical_consultants(id) ON DELETE RESTRICT,
 PRIMARY KEY(bulletin_id,doctor_id)
);
CREATE INDEX IF NOT EXISTS om_bulletin_recent_idx ON om_medical_bulletins(created_at DESC);
CREATE INDEX IF NOT EXISTS om_bulletin_recipient_idx ON om_medical_bulletin_recipients(doctor_id,bulletin_id);
COMMIT;

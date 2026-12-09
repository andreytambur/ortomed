-- ORTOMED 08.61.0 - registration of marketing referral partners.
-- This migration does NOT attach commissions to orders or sales yet.
BEGIN;
CREATE TABLE IF NOT EXISTS om_marketing_partners (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name varchar(160) NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 160),
 referral_code varchar(24) NOT NULL UNIQUE CHECK (referral_code ~ '^[A-Z0-9]{8,24}$'),
 commission_percent numeric(5,2) NOT NULL CHECK (commission_percent >= 0 AND commission_percent <= 100),
 phone varchar(50),
 email varchar(254),
 social_url varchar(500),
 notes varchar(1000),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_marketing_partners_active_idx ON om_marketing_partners(is_active, name);
COMMENT ON TABLE om_marketing_partners IS 'Marketing partners; commission attribution and payout are implemented in later stages. No automatic accrual here.';
COMMIT;

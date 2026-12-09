-- ORTOMED 08.61.0.1: separate public referral slug and promotional identification code.
-- Run AFTER 018_marketing_partners.sql. No commissions or coupon discounts are activated.
BEGIN;
ALTER TABLE om_marketing_partners ADD COLUMN IF NOT EXISTS referral_slug varchar(64);
ALTER TABLE om_marketing_partners ADD COLUMN IF NOT EXISTS promo_code varchar(24);
-- Existing partners keep their internal referral_code; give them a stable public URL.
UPDATE om_marketing_partners
SET referral_slug = 'partner-' || left(replace(id::text,'-',''),12)
WHERE referral_slug IS NULL OR trim(referral_slug)='';
-- Existing partners also receive a separate recognizable promo code.
UPDATE om_marketing_partners
SET promo_code = 'ORTO' || upper(left(replace(id::text,'-',''),8))
WHERE promo_code IS NULL OR trim(promo_code)='';
ALTER TABLE om_marketing_partners ALTER COLUMN referral_slug SET NOT NULL;
ALTER TABLE om_marketing_partners ALTER COLUMN promo_code SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS om_marketing_partner_slug_unique ON om_marketing_partners (lower(referral_slug));
CREATE UNIQUE INDEX IF NOT EXISTS om_marketing_partner_promo_unique ON om_marketing_partners (upper(promo_code));
ALTER TABLE om_marketing_partners DROP CONSTRAINT IF EXISTS om_partner_referral_slug_format;
ALTER TABLE om_marketing_partners ADD CONSTRAINT om_partner_referral_slug_format CHECK(referral_slug ~ '^[a-z0-9][a-z0-9-]{2,63}$');
ALTER TABLE om_marketing_partners DROP CONSTRAINT IF EXISTS om_partner_promo_code_format;
ALTER TABLE om_marketing_partners ADD CONSTRAINT om_partner_promo_code_format CHECK(promo_code ~ '^[A-Z0-9]{4,24}$');
COMMENT ON COLUMN om_marketing_partners.referral_slug IS 'Public URL identifier used in https://ortomed.md/?ref=slug; tracking in 08.61.1';
COMMENT ON COLUMN om_marketing_partners.promo_code IS 'Separate promo identifier; does not grant a discount or trigger automatic rewards before 08.61.1';
COMMIT;

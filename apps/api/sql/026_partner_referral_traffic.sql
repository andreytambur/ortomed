-- ORTOMED 08.61.8 — aggregated, cookieless referral page views.
-- Counts visits to URLs containing ?ref=..., NOT unique people.
-- No IPs, user agents, cookies, device fingerprints or visitor identifiers stored.
BEGIN;
CREATE TABLE IF NOT EXISTS om_partner_referral_daily (
 partner_id uuid NOT NULL REFERENCES om_marketing_partners(id) ON DELETE CASCADE,
 day date NOT NULL,
 visits bigint NOT NULL DEFAULT 0 CHECK (visits >= 0),
 PRIMARY KEY (partner_id, day)
);
COMMENT ON TABLE om_partner_referral_daily IS 'Aggregated page visits; may contain repeated visits by the same person. Not a unique-person counter.';
COMMIT;

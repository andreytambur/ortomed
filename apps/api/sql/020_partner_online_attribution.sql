-- ORTOMED 08.61.1 — affiliate attribution of online orders only.
-- Execute after 018 and 019. No payout / commission accrual, no stock changes.
BEGIN;
CREATE TABLE IF NOT EXISTS om_partner_online_attributions (
  order_id uuid PRIMARY KEY REFERENCES om_online_orders(id) ON DELETE RESTRICT,
  partner_id uuid NOT NULL REFERENCES om_marketing_partners(id) ON DELETE RESTRICT,
  attribution_source varchar(12) NOT NULL CHECK(attribution_source IN ('link','promo')),
  submitted_code varchar(64) NOT NULL,
  percent_snapshot numeric(5,2) NOT NULL CHECK(percent_snapshot BETWEEN 0 AND 100),
  attributed_total numeric(14,2) NOT NULL CHECK(attributed_total >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_partner_online_attributions_partner_idx
  ON om_partner_online_attributions(partner_id,created_at DESC);
COMMENT ON TABLE om_partner_online_attributions IS
  'Attribution only. Neither this table nor an order creates a payable commission. Admin validates payment/completion/returns separately.';
COMMIT;

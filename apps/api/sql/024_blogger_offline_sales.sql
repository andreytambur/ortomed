-- ORTOMED 08.61.5 · Offline blogger promo attribution. Run after 023.
-- Stores an immutable rate snapshot. Refunds use the existing om_returns ledger.
BEGIN;
CREATE TABLE IF NOT EXISTS om_partner_offline_sales (
 sale_id uuid PRIMARY KEY REFERENCES om_sales(id) ON DELETE RESTRICT,
 partner_id uuid NOT NULL REFERENCES om_marketing_partners(id) ON DELETE RESTRICT,
 promo_code varchar(24) NOT NULL,
 percent_snapshot numeric(5,2) NOT NULL CHECK(percent_snapshot BETWEEN 0 AND 100),
 basis_total numeric(14,2) NOT NULL CHECK(basis_total >= 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_partner_offline_sales_partner_idx ON om_partner_offline_sales(partner_id,created_at DESC);
CREATE OR REPLACE VIEW om_partner_offline_commission_view AS
 SELECT a.sale_id,a.partner_id,a.promo_code,a.percent_snapshot,a.basis_total,s.branch_id,s.payment_method,a.created_at,
  COALESCE(ref.refund_total,0)::numeric(14,2) AS refunded_total,
  GREATEST(0,a.basis_total-COALESCE(ref.refund_total,0))::numeric(14,2) AS net_total,
  round(GREATEST(0,a.basis_total-COALESCE(ref.refund_total,0))*a.percent_snapshot/100,2)::numeric(14,2) AS commission
 FROM om_partner_offline_sales a JOIN om_sales s ON s.id=a.sale_id
 LEFT JOIN (SELECT sale_id,sum(amount) AS refund_total FROM om_returns GROUP BY sale_id) ref ON ref.sale_id=a.sale_id;
COMMENT ON VIEW om_partner_offline_commission_view IS 'Live estimated offline commissions net of customer returns; not proof of payout.';
COMMIT;

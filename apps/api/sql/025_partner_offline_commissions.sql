-- ORTOMED 08.61.6 · POS commissions, approval, payout, refund reconciliation.
-- Apply AFTER 024_blogger_offline_sales.sql. Idempotent: no existing sale data removed.
BEGIN;
CREATE TABLE IF NOT EXISTS om_partner_offline_commissions (
 sale_id uuid PRIMARY KEY REFERENCES om_partner_offline_sales(sale_id) ON DELETE RESTRICT,
 partner_id uuid NOT NULL REFERENCES om_marketing_partners(id) ON DELETE RESTRICT,
 state text NOT NULL DEFAULT 'estimated' CHECK (state IN ('estimated','approved','paid','void')),
 approved_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (approved_amount>=0),
 paid_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (paid_amount>=0),
 approved_by uuid REFERENCES auth_users(id) ON DELETE SET NULL,
 approved_at timestamptz,
 paid_by uuid REFERENCES auth_users(id) ON DELETE SET NULL,
 paid_at timestamptz,
 void_by uuid REFERENCES auth_users(id) ON DELETE SET NULL,
 void_at timestamptz,
 note text,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_partner_offline_commissions_partner_idx ON om_partner_offline_commissions(partner_id,created_at DESC);
-- Previous POS sales: created only as estimates; never backfill them as approved/paid.
INSERT INTO om_partner_offline_commissions(sale_id,partner_id)
 SELECT sale_id,partner_id FROM om_partner_offline_sales ON CONFLICT(sale_id) DO NOTHING;
CREATE OR REPLACE FUNCTION om_partner_offline_commission_created() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO om_partner_offline_commissions(sale_id,partner_id) VALUES(NEW.sale_id,NEW.partner_id)
 ON CONFLICT(sale_id) DO NOTHING;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_partner_offline_commission_created ON om_partner_offline_sales;
CREATE TRIGGER trg_partner_offline_commission_created AFTER INSERT ON om_partner_offline_sales
 FOR EACH ROW EXECUTE FUNCTION om_partner_offline_commission_created();
-- A return on an approved commission invalidates approval (new amount requires re-check).
-- A return after payout never rewrites the payment: show the amount requiring reconciliation.
CREATE OR REPLACE FUNCTION om_partner_offline_commission_refunded() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE om_partner_offline_commissions SET state='estimated',approved_amount=0,
  approved_by=NULL,approved_at=NULL,updated_at=now(),
  note='Retur ulterior: revizuirea comisionului este obligatorie.'
 WHERE sale_id=NEW.sale_id AND state='approved';
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_partner_offline_commission_refunded ON om_returns;
CREATE TRIGGER trg_partner_offline_commission_refunded AFTER INSERT ON om_returns
 FOR EACH ROW EXECUTE FUNCTION om_partner_offline_commission_refunded();
-- Single DB view is the source for admin/cabinet/Telegram, including return adjustments.
CREATE OR REPLACE VIEW om_partner_offline_finance_view AS
 SELECT v.sale_id,v.partner_id,v.promo_code,v.percent_snapshot,v.basis_total,v.branch_id,
  v.payment_method,v.created_at,v.refunded_total,v.net_total,v.commission,
  f.state,f.approved_amount,f.paid_amount,f.approved_at,f.paid_at,f.note,
  GREATEST(0,f.paid_amount-v.commission)::numeric(14,2) AS overpaid_amount
 FROM om_partner_offline_commission_view v
 JOIN om_partner_offline_commissions f ON f.sale_id=v.sale_id;
COMMENT ON VIEW om_partner_offline_finance_view IS 'Calculated net commission, approval and actual payout are distinct; overpaid amount flags later refunds.';
COMMIT;

-- ORTOMED 08.61.3: affiliate accrual ledger for completed online orders.
-- Run ONCE after 018, 019, 020 and 021. Non-destructive.
-- 'estimated' is visible as accrued but NOT a verified payment or payable debt.
BEGIN;
CREATE TABLE IF NOT EXISTS om_partner_commissions (
 order_id uuid PRIMARY KEY REFERENCES om_online_orders(id) ON DELETE RESTRICT,
 partner_id uuid NOT NULL REFERENCES om_marketing_partners(id) ON DELETE RESTRICT,
 percent_snapshot numeric(5,2) NOT NULL CHECK(percent_snapshot BETWEEN 0 AND 100),
 basis_total numeric(14,2) NOT NULL CHECK(basis_total>=0),
 amount numeric(14,2) NOT NULL CHECK(amount>=0),
 state text NOT NULL DEFAULT 'estimated' CHECK(state IN ('estimated','approved','paid','void')),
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
CREATE INDEX IF NOT EXISTS om_partner_commissions_partner_idx ON om_partner_commissions(partner_id,created_at DESC);
CREATE OR REPLACE FUNCTION om_accrue_partner_online_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.status='completed' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM 'completed') THEN
  INSERT INTO om_partner_commissions(order_id,partner_id,percent_snapshot,basis_total,amount)
  SELECT NEW.id,a.partner_id,a.percent_snapshot,NEW.total,round(NEW.total*a.percent_snapshot/100,2)
  FROM om_partner_online_attributions a WHERE a.order_id=NEW.id
  ON CONFLICT(order_id) DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_om_partner_online_accrual ON om_online_orders;
CREATE TRIGGER trg_om_partner_online_accrual AFTER INSERT OR UPDATE OF status ON om_online_orders
FOR EACH ROW EXECUTE FUNCTION om_accrue_partner_online_order();
-- Backfill orders already completed, e.g. test order #4. Idempotent.
INSERT INTO om_partner_commissions(order_id,partner_id,percent_snapshot,basis_total,amount)
SELECT o.id,a.partner_id,a.percent_snapshot,o.total,round(o.total*a.percent_snapshot/100,2)
FROM om_online_orders o JOIN om_partner_online_attributions a ON a.order_id=o.id
WHERE o.status='completed' ON CONFLICT(order_id) DO NOTHING;
COMMENT ON TABLE om_partner_commissions IS 'Marketing partner accrual; estimated != paid. An admin confirms customer payment before approval, and records payout separately. Refund reconciliation is manual until integrated with financial sales.';
COMMIT;

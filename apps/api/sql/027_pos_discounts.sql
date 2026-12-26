-- ORTOMED POS discounts. Run once on the database BEFORE deploying discount-enabled API.
-- Additive migration. Historical sales retain original full-price amounts (discount = 0).
-- Original-price columns remain nullable during deployment to keep the old API compatible until restart.
BEGIN;
ALTER TABLE om_sales ADD COLUMN IF NOT EXISTS original_total numeric(14,2);
ALTER TABLE om_sales ADD COLUMN IF NOT EXISTS discount_total numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE om_sales ADD COLUMN IF NOT EXISTS discount_type text;
ALTER TABLE om_sales ADD COLUMN IF NOT EXISTS discount_value numeric(14,2);
UPDATE om_sales SET original_total=total WHERE original_total IS NULL;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='om_sales_discount_totals_check' AND conrelid='om_sales'::regclass) THEN
  ALTER TABLE om_sales ADD CONSTRAINT om_sales_discount_totals_check CHECK(original_total IS NULL OR (original_total>=total AND discount_total>=0 AND original_total-total=discount_total)) NOT VALID;
 END IF;
END $$;
ALTER TABLE om_sales VALIDATE CONSTRAINT om_sales_discount_totals_check;
ALTER TABLE om_sale_items ADD COLUMN IF NOT EXISTS original_unit_price numeric(14,2);
ALTER TABLE om_sale_items ADD COLUMN IF NOT EXISTS original_subtotal numeric(14,2);
ALTER TABLE om_sale_items ADD COLUMN IF NOT EXISTS discount_amount numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE om_sale_items ADD COLUMN IF NOT EXISTS discount_type text;
ALTER TABLE om_sale_items ADD COLUMN IF NOT EXISTS discount_value numeric(14,2);
UPDATE om_sale_items SET original_unit_price=unit_price WHERE original_unit_price IS NULL;
UPDATE om_sale_items SET original_subtotal=subtotal WHERE original_subtotal IS NULL;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='om_sale_items_discount_check' AND conrelid='om_sale_items'::regclass) THEN
  ALTER TABLE om_sale_items ADD CONSTRAINT om_sale_items_discount_check CHECK(original_subtotal IS NULL OR (original_subtotal>=subtotal AND discount_amount>=0 AND original_subtotal-subtotal=discount_amount)) NOT VALID;
 END IF;
END $$;
ALTER TABLE om_sale_items VALIDATE CONSTRAINT om_sale_items_discount_check;
-- A fully discounted item can be returned to inventory without a financial refund.
ALTER TABLE om_returns DROP CONSTRAINT IF EXISTS om_returns_amount_check;
ALTER TABLE om_returns ADD CONSTRAINT om_returns_amount_check CHECK(amount>=0);
ALTER TABLE om_return_items DROP CONSTRAINT IF EXISTS om_return_items_subtotal_check;
ALTER TABLE om_return_items ADD CONSTRAINT om_return_items_subtotal_check CHECK(subtotal>=0);
COMMIT;

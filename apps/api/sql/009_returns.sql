-- ORTOMED 08.57.4. Apply ONCE after 008_sales.sql. No changes to historic sales.
BEGIN;
CREATE TABLE IF NOT EXISTS om_returns (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 sale_id uuid NOT NULL REFERENCES om_sales(id) ON DELETE RESTRICT,
 branch_id text NOT NULL REFERENCES om_branches(id) ON DELETE RESTRICT,
 shift_id uuid NOT NULL REFERENCES om_cash_shifts(id) ON DELETE RESTRICT,
 operator_id uuid NOT NULL REFERENCES auth_users(id) ON DELETE RESTRICT,
 refund_method text NOT NULL CHECK(refund_method IN ('cash','card','bank')),
 amount numeric(14,2) NOT NULL CHECK(amount>0),
 reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 500),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_returns_sale_idx ON om_returns(sale_id,created_at DESC);
CREATE INDEX IF NOT EXISTS om_returns_shift_idx ON om_returns(shift_id,created_at DESC);
CREATE INDEX IF NOT EXISTS om_returns_branch_idx ON om_returns(branch_id,created_at DESC);
CREATE TABLE IF NOT EXISTS om_return_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 return_id uuid NOT NULL REFERENCES om_returns(id) ON DELETE RESTRICT,
 sale_item_id uuid NOT NULL REFERENCES om_sale_items(id) ON DELETE RESTRICT,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000000),
 unit_price numeric(14,2) NOT NULL CHECK(unit_price>=0),
 subtotal numeric(14,2) NOT NULL CHECK(subtotal>0),
 UNIQUE(return_id,sale_item_id)
);
CREATE INDEX IF NOT EXISTS om_return_items_sale_item_idx ON om_return_items(sale_item_id);
COMMIT;

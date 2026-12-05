-- ORTOMED 08.57.3: server-side retail sales. Apply after 007_transfers.sql, once.
-- Does not import DEMO orders, transactions or inventory.
BEGIN;
CREATE TABLE IF NOT EXISTS om_sales (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 branch_id text NOT NULL REFERENCES om_branches(id) ON DELETE RESTRICT,
 shift_id uuid NOT NULL REFERENCES om_cash_shifts(id) ON DELETE RESTRICT,
 seller_id uuid NOT NULL REFERENCES auth_users(id) ON DELETE RESTRICT,
 payment_method text NOT NULL CHECK(payment_method IN ('cash','card','bank')),
 total numeric(14,2) NOT NULL CHECK(total>0),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_sales_shift_created_idx ON om_sales(shift_id,created_at DESC);
CREATE INDEX IF NOT EXISTS om_sales_branch_created_idx ON om_sales(branch_id,created_at DESC);
CREATE TABLE IF NOT EXISTS om_sale_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sale_id uuid NOT NULL REFERENCES om_sales(id) ON DELETE RESTRICT,
 variant_id uuid NOT NULL REFERENCES om_product_variants(id) ON DELETE RESTRICT,
 sku text NOT NULL,
 product_name text NOT NULL,
 size text NOT NULL,
 side text NOT NULL,
 quantity integer NOT NULL CHECK(quantity>0 AND quantity<=1000000),
 unit_price numeric(14,2) NOT NULL CHECK(unit_price>=0),
 subtotal numeric(14,2) NOT NULL CHECK(subtotal>=0),
 UNIQUE(sale_id,variant_id)
);
CREATE INDEX IF NOT EXISTS om_sale_items_sale_idx ON om_sale_items(sale_id);
COMMIT;

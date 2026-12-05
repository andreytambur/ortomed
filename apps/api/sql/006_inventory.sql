-- ORTOMED 08.57.1. Apply once to PostgreSQL 16 database ortomed, AFTER 005_cash_shifts.sql.
-- Does not import or modify DEMO/localStorage inventory, sales, or cash shifts.
BEGIN;
CREATE TABLE IF NOT EXISTS om_products (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 sku text NOT NULL UNIQUE CHECK(length(sku) BETWEEN 1 AND 64),
 name text NOT NULL CHECK(length(name) BETWEEN 2 AND 240),
 category text NOT NULL DEFAULT '',
 purchase_price numeric(14,2) NOT NULL DEFAULT 0 CHECK(purchase_price>=0),
 retail_price numeric(14,2) NOT NULL DEFAULT 0 CHECK(retail_price>=0),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS om_product_variants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 product_id uuid NOT NULL REFERENCES om_products(id) ON DELETE RESTRICT,
 size text NOT NULL DEFAULT 'Universal' CHECK(length(size) BETWEEN 1 AND 60),
 side text NOT NULL DEFAULT 'Universal' CHECK(side IN ('L','R','Universal')),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(product_id,size,side),
 UNIQUE(id,product_id)
);
CREATE INDEX IF NOT EXISTS om_product_variants_product_idx ON om_product_variants(product_id);
CREATE TABLE IF NOT EXISTS om_inventory (
 branch_id text NOT NULL REFERENCES om_branches(id) ON DELETE RESTRICT,
 variant_id uuid NOT NULL REFERENCES om_product_variants(id) ON DELETE RESTRICT,
 quantity integer NOT NULL DEFAULT 0 CHECK(quantity>=0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(branch_id,variant_id)
);
CREATE INDEX IF NOT EXISTS om_inventory_variant_idx ON om_inventory(variant_id);
CREATE TABLE IF NOT EXISTS om_inventory_adjustments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 branch_id text NOT NULL REFERENCES om_branches(id) ON DELETE RESTRICT,
 variant_id uuid NOT NULL REFERENCES om_product_variants(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth_users(id) ON DELETE RESTRICT,
 delta integer NOT NULL CHECK(delta<>0),
 before_quantity integer NOT NULL CHECK(before_quantity>=0),
 after_quantity integer NOT NULL CHECK(after_quantity>=0),
 reason text NOT NULL CHECK(length(reason) BETWEEN 3 AND 500),
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT om_inventory_adjustment_math CHECK(after_quantity=before_quantity+delta)
);
CREATE INDEX IF NOT EXISTS om_inventory_adjustments_recent ON om_inventory_adjustments(branch_id,created_at DESC);
COMMIT;

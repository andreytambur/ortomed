-- ORTOMED 08.60.1. Apply ONCE to PostgreSQL 16 database ortomed, after 013_telegram_medical.sql.
-- Does not touch DEMO/localStorage data, inventory, cash shifts or medical payroll.
BEGIN;
CREATE TABLE IF NOT EXISTS om_online_orders (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 request_id uuid NOT NULL UNIQUE,
 order_number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','stock_checked','assigned','shipped','completed','cancelled')),
 origin_branch_id text NOT NULL DEFAULT 'central' REFERENCES om_branches(id) ON DELETE RESTRICT,
 assigned_branch_id text REFERENCES om_branches(id) ON DELETE RESTRICT,
 customer_kind text NOT NULL CHECK(customer_kind IN ('person','company')),
 customer_name text NOT NULL CHECK(length(customer_name) BETWEEN 2 AND 180),
 customer_phone text NOT NULL CHECK(length(customer_phone) BETWEEN 8 AND 32),
 customer_email text NOT NULL CHECK(length(customer_email) BETWEEN 3 AND 160),
 company_name text NOT NULL DEFAULT '',
 company_idno text NOT NULL DEFAULT '',
 company_address text NOT NULL DEFAULT '',
 delivery_method text NOT NULL CHECK(delivery_method IN ('pickup','address','courier')),
 delivery_city text NOT NULL DEFAULT '',
 delivery_street text NOT NULL DEFAULT '',
 delivery_building text NOT NULL DEFAULT '',
 delivery_postcode text NOT NULL DEFAULT '',
 payment_method text NOT NULL CHECK(payment_method IN ('cod','bank','store')),
 customer_note text NOT NULL DEFAULT '' CHECK(length(customer_note)<=500),
 subtotal numeric(14,2) NOT NULL CHECK(subtotal>=0),
 total numeric(14,2) NOT NULL CHECK(total>=0),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_online_orders_status_time_idx ON om_online_orders(status,created_at DESC);
CREATE INDEX IF NOT EXISTS om_online_orders_customer_time_idx ON om_online_orders(customer_email,created_at DESC);
CREATE TABLE IF NOT EXISTS om_online_order_items (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES om_online_orders(id) ON DELETE RESTRICT,
 variant_id uuid NOT NULL REFERENCES om_product_variants(id) ON DELETE RESTRICT,
 sku text NOT NULL,
 product_name text NOT NULL,
 size text NOT NULL,
 side text NOT NULL,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 1000),
 unit_price numeric(14,2) NOT NULL CHECK(unit_price>=0),
 subtotal numeric(14,2) NOT NULL CHECK(subtotal>=0),
 UNIQUE(order_id,variant_id)
);
CREATE INDEX IF NOT EXISTS om_online_order_items_order_idx ON om_online_order_items(order_id);
COMMIT;

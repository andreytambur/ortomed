-- ORTOMED 08.60.2. PostgreSQL 16, database ortomed. Run after 014_online_orders.sql.
-- Online order editing only; does not alter stock, shifts, sales or payments.
BEGIN;
ALTER TABLE om_online_orders ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS om_online_order_history (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL REFERENCES om_online_orders(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth_users(id) ON DELETE RESTRICT,
 action text NOT NULL CHECK(action IN ('edited')),
 before_data jsonb NOT NULL,
 after_data jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_online_order_history_order_date_idx ON om_online_order_history(order_id,created_at DESC);
COMMIT;

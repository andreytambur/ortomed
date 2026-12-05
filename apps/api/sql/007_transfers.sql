-- ORTOMED 08.57.2. Apply once after 006_inventory.sql to PostgreSQL database ortomed.
-- Movements are not imported from DEMO. Dispatch deducts source stock; receipt credits destination stock.
BEGIN;
CREATE TABLE IF NOT EXISTS om_stock_transfers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 source_branch_id text NOT NULL REFERENCES om_branches(id) ON DELETE RESTRICT,
 destination_branch_id text NOT NULL REFERENCES om_branches(id) ON DELETE RESTRICT,
 variant_id uuid NOT NULL REFERENCES om_product_variants(id) ON DELETE RESTRICT,
 quantity integer NOT NULL CHECK(quantity > 0 AND quantity <= 1000000),
 status text NOT NULL DEFAULT 'in_transit' CHECK(status IN ('in_transit','received','cancelled')),
 note text NOT NULL DEFAULT '' CHECK(length(note)<=500),
 created_by uuid NOT NULL REFERENCES auth_users(id) ON DELETE RESTRICT,
 received_by uuid REFERENCES auth_users(id) ON DELETE RESTRICT,
 cancelled_by uuid REFERENCES auth_users(id) ON DELETE RESTRICT,
 dispatched_at timestamptz NOT NULL DEFAULT now(),
 received_at timestamptz,
 cancelled_at timestamptz,
 CONSTRAINT om_stock_transfers_different CHECK(source_branch_id <> destination_branch_id),
 CONSTRAINT om_stock_transfers_completion CHECK (
  (status='in_transit' AND received_by IS NULL AND received_at IS NULL AND cancelled_by IS NULL AND cancelled_at IS NULL) OR
  (status='received' AND received_by IS NOT NULL AND received_at IS NOT NULL AND cancelled_by IS NULL AND cancelled_at IS NULL) OR
  (status='cancelled' AND cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL AND received_by IS NULL AND received_at IS NULL)
 )
);
CREATE INDEX IF NOT EXISTS om_stock_transfers_source_recent ON om_stock_transfers(source_branch_id,dispatched_at DESC);
CREATE INDEX IF NOT EXISTS om_stock_transfers_destination_recent ON om_stock_transfers(destination_branch_id,dispatched_at DESC);
CREATE INDEX IF NOT EXISTS om_stock_transfers_transit ON om_stock_transfers(status,dispatched_at DESC) WHERE status='in_transit';
COMMIT;

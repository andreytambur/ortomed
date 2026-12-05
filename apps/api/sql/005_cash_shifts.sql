-- ORTOMED 08.57.0: secured cashier shifts; run ONCE in PostgreSQL ortomed after 004_branches.sql.
-- Demo localStorage sales are NOT imported; there is no sales integration in this stage.
BEGIN;
CREATE TABLE IF NOT EXISTS om_cash_shifts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 branch_id text NOT NULL REFERENCES om_branches(id) ON UPDATE RESTRICT ON DELETE RESTRICT,
 opened_by uuid NOT NULL REFERENCES auth_users(id) ON DELETE RESTRICT,
 opened_at timestamptz NOT NULL DEFAULT now(),
 opening_cash numeric(14,2) NOT NULL CHECK (opening_cash>=0),
 status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
 closed_by uuid REFERENCES auth_users(id) ON DELETE RESTRICT,
 closed_at timestamptz,
 counted_cash numeric(14,2) CHECK (counted_cash>=0),
 expected_cash numeric(14,2),
 difference_cash numeric(14,2),
 closing_note text NOT NULL DEFAULT '',
 CONSTRAINT om_cash_shift_closure CHECK (
  (status='open' AND closed_by IS NULL AND closed_at IS NULL AND counted_cash IS NULL AND expected_cash IS NULL AND difference_cash IS NULL)
  OR (status='closed' AND closed_by IS NOT NULL AND closed_at IS NOT NULL AND counted_cash IS NOT NULL AND expected_cash IS NOT NULL AND difference_cash IS NOT NULL)
 )
);
CREATE UNIQUE INDEX IF NOT EXISTS om_one_open_shift_per_branch ON om_cash_shifts(branch_id) WHERE status='open';
CREATE INDEX IF NOT EXISTS om_cash_shift_branch_history ON om_cash_shifts(branch_id,opened_at DESC);
CREATE TABLE IF NOT EXISTS om_cash_movements (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 shift_id uuid NOT NULL REFERENCES om_cash_shifts(id) ON DELETE RESTRICT,
 branch_id text NOT NULL REFERENCES om_branches(id) ON DELETE RESTRICT,
 actor_id uuid NOT NULL REFERENCES auth_users(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('deposit','withdrawal')),
 amount numeric(14,2) NOT NULL CHECK(amount>0),
 note text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_cash_movements_shift ON om_cash_movements(shift_id,created_at);
COMMIT;

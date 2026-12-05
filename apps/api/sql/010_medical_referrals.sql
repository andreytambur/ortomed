-- ORTOMED 08.58.0. Apply ONCE after 009_returns.sql.
-- Medical collaborators are officially employed consultants; the computed amount
-- is an ESTIMATE of the variable salary component, not a bank payment/payroll run.
BEGIN;
CREATE TABLE IF NOT EXISTS om_medical_consultants (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK(length(trim(name)) BETWEEN 2 AND 160),
 specialization text NOT NULL DEFAULT '' CHECK(length(specialization)<=160),
 percent numeric(5,2) NOT NULL DEFAULT 0 CHECK(percent>=0 AND percent<=100),
 is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE om_sales ADD COLUMN IF NOT EXISTS doctor_id uuid REFERENCES om_medical_consultants(id) ON DELETE RESTRICT;
ALTER TABLE om_sales ADD COLUMN IF NOT EXISTS doctor_percent numeric(5,2) CHECK(doctor_percent>=0 AND doctor_percent<=100);
ALTER TABLE om_sales ADD CONSTRAINT om_sales_doctor_pair CHECK ((doctor_id IS NULL) = (doctor_percent IS NULL));
CREATE INDEX IF NOT EXISTS om_sales_doctor_idx ON om_sales(doctor_id,created_at DESC) WHERE doctor_id IS NOT NULL;
COMMIT;

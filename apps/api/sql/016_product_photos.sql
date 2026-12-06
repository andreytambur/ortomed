-- ORTOMED 08.59.6: one verified photo per live PostgreSQL product.
-- Run in ortomed database after 006_inventory.sql. Safe to run again.
BEGIN;
CREATE TABLE IF NOT EXISTS om_product_photos (
 product_id uuid PRIMARY KEY REFERENCES om_products(id) ON DELETE CASCADE,
 mime_type text NOT NULL CHECK(mime_type IN ('image/jpeg','image/png','image/webp')),
 image_data bytea NOT NULL CHECK(octet_length(image_data) BETWEEN 1 AND 2097152),
 updated_by uuid REFERENCES auth_users(id) ON DELETE SET NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;

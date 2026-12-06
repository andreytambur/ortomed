-- ORTOMED 08.60.5.1: additional photos, primary photo stays in om_product_photos.
-- Execute once in pgAdmin against the existing ortomed database.
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE TABLE IF NOT EXISTS om_product_gallery (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 product_id uuid NOT NULL REFERENCES om_products(id) ON DELETE CASCADE,
 mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
 image_data bytea NOT NULL CHECK (octet_length(image_data) BETWEEN 1 AND 2097152),
 sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
 created_by uuid REFERENCES auth_users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_product_gallery_product_sort_idx
 ON om_product_gallery(product_id,sort_order,created_at,id);
COMMIT;

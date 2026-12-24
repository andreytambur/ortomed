-- ORTOMED: administrator notification via existing Telegram worker.
-- Apply once to the same PostgreSQL database as apps/api (psql -v ON_ERROR_STOP=1).
BEGIN;
CREATE TABLE IF NOT EXISTS om_telegram_admin_links (
 auth_user_id uuid PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE,
 telegram_user_id bigint NOT NULL UNIQUE,
 chat_id bigint NOT NULL UNIQUE,
 linked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS om_telegram_admin_codes (
 auth_user_id uuid PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE,
 code_hash text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS om_telegram_admin_order_notifications (
 id bigserial PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES om_online_orders(id) ON DELETE CASCADE,
 auth_user_id uuid NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
 state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','sent')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts >= 0),
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz,
 UNIQUE(order_id,auth_user_id)
);
CREATE INDEX IF NOT EXISTS om_admin_order_notifications_due_idx
 ON om_telegram_admin_order_notifications(next_attempt_at,id) WHERE state='pending';
-- Backfill orders from the last day for an administrator who was active when the feature launched.
-- This is deliberately NOT performed automatically to avoid unwanted historical messages.
COMMIT;

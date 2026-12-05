-- ORTOMED 08.59.1: Telegram linking and outbound medical notifications.
-- Run after 012_medical_bulletin_reads.sql; safe for existing business data.
BEGIN;
CREATE TABLE IF NOT EXISTS om_telegram_doctor_links (
 doctor_id uuid PRIMARY KEY REFERENCES om_medical_consultants(id) ON DELETE RESTRICT,
 auth_user_id uuid NOT NULL UNIQUE REFERENCES auth_users(id) ON DELETE RESTRICT,
 chat_id bigint NOT NULL UNIQUE,
 telegram_user_id bigint NOT NULL UNIQUE,
 linked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS om_telegram_link_codes (
 auth_user_id uuid PRIMARY KEY REFERENCES auth_users(id) ON DELETE CASCADE,
 code_hash text NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS om_telegram_notifications (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 doctor_id uuid NOT NULL REFERENCES om_medical_consultants(id) ON DELETE RESTRICT,
 kind text NOT NULL CHECK(kind IN ('sale','bulletin')),
 source_id uuid NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sent')),
 attempts integer NOT NULL DEFAULT 0,
 next_attempt_at timestamptz NOT NULL DEFAULT now(),
 sent_at timestamptz,
 UNIQUE(doctor_id,kind,source_id)
);
CREATE INDEX IF NOT EXISTS om_telegram_notifications_pending
 ON om_telegram_notifications(next_attempt_at,id) WHERE state='pending';
CREATE TABLE IF NOT EXISTS om_telegram_runtime (
 name text PRIMARY KEY,
 last_update_id bigint NOT NULL DEFAULT 0
);
INSERT INTO om_telegram_runtime(name,last_update_id) VALUES ('poller',0) ON CONFLICT DO NOTHING;
COMMIT;

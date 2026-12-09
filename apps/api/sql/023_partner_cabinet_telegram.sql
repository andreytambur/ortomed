-- ORTOMED 08.61.4: independent partner sign-in, Telegram linking and partner bulletins.
-- Run after 018..022 on LOCAL database first. No change to doctor authentication.
BEGIN;
CREATE TABLE IF NOT EXISTS om_partner_accounts (
 partner_id uuid PRIMARY KEY REFERENCES om_marketing_partners(id) ON DELETE CASCADE,
 password_hash text,
 invite_hash char(64) UNIQUE,
 invite_expires_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS om_partner_sessions (
 token_hash char(64) PRIMARY KEY,
 partner_id uuid NOT NULL REFERENCES om_marketing_partners(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS om_partner_sessions_expiry_idx ON om_partner_sessions(expires_at);
CREATE TABLE IF NOT EXISTS om_partner_telegram_codes (
 partner_id uuid PRIMARY KEY REFERENCES om_marketing_partners(id) ON DELETE CASCADE,
 code_hash char(64) NOT NULL UNIQUE,
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS om_partner_telegram_links (
 partner_id uuid PRIMARY KEY REFERENCES om_marketing_partners(id) ON DELETE CASCADE,
 telegram_user_id bigint NOT NULL UNIQUE,
 chat_id bigint NOT NULL UNIQUE,
 linked_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS om_partner_bulletins (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 title varchar(180) NOT NULL,
 message text NOT NULL,
 created_by uuid REFERENCES auth_users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS om_partner_bulletin_recipients (
 bulletin_id uuid REFERENCES om_partner_bulletins(id) ON DELETE CASCADE,
 partner_id uuid REFERENCES om_marketing_partners(id) ON DELETE CASCADE,
 read_at timestamptz,
 sent_at timestamptz,
 PRIMARY KEY (bulletin_id, partner_id)
);
CREATE INDEX IF NOT EXISTS om_partner_bulletins_new_idx ON om_partner_bulletin_recipients(partner_id,read_at);
COMMIT;

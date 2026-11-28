-- Account recovery and push notification delivery.
--
-- The OTP columns were added manually in the development database before
-- migrations were introduced, so they are created defensively here. New
-- deployments get them from this migration automatically.

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS otp_hash text,
    ADD COLUMN IF NOT EXISTS otp_expires_at timestamp without time zone,
    ADD COLUMN IF NOT EXISTS otp_attempts integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS otp_last_sent_at timestamp without time zone;


CREATE TABLE IF NOT EXISTS user_push_tokens (
    id serial PRIMARY KEY,
    user_id integer NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    token text NOT NULL UNIQUE,
    created_at timestamp without time zone
        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at timestamp without time zone
        NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_push_tokens_user
    ON user_push_tokens (user_id);

-- Safety, trust, age gate, reports, and moderation.

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS date_of_birth date,
    ADD COLUMN IF NOT EXISTS age_verified_at timestamp without time zone,
    ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS email_verified_at timestamp without time zone,
    ADD COLUMN IF NOT EXISTS terms_accepted_at timestamp without time zone,
    ADD COLUMN IF NOT EXISTS account_status varchar(20) NOT NULL DEFAULT 'active',
    ADD COLUMN IF NOT EXISTS suspension_reason text,
    ADD COLUMN IF NOT EXISTS suspended_at timestamp without time zone,
    ADD COLUMN IF NOT EXISTS report_count integer NOT NULL DEFAULT 0;

-- Preserve access for pre-safety legacy accounts only. New unverified accounts
-- already have DOB/terms, so they are deliberately left unverified on re-runs.
UPDATE users
SET email_verified = true,
    email_verified_at = COALESCE(email_verified_at, CURRENT_TIMESTAMP)
WHERE email_verified = false
  AND date_of_birth IS NULL
  AND terms_accepted_at IS NULL;


CREATE TABLE IF NOT EXISTS user_reports (
    id serial PRIMARY KEY,
    reporter_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reported_user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity_id integer REFERENCES activities(id) ON DELETE SET NULL,
    reason varchar(60) NOT NULL,
    details text,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT user_reports_no_self CHECK (reporter_user_id <> reported_user_id),
    CONSTRAINT user_reports_unique UNIQUE (reporter_user_id, reported_user_id, activity_id)
);

-- PostgreSQL treats NULLs as distinct in UNIQUE constraints. This partial index
-- prevents one reporter from filing unlimited reports when no activity is set.
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_reports_no_activity_unique
    ON user_reports (reporter_user_id, reported_user_id)
    WHERE activity_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_user_reports_reported
    ON user_reports (reported_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_reports_reporter
    ON user_reports (reporter_user_id, created_at DESC);

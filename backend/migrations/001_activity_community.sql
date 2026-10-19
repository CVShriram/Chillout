-- 001: Activity community features.
--
-- Adds:
--   * group chat (activity_messages)
--   * polls inside the chat (activity_polls / _options / _votes)
--   * a shared photo/video album (activity_media)
--   * a shared checklist / prep list (activity_checklist_items)
--
-- Also allows "planless" hangouts: a hangout can be created with just a name
-- and a location, and the time decided later (start_time becomes nullable).

-- Allow hangouts that don't have a fixed time yet ("we'll decide later").
ALTER TABLE activities ALTER COLUMN start_time DROP NOT NULL;


-- Chat messages -------------------------------------------------------------

CREATE TABLE IF NOT EXISTS activity_messages (
    id serial PRIMARY KEY,
    activity_id integer NOT NULL
        REFERENCES activities(id) ON DELETE CASCADE,
    user_id integer NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    kind varchar(16) NOT NULL DEFAULT 'text',
    body text,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT activity_messages_kind_check
        CHECK (kind IN ('text', 'poll'))
);

CREATE INDEX IF NOT EXISTS activity_messages_activity_id_idx
    ON activity_messages (activity_id, id);


-- Polls ---------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS activity_polls (
    id serial PRIMARY KEY,
    activity_id integer NOT NULL
        REFERENCES activities(id) ON DELETE CASCADE,
    message_id integer NOT NULL
        REFERENCES activity_messages(id) ON DELETE CASCADE,
    question text NOT NULL,
    created_by integer NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    allow_multiple boolean NOT NULL DEFAULT false,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS activity_polls_activity_id_idx
    ON activity_polls (activity_id);

CREATE TABLE IF NOT EXISTS activity_poll_options (
    id serial PRIMARY KEY,
    poll_id integer NOT NULL
        REFERENCES activity_polls(id) ON DELETE CASCADE,
    label varchar(120) NOT NULL,
    position integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS activity_poll_votes (
    poll_id integer NOT NULL
        REFERENCES activity_polls(id) ON DELETE CASCADE,
    option_id integer NOT NULL
        REFERENCES activity_poll_options(id) ON DELETE CASCADE,
    user_id integer NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (option_id, user_id)
);


-- Shared album --------------------------------------------------------------

CREATE TABLE IF NOT EXISTS activity_media (
    id serial PRIMARY KEY,
    activity_id integer NOT NULL
        REFERENCES activities(id) ON DELETE CASCADE,
    user_id integer NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    media_type varchar(10) NOT NULL DEFAULT 'photo',
    url text NOT NULL,
    caption text,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT activity_media_type_check
        CHECK (media_type IN ('photo', 'video'))
);

CREATE INDEX IF NOT EXISTS activity_media_activity_id_idx
    ON activity_media (activity_id, id);


-- Checklist -----------------------------------------------------------------

CREATE TABLE IF NOT EXISTS activity_checklist_items (
    id serial PRIMARY KEY,
    activity_id integer NOT NULL
        REFERENCES activities(id) ON DELETE CASCADE,
    text varchar(200) NOT NULL,
    done boolean NOT NULL DEFAULT false,
    created_by integer NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS activity_checklist_activity_id_idx
    ON activity_checklist_items (activity_id, id);

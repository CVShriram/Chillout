-- Communities: announcement feeds + events for real-world groups
-- (e.g. a Chennai run club or a nightlife community).
--
-- A community has one or more admins (community_members.role = 'admin') and
-- members. Admins publish posts, which are either plain "update" posts or
-- "event" posts. An event is linked to a Hangout (activities.id) so it also
-- shows up in discovery and gains chat/album features; "registering" for an
-- event joins that linked hangout.

CREATE TABLE IF NOT EXISTS communities (
    id serial PRIMARY KEY,
    name character varying(120) NOT NULL,
    description text,
    city character varying(120),
    cover_url text,
    created_by integer NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    created_at timestamp without time zone
        NOT NULL DEFAULT CURRENT_TIMESTAMP
);


CREATE TABLE IF NOT EXISTS community_members (
    id serial PRIMARY KEY,
    community_id integer NOT NULL
        REFERENCES communities(id) ON DELETE CASCADE,
    user_id integer NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    role character varying(10) NOT NULL DEFAULT 'member',
    joined_at timestamp without time zone
        NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (community_id, user_id),
    CONSTRAINT community_members_role_check
        CHECK (role IN ('admin', 'member'))
);


-- A community post is either a plain "update" or an "event".
-- Event posts additionally link to a Hangout (activity_id) and may carry a
-- start time, a place and an external registration link.
CREATE TABLE IF NOT EXISTS community_posts (
    id serial PRIMARY KEY,
    community_id integer NOT NULL
        REFERENCES communities(id) ON DELETE CASCADE,
    author_id integer NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,
    kind character varying(10) NOT NULL DEFAULT 'update',
    title character varying(200),
    body text,
    activity_id integer
        REFERENCES activities(id) ON DELETE SET NULL,
    start_time timestamp without time zone,
    location_name character varying(200),
    external_url text,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT community_posts_kind_check CHECK (kind IN ('update', 'event'))
);

CREATE TABLE IF NOT EXISTS community_post_images (
    id serial PRIMARY KEY,
    post_id integer NOT NULL
        REFERENCES community_posts(id) ON DELETE CASCADE,
    url text NOT NULL,
    position integer NOT NULL DEFAULT 0,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_community_members_community
    ON community_members (community_id);

CREATE INDEX IF NOT EXISTS idx_community_members_user
    ON community_members (user_id);

CREATE INDEX IF NOT EXISTS idx_community_posts_community
    ON community_posts (community_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_community_post_images_post
    ON community_post_images (post_id, position);

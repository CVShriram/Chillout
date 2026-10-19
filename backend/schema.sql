--
-- PostgreSQL database dump
--

\restrict zgtHAKAazqcTfv4ucvfMgwxrNQWG9dX994f1b4slVKKgS8BKBnPmHtCLpRPy6qN

-- Dumped from database version 18.6
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: postgis; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public;


--
-- Name: EXTENSION postgis; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION postgis IS 'PostGIS geometry and geography spatial types and functions';


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: activities; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activities (
    id integer NOT NULL,
    creator_id integer,
    title character varying(200) NOT NULL,
    description text,
    activity_type character varying(100) NOT NULL,
    location public.geography(Point,4326),
    location_name character varying(255),
    start_time timestamp without time zone,
    max_members integer DEFAULT 10,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    location_finalized boolean DEFAULT false
);


--
-- Name: activities_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.activities_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: activities_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.activities_id_seq OWNED BY public.activities.id;


--
-- Name: activity_interests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_interests (
    activity_id integer NOT NULL,
    user_id integer NOT NULL,
    status character varying(20) DEFAULT 'pending'::character varying NOT NULL,
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT activity_interests_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'accepted'::character varying, 'rejected'::character varying])::text[])))
);


--
-- Name: activity_messages; Type: TABLE; Schema: public; Owner: -
--
-- Group chat. See backend/migrations/001_activity_community.sql

CREATE TABLE public.activity_messages (
    id serial PRIMARY KEY,
    activity_id integer NOT NULL
        REFERENCES public.activities(id) ON DELETE CASCADE,
    user_id integer NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,
    kind character varying(16) NOT NULL DEFAULT 'text',
    body text,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: activity_polls; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_polls (
    id serial PRIMARY KEY,
    activity_id integer NOT NULL
        REFERENCES public.activities(id) ON DELETE CASCADE,
    message_id integer NOT NULL
        REFERENCES public.activity_messages(id) ON DELETE CASCADE,
    question text NOT NULL,
    created_by integer NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,
    allow_multiple boolean NOT NULL DEFAULT false,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: activity_poll_options; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_poll_options (
    id serial PRIMARY KEY,
    poll_id integer NOT NULL
        REFERENCES public.activity_polls(id) ON DELETE CASCADE,
    label character varying(120) NOT NULL,
    position integer NOT NULL DEFAULT 0
);


--
-- Name: activity_poll_votes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_poll_votes (
    poll_id integer NOT NULL
        REFERENCES public.activity_polls(id) ON DELETE CASCADE,
    option_id integer NOT NULL
        REFERENCES public.activity_poll_options(id) ON DELETE CASCADE,
    user_id integer NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (option_id, user_id)
);


--
-- Name: activity_media; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_media (
    id serial PRIMARY KEY,
    activity_id integer NOT NULL
        REFERENCES public.activities(id) ON DELETE CASCADE,
    user_id integer NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,
    media_type character varying(10) NOT NULL DEFAULT 'photo',
    url text NOT NULL,
    caption text,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: activity_checklist_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_checklist_items (
    id serial PRIMARY KEY,
    activity_id integer NOT NULL
        REFERENCES public.activities(id) ON DELETE CASCADE,
    text character varying(200) NOT NULL,
    done boolean NOT NULL DEFAULT false,
    created_by integer NOT NULL
        REFERENCES public.users(id) ON DELETE CASCADE,
    created_at timestamp without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: activity_members; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.activity_members (
    activity_id integer NOT NULL,
    user_id integer NOT NULL,
    joined_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
);


--
-- Name: interests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.interests (
    id integer NOT NULL,
    name character varying(100) NOT NULL
);


--
-- Name: interests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.interests_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: interests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.interests_id_seq OWNED BY public.interests.id;


--
-- Name: user_interests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_interests (
    user_id integer NOT NULL,
    interest_id integer NOT NULL
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash text NOT NULL,
    bio text,
    location public.geography(Point,4326),
    created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP,
    otp_hash text,
    otp_expires_at timestamp without time zone,
    otp_attempts integer DEFAULT 0,
    otp_last_sent_at timestamp without time zone
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: activities id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activities ALTER COLUMN id SET DEFAULT nextval('public.activities_id_seq'::regclass);


--
-- Name: interests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.interests ALTER COLUMN id SET DEFAULT nextval('public.interests_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: activities activities_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_pkey PRIMARY KEY (id);


--
-- Name: activity_interests activity_interests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_interests
    ADD CONSTRAINT activity_interests_pkey PRIMARY KEY (activity_id, user_id);


--
-- Name: activity_members activity_members_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_members
    ADD CONSTRAINT activity_members_pkey PRIMARY KEY (activity_id, user_id);


--
-- Name: interests interests_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.interests
    ADD CONSTRAINT interests_name_key UNIQUE (name);


--
-- Name: interests interests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.interests
    ADD CONSTRAINT interests_pkey PRIMARY KEY (id);


--
-- Name: user_interests user_interests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_interests
    ADD CONSTRAINT user_interests_pkey PRIMARY KEY (user_id, interest_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: activities activities_creator_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activities
    ADD CONSTRAINT activities_creator_id_fkey FOREIGN KEY (creator_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: activity_interests activity_interests_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_interests
    ADD CONSTRAINT activity_interests_activity_id_fkey FOREIGN KEY (activity_id) REFERENCES public.activities(id) ON DELETE CASCADE;


--
-- Name: activity_interests activity_interests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_interests
    ADD CONSTRAINT activity_interests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: activity_members activity_members_activity_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_members
    ADD CONSTRAINT activity_members_activity_id_fkey FOREIGN KEY (activity_id) REFERENCES public.activities(id) ON DELETE CASCADE;


--
-- Name: activity_members activity_members_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.activity_members
    ADD CONSTRAINT activity_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_interests user_interests_interest_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_interests
    ADD CONSTRAINT user_interests_interest_id_fkey FOREIGN KEY (interest_id) REFERENCES public.interests(id) ON DELETE CASCADE;


--
-- Name: user_interests user_interests_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_interests
    ADD CONSTRAINT user_interests_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict zgtHAKAazqcTfv4ucvfMgwxrNQWG9dX994f1b4slVKKgS8BKBnPmHtCLpRPy6qN


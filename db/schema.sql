-- Page Management: database schema (PostgreSQL 14+)
-- UI Specification v1.0, Part 5 (Data Source) and Part 7 (Database).
-- Internal IDs are UUIDs; Meta IDs are stored as external identifiers.
-- Tokens are AES-256-GCM encrypted and are only ever read by the backend.
-- Safe to run more than once (npm run db:migrate).

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS citext;

DO $$ BEGIN
  CREATE TYPE source_type AS ENUM ('AUTHORIZED','PUBLIC');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE availability_status AS ENUM ('AVAILABLE','UNAVAILABLE','NOT_SUPPORTED','PERMISSION_REQUIRED','SYNC_FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE page_status AS ENUM ('CONNECTED','TOKEN_EXPIRING','SYNC_FAILED','DISCONNECTED','PUBLIC');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE token_status AS ENUM ('VALID','EXPIRING','EXPIRED','REVOKED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE post_type AS ENUM ('video','reel','image','link','text');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE job_status AS ENUM ('QUEUED','RUNNING','SUCCESS','FAILED','WARNING');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE calendar_status AS ENUM ('DRAFT','SCHEDULED','PUBLISHED','MISSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1. users: every signed-in user sees every page (no per-page permissions, per spec Part 2)
CREATE TABLE IF NOT EXISTS users (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email           citext UNIQUE NOT NULL,
  password_hash   text NOT NULL,
  display_name    text NOT NULL,
  failed_logins   int NOT NULL DEFAULT 0,
  locked_until    timestamptz,
  last_login_at   timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

-- 2. meta_connections: one row per Meta (Facebook) account that authorized the app
CREATE TABLE IF NOT EXISTS meta_connections (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meta_user_id           text NOT NULL UNIQUE,
  account_name           text NOT NULL,
  owner_label            text,
  status                 text NOT NULL DEFAULT 'CONNECTED' CHECK (status IN ('CONNECTED','DISCONNECTED')),
  granted_scopes         text[] NOT NULL DEFAULT '{}',
  user_token_ciphertext  bytea,            -- long-lived user token, encrypted; used only to refresh the page list
  connected_by           uuid REFERENCES users(id) ON DELETE SET NULL,
  connected_at           timestamptz NOT NULL DEFAULT now(),
  last_verified_at       timestamptz,
  disconnected_at        timestamptz
);

-- 3. facebook_pages
CREATE TABLE IF NOT EXISTS facebook_pages (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meta_page_id     text NOT NULL UNIQUE,
  name             text NOT NULL,
  page_url         text,
  avatar_url       text,
  category         text,
  followers_count  bigint,                 -- NULL = unknown (never 0 for "no access")
  status           page_status NOT NULL,
  last_synced_at   timestamptz,
  last_sync_error  text,
  is_demo          boolean NOT NULL DEFAULT false,  -- mock rows from npm run seed:demo; never mixed with real data
  added_by         uuid REFERENCES users(id) ON DELETE SET NULL,
  added_at         timestamptz NOT NULL DEFAULT now()
);

-- 4. page_sources: how each page is tracked (a page may be PUBLIC and later AUTHORIZED)
CREATE TABLE IF NOT EXISTS page_sources (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id             uuid NOT NULL REFERENCES facebook_pages(id) ON DELETE CASCADE,
  source_type         source_type NOT NULL,
  meta_connection_id  uuid REFERENCES meta_connections(id) ON DELETE SET NULL,
  page_tasks          text[],
  has_insights        boolean NOT NULL DEFAULT false,
  created_at          timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_id, source_type)
);

-- 5. page_tokens: encrypted Page Access Tokens. NEVER sent to the frontend.
CREATE TABLE IF NOT EXISTS page_tokens (
  id                      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id                 uuid NOT NULL REFERENCES facebook_pages(id) ON DELETE CASCADE,
  meta_connection_id      uuid NOT NULL REFERENCES meta_connections(id) ON DELETE CASCADE,
  token_ciphertext        bytea NOT NULL,  -- iv(12) | authTag(16) | ciphertext
  key_version             int NOT NULL DEFAULT 1,
  status                  token_status NOT NULL DEFAULT 'VALID',
  expires_at              timestamptz,     -- NULL = never expires
  data_access_expires_at  timestamptz,
  last_checked_at         timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_id)
);

-- 6. posts (all feed posts, including video and reel posts)
CREATE TABLE IF NOT EXISTS posts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id         uuid NOT NULL REFERENCES facebook_pages(id) ON DELETE CASCADE,
  meta_post_id    text NOT NULL UNIQUE,
  source_type     source_type NOT NULL,
  type            post_type NOT NULL,
  message         text,
  permalink_url   text,
  thumbnail_url   text,
  published_at    timestamptz NOT NULL,
  collected_at    timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS posts_page_published_idx ON posts (page_id, published_at DESC);

-- 7. videos: video objects behind video/reel posts
CREATE TABLE IF NOT EXISTS videos (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id         uuid NOT NULL REFERENCES facebook_pages(id) ON DELETE CASCADE,
  post_id         uuid REFERENCES posts(id) ON DELETE CASCADE,
  meta_video_id   text NOT NULL UNIQUE,
  is_reel         boolean NOT NULL DEFAULT false,
  title           text,
  duration_sec    int,
  permalink_url   text,
  published_at    timestamptz,
  collected_at    timestamptz NOT NULL DEFAULT now()
);

-- 8. page_metrics: one row per page, day and metric
CREATE TABLE IF NOT EXISTS page_metrics (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id              uuid NOT NULL REFERENCES facebook_pages(id) ON DELETE CASCADE,
  metric_date          date NOT NULL,
  source_type          source_type NOT NULL,
  metric_name          text NOT NULL,       -- page_followers, page_views
  metric_value         numeric,
  metric_definition    text NOT NULL,
  availability_status  availability_status NOT NULL,
  collected_at         timestamptz NOT NULL DEFAULT now(),
  last_synced_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (page_id, metric_date, metric_name),
  CONSTRAINT page_metrics_no_fake_zero CHECK (availability_status = 'AVAILABLE' OR metric_value IS NULL)
);

-- 9. post_metrics: daily snapshot per post and metric (history for charts)
CREATE TABLE IF NOT EXISTS post_metrics (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id              uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  snapshot_date        date NOT NULL,
  source_type          source_type NOT NULL,
  metric_name          text NOT NULL,       -- views, reactions, comments, shares
  metric_value         numeric,
  metric_definition    text NOT NULL,
  availability_status  availability_status NOT NULL,
  collected_at         timestamptz NOT NULL DEFAULT now(),
  last_synced_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, metric_name, snapshot_date),
  CONSTRAINT post_metrics_no_fake_zero CHECK (availability_status = 'AVAILABLE' OR metric_value IS NULL)
);
CREATE INDEX IF NOT EXISTS post_metrics_latest_idx ON post_metrics (post_id, metric_name, snapshot_date DESC);

-- 10. sync_jobs
CREATE TABLE IF NOT EXISTS sync_jobs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id         uuid REFERENCES facebook_pages(id) ON DELETE CASCADE,
  job_type        text NOT NULL,           -- INITIAL_SYNC | INCREMENTAL_SYNC | MANUAL_SYNC | RECONNECT | DISCONNECT | PUBLIC_SYNC
  status          job_status NOT NULL DEFAULT 'QUEUED',
  requested_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  started_at      timestamptz NOT NULL DEFAULT now(),
  finished_at     timestamptz,
  items_imported  int NOT NULL DEFAULT 0,
  message         text,
  error_code      text
);
CREATE INDEX IF NOT EXISTS sync_jobs_page_idx ON sync_jobs (page_id, started_at DESC);

-- 11. sync_logs
CREATE TABLE IF NOT EXISTS sync_logs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id      uuid NOT NULL REFERENCES sync_jobs(id) ON DELETE CASCADE,
  level       text NOT NULL CHECK (level IN ('INFO','WARN','ERROR')),
  message     text NOT NULL,
  context     jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 12. content_calendar: planning only; does NOT publish to Facebook
CREATE TABLE IF NOT EXISTS content_calendar (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id        uuid NOT NULL REFERENCES facebook_pages(id) ON DELETE CASCADE,
  title          text NOT NULL,
  content_type   post_type NOT NULL,
  scheduled_at   timestamptz NOT NULL,
  status         calendar_status NOT NULL DEFAULT 'DRAFT',
  notes          text,
  created_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS content_calendar_date_idx ON content_calendar (scheduled_at);

-- Support tables for the connection flow
-- Invite links let a page owner (e.g. an employee) connect their own page without a web login.
CREATE TABLE IF NOT EXISTS connect_invites (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash   text NOT NULL UNIQUE,       -- sha256 of the token in the link
  label        text,
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  expires_at   timestamptz NOT NULL,
  used_count   int NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);
-- Page list returned by OAuth, waiting for the user to pick pages (expires after 30 minutes).
CREATE TABLE IF NOT EXISTS pending_connections (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meta_connection_id  uuid NOT NULL REFERENCES meta_connections(id) ON DELETE CASCADE,
  invite_id           uuid REFERENCES connect_invites(id) ON DELETE CASCADE,
  user_id             uuid REFERENCES users(id) ON DELETE CASCADE,
  payload_ciphertext  bytea NOT NULL,      -- encrypted JSON incl. page tokens
  expires_at          timestamptz NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now()
);

-- Databases migrated with v1.2 (invite links briefly removed) lost this column; add it back.
ALTER TABLE pending_connections ADD COLUMN IF NOT EXISTS invite_id uuid REFERENCES connect_invites(id) ON DELETE CASCADE;

-- ===================== Scheduled publishing (v1.1) =====================
ALTER TABLE page_sources ADD COLUMN IF NOT EXISTS can_publish boolean NOT NULL DEFAULT false;  -- pages_manage_posts + CREATE_CONTENT
DO $$ BEGIN
  CREATE TYPE scheduled_status AS ENUM ('PENDING','SCHEDULED','PROCESSING','PUBLISHED','FAILED','CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE publish_kind AS ENUM ('text','image','multi_image','video','reel');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- One row per page. Posting the same content to several pages creates rows sharing group_id.
-- PENDING: saved, not yet accepted by Meta · SCHEDULED: Meta holds it until scheduled_at
-- PROCESSING: Meta is processing a video/reel · PUBLISHED · FAILED (see error_message) · CANCELLED
CREATE TABLE IF NOT EXISTS scheduled_posts (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id        uuid NOT NULL,
  page_id         uuid NOT NULL REFERENCES facebook_pages(id) ON DELETE CASCADE,
  kind            publish_kind NOT NULL,
  message         text,
  link_url        text,
  title           text,
  media           jsonb NOT NULL DEFAULT '[]',   -- [{url, type, name, size}]
  scheduled_at    timestamptz,                   -- NULL = publish immediately
  status          scheduled_status NOT NULL DEFAULT 'PENDING',
  meta_object_id  text,                          -- post / photo / video id returned by Meta
  meta_post_id    text,
  permalink_url   text,
  error_code      text,
  error_message   text,
  media_cleaned   boolean NOT NULL DEFAULT false,
  created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  submitted_at    timestamptz,
  published_at    timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scheduled_posts_status_idx ON scheduled_posts (status, scheduled_at);
CREATE INDEX IF NOT EXISTS scheduled_posts_page_idx ON scheduled_posts (page_id, scheduled_at);

-- Audit trail: who created, edited, cancelled or retried each scheduled post.
CREATE TABLE IF NOT EXISTS scheduled_post_logs (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scheduled_post_id  uuid NOT NULL REFERENCES scheduled_posts(id) ON DELETE CASCADE,
  user_id            uuid REFERENCES users(id) ON DELETE SET NULL,
  action             text NOT NULL,              -- CREATE | UPDATE | SUBMIT | CANCEL | RETRY | PUBLISHED | FAILED
  detail             text,
  created_at         timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scheduled_post_logs_idx ON scheduled_post_logs (scheduled_post_id, created_at);

-- ===================== Access requests (v1.3) =====================
-- A page owner submits their Facebook profile; an admin adds them as a Meta app Tester, approves,
-- and the system issues a personal invite link. The owner follows progress on a private status page.
CREATE TABLE IF NOT EXISTS access_requests (
  id                       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status_token_hash        text NOT NULL UNIQUE,      -- sha256 of the token in the owner's status link
  name                     text NOT NULL,
  profile_url              text NOT NULL,
  pages                    text,                      -- page names/links the owner wants to connect (free text)
  contact                  text,
  status                   text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','CONNECTED')),
  tester_added             boolean NOT NULL DEFAULT false,
  invite_id                uuid REFERENCES connect_invites(id) ON DELETE SET NULL,
  invite_token_ciphertext  bytea,                     -- encrypted raw invite token so both sides can see the link
  note                     text,
  reviewed_by              uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at              timestamptz,
  connected_at             timestamptz,
  created_at               timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS access_requests_status_idx ON access_requests (status, created_at DESC);

-- ===================== Employees & page assignment (v1.4) =====================
-- Employees are names the company manages itself (not linked to Facebook accounts).
-- A page has at most one main person responsible at a time. Every change is kept, and reports
-- credit each day's results to whoever was responsible for the page on that day.
CREATE TABLE IF NOT EXISTS employees (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code            citext NOT NULL UNIQUE,      -- Employee ID used across the system, e.g. EMP-001
  name            text NOT NULL,
  note            text,
  active          boolean NOT NULL DEFAULT true,  -- inactive: kept in history and reports, cannot take new pages
  is_demo         boolean NOT NULL DEFAULT false, -- added by npm run seed:demo
  created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deactivated_at  timestamptz
);

-- start_date is the first day credited to the employee; end_date is the first day NOT credited
-- (so A → B on 15 Nov closes A with end_date 15 Nov and opens B with start_date 15 Nov).
CREATE TABLE IF NOT EXISTS page_assignments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id      uuid NOT NULL REFERENCES facebook_pages(id) ON DELETE CASCADE,
  employee_id  uuid NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  start_date   date NOT NULL,
  end_date     date,                            -- NULL = currently responsible
  note         text,
  assigned_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  ended_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  ended_at     timestamptz,
  CONSTRAINT page_assignments_dates CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE UNIQUE INDEX IF NOT EXISTS page_assignments_one_current ON page_assignments (page_id) WHERE end_date IS NULL;
CREATE INDEX IF NOT EXISTS page_assignments_page_idx ON page_assignments (page_id, start_date);
CREATE INDEX IF NOT EXISTS page_assignments_employee_idx ON page_assignments (employee_id, start_date);

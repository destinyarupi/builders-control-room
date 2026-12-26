-- Initial schema for Builder's Control Room.
-- Contains table definitions only; no personal records are inserted here.

CREATE TABLE leads (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source           text NOT NULL DEFAULT 'manual',
  source_ref       text,
  name             text NOT NULL,
  email            text,
  company          text,
  problem          text,
  cost             text,
  timing           text,
  page             text,
  status           text NOT NULL DEFAULT 'new'
                   CHECK (status IN ('new','replied','call','proposal','won','lost')),
  next_step        text,
  due_at           timestamptz,
  notes            text,
  email_status     text,
  autoreply_status text,
  is_sample        boolean NOT NULL DEFAULT false,
  received_at      timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source, source_ref)
);
CREATE INDEX leads_received_idx ON leads (received_at DESC);
ALTER TABLE leads ENABLE ROW LEVEL SECURITY;

CREATE TABLE opportunities (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind        text NOT NULL CHECK (kind IN ('job','outreach')),
  company     text NOT NULL,
  title       text,
  contact     text,
  email       text,
  url         text,
  source      text,
  status      text NOT NULL,
  pay         text,
  place       text,
  posted_on   date,
  reason      text,
  sent_on     date,
  next_step   text,
  due_at      timestamptz,
  notes       text,
  is_sample   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'job'      AND status IN ('saved','applied','interview','offer','rejected','withdrawn')) OR
    (kind = 'outreach' AND status IN ('to_contact','sent','replied','call','won','closed'))
  )
);
CREATE INDEX opportunities_kind_idx ON opportunities (kind, updated_at DESC);
ALTER TABLE opportunities ENABLE ROW LEVEL SECURITY;

-- Tool registry: every service you use, what it costs, and when keys or plans expire.
-- Keys themselves are never stored here.
CREATE TABLE tools (
  id             bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name           text NOT NULL,
  purpose        text,
  status         text NOT NULL DEFAULT 'planned' CHECK (status IN ('connected','in_use','planned','off')),
  plan           text CHECK (plan IN ('free','paid')),
  cost_amount    double precision CHECK (cost_amount >= 0),
  billing        text CHECK (billing IN ('monthly','yearly')),
  cost_note      text,
  key_name       text,
  key_expires_on date,
  renews_on      date,
  url            text,
  notes          text,
  is_sample      boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tools ENABLE ROW LEVEL SECURITY;

-- Uploaded photos, videos and audio clips. Files are stored in DATA_DIR/gallery/<id>.
CREATE TABLE gallery (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title       text NOT NULL,
  origin      text NOT NULL DEFAULT 'upload' CHECK (origin IN ('upload','generated')),
  use_for     text CHECK (use_for IN ('personal','work','website','brand')),
  status      text NOT NULL DEFAULT 'ready' CHECK (status IN ('ready','used','archived')),
  notes       text,
  mime        text NOT NULL,
  bytes       bigint NOT NULL,
  has_thumb   boolean NOT NULL DEFAULT false,
  deleted_at  timestamptz,
  is_sample   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE gallery ENABLE ROW LEVEL SECURITY;

-- Content posts, from idea to posted.
CREATE TABLE posts (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title        text NOT NULL,
  body         text,
  platform     text CHECK (platform IN ('linkedin','x','instagram','threads','youtube','newsletter','website')),
  topic        text CHECK (topic IN ('work','news','personal')),
  status       text NOT NULL DEFAULT 'idea' CHECK (status IN ('idea','draft','scheduled','posted','skipped')),
  post_at      timestamptz,
  media        text,
  url          text,
  impressions  bigint CHECK (impressions >= 0),
  likes        bigint CHECK (likes >= 0),
  comments     bigint CHECK (comments >= 0),
  shares       bigint CHECK (shares >= 0),
  notes        text,
  is_sample    boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;

-- Tasks with optional due dates and daily, weekly or monthly repeats.
CREATE TABLE tasks (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title       text NOT NULL,
  area        text CHECK (area IN ('work','jobs','personal','side_project')),
  status      text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','doing','done','dropped')),
  due_on      date,
  repeats     text CHECK (repeats IN ('daily','weekly','monthly')),
  notes       text,
  is_sample   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tasks ENABLE ROW LEVEL SECURITY;

-- Personal subscriptions. Only the last 4 digits of a card are allowed.
CREATE TABLE subscriptions (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         text NOT NULL,
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active','ending','cancelled')),
  amount       double precision CHECK (amount >= 0),
  billing      text NOT NULL DEFAULT 'monthly' CHECK (billing IN ('monthly','yearly')),
  renews_on    date,
  card_last4   text CHECK (card_last4 ~ '^[0-9]{4}$'),
  remind_days  integer CHECK (remind_days BETWEEN 0 AND 60),
  url          text,
  notes        text,
  is_sample    boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;

-- Shared build log for builders and AI coding assistants.
CREATE TABLE builds (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title       text NOT NULL,
  builder     text NOT NULL DEFAULT 'human' CHECK (builder IN ('human','claude','antigravity','codex','cursor','other')),
  project     text,
  status      text NOT NULL DEFAULT 'doing' CHECK (status IN ('doing','review','changes','done')),
  summary     text,
  review      text,
  next_step   text,
  url         text,
  done_at     timestamptz,
  is_sample   boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE builds ENABLE ROW LEVEL SECURITY;

-- Apps connected to the MCP server through OAuth 2.1. Only hashed refresh tokens are stored.
CREATE TABLE app_grants (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  app           text NOT NULL,
  client_id     text NOT NULL,
  refresh_hash  text NOT NULL,
  previous_hash text,
  rotated_at    timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_used_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL
);
CREATE INDEX app_grants_refresh_idx ON app_grants (refresh_hash);
CREATE INDEX app_grants_previous_idx ON app_grants (previous_hash);
ALTER TABLE app_grants ENABLE ROW LEVEL SECURITY;

-- Reminders already sent, so none goes out twice.
CREATE TABLE reminders_sent (
  key      text PRIMARY KEY,
  sent_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE reminders_sent ENABLE ROW LEVEL SECURITY;

-- Dashboard settings stored in the database (display name, avatar photo, service write toggle).
CREATE TABLE settings (
  key   text PRIMARY KEY,
  value text NOT NULL,
  at    timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;

-- Activity log: records every dashboard change and every write sent to an outside service.
CREATE TABLE activity (
  id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  entity    text NOT NULL CHECK (entity IN ('lead','opportunity','tool','connection','gallery','post','task','subscription','build')),
  entity_id bigint,
  label     text NOT NULL,
  detail    text NOT NULL,
  is_sample boolean NOT NULL DEFAULT false,
  at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_at_idx ON activity (at DESC);
ALTER TABLE activity ENABLE ROW LEVEL SECURITY;

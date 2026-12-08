-- Private client portal: the store behind patrick.realestate/portal (Cloudflare D1, bound to the Pages project as
-- PORTAL_DB). Nothing in this database is ever committed: client homes, snapshots and password hashes live here only.
-- Apply once, statement by statement, through the Cloudflare connector (d1_database_query). Safe to re-run.

-- One row per client home. Patrick adds and edits rows in /portal/admin; the nightly job reads them.
create table if not exists portal_home (
  slug            text primary key check (length(slug) = 26 and slug not glob '*[^a-z2-7]*'),
  title           text not null,                 -- what the page and the letter call the home (the address by default)
  address         text not null,                 -- as typed; the nightly job matches it to the parcel and the MLS
  village         text not null,
  projected_price integer not null check (projected_price > 0),
  price_set_on    text not null,                 -- YYYY-MM-DD
  phase           text not null default 'pre_listing'
                  check (phase in ('pre_listing', 'launch', 'live', 'under_contract', 'closed')),
  list_date       text,
  contract_date   text,
  close_date      text,
  recipients      text,                          -- letter addresses, for when sending is switched on (it is not)
  pw_hash         text,                          -- PBKDF2-SHA256, base64; null until Patrick makes a password
  pw_salt         text,
  pw_iter         integer,
  pw_set_at       text,                          -- changing the password signs every browser out
  active          integer not null default 1,
  created_at      text not null default (datetime('now')),
  updated_at      text not null default (datetime('now'))
);

-- The page's data for one home, written nightly by the client-portal agent. A row is accepted only when SQLite's
-- fingerprint of the body equals the one computed in Supabase (see tools.mjs in claude-os); otherwise the last good
-- row stays.
create table if not exists portal_snapshot (
  slug        text primary key references portal_home (slug) on delete cascade,
  as_of       text,                              -- MLS closed sales through this date
  built_at    text not null,                     -- UTC, when the agent wrote it
  fingerprint text not null,
  body        text not null check (json_valid(body))
);

-- Data shared by every page: 'field:<village>' (every sale, five years) and 'launch' (Zillow saves by day).
create table if not exists portal_market (
  key         text primary key,
  as_of       text,
  built_at    text not null,
  fingerprint text not null,
  body        text not null check (json_valid(body))
);

-- Friday letters: each Friday the agent copies the home's snapshot into a held letter, inside this database.
-- Nothing is sent. Sending is a later step that needs Patrick's yes.
create table if not exists portal_letter (
  slug         text not null references portal_home (slug) on delete cascade,
  week_of      text not null,
  status       text not null default 'held' check (status in ('held', 'sent')),
  body         text not null check (json_valid(body)),
  created_at   text not null default (datetime('now')),
  sent_at      text,
  n_recipients integer,
  primary key (slug, week_of)
);

create table if not exists portal_config (
  id        integer primary key check (id = 1),
  send_mode text not null default 'hold' check (send_mode in ('hold', 'send')),
  sender    text
);
insert or ignore into portal_config (id) values (1);

-- Wrong passwords, for the lock: six misses in fifteen minutes closes the page for fifteen minutes.
create table if not exists portal_attempt (
  k  text not null,                              -- the slug tried, or 'admin:' + a hash of the address
  at integer not null                            -- unix seconds
);
create index if not exists portal_attempt_k_at on portal_attempt (k, at);

-- The key that signs sign-in cookies, made by the website on first use. The nightly job never reads it.
create table if not exists portal_key (
  id integer primary key check (id = 1),
  k  text not null
);

-- The nightly job's own ledger of what it wrote, so the admin page can show a missed night.
create table if not exists portal_run (
  run_at  text primary key,
  ok      integer not null,
  written integer not null,
  refused integer not null,
  note    text
);

-- Private client portal: the store behind patrick.realestate/portal (Cloudflare D1, bound to the Pages project as
-- PORTAL_DB). Nothing in this database is ever committed: client homes, snapshots and password hashes live here only.
-- Apply once, statement by statement, through the Cloudflare connector (d1_database_query). Safe to re-run.

-- One row per client home. Patrick adds and edits rows in /portal/admin; the daily job reads them.
create table if not exists portal_home (
  slug            text primary key check (length(slug) = 26 and slug not glob '*[^a-z2-7]*'),
  title           text not null,                 -- what the page and the letter call the home (the address by default)
  address         text not null,                 -- as typed; the daily job matches it to the parcel and the MLS
  village         text not null,
  projected_price integer not null check (projected_price > 0),
  price_set_on    text not null,                 -- YYYY-MM-DD
  phase           text not null default 'pre_listing'
                  check (phase in ('pre_listing', 'launch', 'live', 'under_contract', 'closed')),
  list_date       text,
  contract_date   text,
  close_date      text,
  agreement_on    text,                          -- YYYY-MM-DD, the listing agreement signed: the timeline map starts here
  recipients      text,                          -- letter addresses, for when sending is switched on (it is not)
  pw_hash         text,                          -- PBKDF2-SHA256, base64; null until Patrick makes a password
  pw_salt         text,
  pw_iter         integer,
  pw_set_at       text,                          -- changing the password signs every browser out
  active          integer not null default 1,
  created_at      text not null default (datetime('now')),
  updated_at      text not null default (datetime('now'))
);
-- upgrade (2026-12-09): alter table portal_home add column agreement_on text;

-- The page's data for one home, written each morning by the client-portal agent. A row is accepted only when SQLite's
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

-- The key that signs sign-in cookies, made by the website on first use. The daily job never reads it.
create table if not exists portal_key (
  id integer primary key check (id = 1),
  k  text not null
);

-- The daily job's own ledger of what it wrote, so the admin page can show a missed morning.
create table if not exists portal_run (
  run_at  text primary key,
  ok      integer not null,
  written integer not null,
  refused integer not null,
  note    text
);

-- ---------------------------------------------------------------- the live listing (added December 2026)
-- The listing behind a home: its MLS number, when it went live, and how ShowingTime feedback reaches the page.
-- Patrick sets these in /portal/admin; the daily job fills a blank MLS number from the MLS record and keeps
-- last_price / last_status so a price or status change triggers a fresh check 24 hours later.
create table if not exists portal_listing (
  slug           text primary key references portal_home (slug) on delete cascade,
  mls_number     text check (mls_number is null or (length(mls_number) between 6 and 10 and mls_number not glob '*[^0-9]*')),
  live_at        text,                          -- UTC 'YYYY-MM-DD HH:MM:SS'; blank means the MLS list date, 9 AM Central
  feedback_mode  text not null default 'auto' check (feedback_mode in ('auto', 'review')),  -- review: new feedback arrives hidden
  last_price     integer,                       -- the MLS asking price and status group at the job's last look
  last_status    text,                          -- active, coming, under_contract, closed or off
  mls_changed_at text,                          -- UTC, when the job first saw that price or status change
  updated_at     text not null default (datetime('now'))
);

-- Where the listing can be found online. Patrick's links (source 'patrick') are never replaced by the job; a link he
-- clears stays as a hidden row so the job does not put an automatic one back.
create table if not exists portal_link (
  slug     text not null references portal_home (slug) on delete cascade,
  site     text not null check (site in ('zillow', 'realtor', 'redfin', 'homes', 'sothebys', 'jameson')),
  url      text check (url is null or (url like 'https://%' and length(url) <= 400)),
  source   text not null default 'auto' check (source in ('auto', 'patrick')),
  hidden   integer not null default 0,
  found_at text not null default (datetime('now')),
  primary key (slug, site)
);

-- The listing check: 24 hours after the listing goes live, and 24 hours after any MLS price or status change, the job
-- compares what each site shows with the MLS record. One row per site and field per check. 'unseen' means the checker
-- could not see that field on that site (it never scrapes a site; see the client-portal prompt), so it is not a pass.
create table if not exists portal_check (
  slug       text not null references portal_home (slug) on delete cascade,
  checked_at text not null,                     -- UTC, one value per check
  reason     text not null check (reason in ('live', 'mls_change')),
  site       text not null check (site in ('zillow', 'realtor', 'redfin', 'homes', 'sothebys', 'jameson')),
  field      text not null check (field in ('found', 'mls', 'price', 'status', 'beds', 'baths', 'sqft', 'photos', 'description')),
  mls_value  text,
  site_value text,
  result     text not null check (result in ('ok', 'issue', 'unseen')),
  primary key (slug, checked_at, site, field)
);

-- Showings, from ShowingTime's notices (forwarded to the website's Gmail). One row per appointment slot; the newest
-- notice wins. No agent, brokerage or contact detail is ever stored.
create table if not exists portal_showing (
  slug       text not null references portal_home (slug) on delete cascade,
  starts_at  text not null check (starts_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]'),  -- Central
  status     text not null check (status in ('requested', 'confirmed', 'cancelled', 'declined', 'rescheduled')),
  src_at     text not null,                     -- UTC time of the notice that set this status
  primary key (slug, starts_at)
);

-- Buyer-agent feedback, from ShowingTime's FEEDBACK RECEIVED notices. The comment is stored with names, phone numbers,
-- addresses and links taken out. Patrick can hide any entry in /portal/admin; the client page shows only visible ones.
create table if not exists portal_feedback (
  ref         text primary key check (ref not glob '*[^0-9]*'),  -- the number after 'LA FB REC' at the foot of the notice
  slug        text not null references portal_home (slug) on delete cascade,
  shown_at    text,                             -- the showing it is about, Central 'YYYY-MM-DD HH:MM'
  interest    text check (interest is null or length(interest) <= 60),
  experience  text check (experience is null or length(experience) <= 60),
  price_view  text check (price_view is null or length(price_view) <= 60),
  rating      integer check (rating is null or rating between 1 and 5),
  comment     text check (comment is null or length(comment) <= 800),
  hidden      integer not null default 0,
  received_at text not null                     -- UTC time of the notice
);
create index if not exists portal_feedback_slug on portal_feedback (slug, shown_at);

-- The market a page watches, set by Patrick on the admin map: the agreed list price, a price range around it, and a
-- radius around a point (the home, unless he moves it). With no row, or no radius, a page watches the whole village
-- in a band of 25% below to 33% above the projected price, as before.
create table if not exists portal_area (
  slug          text primary key references portal_home (slug) on delete cascade,
  list_price    integer check (list_price is null or list_price > 0),
  list_price_on text check (list_price_on is null or list_price_on glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  lat           real check (lat is null or lat between -90 and 90),
  lng           real check (lng is null or lng between -180 and 180),
  radius_mi     real check (radius_mi is null or radius_mi between 0.1 and 10),
  lo_pct        integer not null default 25 check (lo_pct between 0 and 90),
  hi_pct        integer not null default 33 check (hi_pct between 0 and 300),
  updated_at    text not null default (datetime('now'))
);

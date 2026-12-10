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

-- ---------------------------------------------------------------- the client tabs (added December 2026)
-- To-do, Home Book, timeline, listing details, offers and media. Rows here hold contracts, offers and photographs:
-- they live in this database only, behind the page password, and never in git, a commit, a log or a ledger.
-- Files (PDFs and photographs) are kept here too, in parts of at most 1 MB, because the account has no R2 storage.

-- Per-home switches. review_mode: what the daily job writes about offers and contracts (offer terms, document key
-- points, the listing summary) arrives hidden until Patrick shows it ('review'), or shows at once ('auto').
-- alert_mode: client alerts are always drafts; 'outlook' also leaves each one as a draft in Patrick's Outlook. Nothing
-- is ever sent by the portal or the job.
create table if not exists portal_prefs (
  slug        text primary key references portal_home (slug) on delete cascade,
  review_mode text not null default 'review' check (review_mode in ('review', 'auto')),
  alert_mode  text not null default 'hold' check (alert_mode in ('hold', 'outlook')),
  updated_at  text not null default (datetime('now'))
);

-- The client's to-do list: things to sign, fill in, approve, confirm or review. Patrick adds them in admin; the job
-- adds them from the listing (a showing to confirm, an offer to read). ref ties an item to what it is about, so the
-- job never adds the same one twice: 'showing:<starts_at>', 'offer:<id>', 'doc:<id>', 'book'.
create table if not exists portal_todo (
  id         text primary key check (length(id) = 26 and id not glob '*[^a-z2-7]*'),
  slug       text not null references portal_home (slug) on delete cascade,
  kind       text not null check (kind in ('sign', 'fill', 'approve', 'confirm', 'review', 'upload', 'task')),
  title      text not null check (length(title) between 1 and 140),
  detail     text check (detail is null or length(detail) <= 800),
  due_on     text check (due_on is null or due_on glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  link       text check (link is null or (link like 'https://%' and length(link) <= 400)),
  ref        text check (ref is null or length(ref) <= 80),
  source     text not null default 'patrick' check (source in ('patrick', 'job')),
  status     text not null default 'open' check (status in ('open', 'done', 'declined', 'waived')),
  answer     text check (answer is null or length(answer) <= 400),
  done_at    text,
  done_by    text check (done_by is null or done_by in ('client', 'patrick')),
  hidden     integer not null default 0,
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now'))
);
create unique index if not exists portal_todo_ref on portal_todo (slug, ref) where ref is not null;

-- The Home Book as the client fills it in: one row per field, keyed by the template's field names (public/portal/
-- homebook.js lists the ones a client may fill). Facts from the MLS and the public record are not stored here: they
-- come with the morning snapshot and fill a field until the client writes over it.
create table if not exists portal_book (
  slug       text not null references portal_home (slug) on delete cascade,
  k          text not null check (length(k) between 1 and 60 and k not glob '*[^a-z0-9_]*'),
  v          text not null check (length(v) between 1 and 2000),
  by_whom    text not null default 'client' check (by_whom in ('client', 'patrick')),
  updated_at text not null default (datetime('now')),
  primary key (slug, k)
);

-- Patrick's word on a timeline milestone (the keys are in public/portal/milestones.js): a date, done, a note, or hidden.
create table if not exists portal_milestone (
  slug       text not null references portal_home (slug) on delete cascade,
  k          text not null check (length(k) between 1 and 24 and k not glob '*[^a-z0-9_]*'),
  on_date    text check (on_date is null or on_date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  done       integer check (done is null or done in (0, 1)),
  note       text check (note is null or length(note) <= 300),
  hidden     integer not null default 0,
  updated_at text not null default (datetime('now')),
  primary key (slug, k)
);

-- Files: PDFs and photographs, checked by their first bytes on upload, kept in parts of at most 1 MB.
create table if not exists portal_file (
  id         text primary key check (length(id) = 26 and id not glob '*[^a-z2-7]*'),
  slug       text not null references portal_home (slug) on delete cascade,
  mime       text not null check (mime in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  name       text check (name is null or length(name) <= 120),
  bytes      integer not null check (bytes between 1 and 20971520),
  parts      integer not null check (parts between 1 and 20),
  sha256     text not null check (length(sha256) = 64),
  complete   integer not null default 0,
  created_at text not null default (datetime('now'))
);
create index if not exists portal_file_slug on portal_file (slug);
create table if not exists portal_file_part (
  file_id text not null references portal_file (id) on delete cascade,
  n       integer not null check (n between 0 and 19),
  data    blob not null check (length(data) between 1 and 1048576),
  primary key (file_id, n)
);

-- The media tab: photographs, floor plans, the brochure, and links to the film and the 3D tour. A row from the cockpit
-- deal vault carries src 'vault:<asset id>', so sending it twice replaces it instead of adding a copy.
create table if not exists portal_media (
  id         text primary key check (length(id) = 26 and id not glob '*[^a-z2-7]*'),
  slug       text not null references portal_home (slug) on delete cascade,
  kind       text not null check (kind in ('photo', 'floorplan', 'brochure', 'video', 'tour')),
  file_id    text references portal_file (id) on delete set null,
  thumb_id   text references portal_file (id) on delete set null,
  url        text check (url is null or (url like 'https://%' and length(url) <= 400)),
  caption    text check (caption is null or length(caption) <= 200),
  w          integer, h integer,
  ord        integer not null default 0,
  cover      integer not null default 0,
  hidden     integer not null default 0,
  src        text check (src is null or length(src) <= 80),
  created_at text not null default (datetime('now')),
  altered    integer not null default 0          -- 1: a disclosed digital edit (declutter, sky); the page says so
);
-- upgrade (2026-12-09): alter table portal_media add column altered integer not null default 0;
create unique index if not exists portal_media_src on portal_media (slug, src) where src is not null;

-- Documents: the listing agreement, disclosures, the contract, amendments, reports. points is a JSON array of short
-- plain-language key points. status 'to_sign' puts a signing item on the client's to-do list.
create table if not exists portal_doc (
  id         text primary key check (length(id) = 26 and id not glob '*[^a-z2-7]*'),
  slug       text not null references portal_home (slug) on delete cascade,
  doc_type   text not null check (doc_type in ('listing_agreement', 'buyer_agreement', 'disclosures', 'contract', 'amendment', 'inspection',
               'appraisal', 'title', 'survey', 'association', 'closing_statement', 'floor_plan', 'marketing', 'other')),
  title      text not null check (length(title) between 1 and 140),
  signed_on  text check (signed_on is null or signed_on glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  status     text not null default 'signed' check (status in ('to_sign', 'signed', 'info', 'superseded')),
  points     text check (points is null or (json_valid(points) and length(points) <= 6000)),
  file_id    text references portal_file (id) on delete set null,
  sign_link  text check (sign_link is null or (sign_link like 'https://%' and length(sign_link) <= 400)),
  hidden     integer not null default 0,
  src        text check (src is null or length(src) <= 80),   -- 'vault:<asset id>' when it came from the cockpit's deal vault
  added_by   text not null default 'patrick' check (added_by in ('patrick', 'client', 'vault')),
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now'))
);
create unique index if not exists portal_doc_src on portal_doc (slug, src) where src is not null;

-- What has been sent and decided: emails, letters, calls, meetings and decisions, one line each, for the listing
-- details tab. src 'gmail:<message id>' or 'outlook:<id>' keeps the job from adding a message twice.
create table if not exists portal_event (
  id         text primary key check (length(id) = 26 and id not glob '*[^a-z2-7]*'),
  slug       text not null references portal_home (slug) on delete cascade,
  at         text not null check (at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'),   -- Central
  kind       text not null check (kind in ('email', 'letter', 'call', 'meeting', 'text', 'decision', 'note')),
  title      text not null check (length(title) between 1 and 160),
  body       text check (body is null or length(body) <= 1200),
  hidden     integer not null default 0,
  src        text check (src is null or length(src) <= 80),
  created_at text not null default (datetime('now'))
);
create unique index if not exists portal_event_src on portal_event (slug, src) where src is not null;

-- The listing's important points, as a JSON array of {h, t}: written by Patrick, or by the job from the documents,
-- offers and messages (hidden until shown when the home's review_mode is 'review').
create table if not exists portal_summary (
  slug       text primary key references portal_home (slug) on delete cascade,
  points     text not null check (json_valid(points) and length(points) <= 8000),
  by_whom    text not null default 'patrick' check (by_whom in ('patrick', 'job')),
  visible    integer not null default 1,
  updated_at text not null default (datetime('now'))
);

-- Offers. The buyer is a label ('Buyer A'), never a name; no agent, brokerage or contact detail is stored. The job
-- reads an offer from the website mailbox, writes its terms and a plain summary here, and holds it hidden (visible 0)
-- until Patrick shows it, unless the home's review_mode is 'auto'. The PDF, when attached, is a portal_file.
create table if not exists portal_offer (
  id              text primary key check (length(id) = 26 and id not glob '*[^a-z2-7]*'),
  slug            text not null references portal_home (slug) on delete cascade,
  received_at     text not null check (received_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]'),  -- Central
  buyer_label     text not null check (length(buyer_label) between 1 and 40),
  round           integer not null default 1 check (round between 1 and 20),
  status          text not null default 'received' check (status in ('received', 'countered', 'accepted', 'declined', 'expired', 'withdrawn', 'superseded')),
  price           integer check (price is null or price > 0),
  earnest         integer check (earnest is null or earnest >= 0),
  financing       text check (financing is null or financing in ('cash', 'conventional', 'jumbo', 'fha', 'va', 'other')),
  down_pct        real check (down_pct is null or down_pct between 0 and 100),
  appraisal       text check (appraisal is null or length(appraisal) <= 80),
  inspection_days integer check (inspection_days is null or inspection_days between 0 and 60),
  attorney_days   integer check (attorney_days is null or attorney_days between 0 and 60),
  mortgage_days   integer check (mortgage_days is null or mortgage_days between 0 and 120),
  sale_contingency integer check (sale_contingency is null or sale_contingency in (0, 1)),
  closing_on      text check (closing_on is null or closing_on glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  possession      text check (possession is null or length(possession) <= 80),
  credits         integer check (credits is null or credits >= 0),
  escalation      text check (escalation is null or length(escalation) <= 200),
  expires_at      text check (expires_at is null or expires_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] [0-9][0-9]:[0-9][0-9]'),
  inclusions      text check (inclusions is null or length(inclusions) <= 400),
  terms           text check (terms is null or (json_valid(terms) and length(terms) <= 3000)),   -- other points, a JSON array of strings
  summary         text check (summary is null or length(summary) <= 1500),
  file_id         text references portal_file (id) on delete set null,
  visible         integer not null default 0,
  src             text check (src is null or length(src) <= 80),
  created_at      text not null default (datetime('now')),
  updated_at      text not null default (datetime('now'))
);
create unique index if not exists portal_offer_src on portal_offer (slug, src) where src is not null;

-- Alerts for the client (a new offer, a showing to confirm, a document to sign), always drafts: the email and text
-- wording wait in admin for Patrick, who sends them himself. 'in_outlook' means the job left the email as a draft in his
-- Outlook (alert_mode 'outlook'); 'sent' is Patrick's own mark after he sends it.
create table if not exists portal_alert (
  id         text primary key check (length(id) = 26 and id not glob '*[^a-z2-7]*'),
  slug       text not null references portal_home (slug) on delete cascade,
  kind       text not null check (kind in ('offer', 'showing', 'todo', 'doc', 'milestone', 'note')),
  ref        text check (ref is null or length(ref) <= 80),
  subject    text not null check (length(subject) between 1 and 160),
  email      text not null check (length(email) between 1 and 4000),
  sms        text check (sms is null or length(sms) <= 480),
  status     text not null default 'draft' check (status in ('draft', 'in_outlook', 'sent', 'dismissed')),
  created_at text not null default (datetime('now')),
  updated_at text not null default (datetime('now'))
);
create unique index if not exists portal_alert_ref on portal_alert (slug, kind, ref) where ref is not null;

-- The client's intake: how they like to hear from us, who decides, their move, how showings work at the house, open
-- houses, preparation. One row per answer, keyed by the question keys in public/portal/intake.js. Answers feed the
-- client-portal job: the channel each alert draft is written for, the showing instructions Patrick sets in ShowingTime,
-- and the SOP steps they inform.
create table if not exists portal_intake (
  slug       text not null references portal_home (slug) on delete cascade,
  k          text not null check (length(k) between 1 and 40 and k not glob '*[^a-z0-9_]*'),
  v          text not null check (length(v) between 1 and 1500),
  by_whom    text not null default 'client' check (by_whom in ('client', 'patrick')),
  updated_at text not null default (datetime('now')),
  primary key (slug, k)
);

-- Dates the client blocks for showings (a trip, a family event). The page shows them on the Showings tab; the job
-- flags a ShowingTime request that falls inside one, and Patrick sets the block in ShowingTime.
create table if not exists portal_block (
  id         text primary key check (length(id) = 26 and id not glob '*[^a-z2-7]*'),
  slug       text not null references portal_home (slug) on delete cascade,
  from_on    text not null check (from_on glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  to_on      text not null check (to_on glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' and to_on >= from_on),
  hours      text check (hours is null or length(hours) <= 60),   -- part of a day, e.g. '2 PM to 5 PM'; null means all day
  note       text check (note is null or length(note) <= 200),
  by_whom    text not null default 'client' check (by_whom in ('client', 'patrick')),
  set_in_st  integer not null default 0,                           -- Patrick's mark: the block is set in ShowingTime
  created_at text not null default (datetime('now'))
);
create index if not exists portal_block_slug on portal_block (slug, from_on);

-- What Patrick deleted here that came from the deal vault, so the daily vault sync does not put it back. Sending the
-- file again from the vault's own button (the import window) clears the mark.
create table if not exists portal_tomb (
  slug       text not null references portal_home (slug) on delete cascade,
  src        text not null check (length(src) <= 80),
  at         text not null default (datetime('now')),
  primary key (slug, src)
);

// Client portal: every request under /portal. Pages Functions (functions/portal/[[path]].js) hands it over.
//   /portal                         a private-page notice
//   /portal/<page>                  the sign-in card, or the page once signed in (Patrick sees any page as advisor)
//   /portal/<page>/data             the page's figures, JSON, signed in only
//   /portal/<page>/letter/<week>    a sent Friday letter (Patrick: any letter)
//   /portal/<page>/todo, /book      POST: the client answers a to-do item or fills in the Home Book (JSON back)
//   /portal/<page>/file/<id>        a photograph or document on the page (?dl=1 to download)
//   /portal/<page>/docs             POST: the client sends Patrick a document, or removes one they sent
//   /portal/sync                    POST, server to server: the cockpit's daily deal-vault sync and its Client Portal
//                                   tab's progress counts and one-time open links (PORTAL_SYNC_TOKEN)
//   /portal/admin...                Patrick's admin, behind the PORTAL_ADMIN_PASSWORD secret
//   /portal/admin/home/<page>       one home's tabs: to-dos, offers, documents, timeline, media, client alerts
//   /portal/admin/import?home=<page> the window the cockpit's deal vault opens to send photographs and documents
// Fails closed: no D1 binding, no page; no admin secret, no admin.
import { renderLetter } from '../public/portal/letter.js';
import * as A from './auth.js';
import * as L from './listing.js';
import * as V from './views.js';
import * as T from './tabs.js';
import * as F from './files.js';
import * as VH from './views-home.js';

const SLUG = /^[a-z2-7]{26}$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const LOCK_N = 6, LOCK_S = 900;
const CLIENT = '__Host-pc', ADMIN = '__Host-pa';

const BASE = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'same-origin',          // not no-referrer: that makes browsers send Origin: null on the sign-in POST
  'X-Content-Type-Options': 'nosniff',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
const PAGE_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; object-src 'none'";
// The admin page also draws OpenStreetMap tiles under the market-area map (Patrick only; client pages load nothing
// from another site).
const ADMIN_CSP = PAGE_CSP.replace("img-src 'self' data:", "img-src 'self' data: blob: https://tile.openstreetmap.org");
// The cockpit (Life OS) may hand files to the import window by postMessage; nothing else may. PORTAL_COCKPIT_ORIGIN
// (a plain setting, not a secret) replaces the default if the cockpit moves.
const COCKPIT_ORIGIN = 'https://life-os-cockpit-patrick-milhaupt.vercel.app';
// Letters are email HTML: no scripts, no forms, a sandbox of their own.
const LETTER_CSP = "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; font-src https: data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

function html(body, status = 200, extra = {}) {
  return new Response(body, { status, headers: { ...BASE, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': PAGE_CSP, 'X-Frame-Options': 'DENY', ...extra } });
}
const adminHtml = (body, status = 200) => html(body, status, { 'Content-Security-Policy': ADMIN_CSP });
function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...BASE, 'Content-Type': 'application/json; charset=utf-8' } });
}
function redirect(to, cookie) {
  const h = { ...BASE, Location: to };
  if (cookie) h['Set-Cookie'] = cookie;
  return new Response(null, { status: 303, headers: h });
}

export async function handle(ctx) {
  const { request: req, env } = ctx;
  const url = new URL(req.url);
  const parts = url.pathname.replace(/^\/portal\/?/, '').split('/').filter(Boolean);

  // the page's own scripts and styles are ordinary static files, and so is the Nocturne backdrop
  if (parts.length === 1 && /^[\w-]+\.(js|css)$/.test(parts[0])) return ctx.next();
  if (parts.length === 2 && parts[0] === 'nocturne' && /^[\w-]+\.(webp|png)$/.test(parts[1])) return ctx.next();
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') return html(V.notice(), 405, { Allow: 'GET, POST' });
  // the vault sync comes from the cockpit's server, not a browser: no Origin, a bearer token instead
  if (parts.length === 1 && parts[0] === 'sync') return env.PORTAL_DB ? sync(req, env, env.PORTAL_DB).catch((e) => { console.error('portal sync', e && e.stack || e); return json({ error: 'unavailable' }, 503); }) : json({ error: 'unavailable' }, 503);
  // every POST must come from this site's own pages
  if (req.method === 'POST' && req.headers.get('Origin') !== url.origin) return html(V.notice(), 403);
  if (!env.PORTAL_DB) return html(V.unavailable(), 503);

  const db = env.PORTAL_DB;
  try {
    if (!parts.length) return html(V.notice());
    if (parts[0] === 'admin') return await admin(req, env, db, parts.slice(1), url, ctx);
    if (!SLUG.test(parts[0])) return html(V.notice(), 404);
    return await client(req, env, db, parts, url);
  } catch (e) {
    console.error('portal', e && e.stack || e);
    return html(V.unavailable(), 503);
  }
}

// ---------------------------------------------------------------- lock
async function locked(db, k) {
  const r = await db.prepare('select count(*) n from portal_attempt where k = ?1 and at > ?2').bind(k, Math.floor(Date.now() / 1000) - LOCK_S).first();
  return r.n >= LOCK_N;
}
async function miss(db, k) {
  const now = Math.floor(Date.now() / 1000);
  await db.batch([
    db.prepare('insert into portal_attempt (k, at) values (?1, ?2)').bind(k, now),
    db.prepare('delete from portal_attempt where at < ?1').bind(now - 86400),
  ]);
}
const getHome = (db, slug) => db.prepare('select * from portal_home where slug = ?1').bind(slug).first();
// Until the live-listing tables (schema.sql) are in D1, pages and admin carry on without them instead of failing.
const noTables = (empty) => (e) => { if (/no such table/i.test(String(e && e.message))) return empty; throw e; };
// The agreement date has its own column (added 2026-12-09). Until the D1 upgrade line in schema.sql has run, the rest
// of the home still saves and the flash says the column is missing. Returns false only when the column is missing.
async function setAgreement(db, slug, on) {
  try { await db.prepare('update portal_home set agreement_on = ?2 where slug = ?1').bind(slug, on).run(); return true; }
  catch (e) { if (/no such column/i.test(String(e && e.message))) return on == null; throw e; }
}

async function isAdmin(req, env, db) {
  if (!env.PORTAL_ADMIN_PASSWORD) return false;
  return A.adminOk(await A.signingKey(db), env.PORTAL_ADMIN_PASSWORD, A.readCookie(req, ADMIN));
}

// ---------------------------------------------------------------- client pages
async function client(req, env, db, parts, url) {
  const slug = parts[0];
  const home = await getHome(db, slug);
  const key = await A.signingKey(db);
  const advisor = await isAdmin(req, env, db);
  const signedIn = advisor ? !!home : await A.clientOk(key, A.readCookie(req, CLIENT), home);

  if (parts.length === 1 && req.method === 'POST') {
    if (await locked(db, slug)) return html(V.gate(slug, 'Too many tries. Wait fifteen minutes, then try again.', true));
    const form = await req.formData();
    if (await A.checkPassword(home, form.get('password'))) {
      await db.prepare('delete from portal_attempt where k = ?1').bind(slug).run();
      return redirect(`/portal/${slug}`, A.setCookie(CLIENT, await A.clientCookie(key, home), A.CLIENT_DAYS * 86400));
    }
    await miss(db, slug);
    const now = await locked(db, slug);
    return html(V.gate(slug, now ? 'Too many tries. Wait fifteen minutes, then try again.' : 'That password doesn’t match. Check the one in Patrick’s note.', now));
  }
  // ?k=: the one-time link the cockpit asked the sync for; it sets the client cookie and drops the key from the address
  if (parts.length === 1 && req.method !== 'POST' && url.searchParams.has('k')) {
    if (await A.openOk(key, url.searchParams.get('k'), home)) return redirect(`/portal/${slug}`, A.setCookie(CLIENT, await A.clientCookie(key, home), A.CLIENT_DAYS * 86400));
    return redirect(`/portal/${slug}`);
  }
  if (parts.length === 1) return html(signedIn ? V.shell(home, advisor) : V.gate(slug));

  if (parts[1] === 'signout' && parts.length === 2 && req.method === 'POST') return redirect(`/portal/${slug}`, A.setCookie(CLIENT, '', 0));
  if (!signedIn) return parts[1] === 'data' ? json({ error: 'signed out' }, 401) : html(V.gate(slug), 401);

  if (parts[1] === 'data' && parts.length === 2) return json(await pageData(db, home, advisor));
  const write = { todo: T.clientTodo, book: T.clientBook, intake: T.clientIntake, block: T.clientBlock, docs: T.clientDoc }[parts[1]];
  if (req.method === 'POST' && parts.length === 2 && write) {
    if (!home.active && !advisor) return json({ error: 'locked' }, 403);
    const form = await req.formData();
    const [status, body] = await write(db, home, form, advisor).catch(noTables([503, { error: 'not ready' }]));
    return json(body, status);
  }
  if (parts[1] === 'file' && parts.length === 3 && req.method !== 'POST') {
    const id = parts[2];
    if (!(await F.visibleTo(db, slug, id, advisor).catch(noTables(false)))) return html(V.notice(), 404);
    const r = await F.fileResponse(db, slug, id, req, BASE, url.searchParams.get('dl') === '1');
    return r || html(V.notice(), 404);
  }
  if (parts[1] === 'letter' && parts.length === 3 && ISO.test(parts[2])) {
    const l = await db.prepare('select week_of, status, body from portal_letter where slug = ?1 and week_of = ?2').bind(slug, parts[2]).first();
    if (!l || (!advisor && l.status !== 'sent')) return html(V.notice(), 404);
    return letterResponse(home, JSON.parse(l.body), l.week_of, url.origin);
  }
  return html(V.notice(), 404);
}

// Snapshot + the village's field + the launch field + the letter list + the live listing: one JSON for portal.js.
async function pageData(db, home, advisor) {
  const [snap, field, launch, letters, listing] = await Promise.all([
    db.prepare('select as_of, built_at, body from portal_snapshot where slug = ?1').bind(home.slug).first(),
    db.prepare('select as_of, built_at, body from portal_market where key = ?1').bind('field:' + home.village).first(),
    db.prepare("select as_of, built_at, body from portal_market where key = 'launch'").first(),
    db.prepare(`select week_of, status from portal_letter where slug = ?1 ${advisor ? '' : "and status = 'sent'"} order by week_of desc limit 26`).bind(home.slug).all(),
    L.listingData(db, home.slug, advisor).catch(noTables({ links: [], showings: [], feedback: [], now: L.nowCT() })),
  ]);
  if (!snap) return { pending: true, title: home.title, advisor };
  const p = JSON.parse(snap.body);
  p.home = { ...p.home, address: home.title, slug: home.slug, agreement_on: home.agreement_on || null };
  p.built_at = snap.built_at;
  p.advisor = advisor;
  p.field = field ? JSON.parse(field.body) : null;
  if (p.launch) {
    const L = launch ? JSON.parse(launch.body) : null;
    p.launch = { ...p.launch, field: L ? L.field : [], n_launches: L ? L.n_launches : 0, villages: (L && L.villages) || [], n_by_village: (L && L.n_by_village) || {} };
  }
  p.letters = (letters.results || []).map((l) => ({ week_of: l.week_of, status: l.status }));
  p.listing = listing;
  Object.assign(p, await T.tabsData(db, home, advisor));
  return p;
}

function letterResponse(home, body, weekOf, origin) {
  body.home = { ...body.home, address: home.title };
  const { html: page } = renderLetter(body, { weekOf, portalUrl: `${origin}/portal/${home.slug}` });
  return new Response(page, { headers: { ...BASE, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': LETTER_CSP, 'X-Frame-Options': 'SAMEORIGIN' } });
}

// ---------------------------------------------------------------- the deal-vault sync
// Fails closed: no PORTAL_SYNC_TOKEN secret, no sync. Wrong tokens count against a lock like the sign-in's.
async function sync(req, env, db) {
  if (!env.PORTAL_SYNC_TOKEN || req.method !== 'POST') return json({ error: 'not found' }, 404);
  const key = await A.signingKey(db);
  const ipKey = 'sync:' + (await A.mac(key, 'ip|' + (req.headers.get('CF-Connecting-IP') || 'unknown'))).slice(0, 16);
  if (await locked(db, ipKey)) return json({ error: 'locked' }, 429);
  const got = String(req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!A.same(await A.mac(key, 'sync|' + got), await A.mac(key, 'sync|' + env.PORTAL_SYNC_TOKEN))) { await miss(db, ipKey); return json({ error: 'unauthorized' }, 401); }
  const form = await req.formData();
  // op 'open': a one-time link that opens one client page signed in (the cockpit's Client Portal tab, for Patrick or
  // a co-list partner on a joint client). The cockpit decides who may ask for which page; here the key is the proof.
  if (form.get('op') === 'open') {
    const slug = String(form.get('home') || '');
    const home = SLUG.test(slug) ? await getHome(db, slug) : null;
    if (!home) return json({ error: 'unknown page' }, 404);
    if (!home.active) return json({ error: 'the page is locked' }, 409);
    if (!home.pw_set_at) return json({ error: 'the page has no password yet' }, 409);
    return json({ ok: true, url: `/portal/${slug}?k=${await A.openToken(key, home)}`, expires_in: A.OPEN_S });
  }
  const [status, body] = await T.syncOp(db, form).catch(noTables([503, { error: 'The database still needs the client-tab tables (schema.sql).' }]));
  return json(body, status);
}

// ---------------------------------------------------------------- admin
async function admin(req, env, db, parts, url, ctx) {
  const secret = env.PORTAL_ADMIN_PASSWORD;
  const key = await A.signingKey(db);
  const ok = secret ? await A.adminOk(key, secret, A.readCookie(req, ADMIN)) : false;
  // the lock is kept per address (hashed), plus an overall ceiling, so no one can lock Patrick out from elsewhere for long
  const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
  const ipKey = 'admin:' + (await A.mac(key, 'ip|' + ip)).slice(0, 16);

  if (req.method === 'POST' && parts.length === 0) {
    const form = await req.formData();
    const op = String(form.get('op') || '');
    if (op === 'login') {
      if (!secret) return html(V.adminLogin('', true), 503);
      if (await locked(db, ipKey) || await overall(db)) return html(V.adminLogin('Too many tries. Wait fifteen minutes.', false, true));
      if (await A.adminPasswordOk(key, secret, form.get('password'))) {
        await db.prepare('delete from portal_attempt where k = ?1').bind(ipKey).run();
        return redirect(backTo(form.get('next')), A.setCookie(ADMIN, await A.adminCookie(key, secret), A.ADMIN_HOURS * 3600));
      }
      await miss(db, ipKey);
      return html(V.adminLogin('That is not the admin password.', false, false, backTo(form.get('next'))));
    }
    if (op === 'logout') return redirect('/portal/admin', A.setCookie(ADMIN, '', 0));
    if (!ok) return wantsJson(req) ? json({ error: 'signed out' }, 401) : redirect('/portal/admin');
    if (op.startsWith('t_')) return tabOp(req, db, op, form, url);
    return adminOp(db, op, form, url);
  }

  if (!secret) return html(V.adminLogin('', true), 503);
  // signed out on one home's page or the import window: sign in there, then come back to it (only these two)
  if (!ok) return parts.length && backTo(url.pathname + url.search) === '/portal/admin' ? redirect('/portal/admin') : html(V.adminLogin('', false, false, parts.length ? url.pathname + url.search : ''));

  if (parts.length === 0) return adminHtml(await adminView(db, url, { flash: DONE[url.searchParams.get('done')] }));
  // /portal/admin/home/<page>: one home's tabs
  if (parts[0] === 'home' && parts.length === 2 && SLUG.test(parts[1])) {
    const home = await getHome(db, parts[1]);
    if (!home) return html(V.notice(), 404);
    return adminHtml(await homeView(db, home, { flash: TAB_DONE[url.searchParams.get('done')] }));
  }
  // /portal/admin/import?home=<page>: the window the cockpit opens to hand over photographs and documents
  if (parts[0] === 'import' && parts.length === 1) {
    const home = SLUG.test(url.searchParams.get('home') || '') ? await getHome(db, url.searchParams.get('home')) : null;
    if (!home) return html(V.notice(), 404);
    return adminHtml(VH.adminImport(home, env.PORTAL_COCKPIT_ORIGIN || COCKPIT_ORIGIN));
  }
  // /portal/admin/letter/<page>/<week | next>
  if (parts[0] === 'letter' && parts.length === 3 && SLUG.test(parts[1])) {
    const home = await getHome(db, parts[1]);
    if (!home) return html(V.notice(), 404);
    if (parts[2] === 'next') {
      const snap = await db.prepare('select body from portal_snapshot where slug = ?1').bind(home.slug).first();
      if (!snap) return html(V.notice(), 404);
      return letterResponse(home, JSON.parse(snap.body), nextFriday(), url.origin);
    }
    if (!ISO.test(parts[2])) return html(V.notice(), 404);
    const l = await db.prepare('select body from portal_letter where slug = ?1 and week_of = ?2').bind(home.slug, parts[2]).first();
    if (!l) return html(V.notice(), 404);
    return letterResponse(home, JSON.parse(l.body), parts[2], url.origin);
  }
  return html(V.notice(), 404);
}

// where sign-in may return to: one home's admin page or the import window, nothing else
function backTo(v) {
  const s = String(v || '');
  return /^\/portal\/admin\/(home\/[a-z2-7]{26}|import\?home=[a-z2-7]{26})$/.test(s) ? s : '/portal/admin';
}

// what a redirect after a change says (a fixed list: no text travels in the link)
const DONE = {
  added: 'Added. Make a password when you are ready to share the page; figures arrive with the next morning’s refresh.',
  saved: 'Saved. The page shows the change after the next morning’s refresh.',
  added_nocol: 'Added, without the agreement date: the database still needs its agreement_on column (schema.sql, upgrade line).',
  saved_nocol: 'Saved, without the agreement date: the database still needs its agreement_on column (schema.sql, upgrade line).',
  locked: 'Locked. The page is closed and its figures stop refreshing.',
  unlocked: 'Unlocked. The old password works again.',
  listing: 'Listing saved. Links show on the page at once; the next morning’s run checks them.',
  hidden: 'Hidden. Your client no longer sees that feedback.',
  shown: 'Shown. Your client sees that feedback on the page.',
  area: 'Market area saved. The page follows it from the next morning’s refresh.',
};

// one home's tabs: what a change says, and the change itself
const TAB_DONE = {
  prefs: 'Switches saved.', todo: 'To-do list saved. Your client sees it at once.', milestones: 'Timeline saved. Your client sees it at once.',
  doc: 'Documents saved.', event: 'Saved to the record of what was sent and decided.', summary: 'The important points are saved.',
  offer: 'Offers saved.', media: 'Media saved.', alert: 'Alert marked.', showing: 'Showing saved.', intake: 'Showing block saved.',
};
const wantsJson = (req) => /application\/json/.test(req.headers.get('Accept') || '');
async function tabOp(req, db, op, form, url) {
  const slug = String(form.get('slug') || '');
  if (!SLUG.test(slug) || !(await getHome(db, slug))) return wantsJson(req) ? json({ error: 'unknown page' }, 404) : redirect('/portal/admin');
  const [done, err] = await T.adminTabOp(db, op, form, slug).catch(noTables([null, 'The database still needs the client-tab tables (schema.sql, “the client tabs”).']));
  if (wantsJson(req)) return json(err ? { error: err } : { ok: true }, err ? 400 : 200);
  if (err) return adminHtml(await homeView(db, await getHome(db, slug), { flash: 'Not saved. ' + err }), 400);
  return redirect(`/portal/admin/home/${slug}?done=${done}#${done}`);
}
async function homeView(db, home, extra = {}) {
  const d = await T.adminHomeData(db, home).catch(noTables(null));
  const snap = await db.prepare(`select as_of, built_at, json_extract(body, '$.features') features, json_extract(body, '$.sop') sop from portal_snapshot where slug = ?1`).bind(home.slug).first();
  return VH.adminHome({ home, d, snap, ...extra });
}

async function overall(db) {
  const r = await db.prepare("select count(*) n from portal_attempt where k like 'admin:%' and at > ?1").bind(Math.floor(Date.now() / 1000) - LOCK_S).first();
  return r.n >= 30;
}

function nextFriday() {
  const d = new Date(V.todayCT() + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + ((5 - d.getUTCDay() + 7) % 7));
  return d.toISOString().slice(0, 10);
}

async function adminView(db, url, extra = {}) {
  const [homes, snaps, markets, run, letters, config, listing] = await Promise.all([
    db.prepare('select * from portal_home order by active desc, updated_at desc').all(),
    db.prepare(`select slug, as_of, built_at, json_extract(body, '$.home.lat') lat, json_extract(body, '$.home.lng') lng,
      json_array_length(body, '$.competition') n_comp, json_extract(body, '$.contracts') n_contracts, json_extract(body, '$.band.lo') lo, json_extract(body, '$.band.hi') hi from portal_snapshot`).all(),
    db.prepare('select key, as_of, built_at from portal_market').all(),
    db.prepare('select * from portal_run order by run_at desc limit 1').first(),
    db.prepare('select slug, week_of, status from portal_letter order by week_of desc').all(),
    db.prepare('select send_mode, sender from portal_config where id = 1').first(),
    L.adminListing(db).catch(noTables({ listing: {}, links: {}, feedback: {}, checks: {}, shows: {}, area: {} })),
  ]);
  return V.adminPage({ origin: url.origin, homes: homes.results || [], snaps: snaps.results || [], markets: markets.results || [], run, letters: letters.results || [], config, listing, ...extra });
}

// Reads and checks the add / edit form. Returns [row, error].
function homeForm(form) {
  const s = (k, n = 120) => String(form.get(k) || '').trim().slice(0, n);
  const address = s('address').replace(/\s+/g, ' ');
  const village = s('village');
  const price = parseInt(s('projected_price').replace(/[^0-9]/g, ''), 10);
  const row = {
    address, village, title: s('title') || address, projected_price: price,
    price_set_on: s('price_set_on'), phase: s('phase') || 'pre_listing',
    list_date: s('list_date') || null, contract_date: s('contract_date') || null, close_date: s('close_date') || null,
    agreement_on: s('agreement_on') || null,
    recipients: s('recipients', 300).split(/[\s,;]+/).filter(Boolean).join(', ') || null,
  };
  if (address.length < 4) return [null, 'Enter the street address.'];
  if (!V.VILLAGES.includes(village)) return [null, 'Choose the village.'];
  if (!(price > 10000 && price < 1e9)) return [null, 'Enter the projected price in whole dollars.'];
  if (!ISO.test(row.price_set_on)) return [null, 'Enter the date the price was set.'];
  if (!V.PHASES.some(([k]) => k === row.phase)) return [null, 'Choose a phase.'];
  for (const k of ['list_date', 'contract_date', 'close_date', 'agreement_on']) if (row[k] && !ISO.test(row[k])) return [null, 'Dates are year, month, day.'];
  if (row.agreement_on && row.list_date && row.agreement_on > row.list_date) return [null, 'The agreement is signed on or before the list date.'];
  if (row.recipients && !row.recipients.split(', ').every((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) return [null, 'Check the recipient addresses.'];
  return [row, null];
}

// Reads and checks the listing form (MLS number, go-live time, feedback mode, links). Returns [row, error].
function listingForm(form) {
  const s = (k, n = 400) => String(form.get(k) || '').trim().slice(0, n);
  const mls = s('mls_number', 20).replace(/\D/g, '');
  const liveIn = s('live_at', 20);
  const row = { mls_number: mls || null, live_at: L.ctToUtc(liveIn), feedback_mode: s('feedback_mode') === 'review' ? 'review' : 'auto', links: {} };
  if (mls && !(mls.length >= 6 && mls.length <= 10)) return [null, 'The MLS number is six to ten digits.'];
  if (liveIn && !row.live_at) return [null, 'Enter the go-live time as a date and time.'];
  for (const [site] of L.SITES) {
    const [u, err] = L.cleanLink(site, form.get('link_' + site));
    if (err) return [null, err];
    row.links[site] = u;
  }
  return [row, null];
}

// Reads and checks the market-area form (agreed list price, price range, radius and centre). Returns [row, error].
function areaForm(form) {
  const s = (k, n = 40) => String(form.get(k) || '').trim().slice(0, n);
  const int = (k) => { const v = s(k).replace(/[^0-9]/g, ''); return v ? parseInt(v, 10) : null; };
  const num = (k) => { const v = s(k); return v === '' ? null : Number(v); };
  const row = {
    list_price: int('list_price'), list_price_on: s('list_price_on') || null,
    lat: num('lat'), lng: num('lng'), radius_mi: s('scope') === 'village' ? null : num('radius_mi'),
    lo_pct: int('lo_pct') ?? 25, hi_pct: int('hi_pct') ?? 33,
  };
  if (row.list_price != null && !(row.list_price > 10000 && row.list_price < 1e9)) return [null, 'Enter the agreed list price in whole dollars.'];
  if (row.list_price != null && !row.list_price_on) row.list_price_on = V.todayCT();
  if (row.list_price == null) row.list_price_on = null;
  if (row.list_price_on && !ISO.test(row.list_price_on)) return [null, 'The date the list price was agreed is year, month, day.'];
  if (row.lo_pct > 90 || row.hi_pct > 300) return [null, 'The price range is at most 90% below and 300% above.'];
  if (row.radius_mi != null) {
    if (!(row.radius_mi >= 0.1 && row.radius_mi <= 10)) return [null, 'The radius is between 0.1 and 10 miles.'];
    if (!(Number.isFinite(row.lat) && Number.isFinite(row.lng) && Math.abs(row.lat) <= 90 && Math.abs(row.lng) <= 180)) return [null, 'Click the map to set the centre of the area.'];
    row.lat = Math.round(row.lat * 1e4) / 1e4; row.lng = Math.round(row.lng * 1e4) / 1e4; row.radius_mi = Math.round(row.radius_mi * 100) / 100;
  } else { row.lat = null; row.lng = null; }
  return [row, null];
}

async function adminOp(db, op, form, url) {
  const slug = String(form.get('slug') || '');
  if (op === 'add') {
    const [r, err] = homeForm(form);
    if (err) return adminHtml(await adminView(db, url, { flash: 'Not added. ' + err }), 400);
    const s = A.newSlug();
    await db.prepare(`insert into portal_home (slug, title, address, village, projected_price, price_set_on, phase, list_date, contract_date, close_date, recipients)
      values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`)
      .bind(s, r.title, r.address, r.village, r.projected_price, r.price_set_on, r.phase, r.list_date, r.contract_date, r.close_date, r.recipients).run();
    const ok = await setAgreement(db, s, r.agreement_on);
    return redirect(`/portal/admin?done=${ok ? 'added' : 'added_nocol'}#h-${s}`);
  }
  if (!SLUG.test(slug)) return redirect('/portal/admin');
  const home = await getHome(db, slug);
  if (!home) return redirect('/portal/admin');
  if (op === 'edit') {
    const [r, err] = homeForm(form);
    if (err) return adminHtml(await adminView(db, url, { flash: 'Not saved. ' + err }), 400);
    await db.prepare(`update portal_home set title = ?2, address = ?3, village = ?4, projected_price = ?5, price_set_on = ?6, phase = ?7,
      list_date = ?8, contract_date = ?9, close_date = ?10, recipients = ?11, updated_at = datetime('now') where slug = ?1`)
      .bind(slug, r.title, r.address, r.village, r.projected_price, r.price_set_on, r.phase, r.list_date, r.contract_date, r.close_date, r.recipients).run();
    const ok = await setAgreement(db, slug, r.agreement_on);
    return redirect(`/portal/admin?done=${ok ? 'saved' : 'saved_nocol'}#h-${slug}`);
  }
  if (op === 'password') {
    const pw = A.newPassword();
    const h = await A.hashPassword(pw);
    await db.prepare("update portal_home set pw_hash = ?2, pw_salt = ?3, pw_iter = ?4, pw_set_at = strftime('%Y-%m-%d %H:%M:%f', 'now'), updated_at = datetime('now') where slug = ?1")
      .bind(slug, h.hash, h.salt, h.iter).run();
    await db.prepare('delete from portal_attempt where k = ?1').bind(slug).run();
    // shown in this response only: never in a link, a log or the database
    return adminHtml(await adminView(db, url, { password: { slug, title: home.title, pw } }));
  }
  if (op === 'listing') {
    const [r, err] = listingForm(form);
    if (err) return adminHtml(await adminView(db, url, { flash: 'Not saved. ' + err }), 400);
    const old = await db.prepare('select site, url, source, hidden from portal_link where slug = ?1').bind(slug).all();
    const was = Object.fromEntries((old.results || []).map((x) => [x.site, x]));
    const stmts = [db.prepare(`insert into portal_listing (slug, mls_number, live_at, feedback_mode) values (?1, ?2, ?3, ?4)
      on conflict (slug) do update set mls_number = excluded.mls_number, live_at = excluded.live_at, feedback_mode = excluded.feedback_mode, updated_at = datetime('now')`)
      .bind(slug, r.mls_number, r.live_at, r.feedback_mode)];
    for (const [site] of L.SITES) {
      const now = r.links[site], before = was[site];
      const shown = before && !before.hidden ? before.url : null;
      if (now === shown) continue;                  // unchanged: an automatic link stays automatic
      // a new or changed link becomes Patrick's; a cleared one is kept hidden so the job does not put it back
      stmts.push(db.prepare(`insert into portal_link (slug, site, url, source, hidden, found_at) values (?1, ?2, ?3, 'patrick', ?4, datetime('now'))
        on conflict (slug, site) do update set url = excluded.url, source = 'patrick', hidden = excluded.hidden, found_at = excluded.found_at`)
        .bind(slug, site, now, now ? 0 : 1));
    }
    await db.batch(stmts);
    return redirect(`/portal/admin?done=listing#h-${slug}`);
  }
  if (op === 'area') {
    const [r, err] = areaForm(form);
    if (err) return adminHtml(await adminView(db, url, { flash: 'Not saved. ' + err }), 400);
    await db.prepare(`insert into portal_area (slug, list_price, list_price_on, lat, lng, radius_mi, lo_pct, hi_pct) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
      on conflict (slug) do update set list_price = excluded.list_price, list_price_on = excluded.list_price_on, lat = excluded.lat, lng = excluded.lng,
      radius_mi = excluded.radius_mi, lo_pct = excluded.lo_pct, hi_pct = excluded.hi_pct, updated_at = datetime('now')`)
      .bind(slug, r.list_price, r.list_price_on, r.lat, r.lng, r.radius_mi, r.lo_pct, r.hi_pct).run();
    return redirect(`/portal/admin?done=area#h-${slug}`);
  }
  if (op === 'feedback') {
    const ref = String(form.get('ref') || '');
    const hide = form.get('hide') === '1' ? 1 : 0;
    if (!/^\d{1,20}$/.test(ref)) return redirect('/portal/admin');
    await db.prepare('update portal_feedback set hidden = ?3 where ref = ?1 and slug = ?2').bind(ref, slug, hide).run();
    return redirect(`/portal/admin?done=${hide ? 'hidden' : 'shown'}#h-${slug}`);
  }
  if (op === 'lock' || op === 'unlock') {
    await db.prepare("update portal_home set active = ?2, updated_at = datetime('now') where slug = ?1").bind(slug, op === 'unlock' ? 1 : 0).run();
    return redirect(`/portal/admin?done=${op === 'lock' ? 'locked' : 'unlocked'}#h-${slug}`);
  }
  return redirect('/portal/admin');
}

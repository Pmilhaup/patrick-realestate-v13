// Client portal: every request under /portal. Pages Functions (functions/portal/[[path]].js) hands it over.
//   /portal                         a private-page notice
//   /portal/<page>                  the sign-in card, or the page once signed in (Patrick sees any page as advisor)
//   /portal/<page>/data             the page's figures, JSON, signed in only
//   /portal/<page>/letter/<week>    a sent Friday letter (Patrick: any letter)
//   /portal/admin...                Patrick's admin, behind the PORTAL_ADMIN_PASSWORD secret
// Fails closed: no D1 binding, no page; no admin secret, no admin.
import { renderLetter } from '../public/portal/letter.js';
import * as A from './auth.js';
import * as V from './views.js';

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
// Letters are email HTML: no scripts, no forms, a sandbox of their own.
const LETTER_CSP = "sandbox allow-popups allow-popups-to-escape-sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; font-src https: data:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'";

function html(body, status = 200, extra = {}) {
  return new Response(body, { status, headers: { ...BASE, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': PAGE_CSP, 'X-Frame-Options': 'DENY', ...extra } });
}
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

  // the page's own scripts and styles are ordinary static files
  if (parts.length === 1 && /^[\w-]+\.(js|css)$/.test(parts[0])) return ctx.next();
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'POST') return html(V.notice(), 405, { Allow: 'GET, POST' });
  // every POST must come from this site's own pages
  if (req.method === 'POST' && req.headers.get('Origin') !== url.origin) return html(V.notice(), 403);
  if (!env.PORTAL_DB) return html(V.unavailable(), 503);

  const db = env.PORTAL_DB;
  try {
    if (!parts.length) return html(V.notice());
    if (parts[0] === 'admin') return await admin(req, env, db, parts.slice(1), url);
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
  if (parts.length === 1) return html(signedIn ? V.shell(home, advisor) : V.gate(slug));

  if (parts[1] === 'signout' && parts.length === 2 && req.method === 'POST') return redirect(`/portal/${slug}`, A.setCookie(CLIENT, '', 0));
  if (!signedIn) return parts[1] === 'data' ? json({ error: 'signed out' }, 401) : html(V.gate(slug), 401);

  if (parts[1] === 'data' && parts.length === 2) return json(await pageData(db, home, advisor));
  if (parts[1] === 'letter' && parts.length === 3 && ISO.test(parts[2])) {
    const l = await db.prepare('select week_of, status, body from portal_letter where slug = ?1 and week_of = ?2').bind(slug, parts[2]).first();
    if (!l || (!advisor && l.status !== 'sent')) return html(V.notice(), 404);
    return letterResponse(home, JSON.parse(l.body), l.week_of, url.origin);
  }
  return html(V.notice(), 404);
}

// Snapshot + the village's field + the launch field + the letter list: one JSON for portal.js.
async function pageData(db, home, advisor) {
  const [snap, field, launch, letters] = await Promise.all([
    db.prepare('select as_of, built_at, body from portal_snapshot where slug = ?1').bind(home.slug).first(),
    db.prepare('select as_of, built_at, body from portal_market where key = ?1').bind('field:' + home.village).first(),
    db.prepare("select as_of, built_at, body from portal_market where key = 'launch'").first(),
    db.prepare(`select week_of, status from portal_letter where slug = ?1 ${advisor ? '' : "and status = 'sent'"} order by week_of desc limit 26`).bind(home.slug).all(),
  ]);
  if (!snap) return { pending: true, title: home.title, advisor };
  const p = JSON.parse(snap.body);
  p.home = { ...p.home, address: home.title, slug: home.slug };
  p.built_at = snap.built_at;
  p.advisor = advisor;
  p.field = field ? JSON.parse(field.body) : null;
  if (p.launch) {
    const L = launch ? JSON.parse(launch.body) : null;
    p.launch = { ...p.launch, field: L ? L.field : [], n_launches: L ? L.n_launches : 0 };
  }
  p.letters = (letters.results || []).map((l) => ({ week_of: l.week_of, status: l.status }));
  return p;
}

function letterResponse(home, body, weekOf, origin) {
  body.home = { ...body.home, address: home.title };
  const { html: page } = renderLetter(body, { weekOf, portalUrl: `${origin}/portal/${home.slug}` });
  return new Response(page, { headers: { ...BASE, 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': LETTER_CSP, 'X-Frame-Options': 'SAMEORIGIN' } });
}

// ---------------------------------------------------------------- admin
async function admin(req, env, db, parts, url) {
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
        return redirect('/portal/admin', A.setCookie(ADMIN, await A.adminCookie(key, secret), A.ADMIN_HOURS * 3600));
      }
      await miss(db, ipKey);
      return html(V.adminLogin('That is not the admin password.'));
    }
    if (op === 'logout') return redirect('/portal/admin', A.setCookie(ADMIN, '', 0));
    if (!ok) return redirect('/portal/admin');
    return adminOp(db, op, form, url);
  }

  if (!secret) return html(V.adminLogin('', true), 503);
  if (!ok) return parts.length ? redirect('/portal/admin') : html(V.adminLogin());

  if (parts.length === 0) return html(await adminView(db, url, { flash: DONE[url.searchParams.get('done')] }));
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

// what a redirect after a change says (a fixed list: no text travels in the link)
const DONE = {
  added: 'Added. Make a password when you are ready to share the page; figures arrive with the next morning’s refresh.',
  saved: 'Saved. The page shows the change after the next morning’s refresh.',
  locked: 'Locked. The page is closed and its figures stop refreshing.',
  unlocked: 'Unlocked. The old password works again.',
};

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
  const [homes, snaps, markets, run, letters, config] = await Promise.all([
    db.prepare('select * from portal_home order by active desc, updated_at desc').all(),
    db.prepare('select slug, as_of, built_at from portal_snapshot').all(),
    db.prepare('select key, as_of, built_at from portal_market').all(),
    db.prepare('select * from portal_run order by run_at desc limit 1').first(),
    db.prepare('select slug, week_of, status from portal_letter order by week_of desc').all(),
    db.prepare('select send_mode, sender from portal_config where id = 1').first(),
  ]);
  return V.adminPage({ origin: url.origin, homes: homes.results || [], snaps: snaps.results || [], markets: markets.results || [], run, letters: letters.results || [], config, ...extra });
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
    recipients: s('recipients', 300).split(/[\s,;]+/).filter(Boolean).join(', ') || null,
  };
  if (address.length < 4) return [null, 'Enter the street address.'];
  if (!V.VILLAGES.includes(village)) return [null, 'Choose the village.'];
  if (!(price > 10000 && price < 1e9)) return [null, 'Enter the projected price in whole dollars.'];
  if (!ISO.test(row.price_set_on)) return [null, 'Enter the date the price was set.'];
  if (!V.PHASES.some(([k]) => k === row.phase)) return [null, 'Choose a phase.'];
  for (const k of ['list_date', 'contract_date', 'close_date']) if (row[k] && !ISO.test(row[k])) return [null, 'Dates are year, month, day.'];
  if (row.recipients && !row.recipients.split(', ').every((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e))) return [null, 'Check the recipient addresses.'];
  return [row, null];
}

async function adminOp(db, op, form, url) {
  const slug = String(form.get('slug') || '');
  if (op === 'add') {
    const [r, err] = homeForm(form);
    if (err) return html(await adminView(db, url, { flash: 'Not added. ' + err }), 400);
    const s = A.newSlug();
    await db.prepare(`insert into portal_home (slug, title, address, village, projected_price, price_set_on, phase, list_date, contract_date, close_date, recipients)
      values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)`)
      .bind(s, r.title, r.address, r.village, r.projected_price, r.price_set_on, r.phase, r.list_date, r.contract_date, r.close_date, r.recipients).run();
    return redirect(`/portal/admin?done=added#h-${s}`);
  }
  if (!SLUG.test(slug)) return redirect('/portal/admin');
  const home = await getHome(db, slug);
  if (!home) return redirect('/portal/admin');
  if (op === 'edit') {
    const [r, err] = homeForm(form);
    if (err) return html(await adminView(db, url, { flash: 'Not saved. ' + err }), 400);
    await db.prepare(`update portal_home set title = ?2, address = ?3, village = ?4, projected_price = ?5, price_set_on = ?6, phase = ?7,
      list_date = ?8, contract_date = ?9, close_date = ?10, recipients = ?11, updated_at = datetime('now') where slug = ?1`)
      .bind(slug, r.title, r.address, r.village, r.projected_price, r.price_set_on, r.phase, r.list_date, r.contract_date, r.close_date, r.recipients).run();
    return redirect(`/portal/admin?done=saved#h-${slug}`);
  }
  if (op === 'password') {
    const pw = A.newPassword();
    const h = await A.hashPassword(pw);
    await db.prepare("update portal_home set pw_hash = ?2, pw_salt = ?3, pw_iter = ?4, pw_set_at = strftime('%Y-%m-%d %H:%M:%f', 'now'), updated_at = datetime('now') where slug = ?1")
      .bind(slug, h.hash, h.salt, h.iter).run();
    await db.prepare('delete from portal_attempt where k = ?1').bind(slug).run();
    // shown in this response only: never in a link, a log or the database
    return html(await adminView(db, url, { password: { slug, title: home.title, pw } }));
  }
  if (op === 'lock' || op === 'unlock') {
    await db.prepare("update portal_home set active = ?2, updated_at = datetime('now') where slug = ?1").bind(slug, op === 'unlock' ? 1 : 0).run();
    return redirect(`/portal/admin?done=${op === 'lock' ? 'locked' : 'unlocked'}#h-${slug}`);
  }
  return redirect('/portal/admin');
}

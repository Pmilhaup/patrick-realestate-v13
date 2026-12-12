// Client portal: the tabs' data (to-do, Home Book, timeline, listing details, offers, media) and what a client and
// Patrick can change on them. Rows live in D1 only; this file holds no client data. Until the tables in schema.sql
// ("the client tabs") are in D1, every read returns empty and the page carries on without them.
import { newSlug } from './auth.js';
import { nowCT } from './listing.js';
import { bookKeys } from '../public/portal/homebook.js';
import { MILESTONE_KEYS } from '../public/portal/milestones.js';
import { INTAKE_Q, intakeValue } from '../public/portal/intake.js';
import * as F from './files.js';

const BOOK_KEYS = bookKeys();
const ID = /^[a-z2-7]{26}$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const CT = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/;
const none = (empty) => (e) => { if (/no such (table|column)/i.test(String(e && e.message))) return empty; throw e; };
const all = (q, empty = []) => q.all().then((r) => r.results || []).catch(none(empty));
const one = (q) => q.first().catch(none(null));
const json = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

export const TODO_KINDS = [['sign', 'Sign'], ['fill', 'Fill in'], ['approve', 'Approve'], ['confirm', 'Confirm'], ['review', 'Review'], ['upload', 'Send'], ['task', 'To do']];
export const DOC_TYPES = [['listing_agreement', 'Listing agreement'], ['buyer_agreement', 'Buyer agreement'], ['disclosures', 'Disclosures'], ['contract', 'Contract'], ['amendment', 'Amendment'],
  ['inspection', 'Inspection'], ['appraisal', 'Appraisal'], ['title', 'Title'], ['survey', 'Survey'], ['association', 'Association'],
  ['closing_statement', 'Closing statement'], ['floor_plan', 'Floor plan'], ['marketing', 'Marketing'], ['other', 'Other']];
export const EVENT_KINDS = [['email', 'Email'], ['letter', 'Letter'], ['call', 'Call'], ['meeting', 'Meeting'], ['text', 'Text'], ['decision', 'Decision'], ['note', 'Note']];
export const OFFER_STATUS = [['received', 'Received'], ['countered', 'Countered'], ['accepted', 'Accepted'], ['declined', 'Declined'], ['expired', 'Expired'], ['withdrawn', 'Withdrawn'], ['superseded', 'Superseded']];
export const FINANCING = [['cash', 'Cash'], ['conventional', 'Conventional'], ['jumbo', 'Jumbo'], ['fha', 'FHA'], ['va', 'VA'], ['other', 'Other']];
// what a client may send Patrick from the Listing tab or a "Send" to-do
export const CLIENT_DOC_TYPES = [['survey', 'Survey'], ['association', 'Association papers'], ['inspection', 'Inspection or repair record'], ['title', 'Title or deed'], ['disclosures', 'Disclosure'], ['other', 'Something else']];
export const MEDIA_KINDS = [['photo', 'Photograph'], ['floorplan', 'Floor plan'], ['brochure', 'Brochure (PDF)'], ['video', 'Film (link)'], ['tour', '3D tour (link)']];

// a showing time, 'YYYY-MM-DD HH:MM' Central, in words
function showingWords(t) {
  const [d, hm] = t.split(' ');
  const [H, M] = hm.split(':').map(Number);
  const day = new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return `${day} at ${((H + 11) % 12) + 1}:${String(M).padStart(2, '0')} ${H < 12 ? 'AM' : 'PM'}`;
}

// ---------------------------------------------------------------- the page's data
export async function tabsData(db, home, advisor) {
  const s = home.slug, now = nowCT();
  const [todo, book, ms, docs, events, summary, offers, media, requested, prefs, intake, blocks] = await Promise.all([
    all(db.prepare(`select id, kind, title, detail, due_on, link, ref, status, answer, done_at, done_by, hidden from portal_todo where slug = ?1 ${advisor ? '' : 'and hidden = 0'} order by created_at limit 300`).bind(s)),
    all(db.prepare('select k, v, by_whom from portal_book where slug = ?1').bind(s)),
    all(db.prepare('select k, on_date, done, note, hidden from portal_milestone where slug = ?1').bind(s)),
    all(db.prepare(`select id, doc_type, title, signed_on, status, points, file_id, sign_link, hidden, added_by from portal_doc where slug = ?1 ${advisor ? '' : 'and hidden = 0'} order by coalesce(signed_on, substr(created_at, 1, 10)) desc`).bind(s)),
    all(db.prepare(`select id, at, kind, title, body, hidden from portal_event where slug = ?1 ${advisor ? '' : 'and hidden = 0'} order by at desc limit 300`).bind(s)),
    one(db.prepare(`select points, by_whom, visible, updated_at from portal_summary where slug = ?1 ${advisor ? '' : 'and visible = 1'}`).bind(s)),
    all(db.prepare(`select * from portal_offer where slug = ?1 ${advisor ? '' : 'and visible = 1'} order by received_at desc`).bind(s)),
    all(db.prepare(`select m.id, m.kind, m.file_id, m.thumb_id, m.url, m.caption, m.w, m.h, m.cover, m.altered, m.hidden, f.mime, f.bytes from portal_media m
      left join portal_file f on f.id = m.file_id where m.slug = ?1 ${advisor ? '' : 'and m.hidden = 0'} order by m.cover desc, m.ord, m.created_at`).bind(s)),
    all(db.prepare("select starts_at from portal_showing where slug = ?1 and status = 'requested' and starts_at > ?2 order by starts_at").bind(s, now)),
    advisor ? one(db.prepare('select review_mode, alert_mode from portal_prefs where slug = ?1').bind(s)) : null,
    all(db.prepare('select k, v, by_whom, updated_at from portal_intake where slug = ?1').bind(s)),
    all(db.prepare("select id, from_on, to_on, hours, note, by_whom, set_in_st from portal_block where slug = ?1 and to_on >= date(?2) order by from_on").bind(s, now.slice(0, 10))),
  ]);

  const out = {
    book: Object.fromEntries(book.map((r) => [r.k, r.v])),
    book_mine: advisor ? book.filter((r) => r.by_whom === 'patrick').map((r) => r.k) : undefined,
    milestones: Object.fromEntries(ms.filter((m) => advisor || !m.hidden).map((m) => [m.k, { on: m.on_date, done: m.done, note: m.note, hidden: !!m.hidden }])),
    docs: docs.map((d) => ({ id: d.id, type: d.doc_type, title: d.title, signed_on: d.signed_on, status: d.status, points: json(d.points, []), file: d.file_id, sign_link: d.sign_link, by: d.added_by || 'patrick', ...(advisor ? { hidden: !!d.hidden } : {}) })),
    events: events.map((e) => ({ at: e.at, kind: e.kind, title: e.title, body: e.body, ...(advisor ? { hidden: !!e.hidden } : {}) })),
    summary: summary ? { points: json(summary.points, []), by: summary.by_whom, updated_at: summary.updated_at, ...(advisor ? { visible: !!summary.visible } : {}) } : null,
    offers: offers.map((o) => ({
      id: o.id, received_at: o.received_at, buyer: o.buyer_label, round: o.round, status: o.status, price: o.price, earnest: o.earnest,
      financing: o.financing, down_pct: o.down_pct, appraisal: o.appraisal, inspection_days: o.inspection_days, attorney_days: o.attorney_days,
      mortgage_days: o.mortgage_days, sale_contingency: o.sale_contingency, closing_on: o.closing_on, possession: o.possession, credits: o.credits,
      escalation: o.escalation, expires_at: o.expires_at, inclusions: o.inclusions, terms: json(o.terms, []), summary: o.summary, file: o.file_id,
      ...(advisor ? { visible: !!o.visible } : {}),
    })),
    media: media.map((m) => ({ id: m.id, kind: m.kind, file: m.file_id, thumb: m.thumb_id, url: m.url, caption: m.caption, w: m.w, h: m.h, cover: !!m.cover, altered: !!m.altered, mime: m.mime, bytes: m.bytes, ...(advisor ? { hidden: !!m.hidden } : {}) })),
    prefs: advisor ? (prefs || { review_mode: 'review', alert_mode: 'hold' }) : undefined,
    intake: Object.fromEntries(intake.map((r) => [r.k, r.v])),
    intake_at: intake.reduce((m, r) => (r.updated_at > m ? r.updated_at : m), '') || null,
    blocks: blocks.map((b) => ({ id: b.id, from: b.from_on, to: b.to_on, hours: b.hours, note: b.note, by: b.by_whom, set: !!b.set_in_st })),
  };

  // the to-do list: Patrick's and the job's items, then the ones the page knows of itself (until answered)
  const stored = todo.map((t) => ({ id: t.id, kind: t.kind, title: t.title, detail: t.detail, due_on: t.due_on, link: t.link, ref: t.ref, status: t.status, answer: t.answer, done_at: t.done_at, done_by: t.done_by, ...(advisor ? { hidden: !!t.hidden } : {}) }));
  const have = new Set(todo.filter((t) => t.ref).map((t) => t.ref));
  const derived = derivedTodos(home, out, requested.map((r) => r.starts_at)).filter((t) => !have.has(t.ref));
  out.todo = [...derived, ...stored];
  return out;
}

// What the page puts on the list by itself. Each carries a ref; answering one stores it as a row.
function derivedTodos(home, d, requested) {
  const out = [];
  for (const t of requested) out.push({ ref: 'showing:' + t, kind: 'confirm', title: `Confirm a showing on ${showingWords(t)}`, detail: 'A buyer’s agent asked for this time. Tell Patrick whether it works and he will confirm it in ShowingTime.', due_on: t.slice(0, 10), status: 'open', derived: true });
  for (const o of d.offers) if (o.status === 'received' || o.status === 'countered') out.push({ ref: 'offer:' + o.id, kind: 'review', title: `Read the offer from ${o.buyer}${o.round > 1 ? `, round ${o.round}` : ''}`, detail: 'Its terms and a plain summary are on your Offers tab. Patrick will call you to talk it through.', due_on: o.expires_at ? o.expires_at.slice(0, 10) : null, go: 'offers', status: 'open', derived: true });
  for (const x of d.docs) if (x.status === 'to_sign') out.push({ ref: 'doc:' + x.id, kind: 'sign', title: `Sign: ${x.title}`, detail: x.sign_link ? 'Open it to sign electronically. Tell Patrick here once it is done.' : 'Patrick will bring it, or send it to sign electronically.', link: x.sign_link, go: 'listing', status: 'open', derived: true });
  // the intake, until most of it is answered, while there is still a listing ahead
  const answered = Object.keys(d.intake).length;
  if (['pre_listing', 'launch', 'live'].includes(home.phase) && answered < Math.round(INTAKE_Q.size * 0.6)) {
    out.push({ ref: 'intake', kind: 'fill', title: answered ? 'Finish the questions about your plans' : 'Answer a few questions about your plans', detail: 'How you like to hear from us, your move, and how showings should work at your house. Ten minutes; it saves a dozen phone calls.', due_on: home.list_date && home.phase === 'pre_listing' ? new Date(Date.parse(home.list_date + 'T12:00:00Z') - 14 * 864e5).toISOString().slice(0, 10) : null, go: 'intake', status: 'open', derived: true });
  }
  if (home.phase !== 'closed') {
    const due = home.close_date ? new Date(Date.parse(home.close_date + 'T12:00:00Z') - 21 * 864e5).toISOString().slice(0, 10) : null;
    out.push({ ref: 'book', kind: 'fill', title: 'Fill in the Home Book', detail: 'What only you know about the house: paint colors, where the shutoffs are, who services the furnace. It goes to the buyer with the keys.', due_on: due, go: 'home', status: 'open', derived: true });
  }
  return out;
}

// ---------------------------------------------------------------- what a client can change
const ANSWERS = { done: 'done', yes: 'done', approve: 'done', reviewed: 'done', no: 'declined', talk: 'declined', undo: 'open' };

// POST /portal/<page>/todo  (id or ref, act, note). Returns [status, body].
export async function clientTodo(db, home, form, advisor) {
  const act = String(form.get('act') || '');
  const note = String(form.get('note') || '').trim().slice(0, 300) || null;
  if (!(act in ANSWERS)) return [400, { error: 'unknown answer' }];
  const status = ANSWERS[act];
  const by = advisor ? 'patrick' : 'client';
  const answer = status === 'open' ? null : [act, note].filter(Boolean).join(': ').slice(0, 400);
  const id = String(form.get('id') || '');
  if (id) {
    if (!ID.test(id)) return [400, { error: 'bad id' }];
    const r = await db.prepare(`update portal_todo set status = ?3, answer = ?4, done_at = case when ?3 = 'open' then null else datetime('now') end, done_by = case when ?3 = 'open' then null else ?5 end,
      updated_at = datetime('now') where id = ?1 and slug = ?2 and hidden = 0`).bind(id, home.slug, status, answer, by).run();
    return r.meta.changes ? [200, { ok: true }] : [404, { error: 'not found' }];
  }
  // an item the page made itself: it must still be on the list, then it is stored with the answer
  const ref = String(form.get('ref') || '');
  const data = await tabsData(db, home, advisor);
  const t = data.todo.find((x) => x.derived && x.ref === ref);
  if (!t) return [404, { error: 'not found' }];
  await db.prepare(`insert into portal_todo (id, slug, kind, title, detail, due_on, link, ref, source, status, answer, done_at, done_by)
    values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'job', ?9, ?10, case when ?9 = 'open' then null else datetime('now') end, case when ?9 = 'open' then null else ?11 end)
    on conflict do nothing`).bind(newSlug(), home.slug, t.kind, t.title, t.detail || null, t.due_on || null, t.link || null, t.ref, status, answer, by).run();
  return [200, { ok: true }];
}

// POST /portal/<page>/book  (k, v pairs). An empty value clears the entry, so the MLS fact shows again.
export async function clientBook(db, home, form, advisor) {
  const ks = form.getAll('k'), vs = form.getAll('v');
  if (!ks.length || ks.length !== vs.length || ks.length > 80) return [400, { error: 'bad request' }];
  const stmts = [];
  for (let i = 0; i < ks.length; i++) {
    const k = String(ks[i]), v = String(vs[i]).replace(/\r\n?/g, '\n').trim();
    if (!BOOK_KEYS.has(k)) return [400, { error: 'unknown field' }];
    if (v.length > 2000) return [400, { error: 'too long' }];
    stmts.push(v
      ? db.prepare(`insert into portal_book (slug, k, v, by_whom) values (?1, ?2, ?3, ?4) on conflict (slug, k) do update set v = excluded.v, by_whom = excluded.by_whom, updated_at = datetime('now')`).bind(home.slug, k, v, advisor ? 'patrick' : 'client')
      : db.prepare('delete from portal_book where slug = ?1 and k = ?2').bind(home.slug, k));
  }
  await db.batch(stmts);
  return [200, { ok: true, saved: ks.length }];
}

// POST /portal/<page>/intake  (k, v pairs). An empty value clears the answer.
export async function clientIntake(db, home, form, advisor) {
  const ks = form.getAll('k'), vs = form.getAll('v');
  if (!ks.length || ks.length !== vs.length || ks.length > 80) return [400, { error: 'bad request' }];
  const stmts = [];
  for (let i = 0; i < ks.length; i++) {
    const k = String(ks[i]), v = intakeValue(k, vs[i]);
    if (v === null) return [400, { error: 'not an answer this page takes', k }];
    stmts.push(v
      ? db.prepare(`insert into portal_intake (slug, k, v, by_whom) values (?1, ?2, ?3, ?4) on conflict (slug, k) do update set v = excluded.v, by_whom = excluded.by_whom, updated_at = datetime('now')`).bind(home.slug, k, v, advisor ? 'patrick' : 'client')
      : db.prepare('delete from portal_intake where slug = ?1 and k = ?2').bind(home.slug, k));
  }
  await db.batch(stmts);
  return [200, { ok: true, saved: ks.length }];
}

// POST /portal/<page>/block  (add: from, to, hours, note; or del: id). Dates blocked for showings.
export async function clientBlock(db, home, form, advisor) {
  const del = String(form.get('del') || '');
  if (del) {
    if (!ID.test(del)) return [400, { error: 'bad id' }];
    // a block Patrick set himself, or already set in ShowingTime, stays until he lifts it there: the client asks him.
    // One the client removes leaves a note on the record that only Patrick sees, so he does not set it after all.
    const b = advisor ? null : await db.prepare("select from_on, to_on from portal_block where id = ?1 and slug = ?2 and by_whom = 'client' and set_in_st = 0").bind(del, home.slug).first();
    const r = await db.prepare(`delete from portal_block where id = ?1 and slug = ?2 ${advisor ? '' : "and by_whom = 'client' and set_in_st = 0"}`).bind(del, home.slug).run();
    if (r.meta.changes && b) {
      await db.prepare(`insert into portal_event (id, slug, at, kind, title, hidden, src) values (?1, ?2, ?3, 'note', ?4, 1, ?5) on conflict do nothing`)
        .bind(newSlug(), home.slug, nowCT(), `Your client removed a showing block: ${b.from_on}${b.to_on !== b.from_on ? ' to ' + b.to_on : ''}`, 'block-removed:' + del).run();
    }
    if (r.meta.changes) return [200, { ok: true }];
    return (await db.prepare('select 1 x from portal_block where id = ?1 and slug = ?2').bind(del, home.slug).first())
      ? [409, { error: 'It is already set in ShowingTime. Ask Patrick to lift it' }] : [404, { error: 'not found' }];
  }
  const from = String(form.get('from') || ''), to = String(form.get('to') || from);
  if (!ISO.test(from) || !ISO.test(to) || to < from) return [400, { error: 'Give the first and last day.' }];
  if (to < nowCT().slice(0, 10)) return [400, { error: 'Those days have passed.' }];
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > 120) return [400, { error: 'A block is at most four months.' }];
  const n = await db.prepare('select count(*) n from portal_block where slug = ?1').bind(home.slug).first();
  if (n.n >= 60) return [400, { error: 'That is the most blocks a page holds. Remove a past one first.' }];
  const hours = String(form.get('hours') || '').trim().slice(0, 60) || null, note = String(form.get('note') || '').trim().slice(0, 200) || null;
  const id = newSlug();
  await db.prepare('insert into portal_block (id, slug, from_on, to_on, hours, note, by_whom) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)').bind(id, home.slug, from, to, hours, note, advisor ? 'patrick' : 'client').run();
  return [200, { ok: true, id }];
}

// POST /portal/<page>/docs  (a file, title, doc_type and the 'todo' it answers; or del: id). The client sends Patrick
// a document (PDF, JPEG, PNG or WebP, up to 20 MB), or removes one they sent. Patrick's and the vault's stay his.
export async function clientDoc(db, home, form, advisor) {
  const del = String(form.get('del') || '');
  if (del) {
    if (!ID.test(del)) return [400, { error: 'bad id' }];
    const old = await db.prepare(`select file_id from portal_doc where id = ?1 and slug = ?2 ${advisor ? '' : "and added_by = 'client'"}`).bind(del, home.slug).first();
    if (!old) return [404, { error: 'not found' }];
    await db.prepare('delete from portal_doc where id = ?1 and slug = ?2').bind(del, home.slug).run();
    if (old.file_id) await F.dropFile(db, home.slug, old.file_id);
    return [200, { ok: true }];
  }
  const type = String(form.get('doc_type') || 'other');
  if (!CLIENT_DOC_TYPES.some(([k]) => k === type)) return [400, { error: 'Choose what it is.' }];
  const f = form.get('file');
  if (!f || typeof f === 'string' || !f.size) return [400, { error: 'Choose the file.' }];
  const title = (String(form.get('title') || '').trim() || plainName(f.name) || 'Document').slice(0, 140);
  const n = await db.prepare("select count(*) n from portal_doc where slug = ?1 and added_by = 'client'").bind(home.slug).first();
  if (n.n >= 60) return [400, { error: 'That is the most documents a page holds. Remove one you sent before adding another.' }];
  const [file, err] = await F.putFile(db, home.slug, await f.arrayBuffer(), f.name, [...PDF, ...IMG]);
  if (err) return [400, { error: err }];
  const id = newSlug(), by = advisor ? 'patrick' : 'client';
  const stmts = [
    db.prepare("insert into portal_doc (id, slug, doc_type, title, status, points, file_id, added_by) values (?1, ?2, ?3, ?4, 'info', '[]', ?5, ?6)").bind(id, home.slug, type, title, file, by),
    db.prepare("insert into portal_event (id, slug, at, kind, title) values (?1, ?2, ?3, 'note', ?4)").bind(newSlug(), home.slug, nowCT(), `${advisor ? 'Patrick added' : 'Sent to Patrick'}: ${title}`.slice(0, 160)),
  ];
  // the "Send" item it answers, if any
  const todo = String(form.get('todo') || '');
  if (ID.test(todo)) stmts.push(db.prepare(`update portal_todo set status = 'done', answer = ?3, done_at = datetime('now'), done_by = ?4, updated_at = datetime('now')
    where id = ?1 and slug = ?2 and status = 'open' and kind = 'upload'`).bind(todo, home.slug, ('sent: ' + title).slice(0, 400), by));
  await db.batch(stmts);
  return [200, { ok: true, id, file, title }];
}
const plainName = (n) => String(n || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 140);
const PDF = ['application/pdf'], IMG = ['image/jpeg', 'image/png', 'image/webp'];

// ---------------------------------------------------------------- Patrick's admin for one home
export async function adminHomeData(db, home) {
  const slug = home.slug;
  const [d, alerts, answered] = await Promise.all([
    tabsData(db, home, true),
    all(db.prepare("select id, kind, ref, subject, email, sms, status, created_at from portal_alert where slug = ?1 and status in ('draft', 'in_outlook') order by created_at desc").bind(slug)),
    all(db.prepare("select id, title, status, answer, done_at, done_by from portal_todo where slug = ?1 and status != 'open' order by done_at desc limit 50").bind(slug)),
  ]);
  return { ...d, alerts, answered };
}

const s = (form, k, n = 400) => String(form.get(k) ?? '').trim().slice(0, n);
const int = (v) => { const x = String(v ?? '').replace(/[^0-9]/g, ''); return x ? parseInt(x, 10) : null; };
const dateOrNull = (v) => (ISO.test(v) ? v : null);
const https = (v) => { if (!v) return [null, null]; try { const u = new URL(v); return u.protocol === 'https:' && v.length <= 400 ? [u.toString(), null] : [null, 'Links start with https://.']; } catch { return [null, 'That link is not a web address.']; } };
const lines = (v, max = 12, len = 280) => String(v || '').split(/\n+/).map((x) => x.replace(/^[\s•\-*·]+/, '').trim()).filter(Boolean).slice(0, max).map((x) => x.slice(0, len));
// a film or a 3D tour: only the services the page names, so a link never leads somewhere unexpected
const MEDIA_HOSTS = ['vimeo.com', 'youtube.com', 'youtu.be', 'matterport.com', 'my.matterport.com', 'cloudpano.com', 'kuula.co', 'zillow.com', 'iguide.com', 'youriguide.com'];

const tomb = (db, slug, src) => db.prepare('insert into portal_tomb (slug, src) values (?1, ?2) on conflict do nothing').bind(slug, src).run();
// sort_order from the deal vault (its order on the cockpit) and its altered flag; null when the form does not say.
const sortOf = (form) => { const v = s(form, 'sort_order', 8); return /^\d{1,6}$/.test(v) ? Number(v) : null; };
const alteredOf = (form) => { const v = s(form, 'altered', 5); return ['1', 'true'].includes(v) ? 1 : ['0', 'false'].includes(v) ? 0 : null; };
const setCover = (db, slug, id) => db.batch([db.prepare('update portal_media set cover = 0 where slug = ?1').bind(slug), db.prepare('update portal_media set cover = 1 where id = ?1 and slug = ?2').bind(id, slug)]);

async function fileFrom(db, slug, form, field, allow) {
  const f = form.get(field);
  if (!f || typeof f === 'string' || !f.size) return [null, null];
  return F.putFile(db, slug, await f.arrayBuffer(), f.name, allow);
}

// One admin change on a home's tabs. Returns [done key, error]. ops are prefixed t_ in the form.
export async function adminTabOp(db, op, form, slug) {
  switch (op) {
    case 't_prefs': {
      const rm = s(form, 'review_mode') === 'auto' ? 'auto' : 'review', am = s(form, 'alert_mode') === 'outlook' ? 'outlook' : 'hold';
      await db.prepare(`insert into portal_prefs (slug, review_mode, alert_mode) values (?1, ?2, ?3) on conflict (slug) do update set review_mode = excluded.review_mode, alert_mode = excluded.alert_mode, updated_at = datetime('now')`).bind(slug, rm, am).run();
      return ['prefs'];
    }
    case 't_todo_add': {
      const kind = s(form, 'kind'), title = s(form, 'title', 140);
      if (!TODO_KINDS.some(([k]) => k === kind) || !title) return [null, 'Choose a kind and write the item.'];
      const [link, err] = https(s(form, 'link'));
      if (err) return [null, err];
      await db.prepare('insert into portal_todo (id, slug, kind, title, detail, due_on, link) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
        .bind(newSlug(), slug, kind, title, s(form, 'detail', 800) || null, dateOrNull(s(form, 'due_on')), link).run();
      return ['todo'];
    }
    case 't_todo_set': {
      const id = s(form, 'id'), to = s(form, 'to');
      if (!ID.test(id)) return [null, 'Unknown item.'];
      if (to === 'hide' || to === 'show') await db.prepare('update portal_todo set hidden = ?3, updated_at = datetime(\'now\') where id = ?1 and slug = ?2').bind(id, slug, to === 'hide' ? 1 : 0).run();
      else if (['open', 'done', 'waived'].includes(to)) await db.prepare(`update portal_todo set status = ?3, done_at = case when ?3 = 'open' then null else datetime('now') end, done_by = case when ?3 = 'open' then null else 'patrick' end, updated_at = datetime('now') where id = ?1 and slug = ?2`).bind(id, slug, to).run();
      else if (to === 'delete') await db.prepare('delete from portal_todo where id = ?1 and slug = ?2').bind(id, slug).run();
      return ['todo'];
    }
    case 't_milestone': {
      const stmts = [];
      for (const k of MILESTONE_KEYS) {
        if (!form.has('on_' + k)) continue;
        const on = dateOrNull(s(form, 'on_' + k)), done = form.get('done_' + k) === '1' ? 1 : null, hidden = form.get('hide_' + k) === '1' ? 1 : 0, note = s(form, 'note_' + k, 300) || null;
        stmts.push(on || done || hidden || note
          ? db.prepare(`insert into portal_milestone (slug, k, on_date, done, note, hidden) values (?1, ?2, ?3, ?4, ?5, ?6) on conflict (slug, k) do update set on_date = excluded.on_date, done = excluded.done, note = excluded.note, hidden = excluded.hidden, updated_at = datetime('now')`).bind(slug, k, on, done, note, hidden)
          : db.prepare('delete from portal_milestone where slug = ?1 and k = ?2').bind(slug, k));
      }
      if (stmts.length) await db.batch(stmts);
      return ['milestones'];
    }
    case 't_doc_add': {
      const type = s(form, 'doc_type'), title = s(form, 'title', 140);
      if (!DOC_TYPES.some(([k]) => k === type) || !title) return [null, 'Choose the type and give the document a title.'];
      const status = ['to_sign', 'signed', 'info'].includes(s(form, 'status')) ? s(form, 'status') : 'signed';
      const [sign, err] = https(s(form, 'sign_link'));
      if (err) return [null, err];
      const src = s(form, 'src', 80) || null;
      if (src && !/^vault:[\w-]{1,70}$/.test(src)) return [null, 'Unknown source.'];
      const [file, ferr] = await fileFrom(db, slug, form, 'file', [...PDF, ...IMG]);
      if (ferr) return [null, ferr];
      const pts = JSON.stringify(lines(s(form, 'points', 6000)));
      if (src) {
        // sent on purpose: a mark left by an earlier delete here no longer holds
        await db.prepare('delete from portal_tomb where slug = ?1 and src = ?2').bind(slug, src).run();
        // sent again from the deal vault: the new file replaces the old; Patrick's points, status and hiding stay
        const old = await db.prepare('select id, file_id from portal_doc where slug = ?1 and src = ?2').bind(slug, src).first();
        if (old) {
          await db.prepare("update portal_doc set doc_type = ?3, title = ?4, signed_on = coalesce(?5, signed_on), file_id = coalesce(?6, file_id), updated_at = datetime('now') where id = ?1 and slug = ?2")
            .bind(old.id, slug, type, title, dateOrNull(s(form, 'signed_on')), file).run();
          if (file && old.file_id && old.file_id !== file) await F.dropFile(db, slug, old.file_id);
          return ['doc'];
        }
      }
      await db.prepare('insert into portal_doc (id, slug, doc_type, title, signed_on, status, points, file_id, sign_link, hidden, src, added_by) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)')
        .bind(newSlug(), slug, type, title, dateOrNull(s(form, 'signed_on')), status, pts, file, sign, form.get('hidden') === '1' ? 1 : 0, src, src && src.startsWith('vault:') ? 'vault' : 'patrick').run();
      return ['doc'];
    }
    case 't_doc_set': {
      const id = s(form, 'id'), to = s(form, 'to');
      if (!ID.test(id)) return [null, 'Unknown document.'];
      if (to === 'hide' || to === 'show') await db.prepare('update portal_doc set hidden = ?3, updated_at = datetime(\'now\') where id = ?1 and slug = ?2').bind(id, slug, to === 'hide' ? 1 : 0).run();
      else if (['to_sign', 'signed', 'info', 'superseded'].includes(to)) await db.prepare('update portal_doc set status = ?3, updated_at = datetime(\'now\') where id = ?1 and slug = ?2').bind(id, slug, to).run();
      else if (to === 'points') await db.prepare('update portal_doc set points = ?3, updated_at = datetime(\'now\') where id = ?1 and slug = ?2').bind(id, slug, JSON.stringify(lines(s(form, 'points', 6000)))).run();
      else if (to === 'file') {
        const [file, ferr] = await fileFrom(db, slug, form, 'file', [...PDF, ...IMG]);
        if (ferr || !file) return [null, ferr || 'Choose the file.'];
        const old = await db.prepare('select file_id from portal_doc where id = ?1 and slug = ?2').bind(id, slug).first();
        await db.prepare('update portal_doc set file_id = ?3, updated_at = datetime(\'now\') where id = ?1 and slug = ?2').bind(id, slug, file).run();
        if (old && old.file_id) await F.dropFile(db, slug, old.file_id);
      } else if (to === 'delete') {
        const old = await db.prepare('select file_id, src from portal_doc where id = ?1 and slug = ?2').bind(id, slug).first();
        await db.prepare('delete from portal_doc where id = ?1 and slug = ?2').bind(id, slug).run();
        if (old && old.file_id) await F.dropFile(db, slug, old.file_id);
        if (old && old.src) await tomb(db, slug, old.src);
      }
      return ['doc'];
    }
    case 't_event_add': {
      const kind = s(form, 'kind'), title = s(form, 'title', 160), at = s(form, 'at', 16).replace('T', ' ');
      if (!EVENT_KINDS.some(([k]) => k === kind) || !title || !(ISO.test(at) || CT.test(at))) return [null, 'Give the date, the kind and a one-line title.'];
      await db.prepare('insert into portal_event (id, slug, at, kind, title, body) values (?1, ?2, ?3, ?4, ?5, ?6)').bind(newSlug(), slug, at, kind, title, s(form, 'body', 1200) || null).run();
      return ['event'];
    }
    case 't_event_set': {
      const id = s(form, 'id'), to = s(form, 'to');
      if (!ID.test(id)) return [null, 'Unknown entry.'];
      if (to === 'delete') await db.prepare('delete from portal_event where id = ?1 and slug = ?2').bind(id, slug).run();
      else await db.prepare('update portal_event set hidden = ?3 where id = ?1 and slug = ?2').bind(id, slug, to === 'hide' ? 1 : 0).run();
      return ['event'];
    }
    case 't_summary': {
      // one point per line: "Heading: what it means"
      const pts = lines(s(form, 'points', 8000), 12, 600).map((x) => { const i = x.indexOf(':'); return i > 0 && i < 60 ? { h: x.slice(0, i).trim(), t: x.slice(i + 1).trim() } : { h: '', t: x }; });
      if (!pts.length) await db.prepare('delete from portal_summary where slug = ?1').bind(slug).run();
      else await db.prepare(`insert into portal_summary (slug, points, by_whom, visible) values (?1, ?2, 'patrick', ?3) on conflict (slug) do update set points = excluded.points, by_whom = 'patrick', visible = excluded.visible, updated_at = datetime('now')`)
        .bind(slug, JSON.stringify(pts), form.get('visible') === '0' ? 0 : 1).run();
      return ['summary'];
    }
    case 't_offer_save': {
      const id = s(form, 'id');
      if (id && !ID.test(id)) return [null, 'Unknown offer.'];
      const received = s(form, 'received_at', 16).replace('T', ' ');
      const buyer = s(form, 'buyer_label', 40);
      if (!CT.test(received) || !buyer) return [null, 'An offer needs the time it arrived and a buyer label such as Buyer A (never a name).'];
      const status = OFFER_STATUS.some(([k]) => k === s(form, 'status')) ? s(form, 'status') : 'received';
      const fin = FINANCING.some(([k]) => k === s(form, 'financing')) ? s(form, 'financing') : null;
      const exp = s(form, 'expires_at', 16).replace('T', ' ');
      const days = (k, max) => { const v = int(s(form, k)); return v != null && v <= max ? v : null; };
      const down = s(form, 'down_pct') === '' ? null : Math.min(100, Math.max(0, Number(s(form, 'down_pct')) || 0));
      const sc = s(form, 'sale_contingency');
      const [file, ferr] = await fileFrom(db, slug, form, 'file', PDF);
      if (ferr) return [null, ferr];
      const vals = [buyer, Math.min(20, Math.max(1, int(s(form, 'round')) || 1)), status, int(s(form, 'price')), int(s(form, 'earnest')), fin, down,
        s(form, 'appraisal', 80) || null, days('inspection_days', 60), days('attorney_days', 60), days('mortgage_days', 120), sc === '1' ? 1 : sc === '0' ? 0 : null,
        dateOrNull(s(form, 'closing_on')), s(form, 'possession', 80) || null, int(s(form, 'credits')), s(form, 'escalation', 200) || null,
        CT.test(exp) ? exp : null, s(form, 'inclusions', 400) || null, JSON.stringify(lines(s(form, 'terms', 3000), 12, 240)), s(form, 'summary', 1500) || null, received];
      if (id) {
        const old = file ? await db.prepare('select file_id from portal_offer where id = ?1 and slug = ?2').bind(id, slug).first() : null;
        await db.prepare(`update portal_offer set buyer_label = ?3, round = ?4, status = ?5, price = ?6, earnest = ?7, financing = ?8, down_pct = ?9, appraisal = ?10,
          inspection_days = ?11, attorney_days = ?12, mortgage_days = ?13, sale_contingency = ?14, closing_on = ?15, possession = ?16, credits = ?17, escalation = ?18,
          expires_at = ?19, inclusions = ?20, terms = ?21, summary = ?22, received_at = ?23, file_id = coalesce(?24, file_id), updated_at = datetime('now') where id = ?1 and slug = ?2`)
          .bind(id, slug, ...vals, file).run();
        if (old && old.file_id && file) await F.dropFile(db, slug, old.file_id);
      } else {
        await db.prepare(`insert into portal_offer (id, slug, buyer_label, round, status, price, earnest, financing, down_pct, appraisal, inspection_days, attorney_days,
          mortgage_days, sale_contingency, closing_on, possession, credits, escalation, expires_at, inclusions, terms, summary, received_at, file_id, visible)
          values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25)`)
          .bind(newSlug(), slug, ...vals, file, form.get('visible') === '1' ? 1 : 0).run();
      }
      return ['offer'];
    }
    case 't_offer_set': {
      const id = s(form, 'id'), to = s(form, 'to');
      if (!ID.test(id)) return [null, 'Unknown offer.'];
      if (to === 'show' || to === 'hide') await db.prepare('update portal_offer set visible = ?3, updated_at = datetime(\'now\') where id = ?1 and slug = ?2').bind(id, slug, to === 'show' ? 1 : 0).run();
      else if (to === 'delete') {
        const old = await db.prepare('select file_id from portal_offer where id = ?1 and slug = ?2').bind(id, slug).first();
        await db.prepare('delete from portal_offer where id = ?1 and slug = ?2').bind(id, slug).run();
        if (old && old.file_id) await F.dropFile(db, slug, old.file_id);
      }
      return ['offer'];
    }
    case 't_media_add': {
      const kind = s(form, 'kind');
      if (!MEDIA_KINDS.some(([k]) => k === kind)) return [null, 'Choose what it is.'];
      const caption = s(form, 'caption', 200) || null, src = s(form, 'src', 80) || null;
      if (src && !/^vault:[\w-]{1,70}$/.test(src)) return [null, 'Unknown source.'];
      let file = null, thumb = null, url = null, err;
      if (kind === 'video' || kind === 'tour') {
        [url, err] = https(s(form, 'url'));
        if (err || !url) return [null, err || 'Paste the link to the film or the tour.'];
        const host = new URL(url).hostname.toLowerCase();
        if (!MEDIA_HOSTS.some((h) => host === h || host.endsWith('.' + h))) return [null, 'Films and tours link to Vimeo, YouTube, Matterport, iGuide, Kuula, CloudPano or Zillow.'];
      } else {
        [file, err] = await fileFrom(db, slug, form, 'file', kind === 'brochure' ? PDF : kind === 'floorplan' ? [...IMG, ...PDF] : IMG);
        if (err || !file) return [null, err || 'Choose the file.'];
        [thumb, err] = await fileFrom(db, slug, form, 'thumb', IMG);
        if (err) { await F.dropFile(db, slug, file); return [null, err]; }
      }
      const w = Math.min(20000, int(s(form, 'w')) || 0) || null, h = Math.min(20000, int(s(form, 'h')) || 0) || null;
      const sort = sortOf(form), alt = alteredOf(form);
      const ord = sort != null ? { n: sort } : await db.prepare('select coalesce(max(ord), 0) + 1 n from portal_media where slug = ?1').bind(slug).first();
      if (src) {
        await db.prepare('delete from portal_tomb where slug = ?1 and src = ?2').bind(slug, src).run();
        // sent again from the deal vault: replace the earlier copy, keep its place
        const old = await db.prepare('select id, file_id, thumb_id, ord, cover, hidden from portal_media where slug = ?1 and src = ?2').bind(slug, src).first();
        if (old) {
          await db.prepare('update portal_media set kind = ?3, file_id = ?4, thumb_id = ?5, url = ?6, caption = coalesce(?7, caption), w = ?8, h = ?9, ord = coalesce(?10, ord), altered = coalesce(?11, altered) where id = ?1 and slug = ?2')
            .bind(old.id, slug, kind, file, thumb, url, caption, w, h, sort, alt).run();
          for (const x of [old.file_id, old.thumb_id]) if (x && x !== file && x !== thumb) await F.dropFile(db, slug, x);
          if (form.get('cover') === '1' && kind === 'photo') await setCover(db, slug, old.id);
          return ['media'];
        }
      }
      const mid = newSlug();
      await db.prepare('insert into portal_media (id, slug, kind, file_id, thumb_id, url, caption, w, h, ord, hidden, src, altered) values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)')
        .bind(mid, slug, kind, file, thumb, url, caption, w, h, ord.n, form.get('hidden') === '1' ? 1 : 0, src, alt || 0).run();
      if (form.get('cover') === '1' && kind === 'photo') await setCover(db, slug, mid);
      return ['media'];
    }
    case 't_media_set': {
      const id = s(form, 'id'), to = s(form, 'to');
      if (!ID.test(id)) return [null, 'Unknown item.'];
      if (to === 'hide' || to === 'show') await db.prepare('update portal_media set hidden = ?3 where id = ?1 and slug = ?2').bind(id, slug, to === 'hide' ? 1 : 0).run();
      else if (to === 'cover') await setCover(db, slug, id);
      else if (to === 'caption') await db.prepare('update portal_media set caption = ?3 where id = ?1 and slug = ?2').bind(id, slug, s(form, 'caption', 200) || null).run();
      else if (to === 'up' || to === 'down') {
        const rows = (await db.prepare('select id, ord from portal_media where slug = ?1 order by ord, created_at').bind(slug).all()).results || [];
        const i = rows.findIndex((r) => r.id === id), j = to === 'up' ? i - 1 : i + 1;
        if (i >= 0 && j >= 0 && j < rows.length) {
          [rows[i], rows[j]] = [rows[j], rows[i]];
          await db.batch(rows.map((r, n) => db.prepare('update portal_media set ord = ?3 where id = ?1 and slug = ?2').bind(r.id, slug, n + 1)));
        }
      } else if (to === 'delete') {
        const old = await db.prepare('select file_id, thumb_id, src from portal_media where id = ?1 and slug = ?2').bind(id, slug).first();
        await db.prepare('delete from portal_media where id = ?1 and slug = ?2').bind(id, slug).run();
        for (const x of [old?.file_id, old?.thumb_id]) if (x) await F.dropFile(db, slug, x);
        if (old && old.src) await tomb(db, slug, old.src);
      }
      return ['media'];
    }
    case 't_alert_set': {
      const id = s(form, 'id'), to = s(form, 'to');
      if (!ID.test(id) || !['sent', 'dismissed'].includes(to)) return [null, 'Unknown alert.'];
      await db.prepare('update portal_alert set status = ?3, updated_at = datetime(\'now\') where id = ?1 and slug = ?2').bind(id, slug, to).run();
      return ['alert'];
    }
    case 't_block_set': {
      const id = s(form, 'id'), to = s(form, 'to');
      if (!ID.test(id)) return [null, 'Unknown block.'];
      if (to === 'delete') await db.prepare('delete from portal_block where id = ?1 and slug = ?2').bind(id, slug).run();
      else await db.prepare('update portal_block set set_in_st = ?3 where id = ?1 and slug = ?2').bind(id, slug, to === 'set' ? 1 : 0).run();
      return ['intake'];
    }
    case 't_showing_add': {
      // a showing Patrick heard of by text or a call
      const at = s(form, 'starts_at', 16).replace('T', ' ');
      const st = ['requested', 'confirmed', 'cancelled'].includes(s(form, 'status')) ? s(form, 'status') : 'confirmed';
      if (!CT.test(at)) return [null, 'Give the showing’s date and time.'];
      await db.prepare(`insert into portal_showing (slug, starts_at, status, src_at) values (?1, ?2, ?3, datetime('now'))
        on conflict (slug, starts_at) do update set status = excluded.status, src_at = excluded.src_at`).bind(slug, at, st).run();
      return ['showing'];
    }
  }
  return [null, 'Unknown change.'];
}

// ---------------------------------------------------------------- the cockpit's daily deal-vault sync
// POST /portal/sync, server to server under the PORTAL_SYNC_TOKEN secret, one asset a request (server.js checks the
// token). op 'list': what of the vault is on the page and what Patrick deleted here. op 'put': home, asset_id,
// kind ('photo' | 'document'), doc_type, caption, file_name, doc_date, status, sign_link, is_cover, sort_order, altered,
// key_terms, w, h, file, thumb. The same file again still updates its caption, cover, order, date and altered flag.
// op 'remove': home, asset_id (the vault deleted it). op 'pages': every page with its address. The vault is the one
// source of truth for a deal's files, so a file sent again replaces its copy here. A document arrives hidden unless
// the home's switch shows them automatically; a commission document never comes on; nothing Patrick deleted here
// comes back by itself.
const VAULT_MEDIA = { floor_plan: 'floorplan', marketing: 'brochure' };
// Commission paperwork never reaches a client page, whatever type it was filed under: its name or key terms give it
// away. A signed listing or buyer agreement states its compensation, so its key terms are checked for the stronger
// words only. The job's deal.sql applies the same two lists.
const COMMISSION = /(^|[^a-z])(commissions?|compensation|cda|disbursements?|referral ?fees?|invoices?|w-?9)([^a-z0-9]|$)/i;
const COMMISSION_STRONG = /(^|[^a-z])(cda|disbursements?|referral ?fees?|invoices?|w-?9|commission (split|disbursement|statement)s?)([^a-z0-9]|$)/i;
const commissionPaper = (type, name, terms) => type === 'commission' || COMMISSION.test(name)
  || (/_agreement$/.test(type) ? COMMISSION_STRONG : COMMISSION).test(terms);
const sha256 = async (f) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('');
const ASSET = /^[\w-]{1,70}$/;
// The file is the one already here: bring its details up to date (a new cover, caption, order, date or altered flag
// on the cockpit). Patrick's hiding, status and key points stay. Returns how many rows changed.
async function syncDetails(db, slug, src, form) {
  const caption = s(form, 'caption', 200) || null, sort = sortOf(form), alt = alteredOf(form);
  const date = ISO.test(s(form, 'doc_date', 10)) ? s(form, 'doc_date', 10) : null;
  const m = await db.prepare('update portal_media set caption = coalesce(?3, caption), ord = coalesce(?4, ord), altered = coalesce(?5, altered) where slug = ?1 and src = ?2 and (coalesce(?3, caption) is not caption or coalesce(?4, ord) is not ord or coalesce(?5, altered) is not altered)').bind(slug, src, caption, sort, alt).run();
  const d = await db.prepare("update portal_doc set title = coalesce(?3, title), signed_on = coalesce(?4, signed_on), updated_at = datetime('now') where slug = ?1 and src = ?2 and (coalesce(?3, title) is not title or coalesce(?4, signed_on) is not signed_on)").bind(slug, src, caption, date).run();
  if (form.get('is_cover') === '1' || form.get('is_cover') === 'true') {
    const row = await db.prepare("select id, cover from portal_media where slug = ?1 and src = ?2 and kind = 'photo'").bind(slug, src).first();
    if (row && !row.cover) { await setCover(db, slug, row.id); return 1 + (m.meta?.changes || 0); }
  }
  return (m.meta?.changes || 0) + (d.meta?.changes || 0);
}
// How far each client page is filled in, for the cockpit's Client Portal tab: counts and dates only. No answer, name,
// offer term, document or photo leaves here. One query per table, so a table not yet in D1 reads as empty rather than
// failing the rest.
async function progress(db) {
  const by = (sql) => all(db.prepare(sql)).then((rows) => new Map(rows.map((r) => [r.slug, r])));
  const [homes, snap, plans, miles, docs, media, listing, links, shows, offers, book, todo] = await Promise.all([
    all(db.prepare('select slug, phase, active, agreement_on, pw_hash is not null pw from portal_home order by created_at')),
    by('select slug, as_of, built_at from portal_snapshot'),
    by('select slug, count(*) n from portal_intake group by slug'),
    by('select slug, count(*) n from portal_milestone where hidden = 0 and (on_date is not null or done = 1) group by slug'),
    by("select slug, sum(hidden = 0) shown, sum(hidden = 1) held from portal_doc where status != 'superseded' group by slug"),
    by("select slug, sum(kind = 'photo' and hidden = 0) shown, sum(kind = 'photo' and hidden = 1) held, sum(kind != 'photo' and hidden = 0) other from portal_media group by slug"),
    by('select slug, mls_number is not null mls, last_status from portal_listing'),
    by('select slug, count(*) n from portal_link where hidden = 0 and url is not null group by slug'),
    by("select slug, count(*) n from portal_showing where status in ('requested', 'confirmed', 'rescheduled') group by slug"),
    by('select slug, count(*) n, sum(visible = 0) held from portal_offer group by slug'),
    by('select slug, count(*) n from portal_book group by slug'),
    by("select slug, sum(status = 'open' and hidden = 0) open, sum(status != 'open') done, sum(status = 'open' and hidden = 0 and due_on < date('now')) late from portal_todo group by slug"),
  ]);
  const n = (m, slug, k = 'n') => Number(m.get(slug)?.[k] || 0);
  return homes.map(({ slug, phase, active, agreement_on, pw }) => ({
    home: slug, phase, active: !!active, password: !!pw, agreement_on: agreement_on || null,
    value: snap.has(slug) ? { as_of: snap.get(slug).as_of || null, built_at: snap.get(slug).built_at } : null,
    plans: n(plans, slug), timeline: n(miles, slug),
    docs: { shown: n(docs, slug, 'shown'), held: n(docs, slug, 'held') },
    photos: { shown: n(media, slug, 'shown'), held: n(media, slug, 'held'), other: n(media, slug, 'other') },
    listing: { mls: !!listing.get(slug)?.mls, status: listing.get(slug)?.last_status || null, links: n(links, slug) },
    showings: n(shows, slug), offers: { n: n(offers, slug), held: n(offers, slug, 'held') }, book: n(book, slug),
    todo: { open: n(todo, slug, 'open'), done: n(todo, slug, 'done'), late: n(todo, slug, 'late') },
  }));
}

export async function syncOp(db, form) {
  const slug = s(form, 'home', 40), op = s(form, 'op', 10);
  // op 'pages': every client page, so the sync can match each deal to its page by address (no slugs kept elsewhere)
  if (op === 'pages') {
    const rows = await all(db.prepare('select slug, title, address, village, phase, active from portal_home order by created_at'));
    return [200, { ok: true, pages: rows.map((r) => ({ home: r.slug, title: r.title, address: r.address, village: r.village, phase: r.phase, active: !!r.active })) }];
  }
  // op 'progress': the same pages, how far each is filled in (the cockpit's Client Portal tab matches them by slug)
  if (op === 'progress')
    return [200, { ok: true, totals: { plans: INTAKE_Q.size, timeline: MILESTONE_KEYS.size, book: BOOK_KEYS.size }, pages: await progress(db) }];
  const home = ID.test(slug) ? await db.prepare('select slug, active from portal_home where slug = ?1').bind(slug).first() : null;
  if (!home) return [404, { error: 'unknown page' }];
  if (op === 'list') {
    const [docs, media, tombs] = await Promise.all([
      all(db.prepare("select id, src, hidden from portal_doc where slug = ?1 and src like 'vault:%'").bind(slug)),
      all(db.prepare("select id, src, hidden from portal_media where slug = ?1 and src like 'vault:%'").bind(slug)),
      all(db.prepare("select src, at from portal_tomb where slug = ?1 and src like 'vault:%'").bind(slug)),
    ]);
    const a = (x) => x.src.slice(6);
    return [200, { ok: true, active: !!home.active, docs: docs.map((d) => ({ asset_id: a(d), hidden: !!d.hidden })), media: media.map((m) => ({ asset_id: a(m), hidden: !!m.hidden })), removed: tombs.map((t) => ({ asset_id: a(t), at: t.at })) }];
  }
  const asset = s(form, 'asset_id', 80);
  if (!ASSET.test(asset)) return [400, { error: 'bad asset_id' }];
  const src = 'vault:' + asset;
  if (op === 'remove') {
    let n = 0;
    for (const t of ['portal_doc', 'portal_media']) {
      const rows = await all(db.prepare(`select id, file_id${t === 'portal_media' ? ', thumb_id' : ''} from ${t} where slug = ?1 and src = ?2`).bind(slug, src));
      for (const r of rows) {
        await db.prepare(`delete from ${t} where id = ?1 and slug = ?2`).bind(r.id, slug).run();
        for (const x of [r.file_id, r.thumb_id]) if (x) await F.dropFile(db, slug, x);
        n++;
      }
    }
    await db.prepare('delete from portal_tomb where slug = ?1 and src = ?2').bind(slug, src).run();
    return [200, { ok: true, removed: n }];
  }
  if (op !== 'put') return [400, { error: 'unknown op' }];
  if (!home.active) return [200, { ok: true, skipped: 'the page is locked' }];
  if (await one(db.prepare('select 1 x from portal_tomb where slug = ?1 and src = ?2').bind(slug, src))) return [200, { ok: true, skipped: 'deleted on the portal' }];
  const kind = s(form, 'kind', 20), type = s(form, 'doc_type', 40) || 'other';
  if (kind === 'document' && commissionPaper(type, `${s(form, 'file_name', 120)} ${s(form, 'caption', 200)}`, s(form, 'key_terms', 2000)))
    return [200, { ok: true, skipped: 'kept off client pages' }];
  const f = form.get('file');
  if (!f || typeof f === 'string' || !f.size) return [400, { error: 'no file' }];
  // the same bytes again: nothing to do (the daily run may send a file it sent before)
  const was = await one(db.prepare(`select f.sha256 from portal_file f where f.slug = ?1 and f.id in (select file_id from portal_doc where slug = ?1 and src = ?2 union all select file_id from portal_media where slug = ?1 and src = ?2)`).bind(slug, src));
  if (was && was.sha256 === await sha256(f)) return [200, { ok: true, skipped: 'unchanged', updated: await syncDetails(db, slug, src, form) }];
  const name = s(form, 'file_name', 120) || f.name || 'file', caption = s(form, 'caption', 200);
  const fd = new FormData();
  fd.set('src', src); fd.set('file', f, name);
  if (caption) fd.set('caption', caption);
  let op2;
  if (kind === 'photo') {
    op2 = 't_media_add'; fd.set('kind', 'photo'); fd.set('hidden', '0');
    const th = form.get('thumb');
    if (th && typeof th !== 'string' && th.size) fd.set('thumb', th, name.replace(/(\.[a-z]+)?$/i, '.t.jpg'));
    for (const k of ['w', 'h']) if (s(form, k)) fd.set(k, s(form, k));
    if (form.get('is_cover') === '1' || form.get('is_cover') === 'true') fd.set('cover', '1');
    if (alteredOf(form) != null) fd.set('altered', String(alteredOf(form)));
    if (sortOf(form) != null) fd.set('sort_order', String(sortOf(form)));
  } else if (kind === 'document' && VAULT_MEDIA[type]) {
    op2 = 't_media_add'; fd.set('kind', VAULT_MEDIA[type]); fd.set('hidden', '0');
    if (sortOf(form) != null) fd.set('sort_order', String(sortOf(form)));
  } else if (kind === 'document') {
    op2 = 't_doc_add';
    const prefs = await one(db.prepare('select review_mode from portal_prefs where slug = ?1').bind(slug));
    const st = s(form, 'status', 12);
    fd.set('doc_type', DOC_TYPES.some(([k]) => k === type) ? type : 'other');
    fd.set('title', caption || plainName(name) || 'Document');
    fd.set('status', ['to_sign', 'signed', 'info'].includes(st) ? st : /agreement|contract|amendment/.test(type) ? 'signed' : 'info');
    if (ISO.test(s(form, 'doc_date', 10))) fd.set('signed_on', s(form, 'doc_date', 10));
    if (s(form, 'sign_link')) fd.set('sign_link', s(form, 'sign_link'));
    fd.set('hidden', prefs && prefs.review_mode === 'auto' && fd.get('doc_type') !== 'other' ? '0' : '1');
  } else return [400, { error: 'unknown kind' }];
  const [done, err] = await adminTabOp(db, op2, fd, slug);
  return err ? [400, { error: err }] : [200, { ok: true, as: done === 'doc' ? 'document' : 'media' }];
}

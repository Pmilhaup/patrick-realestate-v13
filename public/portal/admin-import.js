// Client portal admin: the window the cockpit's deal vault opens (/portal/admin/import?home=<page>). It tells its
// opener it is ready, takes files only from the cockpit's own origin and only from the window that opened it, uploads
// each one here under Patrick's admin sign-in, and answers with the assets that arrived.
//
// Message in:  {type: 'deal-vault-import', v: 1, home, items: [{asset_id, kind: 'photo' | 'document', doc_type, caption,
//               file_name, mime, sort_order, is_cover, doc_date, blob, thumb}]}   (blob: the file; thumb: a photo's small copy)
// Message out: {type: 'deal-vault-import-ready', v: 1, home}  then  {type: 'deal-vault-import-ack', v: 1, home, ok,
//               received: [asset_id], skipped: [{asset_id, why}]}
const box = document.querySelector('[data-import]');
const log = document.querySelector('[data-log]');
const SLUG = box && box.dataset.slug;
const ORIGIN = box && box.dataset.origin;
const ASSET = /^[\w-]{1,70}$/;
// the vault's document types that become media here; 'commission' never goes on a client's page
const AS_MEDIA = { floor_plan: 'floorplan', marketing: 'brochure' };
const NEVER = new Set(['commission']);
// ...nor does commission paperwork filed under another type: its name or key terms give it away (the same two lists
// as portal/tabs.js; a signed agreement states its compensation, so its key terms are checked for the stronger words)
const COMMISSION = /(^|[^a-z])(commissions?|compensation|cda|disbursements?|referral ?fees?|invoices?|w-?9)([^a-z0-9]|$)/i;
const COMMISSION_STRONG = /(^|[^a-z])(cda|disbursements?|referral ?fees?|invoices?|w-?9|commission (split|disbursement|statement)s?)([^a-z0-9]|$)/i;
const keyText = (k) => (k == null ? '' : typeof k === 'string' ? k : JSON.stringify(k)).slice(0, 4000);
const KEPT_OFF = 'kept off client pages';
const DOC_OK = new Set(['listing_agreement', 'buyer_agreement', 'disclosures', 'contract', 'amendment', 'inspection', 'appraisal', 'title', 'closing_statement', 'other']);

function say(text, cls = '') {
  if (!log) return;
  const li = document.createElement('li');
  if (cls) li.className = cls;
  li.textContent = text;
  log.appendChild(li);
}
const status = (t) => { if (box) box.textContent = t; };
const plainName = (n) => String(n || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim().slice(0, 140);

async function post(fd) {
  fd.set('slug', SLUG);
  const r = await fetch('/portal/admin', { method: 'POST', body: fd, headers: { Accept: 'application/json' }, credentials: 'same-origin' });
  let j = {};
  try { j = await r.json(); } catch { j = { error: `the page answered ${r.status}` }; }
  if (r.status === 401) throw new Error('signed out: sign in to the portal admin in this window, then send again');
  if (!r.ok || !j.ok) throw new Error(j.error || `the page answered ${r.status}`);
  return j;
}

async function size(blob) {
  try { const b = await createImageBitmap(blob); const out = [b.width, b.height]; b.close(); return out; } catch { return [null, null]; }
}

async function one(it) {
  const name = String(it.file_name || 'file').slice(0, 120);
  const caption = String(it.caption || '').slice(0, 200);
  const fd = new FormData();
  if (it.kind === 'photo') {
    const [w, h] = await size(it.blob);
    fd.set('op', 't_media_add'); fd.set('kind', 'photo'); fd.set('src', 'vault:' + it.asset_id);
    fd.set('file', it.blob, name);
    if (it.thumb instanceof Blob) fd.set('thumb', it.thumb, name.replace(/(\.[a-z]+)?$/i, '.t.jpg'));
    if (caption) fd.set('caption', caption);
    if (w) { fd.set('w', String(w)); fd.set('h', String(h)); }
    if (it.is_cover) fd.set('cover', '1');
    if (it.altered) fd.set('altered', '1');
    fd.set('hidden', '0');
    await post(fd);
    return 'photograph, on the page';
  }
  const type = String(it.doc_type || 'other');
  if (NEVER.has(type) || COMMISSION.test(`${name} ${caption}`) || (/_agreement$/.test(type) ? COMMISSION_STRONG : COMMISSION).test(keyText(it.key_terms))) return null;
  if (AS_MEDIA[type]) {
    fd.set('op', 't_media_add'); fd.set('kind', AS_MEDIA[type]); fd.set('src', 'vault:' + it.asset_id);
    fd.set('file', it.blob, name);
    if (caption) fd.set('caption', caption);
    fd.set('hidden', '0');
    await post(fd);
    return type === 'floor_plan' ? 'floor plan, on the page' : 'brochure, on the page';
  }
  // a document arrives hidden: Patrick shows it from this home's Documents once he has read the key points
  fd.set('op', 't_doc_add'); fd.set('doc_type', DOC_OK.has(type) ? type : 'other'); fd.set('src', 'vault:' + it.asset_id);
  fd.set('title', caption || plainName(name) || 'Document');
  fd.set('status', /agreement|contract|amendment/.test(type) ? 'signed' : 'info');
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(it.doc_date || ''))) fd.set('signed_on', it.doc_date);
  fd.set('file', it.blob, name);
  fd.set('hidden', '1');
  await post(fd);
  return 'document, hidden until you show it';
}

let busy = false;
async function take(data, reply) {
  if (busy) { reply({ ok: false, received: [], skipped: [], error: 'busy' }); return; }
  busy = true;
  const items = Array.isArray(data.items) ? data.items.slice(0, 200) : [];
  items.sort((a, b) => (a.kind === b.kind ? (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0) : a.kind === 'photo' ? -1 : 1));
  const received = [], skipped = [];
  status(`Receiving ${items.length} ${items.length === 1 ? 'file' : 'files'}…`);
  for (const [i, it] of items.entries()) {
    const id = String(it && it.asset_id || '');
    if (!ASSET.test(id) || !(it.blob instanceof Blob) || !['photo', 'document'].includes(it.kind)) { skipped.push({ asset_id: id, why: 'not a file this page takes' }); say(`${i + 1}. Skipped: not a file this page takes.`, 'warn'); continue; }
    try {
      const what = await one(it);
      if (what === null) { skipped.push({ asset_id: id, why: KEPT_OFF }); say(`${i + 1}. ${it.file_name || 'File'}: kept off client pages.`); continue; }
      received.push(id);
      say(`${i + 1}. ${it.caption || it.file_name || 'File'}: ${what}.`, 'ok');
    } catch (e) {
      skipped.push({ asset_id: id, why: String(e.message || e).slice(0, 200) });
      say(`${i + 1}. ${it.file_name || 'File'}: not saved. ${e.message || e}`, 'warn');
    }
    status(`Received ${received.length} of ${items.length}…`);
  }
  status(skipped.length ? `Done: ${received.length} arrived, ${skipped.length} did not. The list below says why.` : `Done: all ${received.length} arrived. You can close this window.`);
  busy = false;
  // a file kept off client pages on purpose is not a failure
  reply({ ok: skipped.every((x) => x.why === KEPT_OFF), received, skipped });
}

if (box && SLUG && ORIGIN) {
  const opener = window.opener;
  if (!opener) {
    status('Open this window from the deal vault’s “Show on client portal” button; it has nothing to receive on its own.');
  } else {
    window.addEventListener('message', (e) => {
      if (e.origin !== ORIGIN || e.source !== opener) return;
      const d = e.data;
      if (!d || d.type !== 'deal-vault-import' || d.v !== 1) return;
      const reply = (body) => opener.postMessage({ type: 'deal-vault-import-ack', v: 1, home: SLUG, ...body }, ORIGIN);
      if (d.home !== SLUG) { reply({ ok: false, received: [], skipped: [], error: 'wrong page' }); status('The vault sent files for a different page. Nothing was saved.'); return; }
      take(d, reply);
    });
    opener.postMessage({ type: 'deal-vault-import-ready', v: 1, home: SLUG }, ORIGIN);
  }
}

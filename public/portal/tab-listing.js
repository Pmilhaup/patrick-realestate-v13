// Client portal, the Listing tab (part): the important points of the listing, the documents signed or to sign with
// their key points in plain words (and the ones the client sends Patrick: POST <page>/docs), and the record of what
// was sent and decided. The listing online and the Friday letters follow it (portal.js). No client data in this file.
import { fmt, esc } from './charts.js';
import { fileUrl, post } from './net.js';

// what a client may send (the server keeps the same list: portal/tabs.js CLIENT_DOC_TYPES)
const SEND = [['other', 'Something else'], ['survey', 'Survey'], ['association', 'Association papers'], ['inspection', 'Inspection or repair record'], ['title', 'Title or deed'], ['disclosures', 'Disclosure']];
const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';

const TYPE = { listing_agreement: 'Listing agreement', buyer_agreement: 'Buyer agreement', disclosures: 'Disclosures', contract: 'Contract', amendment: 'Amendment', inspection: 'Inspection', appraisal: 'Appraisal', title: 'Title', survey: 'Survey', association: 'Association', closing_statement: 'Closing statement', floor_plan: 'Floor plan', marketing: 'Marketing', other: 'Document' };
const STATUS = { to_sign: 'To sign', signed: 'Signed', info: 'For your information', superseded: 'Replaced' };
const KIND = { email: 'Email', letter: 'Letter', call: 'Call', meeting: 'Meeting', text: 'Text', decision: 'Decision', note: 'Note' };

export function listingPanel(p) {
  const S = p.summary, ev = p.events || [];
  let html = '';
  if (S && S.points && S.points.length) {
    html += `<section class="sec" id="points"><div class="wrap">
      <div class="head"><div><h2>The important points of your listing</h2>
        <p class="dek">What the agreement and the conversations since come down to, in plain words. The documents themselves are below.</p></div></div>
      <div class="points">${S.points.map((x) => `<div class="pt">${x.h ? `<p class="eyebrow">${esc(x.h)}</p>` : ''}<p>${esc(x.t)}</p></div>`).join('')}</div>
      ${S.updated_at ? `<p class="foot">Updated ${esc(fmt.date(String(S.updated_at).slice(0, 10)))}${S.by === 'job' ? ', from the signed documents and Patrick’s notes' : ' by Patrick'}.</p>` : ''}
    </div></section>`;
  }
  html += docsSection(p);
  if (ev.length) {
    html += `<section class="sec" id="record"><div class="wrap">
      <div class="head"><div><h2>What was sent and decided</h2>
        <p class="dek">Every email Patrick sent you about the sale, and every call, meeting and decision since, newest first.</p></div></div>
      <ol class="record">${ev.map((e) => `<li><span class="d">${esc(fmt.date(String(e.at).slice(0, 10)))}</span><span class="k">${esc(KIND[e.kind] || '')}</span><div class="t"><b>${esc(e.title)}</b>${e.body ? `<p>${esc(e.body)}</p>` : ''}</div></li>`).join('')}</ol>
    </div></section>`;
  }
  return html;
}

// The documents, then the form to send Patrick one. Redrawn alone after a change (ctx.redraw('docs')).
export function docsSection(p) {
  const docs = p.docs || [];
  const live = docs.filter((d) => d.status !== 'superseded'), old = docs.filter((d) => d.status === 'superseded');
  const sign = live.filter((d) => d.status === 'to_sign').length;
  return `<section class="sec" id="docs"><div class="wrap">
    <div class="head"><div><h2>${live.length ? `${live.length} ${live.length === 1 ? 'document' : 'documents'}${sign ? `, ${sign} to sign` : ''}` : 'Your documents appear here'}</h2>
      <p class="dek">${live.length ? 'Each with its key points in plain words. Open any one to read it in full.' : 'The listing agreement, disclosures and, later, the contract, each with its key points in plain words.'}</p></div></div>
    ${live.length ? `<ul class="docs">${live.map((d) => `<li class="${esc(d.status)}${d.by === 'client' ? ' mine' : ''}">
      <div class="dk"><span class="eyebrow">${esc(TYPE[d.type] || 'Document')}</span><span class="badge ${d.status === 'to_sign' ? 'hold' : ''}">${esc(d.by === 'client' ? 'You sent it' : STATUS[d.status] || '')}</span></div>
      <div class="dm"><h3>${esc(d.title)}</h3>${d.signed_on ? `<small>${d.status === 'to_sign' ? 'Dated' : 'Signed'} ${esc(fmt.date(d.signed_on))}</small>` : ''}
        ${d.points && d.points.length ? `<ul class="pts">${d.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</div>
      <div class="da">${d.sign_link && d.status === 'to_sign' ? `<a class="btn" href="${esc(d.sign_link)}" target="_blank" rel="noopener noreferrer">Open to sign</a>` : ''}${d.file ? `<a class="linkbtn" href="${esc(fileUrl(d.file))}" target="_blank" rel="noopener">Read it</a><a class="linkbtn" href="${esc(fileUrl(d.file, true))}">Download</a>` : ''}${d.by === 'client' ? `<button type="button" class="linkbtn" data-del="${esc(d.id)}">Remove</button>` : ''}</div>
    </li>`).join('')}</ul>` : ''}
    ${old.length ? `<details class="td-done"><summary>Replaced · ${old.length}</summary><ul>${old.map((d) => `<li><span class="t">${esc(d.title)}</span>${d.file ? `<a class="linkbtn" href="${esc(fileUrl(d.file))}" target="_blank" rel="noopener">Read it</a>` : ''}</li>`).join('')}</ul></details>` : ''}
    <form class="upf" data-upf>
      <div class="upf-h"><h3>Send Patrick a document</h3><p>A survey, the association’s papers, a repair receipt, a warranty. A PDF or a photograph of the page, up to 20 MB. Only you and Patrick see it.</p></div>
      <div class="upf-row">
        <label class="fbtn"><input type="file" name="file" accept="${ACCEPT}" required><span data-fname>Choose a file</span></label>
        <label><span>What it is</span><select name="doc_type">${SEND.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>
        <label class="grow"><span>Title (optional)</span><input name="title" maxlength="140" placeholder="The 2019 survey"></label>
        <button class="btn" type="submit">Send</button>
      </div>
      <p class="td-msg" role="status" data-upmsg></p>
    </form>
  </div></section>`;
}

// Sending and removing: the list redraws in place.
export function mountListing(el, p, ctx) {
  el.addEventListener('change', (e) => {
    if (!e.target.matches('[data-upf] input[type=file]')) return;
    const f = e.target.files[0], out = e.target.closest('.fbtn').querySelector('[data-fname]');
    out.textContent = f ? f.name : 'Choose a file';
  });
  el.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-upf]'); if (!form) return;
    e.preventDefault();
    const msg = form.querySelector('[data-upmsg]'), btn = form.querySelector('button[type=submit]');
    const fd = new FormData(form);
    const f = fd.get('file');
    if (!f || !f.size) { msg.textContent = 'Choose the file first.'; return; }
    if (f.size > 20 * 1024 * 1024) { msg.textContent = 'Files are at most 20 MB. Send a smaller copy.'; return; }
    btn.disabled = true; msg.textContent = 'Sending…';
    try {
      const j = await post('docs', fd);
      (p.docs = p.docs || []).unshift({ id: j.id, type: fd.get('doc_type'), title: j.title, status: 'info', points: [], file: j.file, by: 'client' });
      ctx.redraw('docs');
      const m = el.querySelector('[data-upmsg]'); if (m) m.textContent = 'Sent. Patrick has it now.';
    } catch (err) { msg.textContent = `Not sent: ${err.message}.`; btn.disabled = false; }
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Remove: sure?'; setTimeout(() => { if (b.isConnected) { b.dataset.sure = ''; b.textContent = 'Remove'; } }, 4000); return; }
    const fd = new FormData(); fd.set('del', b.dataset.del);
    b.disabled = true;
    try { await post('docs', fd); p.docs = (p.docs || []).filter((d) => d.id !== b.dataset.del); ctx.redraw('docs'); }
    catch (err) { b.disabled = false; b.textContent = `Not removed: ${err.message}`; }
  });
}

// Client portal: Patrick's admin for one home's tabs (/portal/admin/home/<page>) and the import window the cockpit's
// deal vault opens (/portal/admin/import). Plain strings; everything shown comes from D1 at request time.
import { doc, mast, esc, opt, day, when, money } from './views.js';
import { TODO_KINDS, DOC_TYPES, EVENT_KINDS, OFFER_STATUS, FINANCING, MEDIA_KINDS } from './tabs.js';
import { MILESTONES, PHASES } from '../public/portal/milestones.js';
import { bookKeys } from '../public/portal/homebook.js';
import { INTAKE, INTAKE_Q } from '../public/portal/intake.js';

const N_BOOK = bookKeys().size;
const label = (list, k) => (list.find((x) => x[0] === k) || [k, k])[1];
const hidden = (slug, op) => `<input type="hidden" name="op" value="${op}"><input type="hidden" name="slug" value="${esc(slug)}">`;
const act = (slug, op, id, to, text, extra = '') => `<form method="post" action="/portal/admin" class="inl">${hidden(slug, op)}<input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="to" value="${esc(to)}">${extra}<button class="linkbtn" type="submit">${esc(text)}</button></form>`;
const ctInput = (t) => (t ? String(t).replace(' ', 'T').slice(0, 16) : '');
const fileLink = (slug, id, text = 'Open the file') => (id ? `<a class="linkbtn" href="/portal/${esc(slug)}/file/${esc(id)}" target="_blank" rel="noopener">${esc(text)}</a>` : '');

function section(id, title, dek, body, open = false) {
  return `<details class="hsec" id="${id}"${open ? ' open' : ''}><summary><span>${esc(title)}</span>${dek ? `<small>${dek}</small>` : ''}</summary><div class="hbody">${body}</div></details>`;
}

export function adminHome({ home: h, d, snap, flash }) {
  const s = h.slug;
  if (!d) {
    return doc(`${h.title} · Portal admin`, `${mast('Portal admin', '<a class="linkbtn" href="/portal/admin">All pages</a>')}
<main class="admin"><div class="wrap"><section class="ahead"><p class="eyebrow">${esc(h.title)}</p><h1>The client tabs are not switched on yet</h1>
<p class="dek">The database needs the tables in schema.sql under “the client tabs”. Once they are in, this page holds the to-do list, offers, documents, timeline, media and client alerts for this home.</p></section></div></main>`, { bodyClass: 'adm' });
  }
  const prefs = d.prefs || { review_mode: 'review', alert_mode: 'hold' };
  const open = d.todo.filter((t) => t.status === 'open' && !t.hidden);
  const filled = Object.keys(d.book).length;
  const feats = snap && snap.features ? JSON.parse(snap.features) : null;
  const sop = snap && snap.sop ? JSON.parse(snap.sop) : null;

  // switches -------------------------------------------------------------
  const prefsF = `<form method="post" action="/portal/admin" class="fgrid two">${hidden(s, 't_prefs')}
    <label class="field span2"><span>What the morning job writes about documents (key points, the summary). Offers always arrive hidden until you show them.</span><select name="review_mode">${opt('review', 'Arrives hidden until I show it', prefs.review_mode)}${opt('auto', 'Shows on the page at once', prefs.review_mode)}</select></label>
    <label class="field span2"><span>Client alerts (never sent by the portal)</span><select name="alert_mode">${opt('hold', 'Drafts wait here for me', prefs.alert_mode)}${opt('outlook', 'Also leave each one as a draft in my Outlook', prefs.alert_mode)}</select></label>
    <div><button class="btn" type="submit">Save switches</button></div></form>`;

  // alerts ---------------------------------------------------------------------
  const alerts = d.alerts.length ? `<ul class="alerts">${d.alerts.map((a) => `<li>
      <div class="ah"><b>${esc(a.subject)}</b><span class="st ${a.status === 'in_outlook' ? 'ok' : 'warn'}">${a.status === 'in_outlook' ? 'Draft in Outlook' : 'Draft'}</span><small>${when(a.created_at)}</small></div>
      <label class="field"><span>Email</span><textarea readonly rows="6" data-copy>${esc(a.email)}</textarea></label>
      ${a.sms ? `<label class="field"><span>Text message</span><textarea readonly rows="2" data-copy>${esc(a.sms)}</textarea></label>` : ''}
      <div class="row">${act(s, 't_alert_set', a.id, 'sent', 'I sent it')}${act(s, 't_alert_set', a.id, 'dismissed', 'Dismiss')}<span class="hint">Copy the wording and send it yourself. The portal never sends anything.</span></div></li>`).join('')}</ul>`
    : '<p class="hint0">No alert waiting. When an offer arrives, a showing needs confirming or a document needs signing, the wording for your client appears here as a draft.</p>';

  // to-dos -------------------------------------------------------------------
  const todoRows = d.todo.filter((t) => !t.derived).map((t) => `<tr class="${t.hidden ? 'off' : ''}"><td><b>${esc(t.title)}</b><small>${esc(label(TODO_KINDS, t.kind))}${t.due_on ? ` · by ${day(t.due_on)}` : ''}${t.ref ? ' · from the page' : ''}</small>${t.answer ? `<small>Answer: ${esc(t.answer)}</small>` : ''}</td>
      <td><span class="st ${t.status === 'open' ? 'warn' : 'ok'}">${esc(t.status)}</span>${t.done_at ? `<small>${when(t.done_at)}${t.done_by ? ' · ' + esc(t.done_by) : ''}</small>` : ''}</td>
      <td class="acts">${t.status === 'open' ? act(s, 't_todo_set', t.id, 'done', 'Mark done') + act(s, 't_todo_set', t.id, 'waived', 'Waive') : act(s, 't_todo_set', t.id, 'open', 'Reopen')}${act(s, 't_todo_set', t.id, t.hidden ? 'show' : 'hide', t.hidden ? 'Show' : 'Hide')}${act(s, 't_todo_set', t.id, 'delete', 'Delete')}</td></tr>`).join('');
  const derived = d.todo.filter((t) => t.derived);
  const todo = `${derived.length ? `<p class="hint0">On the list by itself: ${derived.map((t) => esc(t.title)).join(' · ')}.</p>` : ''}
    ${todoRows ? `<div class="tablewrap flat"><table class="data homes">${todoRows}</table></div>` : '<p class="hint0">No item of yours yet.</p>'}
    <form method="post" action="/portal/admin" class="fgrid">${hidden(s, 't_todo_add')}
      <label class="field"><span>Kind</span><select name="kind">${TODO_KINDS.map(([k, l]) => opt(k, l, 'sign')).join('')}</select></label>
      <label class="field span2"><span>What to do</span><input name="title" maxlength="140" required placeholder="Sign the seller disclosure"></label>
      <label class="field"><span>By</span><input name="due_on" type="date"></label>
      <label class="field span2"><span>Detail (optional)</span><input name="detail" maxlength="800"></label>
      <label class="field span2"><span>Link to sign or open (optional)</span><input name="link" type="url" maxlength="400" placeholder="https://"></label>
      <div><button class="btn" type="submit">Add to the list</button></div></form>`;

  // offers ---------------------------------------------------------------------
  const offerForm = (o = {}) => `<form method="post" action="/portal/admin" enctype="multipart/form-data" class="fgrid">${hidden(s, 't_offer_save')}${o.id ? `<input type="hidden" name="id" value="${esc(o.id)}">` : ''}
      <label class="field"><span>Arrived (Central)</span><input name="received_at" type="datetime-local" required value="${esc(ctInput(o.received_at))}"></label>
      <label class="field"><span>Buyer label, never a name</span><input name="buyer_label" maxlength="40" required value="${esc(o.buyer || '')}" placeholder="Buyer A"></label>
      <label class="field"><span>Round</span><input name="round" inputmode="numeric" value="${esc(o.round || 1)}"></label>
      <label class="field"><span>Status</span><select name="status">${OFFER_STATUS.map(([k, l]) => opt(k, l, o.status || 'received')).join('')}</select></label>
      <label class="field"><span>Price</span><input name="price" inputmode="numeric" value="${esc(o.price ?? '')}"></label>
      <label class="field"><span>Earnest money</span><input name="earnest" inputmode="numeric" value="${esc(o.earnest ?? '')}"></label>
      <label class="field"><span>Financing</span><select name="financing"><option value="">—</option>${FINANCING.map(([k, l]) => opt(k, l, o.financing)).join('')}</select></label>
      <label class="field"><span>Down payment %</span><input name="down_pct" inputmode="decimal" value="${esc(o.down_pct ?? '')}"></label>
      <label class="field"><span>Appraisal</span><input name="appraisal" maxlength="80" value="${esc(o.appraisal || '')}" placeholder="Contingent · waived · gap $50,000"></label>
      <label class="field"><span>Inspection, days</span><input name="inspection_days" inputmode="numeric" value="${esc(o.inspection_days ?? '')}"></label>
      <label class="field"><span>Attorney review, days</span><input name="attorney_days" inputmode="numeric" value="${esc(o.attorney_days ?? '')}"></label>
      <label class="field"><span>Mortgage contingency, days</span><input name="mortgage_days" inputmode="numeric" value="${esc(o.mortgage_days ?? '')}"></label>
      <label class="field"><span>Sale of their home</span><select name="sale_contingency">${opt('', '—', o.sale_contingency == null ? '' : String(o.sale_contingency))}${opt('0', 'No', String(o.sale_contingency))}${opt('1', 'Contingent', String(o.sale_contingency))}</select></label>
      <label class="field"><span>Closing</span><input name="closing_on" type="date" value="${esc(o.closing_on || '')}"></label>
      <label class="field"><span>Possession</span><input name="possession" maxlength="80" value="${esc(o.possession || '')}" placeholder="At closing"></label>
      <label class="field"><span>Credits asked</span><input name="credits" inputmode="numeric" value="${esc(o.credits ?? '')}"></label>
      <label class="field"><span>Expires (Central)</span><input name="expires_at" type="datetime-local" value="${esc(ctInput(o.expires_at))}"></label>
      <label class="field span2"><span>Escalation</span><input name="escalation" maxlength="200" value="${esc(o.escalation || '')}"></label>
      <label class="field span2"><span>Inclusions and exclusions</span><input name="inclusions" maxlength="400" value="${esc(o.inclusions || '')}"></label>
      <label class="field span2"><span>Other points, one per line</span><textarea name="terms" rows="3">${esc((o.terms || []).join('\n'))}</textarea></label>
      <label class="field span2"><span>Plain summary for your client</span><textarea name="summary" rows="3" maxlength="1500">${esc(o.summary || '')}</textarea></label>
      <label class="field span2"><span>${o.file ? 'Replace the PDF' : 'The offer PDF (optional)'}: contract pages only. Leave out the pre-approval, proof of funds, bank statements and any buyer letter or photos.</span><input name="file" type="file" accept="application/pdf"></label>
      ${o.id ? '' : `<label class="field"><span>On the page</span><select name="visible">${opt('0', 'Hidden until I show it', '0')}${opt('1', 'Shown at once', '0')}</select></label>`}
      <div><button class="btn" type="submit">${o.id ? 'Save offer' : 'Add offer'}</button></div></form>`;
  const offers = `${d.offers.length ? `<ul class="offers-a">${d.offers.map((o) => `<li class="${o.visible ? '' : 'off'}"><div class="ah"><b>${esc(o.buyer)}${o.round > 1 ? ` · round ${o.round}` : ''} · ${money(o.price)}</b>
        <span class="st ${o.visible ? 'ok' : 'warn'}">${o.visible ? 'On the page' : 'Hidden from your client'}</span><small>${esc(label(OFFER_STATUS, o.status))} · arrived ${esc(o.received_at)}${o.expires_at ? ` · expires ${esc(o.expires_at)}` : ''}</small></div>
        ${o.summary ? `<p class="hint0">${esc(o.summary)}</p>` : ''}
        <div class="row">${act(s, 't_offer_set', o.id, o.visible ? 'hide' : 'show', o.visible ? 'Hide from client' : 'Show to client')}${fileLink(s, o.file, 'Open the PDF')}${act(s, 't_offer_set', o.id, 'delete', 'Delete')}</div>
        <details><summary>Edit terms</summary>${offerForm(o)}</details></li>`).join('')}</ul>` : '<p class="hint0">No offer yet. The morning job and the offer watch read them from the website mailbox; you can also add one here.</p>'}
    <details><summary>Add an offer by hand</summary>${offerForm()}</details>`;

  // documents ------------------------------------------------------------------
  const docs = `<p class="hint0">Your client can send you documents from their Listing tab and remove the ones they sent. Delete one that came from the deal vault and the daily vault sync leaves it off this page; sending it again from the vault brings it back.</p>${d.docs.length ? `<ul class="offers-a">${d.docs.map((x) => `<li class="${x.hidden ? 'off' : ''}"><div class="ah"><b>${esc(x.title)}</b><span class="st">${esc(label(DOC_TYPES, x.type))}</span><small>${esc(x.status.replace('_', ' '))}${x.signed_on ? ` · ${day(x.signed_on)}` : ''}${x.by === 'client' ? ' · sent by your client' : x.by === 'vault' ? ' · from the deal vault' : ''}</small></div>
        ${x.points.length ? `<ul class="pts">${x.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
        <div class="row">${act(s, 't_doc_set', x.id, x.hidden ? 'show' : 'hide', x.hidden ? 'Show to client' : 'Hide')}${x.status === 'to_sign' ? act(s, 't_doc_set', x.id, 'signed', 'Mark signed') : ''}${act(s, 't_doc_set', x.id, 'superseded', 'Superseded')}${fileLink(s, x.file, 'Open the file')}${act(s, 't_doc_set', x.id, 'delete', 'Delete')}</div>
        <details><summary>Edit key points or the file</summary>
          <form method="post" action="/portal/admin">${hidden(s, 't_doc_set')}<input type="hidden" name="id" value="${esc(x.id)}"><input type="hidden" name="to" value="points"><label class="field"><span>Key points, one per line</span><textarea name="points" rows="4">${esc(x.points.join('\n'))}</textarea></label><button class="btn" type="submit">Save points</button></form>
          <form method="post" action="/portal/admin" enctype="multipart/form-data">${hidden(s, 't_doc_set')}<input type="hidden" name="id" value="${esc(x.id)}"><input type="hidden" name="to" value="file"><label class="field"><span>PDF or image</span><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required></label><button class="btn" type="submit">Replace the file</button></form>
        </details></li>`).join('')}</ul>` : '<p class="hint0">No document yet.</p>'}
    <form method="post" action="/portal/admin" enctype="multipart/form-data" class="fgrid">${hidden(s, 't_doc_add')}
      <label class="field"><span>Type</span><select name="doc_type">${DOC_TYPES.map(([k, l]) => opt(k, l, 'listing_agreement')).join('')}</select></label>
      <label class="field span2"><span>Title</span><input name="title" maxlength="140" required placeholder="Exclusive listing agreement"></label>
      <label class="field"><span>Signed on</span><input name="signed_on" type="date"></label>
      <label class="field"><span>Status</span><select name="status">${opt('signed', 'Signed', 'signed')}${opt('to_sign', 'Waiting for the client to sign', 'signed')}${opt('info', 'For their information', 'signed')}</select></label>
      <label class="field span2"><span>Signing link (optional)</span><input name="sign_link" type="url" maxlength="400" placeholder="https://"></label>
      <label class="field"><span>PDF or image (optional)</span><input name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp"></label>
      <label class="field span4"><span>Key points, one per line, in plain words</span><textarea name="points" rows="4" placeholder="Listed at $2,450,000 through June 30, 2027"></textarea></label>
      <div><button class="btn" type="submit">Add document</button></div></form>`;

  // the important points -------------------------------------------------------------
  const sum = d.summary;
  const summary = `<form method="post" action="/portal/admin">${hidden(s, 't_summary')}
      <label class="field"><span>One point per line, “Heading: what it means”${sum && sum.by === 'job' ? ' · written by the morning job' : ''}</span><textarea name="points" rows="7" placeholder="Price review: if there is no offer after ten showings or thirty days, we meet on price.">${esc(sum ? sum.points.map((p) => (p.h ? `${p.h}: ${p.t}` : p.t)).join('\n') : '')}</textarea></label>
      <label class="field"><span>On the page</span><select name="visible">${opt('1', 'Shown', sum && !sum.visible ? '0' : '1')}${opt('0', 'Hidden', sum && !sum.visible ? '0' : '1')}</select></label>
      <button class="btn" type="submit">Save the important points</button></form>`;

  // what was sent and decided -----------------------------------------------------------
  const events = `${d.events.length ? `<ul class="evs">${d.events.map((e) => `<li class="${e.hidden ? 'off' : ''}"><span class="d">${esc(e.at)}</span><span class="k">${esc(label(EVENT_KINDS, e.kind))}</span><span class="t">${esc(e.title)}${e.body ? `<small>${esc(e.body)}</small>` : ''}</span></li>`).join('')}</ul>` : '<p class="hint0">Nothing recorded yet. The morning job adds the emails you send this client; add calls, meetings and decisions here.</p>'}
    <form method="post" action="/portal/admin" class="fgrid">${hidden(s, 't_event_add')}
      <label class="field"><span>When</span><input name="at" type="datetime-local" required></label>
      <label class="field"><span>Kind</span><select name="kind">${EVENT_KINDS.map(([k, l]) => opt(k, l, 'call')).join('')}</select></label>
      <label class="field span2"><span>One line</span><input name="title" maxlength="160" required placeholder="Agreed to hold the price through the second open house"></label>
      <label class="field span4"><span>More (optional)</span><textarea name="body" rows="2" maxlength="1200"></textarea></label>
      <div><button class="btn" type="submit">Add to the record</button></div></form>`;

  // milestones ---------------------------------------------------------------
  const sopBy = Object.fromEntries((sop || []).map((x) => [x.code, x]));
  const ms = `<form method="post" action="/portal/admin">${hidden(s, 't_milestone')}<div class="tablewrap flat"><table class="data ms">
    <thead><tr><th>Milestone</th><th>SOP</th><th>Date</th><th>Done</th><th>Note for your client</th><th>Hide</th></tr></thead><tbody>
    ${PHASES.map(([ph, phl]) => `<tr class="ph"><th colspan="6">${esc(phl)}</th></tr>` + MILESTONES.filter((m) => m[1] === ph).map(([k, , l, , , , code]) => {
      const m = d.milestones[k] || {}, c = sopBy[code];
      return `<tr><td>${esc(l)}${c ? `<small>SOP record: ${c.done ? 'done ' + day(c.done) : c.due ? 'due ' + day(c.due) : '—'}</small>` : ''}</td><td>${esc(code)}</td>
        <td><input name="on_${k}" type="date" value="${esc(m.on || '')}"></td>
        <td><input name="done_${k}" type="checkbox" value="1"${m.done ? ' checked' : ''}></td>
        <td><input name="note_${k}" maxlength="300" value="${esc(m.note || '')}"></td>
        <td><input name="hide_${k}" type="checkbox" value="1"${m.hidden ? ' checked' : ''}></td></tr>`;
    }).join('')).join('')}</tbody></table></div><button class="btn" type="submit">Save the timeline</button>
    <span class="hint">Dates you leave blank come from the SOP record, then from the agreement, list, contract and closing dates.</span></form>`;

  // showings by hand ------------------------------------------------------------------
  const showing = `<form method="post" action="/portal/admin" class="fgrid">${hidden(s, 't_showing_add')}
      <label class="field"><span>Date and time (Central)</span><input name="starts_at" type="datetime-local" required></label>
      <label class="field"><span>Status</span><select name="status">${opt('confirmed', 'Confirmed', 'confirmed')}${opt('requested', 'Requested: ask my client', 'confirmed')}${opt('cancelled', 'Cancelled', 'confirmed')}</select></label>
      <div><button class="btn" type="submit">Save showing</button></div></form>
      <p class="hint0">For a showing you heard of by text or a call. ShowingTime’s own notices arrive each morning without this.</p>`;

  // media --------------------------------------------------------------------
  const media = `${d.media.length ? `<ul class="mgrid">${d.media.map((m) => `<li class="${m.hidden ? 'off' : ''}">
      ${m.thumb || (m.file && m.mime && m.mime.startsWith('image/')) ? `<img src="/portal/${esc(s)}/file/${esc(m.thumb || m.file)}" alt="" loading="lazy">` : `<div class="ph">${esc(label(MEDIA_KINDS, m.kind))}</div>`}
      <small>${esc(label(MEDIA_KINDS, m.kind))}${m.cover ? ' · cover' : ''}${m.altered ? ' · digitally altered' : ''}${m.hidden ? ' · hidden' : ''}</small>
      <form method="post" action="/portal/admin" class="inl">${hidden(s, 't_media_set')}<input type="hidden" name="id" value="${esc(m.id)}"><input type="hidden" name="to" value="caption"><input name="caption" maxlength="200" value="${esc(m.caption || '')}" placeholder="Caption"><button class="linkbtn" type="submit">Save</button></form>
      <div class="row">${act(s, 't_media_set', m.id, 'up', '←')}${act(s, 't_media_set', m.id, 'down', '→')}${m.kind === 'photo' && !m.cover ? act(s, 't_media_set', m.id, 'cover', 'Cover') : ''}${act(s, 't_media_set', m.id, m.hidden ? 'show' : 'hide', m.hidden ? 'Show' : 'Hide')}${act(s, 't_media_set', m.id, 'delete', 'Delete')}</div></li>`).join('')}</ul>` : '<p class="hint0">No media yet.</p>'}
    <form method="post" action="/portal/admin" enctype="multipart/form-data" class="fgrid" data-upload>${hidden(s, 't_media_add')}
      <label class="field"><span>What it is</span><select name="kind">${MEDIA_KINDS.map(([k, l]) => opt(k, l, 'photo')).join('')}</select></label>
      <label class="field span2"><span>Files (photographs are resized here before upload)</span><input name="file" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple></label>
      <label class="field"><span>Or a link (film, 3D tour)</span><input name="url" type="url" maxlength="400" placeholder="https://"></label>
      <label class="field span2"><span>Caption (optional)</span><input name="caption" maxlength="200"></label>
      <label class="field"><span>On the page</span><select name="hidden">${opt('0', 'Shown at once', '0')}${opt('1', 'Hidden until I show it', '0')}</select></label>
      <div><button class="btn" type="submit">Add</button> <span class="hint" data-progress></span></div></form>
    <p class="hint0">From the cockpit: the deal vault’s “Show on client portal” opens <code>/portal/admin/import?home=${esc(s)}</code> and hands over the approved photographs and documents; they arrive here, replacing any earlier copy of the same file.</p>`;

  // the intake ---------------------------------------------------------------------
  const ia = d.intake || {};
  const nIa = Object.keys(ia).length;
  const a = (k) => ia[k] || '';
  const showText = [
    a('show_living') && `Occupancy: ${a('show_living')}.`,
    a('show_notice') && `Notice: ${a('show_notice')}.`,
    a('show_confirm') && `${a('show_confirm')}.`,
    a('show_days') && `Days: ${a('show_days').replace(/ · /g, ', ')}.`,
    a('show_hours') && `Hours: ${a('show_hours')}.`,
    a('show_length') && `Length: ${a('show_length')}.`,
    a('show_pets') && `Pets: ${a('show_pets')}.`,
    a('show_cameras') && a('show_cameras') !== 'None' && `Cameras inside: ${a('show_cameras')}.`,
    a('show_offlimits') && `Not shown: ${a('show_offlimits')}.`,
    a('show_notes') && a('show_notes'),
  ].filter(Boolean).join('\n');
  const blocks = d.blocks || [];
  const intake = `<p class="hint0">${nIa} of ${INTAKE_Q.size} answered${d.intake_at ? `, last on ${when(d.intake_at)}` : ''}. Your client answers under Your plans; you can fill in for them there too.</p>
    ${showText ? `<label class="field"><span>Showing instructions for ShowingTime, from the answers</span><textarea readonly rows="6" data-copy>${esc(showText)}</textarea></label>` : ''}
    ${a('show_cameras') === 'Video and sound' ? '<p class="hint0">They record sound inside. Illinois law needs every party’s consent to record a conversation: say so in the showing instructions, or ask them to turn sound off during showings.</p>' : ''}
    <h3 class="hh">Dates blocked for showings</h3>
    ${blocks.length ? `<ul class="evs">${blocks.map((b) => `<li><span class="d">${day(b.from)}${b.to !== b.from ? ' – ' + day(b.to) : ''}</span><span class="k">${b.hours ? esc(b.hours) : 'All day'}</span><span class="t">${esc(b.note || '')}<small>${b.by === 'patrick' ? 'Added by you' : 'From your client'} · ${b.set ? 'Set in ShowingTime' : 'Not yet in ShowingTime'}</small></span>
      <span class="row">${act(s, 't_block_set', b.id, b.set ? 'unset' : 'set', b.set ? 'Not set yet' : 'Set in ShowingTime')}${act(s, 't_block_set', b.id, 'delete', 'Delete')}</span></li>`).join('')}</ul>` : '<p class="hint0">No date blocked.</p>'}
    ${INTAKE.map((sec) => { const qs = sec.q.filter(([k]) => ia[k]); return qs.length ? `<h3 class="hh">${esc(sec.title)}</h3><dl class="ia">${qs.map(([k, l]) => `<dt>${esc(l)}</dt><dd>${esc(ia[k])}</dd>`).join('')}</dl>` : ''; }).join('')}`;

  // the home book and facts ---------------------------------------------------------------
  const book = `<p class="hint0">${filled} of ${N_BOOK} Home Book fields filled in${d.book_mine && d.book_mine.length ? `, ${d.book_mine.length} by you` : ''}. Open the page to read or fill them as your client does.
    ${feats ? 'Facts from the MLS and the public record arrived with the morning snapshot.' : 'Facts from the MLS and the public record arrive with the morning snapshot once the job sends them.'}</p>
    <p><a class="linkbtn" href="/portal/${esc(s)}#home">Open the Home tab</a></p>`;

  const lastAnswer = d.answered[0];
  return doc(`${h.title} · Portal admin`, `${mast('Portal admin', `<a class="linkbtn" href="/portal/admin">All pages</a><a class="linkbtn" href="/portal/${esc(s)}">Open page</a>`)}
<main class="admin"><div class="wrap">
  ${flash ? `<div class="flash" role="status"><p>${esc(flash)}</p></div>` : ''}
  <section class="ahead"><p class="eyebrow">${esc(h.title)} · client tabs</p>
    <h1>${open.length} open ${open.length === 1 ? 'item' : 'items'} on the to-do list, ${d.offers.length} ${d.offers.length === 1 ? 'offer' : 'offers'}, ${d.alerts.length} ${d.alerts.length === 1 ? 'alert' : 'alerts'} waiting</h1>
    <p class="dek">Everything here shows on your client’s page behind its password${lastAnswer ? `. Latest answer: “${esc(lastAnswer.title)}”, ${esc(lastAnswer.status)}, ${when(lastAnswer.done_at)}` : ''}. Offers, contracts and photographs stay in the portal’s own database, never in the website’s code.</p></section>
  ${section('alert', 'Client alerts', `${d.alerts.length} waiting`, alerts, d.alerts.length > 0)}
  ${section('todo', 'To-do list', `${open.length} open`, todo)}
  ${section('intake', 'Your plans (intake)', `${nIa} of ${INTAKE_Q.size} answered${blocks.some((b) => !b.set) ? ` · ${blocks.filter((b) => !b.set).length} block${blocks.filter((b) => !b.set).length === 1 ? '' : 's'} to set in ShowingTime` : ''}`, intake, blocks.some((b) => !b.set))}
  ${section('offer', 'Offers', `${d.offers.length}${d.offers.some((o) => !o.visible) ? `, ${d.offers.filter((o) => !o.visible).length} hidden` : ''}`, offers, d.offers.some((o) => !o.visible))}
  ${section('doc', 'Documents', `${d.docs.length}`, docs)}
  ${section('summary', 'The important points', sum ? (sum.visible ? 'shown' : 'hidden') : 'none yet', summary)}
  ${section('event', 'What was sent and decided', `${d.events.length}`, events)}
  ${section('milestones', 'Timeline', `${Object.keys(d.milestones).length} set by you`, ms)}
  ${section('showing', 'A showing by hand', '', showing)}
  ${section('media', 'Media', `${d.media.length}`, media)}
  ${section('book', 'Home Book', `${filled} of ${N_BOOK}`, book)}
  ${section('prefs', 'Switches', `offers held for you · documents ${prefs.review_mode === 'auto' ? 'show at once' : 'held for you'} · alerts ${prefs.alert_mode === 'outlook' ? 'to Outlook drafts' : 'held here'}`, prefsF)}
</div></main>`, { bodyClass: 'adm', adminHome: true });
}

// The window the cockpit opens. It says it is ready to its opener, takes files only from the cockpit's origin, and
// uploads them here under Patrick's admin sign-in. The origin is in a data attribute for admin-import.js.
export function adminImport(home, origin) {
  return doc(`Send to ${home.title} · Portal admin`, `${mast('Portal admin')}
<main class="admin"><div class="wrap">
  <section class="ahead"><p class="eyebrow">Send to the client portal</p><h1>${esc(home.title)}</h1>
  <p class="dek" data-import data-slug="${esc(home.slug)}" data-origin="${esc(origin)}">Waiting for the deal vault. Keep this window open until it says done.</p></section>
  <ul class="letters" data-log></ul>
  <p><a class="linkbtn" href="/portal/admin/home/${esc(home.slug)}#media">Open this home’s media</a></p>
</div></main>`, { bodyClass: 'adm', importer: true });
}

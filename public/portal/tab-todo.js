// Client portal, the To-Do tab: what the client has to sign, fill in, approve, confirm or read. Each answer goes to
// Patrick at once (POST <page>/todo); nothing is sent to anyone else. No client data in this file.
import { fmt, esc } from './charts.js';
import { post } from './net.js';

const KIND = { sign: 'Sign', fill: 'Fill in', approve: 'Approve', confirm: 'Confirm', review: 'Read', upload: 'Send', task: 'To do' };
const ACTS = {
  confirm: [['yes', 'It works'], ['no', 'It does not']],
  review: [['reviewed', 'I have read it'], ['talk', 'Let’s talk']],
  approve: [['approve', 'Approve'], ['talk', 'Let’s talk']],
  sign: [['done', 'I have signed']],
  fill: [['done', 'Done']],
  upload: [['done', 'Sent another way']],
  task: [['done', 'Done']],
};
const STATUS = { done: 'done', yes: 'done', approve: 'done', reviewed: 'done', no: 'declined', talk: 'declined', undo: 'open' };
const GO = { offers: 'Open your offers', listing: 'Open the documents', home: 'Open the Home Book', intake: 'Open the questions', showings: 'Open your showings' };
const dueWords = (d, today) => {
  if (!d) return '';
  const n = Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(today + 'T12:00:00Z')) / 864e5);
  const on = new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
  return n === 0 ? 'Today' : n === 1 ? 'By tomorrow' : n > 1 && n < 7 ? `By ${on}` : n >= 7 ? `By ${on}` : `Was due ${on}`;
};
const keyOf = (t) => t.id ? 'id:' + t.id : 'ref:' + t.ref;

export const openCount = (p) => (p.todo || []).filter((t) => t.status === 'open').length;

function item(t, today) {
  const acts = ACTS[t.kind] || ACTS.task;
  return `<li class="td k-${esc(t.kind)}" data-key="${esc(keyOf(t))}">
    <div class="td-k"><span class="eyebrow">${esc(KIND[t.kind] || 'To do')}</span>${t.due_on ? `<span class="td-due">${esc(dueWords(t.due_on, today))}</span>` : ''}</div>
    <div class="td-main"><h3>${esc(t.title)}</h3>${t.detail ? `<p>${esc(t.detail)}</p>` : ''}</div>
    <div class="td-acts">
      ${t.link ? `<a class="btn ghost" href="${esc(t.link)}" target="_blank" rel="noopener noreferrer">Open to sign</a>` : ''}
      ${t.go && GO[t.go] ? `<a class="linkbtn" href="#${esc(t.go)}" data-go="${esc(t.go)}">${esc(GO[t.go])}</a>` : ''}
      ${t.kind === 'upload' && t.id ? `<label class="btn fbtn"><input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" data-up aria-label="Choose the file to send Patrick"><span>Choose the file</span></label>` : ''}
      ${acts.map(([a, l], i) => `<button type="button" class="btn${i || (t.kind === 'upload' && t.id) ? ' ghost' : ''}" data-act="${a}">${esc(l)}</button>`).join('')}
    </div>
    <details class="td-note"><summary>Add a note for Patrick</summary><input maxlength="300" placeholder="A time that suits you better, a question…" aria-label="A note for Patrick"></details>
    <p class="td-msg" role="status"></p>
  </li>`;
}

export function todoPanel(p) {
  const today = String((p.listing && p.listing.now) || new Date().toISOString()).slice(0, 10);
  const all = p.todo || [];
  const open = all.filter((t) => t.status === 'open').sort((a, b) => (a.due_on || '9999').localeCompare(b.due_on || '9999'));
  const done = all.filter((t) => t.status !== 'open').sort((a, b) => String(b.done_at || '').localeCompare(String(a.done_at || '')));
  return `<section class="sec" id="todo-list"><div class="wrap">
    <div class="td-head">
      <div class="td-n"><span class="big">${open.length}</span><span class="eyebrow">${open.length === 1 ? 'thing for you' : 'things for you'}</span></div>
      <p class="dek">${open.length ? 'What is waiting on you, soonest first. Every answer reaches Patrick the moment you give it; if anything is unclear, choose Let’s talk and he will call.' : 'Nothing is waiting on you. New items appear here when an offer arrives, a showing needs your word or a document needs your signature.'}${p.advisor ? ' You are answering as Patrick.' : ''}</p>
    </div>
    ${open.length ? `<ol class="tds">${open.map((t) => item(t, today)).join('')}</ol>` : ''}
    ${done.length ? `<details class="td-done"><summary>Done · ${done.length}</summary><ul>${done.map((t) => `<li data-key="${esc(keyOf(t))}"><span class="t">${esc(t.title)}</span><span class="a">${esc(t.status === 'declined' ? 'Asked to talk' : t.status === 'waived' ? 'No longer needed' : 'Done')}${t.done_at ? ` · ${esc(fmt.date(String(t.done_at).slice(0, 10)))}` : ''}</span>${t.status !== 'waived' && t.id ? '<button type="button" class="linkbtn" data-act="undo">Undo</button>' : ''}</li>`).join('')}</ul></details>` : ''}
  </div></section>`;
}

// Answers: one click, then the list redraws and the badge counts again. A "Send" item takes the file itself
// (POST <page>/docs with the item's id): it lands on the Listing tab and the item is done.
export function mountTodo(el, p, ctx) {
  el.addEventListener('change', async (e) => {
    const inp = e.target.closest('input[data-up]'); if (!inp || !inp.files[0]) return;
    const li = inp.closest('[data-key]'), t = (p.todo || []).find((x) => keyOf(x) === li.dataset.key);
    const msg = li.querySelector('.td-msg'), f = inp.files[0];
    if (!t) return;
    if (f.size > 20 * 1024 * 1024) { msg.textContent = 'Files are at most 20 MB. Send a smaller copy.'; return; }
    const fd = new FormData();
    fd.set('file', f); fd.set('todo', t.id); fd.set('doc_type', 'other'); fd.set('title', t.title.replace(/^send\s+(me\s+)?/i, '').replace(/^./, (c) => c.toUpperCase()));
    li.querySelectorAll('button, input').forEach((x) => { x.disabled = true; });
    msg.textContent = `Sending ${f.name}…`;
    try {
      const j = await post('docs', fd);
      t.status = 'done'; t.answer = 'sent: ' + j.title; t.done_at = new Date().toISOString().slice(0, 19).replace('T', ' ');
      (p.docs = p.docs || []).unshift({ id: j.id, type: 'other', title: j.title, status: 'info', points: [], file: j.file, by: 'client' });
      ctx.redraw('todo'); ctx.redraw('docs'); ctx.badges();
    } catch (err) {
      li.querySelectorAll('button, input').forEach((x) => { x.disabled = false; });
      msg.textContent = `Not sent: ${err.message}.`;
    }
  });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const li = b.closest('[data-key]');
    const key = li.dataset.key;
    const t = (p.todo || []).find((x) => keyOf(x) === key);
    if (!t) return;
    const act = b.dataset.act;
    const note = li.querySelector('.td-note input')?.value.trim() || '';
    const fd = new FormData();
    if (t.id) fd.set('id', t.id); else fd.set('ref', t.ref);
    fd.set('act', act);
    if (note) fd.set('note', note);
    li.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    const msg = li.querySelector('.td-msg');
    if (msg) msg.textContent = 'Sending to Patrick…';
    try {
      await post('todo', fd);
      t.status = STATUS[act];
      t.answer = t.status === 'open' ? null : [act, note].filter(Boolean).join(': ');
      t.done_at = t.status === 'open' ? null : new Date().toISOString().slice(0, 19).replace('T', ' ');
      if (t.derived) { t.derived = false; }
      ctx.redraw('todo');
      ctx.badges();
    } catch (err) {
      li.querySelectorAll('button').forEach((x) => { x.disabled = false; });
      if (msg) msg.textContent = `Not sent: ${err.message}. Try again in a moment.`;
    }
  });
}

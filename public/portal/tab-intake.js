// Client portal, the Intake tab: how the client likes to hear from us, who decides, their move, how showings work at
// the house, open houses and preparation, and the dates they block for showings. Answers save as they are given
// (POST <page>/intake, <page>/block) and wait for Patrick's next check. No client data in this file.
import { fmt, esc } from './charts.js';
import { INTAKE } from './intake.js';
import { post, saver, savedWords } from './net.js';

const SEP = ' · ';
const total = INTAKE.reduce((n, s) => n + s.q.length, 0);

function question([k, label, type, opts, help], v) {
  const id = 'iq-' + k;
  const helpHtml = help ? `<small id="${id}-h">${esc(help)}</small>` : '';
  const desc = help ? ` aria-describedby="${id}-h"` : '';
  if (type === 'one' || type === 'many' || type === 'yesno') {
    const choices = type === 'yesno' ? ['Yes', 'No'] : opts;
    const on = new Set(type === 'many' ? String(v || '').split(SEP) : [v]);
    return `<fieldset class="iq ${type}" data-k="${k}" data-type="${type}"${desc}><legend>${esc(label)}</legend>${helpHtml}
      <div class="chips">${choices.map((o) => `<label class="chip"><input type="${type === 'many' ? 'checkbox' : 'radio'}" name="${id}" value="${esc(o)}"${on.has(o) ? ' checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div></fieldset>`;
  }
  const input = type === 'long'
    ? `<textarea id="${id}" rows="3" maxlength="1500" data-k="${k}"${desc}>${esc(v || '')}</textarea>`
    : `<input id="${id}" type="${type === 'date' ? 'date' : 'text'}" maxlength="300" data-k="${k}" value="${esc(v || '')}"${desc}>`;
  return `<div class="iq ${type}"><label for="${id}">${esc(label)}</label>${helpHtml}${input}</div>`;
}

function blocksHtml(p) {
  const bs = p.blocks || [];
  return `<ul class="blocks">${bs.length ? bs.map((b) => `<li data-id="${esc(b.id)}"><span class="d">${esc(fmt.date(b.from))}${b.to !== b.from ? ` – ${esc(fmt.date(b.to))}` : ''}</span><span class="h">${esc(b.hours || 'All day')}</span><span class="n">${esc(b.note || '')}</span><span class="s">${b.set ? 'Set in ShowingTime' : 'Patrick is setting it'}</span>${p.advisor || (b.by !== 'patrick' && !b.set) ? '<button type="button" class="linkbtn" data-del>Remove</button>' : '<span class="lk">Ask Patrick to lift it</span>'}</li>`).join('')
    : '<li class="none">No date blocked. Add any day or stretch when the house cannot be shown.</li>'}</ul>`;
}

export function intakePanel(p) {
  const a = p.intake || {};
  const n = Object.keys(a).length;
  const today = String((p.listing && p.listing.now) || new Date().toISOString()).slice(0, 10);
  return `<section class="sec" id="intake-qs"><div class="wrap">
    <div class="head"><div>
      <h2>${n >= total ? 'Every question is answered. Thank you.' : n ? `${n} of ${total} questions answered` : 'A few questions, so the sale fits your life'}</h2>
      <p class="dek">How you like to hear from us, your move, and how showings should work at your house. Answer what you can, in any order; each answer saves as you give it, and Patrick sees it at his next check. If something is urgent, call him at (847) 849-9828. Codes and alarm numbers never go here: Patrick collects those in person.</p>
    </div><p class="saved" data-saved role="status"></p></div>
    <div class="ia-prog" aria-hidden="true"><i style="width:${Math.round((100 * n) / total)}%"></i></div>
    <nav class="ia-nav" aria-label="Your plans, by section">${INTAKE.map((s) => `<a href="#ia-${s.id}" data-sec="${s.id}">${esc(s.title)}<small data-count="${s.id}">${s.q.filter(([k]) => a[k]).length}/${s.q.length}</small></a>`).join('')}</nav>
    ${INTAKE.map((s) => `<section class="ia-sec" id="ia-${s.id}">
      <header><h3>${esc(s.title)}</h3>${s.dek ? `<p class="dek">${esc(s.dek)}</p>` : ''}</header>
      <div class="iqs">${s.q.map((q) => question(q, a[q[0]])).join('')}</div>
      ${s.id === 'show' ? `<div class="ia-block"><h4>Dates to block for showings</h4>
        <p class="dek">A trip, a family event, a day you need the house to yourselves. Patrick sets each one in ShowingTime, so no request lands on it.</p>
        <div data-blocks>${blocksHtml(p)}</div>
        <form class="blockf" data-blockf>
          <label><span>From</span><input type="date" name="from" min="${today}" required></label>
          <label><span>To</span><input type="date" name="to" min="${today}"></label>
          <label><span>Hours (optional)</span><input name="hours" maxlength="60" placeholder="All day"></label>
          <label class="grow"><span>Why (optional)</span><input name="note" maxlength="200" placeholder="Family in town"></label>
          <button class="btn" type="submit">Block these dates</button>
          <p class="td-msg" role="status" data-blockmsg></p>
        </form></div>` : ''}
    </section>`).join('')}
  </div></section>`;
}

export function mountIntake(el, p, ctx) {
  const savedEl = el.querySelector('[data-saved]');
  const sv = saver('intake', (st, msg) => { if (savedEl) savedEl.textContent = savedWords(st, msg); });
  p.intake = p.intake || {};
  const recount = () => {
    for (const s of INTAKE) {
      const c = el.querySelector(`[data-count="${s.id}"]`);
      if (c) c.textContent = `${s.q.filter(([k]) => p.intake[k]).length}/${s.q.length}`;
    }
    const n = Object.keys(p.intake).length;
    const bar = el.querySelector('.ia-prog i');
    if (bar) bar.style.width = Math.round((100 * n) / total) + '%';
    const h2 = el.querySelector('#intake-qs h2');
    if (h2) h2.textContent = n >= total ? 'Every question is answered. Thank you.' : n ? `${n} of ${total} questions answered` : 'A few questions, so the sale fits your life';
  };
  const set = (k, v) => { if (v) p.intake[k] = v; else delete p.intake[k]; sv.set(k, v); recount(); };
  el.addEventListener('change', (e) => {
    const fs = e.target.closest('fieldset[data-k]');
    if (fs) {
      const vals = [...fs.querySelectorAll('input:checked')].map((x) => x.value);
      set(fs.dataset.k, vals.join(SEP));
      return;
    }
    if (e.target.matches('input[data-k][type=date]')) set(e.target.dataset.k, e.target.value);
  });
  el.addEventListener('input', (e) => {
    const t = e.target;
    if (t.matches('input[data-k]:not([type=date]), textarea[data-k]')) set(t.dataset.k, t.value.trim());
  });
  // a radio answer can be taken back by clicking it again
  el.addEventListener('click', (e) => {
    const r = e.target.closest('fieldset.one input[type=radio]');
    if (!r) return;
    if (r.dataset.was === '1') { r.checked = false; r.dataset.was = ''; set(r.closest('fieldset').dataset.k, ''); return; }
    r.closest('fieldset').querySelectorAll('input').forEach((x) => { x.dataset.was = ''; });
    r.dataset.was = '1';
  });
  el.querySelectorAll('fieldset.one input:checked').forEach((r) => { r.dataset.was = '1'; });
  // section links scroll within the tab
  el.querySelector('.ia-nav')?.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-sec]'); if (!a) return;
    e.preventDefault();
    el.querySelector('#ia-' + a.dataset.sec)?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  });

  // showing blocks
  const form = el.querySelector('[data-blockf]');
  const box = el.querySelector('[data-blocks]');
  const msg = el.querySelector('[data-blockmsg]');
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    if (!fd.get('to')) fd.set('to', fd.get('from'));
    msg.textContent = 'Saving…';
    try {
      const j = await post('block', fd);
      p.blocks = [...(p.blocks || []), { id: j.id, from: fd.get('from'), to: fd.get('to'), hours: fd.get('hours') || null, note: fd.get('note') || null, by: p.advisor ? 'patrick' : 'client', set: false }].sort((x, y) => x.from.localeCompare(y.from));
      box.innerHTML = blocksHtml(p);
      form.reset();
      msg.textContent = 'Blocked. Patrick sets it in ShowingTime.';
      ctx.redraw('showings');
    } catch (err) { msg.textContent = `Not saved: ${err.message}`; }
  });
  box?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-del]'); if (!b) return;
    const li = b.closest('li[data-id]');
    const fd = new FormData(); fd.set('del', li.dataset.id);
    b.disabled = true;
    try {
      await post('block', fd);
      p.blocks = (p.blocks || []).filter((x) => x.id !== li.dataset.id);
      box.innerHTML = blocksHtml(p);
      ctx.redraw('showings');
    } catch (err) { b.disabled = false; msg.textContent = `Not removed: ${err.message}`; }
  });
}

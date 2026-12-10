// Client portal, the Timeline tab: the listing's milestones before, during and after the sale, from the Client
// Lifecycle SOP (milestones.js). A date comes from Patrick's entry first, then the SOP case's record (snapshot key
// 'sop'), then the milestone's anchor (the agreement, list, contract or closing date) plus its offset. Nothing is ever
// called late on this page: a milestone is done, next, planned, or waits for a date. No client data in this file.
import { fmt, esc } from './charts.js';
import { MILESTONES, PHASES } from './milestones.js';

const NS = 'http://www.w3.org/2000/svg';
const DAY = 864e5;
const T = (d) => Date.parse(d + 'T12:00:00Z');
const add = (d, n) => new Date(T(d) + n * DAY).toISOString().slice(0, 10);
const PHASE_TOKEN = { before: 'pre_listing', market: 'live', contract: 'under_contract', after: 'closed' };
const longDate = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function todayOf(p) { return String((p.listing && p.listing.now) || new Date().toISOString()).slice(0, 10); }

// Every milestone with its date and state, in order.
export function plan(p) {
  const h = p.home, today = todayOf(p);
  const own = p.milestones || {};
  const sop = Object.fromEntries((p.sop || []).map((x) => [x.code, x]));
  const shared = {};
  for (const m of MILESTONES) shared[m[6]] = (shared[m[6]] || 0) + 1;
  const offers = (p.offers || []).map((o) => String(o.received_at || '').slice(0, 10)).filter(Boolean).sort();
  const rec = (code) => (shared[code] === 1 ? sop[code] : null);   // a step shared by several milestones gives none its date
  const A = {
    S: h.agreement_on || (sop['4.01'] && sop['4.01'].done) || null,
    L: h.list_date || null,
    contract: h.contract_date || null,
    closing: h.close_date || null,
    offer: offers[0] || (sop['5.04A'] && sop['5.04A'].done) || null,
    meeting: (sop['3.07'] && (sop['3.07'].done || sop['3.07'].due)) || null,
    R: (sop['4.04'] && (sop['4.04'].done || sop['4.04'].due)) || (h.list_date ? add(h.list_date, -7) : null),
  };
  // How far the sale has come. A phase is over once the next one's own date has passed (or the home's phase says so):
  // every step of a phase that is over is done, recorded or not, and the three meetings before signing are done once
  // the agreement is signed. Without this, a home live for weeks would still show its launch steps as open.
  const PH = PHASES.map(([ph]) => ph);
  const reached = h.phase === 'closed' || (A.closing && A.closing <= today) ? 3
    : h.phase === 'under_contract' || (A.contract && A.contract <= today) ? 2
    : h.phase === 'live' || (A.L && A.L <= today) ? 1 : 0;
  const signed = !!(A.S && A.S <= today);
  const out = [];
  for (const [k, phase, label, what, anchor, offset, code, fact] of MILESTONES) {
    const m = own[k] || {};
    if (m.hidden) continue;
    // the positioning review only matters while the home is for sale past day thirty
    if (k === 'review' && (A.contract || ['under_contract', 'closed'].includes(h.phase))) continue;
    if (k === 'first_offer' && !A.offer && ['under_contract', 'closed'].includes(h.phase)) continue;
    const r = rec(code);
    const date = m.on || (r && (r.done || r.due)) || (anchor && A[anchor] ? add(A[anchor], offset || 0) : null);
    let done = !!m.done || !!(r && r.done) || !!(fact && date && date <= today);
    // est: done because its phase is over, with no record of its own; its date is only the plan's, so none is shown
    let est = false;
    if (!done && (PH.indexOf(phase) < reached || (signed && PH.indexOf(phase) === 0 && anchor === 'meeting'))) {
      done = true;
      est = !m.on && !(r && (r.done || r.due));
    }
    out.push({ k, phase, label, what, code, date, done, est, fact, note: m.note || null });
  }
  // the next step: the first open one dated today or later; else the first undated one from the current phase on
  const open = out.filter((x) => !x.done);
  const next = open.filter((x) => x.date && x.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0]
    || open.find((x) => !x.date && PH.indexOf(x.phase) >= reached) || open[0];
  for (const x of out) x.state = x.done ? 'done' : x === next ? 'next' : x.date ? 'planned' : 'open';
  return out;
}

export function sopPanel(p) {
  const items = plan(p);
  const done = items.filter((x) => x.done).length;
  const next = items.find((x) => x.state === 'next');
  const today = todayOf(p);
  const phaseOf = (ph) => items.filter((x) => x.phase === ph);
  const when = (x) => x.est ? '' : x.date ? longDate(x.date) : x.state === 'done' ? '' : 'Date to come';
  // a dated milestone that has passed opens the market map on its day (timeline.js reads #where?d=)
  const t0 = p.timeline && p.timeline.t0;
  const mapLink = (x) => t0 && !x.est && x.date && x.date >= t0 && x.date <= today
    ? `<a class="ms-map" href="#where?d=${esc(x.date)}" aria-label="See the market on ${esc(fmt.date(x.date))}">The market that day</a>` : '';
  const list = PHASES.map(([ph, title]) => {
    const xs = phaseOf(ph);
    if (!xs.length) return '';
    const n = xs.filter((x) => x.done).length;
    return `<section class="ms-phase" style="--ph: var(--phase-${PHASE_TOKEN[ph]}); --ph-ink: var(--phase-${PHASE_TOKEN[ph]}-ink)">
      <header><p class="eyebrow">${esc(title)}</p><span class="ms-count">${n} of ${xs.length}</span></header>
      <ol class="ms-list">${xs.map((x) => `<li class="ms ${x.state}" id="ms-${x.k}" tabindex="-1">
        <span class="ms-dot" aria-hidden="true"></span>
        <div class="ms-body"><div class="ms-top"><h3>${esc(x.label)}</h3><span class="ms-when">${esc(when(x))}</span></div>
          <p>${esc(x.what)}</p>${x.note ? `<p class="ms-note">${esc(x.note)}</p>` : ''}
          <span class="ms-tag">${x.state === 'done' ? 'Done' : x.state === 'next' ? 'Next' : x.state === 'planned' ? (x.date < today ? 'Scheduled' : 'Planned') : 'To come'}</span>${mapLink(x)}</div></li>`).join('')}</ol></section>`;
  }).join('');
  return `<section class="sec" id="milestones"><div class="wrap">
    <div class="head"><div>
      <h2>${next ? `Next: ${esc(next.label)}${next.date && next.date >= today ? `, ${esc(longDate(next.date))}` : ''}` : 'Every milestone is done'}</h2>
      <p class="dek">${done} of ${items.length} milestones done. Every step of your sale, before the listing, on the market, under contract and after closing, as our process sets them out. Tap a point on the line for what it means.</p>
    </div></div>
    <div class="ms-line" data-msline></div>
    <div class="ms-grid">${list}</div>
    <p class="foot">Dates come from your listing agreement, the list date, the contract and the closing date, and from Patrick’s own calendar for your sale. <a href="#tracker" data-go="tracker" data-at="where">See your listing on the market map</a>.</p>
  </div></section>`;
}

// The line: one dot per dated milestone, the phases as bands, today in gold. Drawn when the tab first shows.
export function mountSop(el, p) {
  const box = el.querySelector('[data-msline]');
  if (!box) return;
  const items = plan(p).filter((x) => x.date);
  if (items.length < 2) { box.remove(); return; }
  const today = todayOf(p);
  const h = p.home;
  const ds = items.map((x) => x.date).sort();
  const start = add(ds[0], -5);
  // the line ends a month past closing (or past the last date before it); the anniversary and beyond point off the edge
  const cap = h.close_date ? add(h.close_date, 30) : add([today, ds.filter((d) => d <= add(today, 120)).pop() || today].sort().pop(), 21);
  const end = [cap, add(today, 7)].sort().pop();
  const beyond = items.filter((x) => x.date > end);
  const shown = items.filter((x) => x.date <= end);
  const bounds = { before: start, market: h.list_date, contract: h.contract_date, after: h.close_date };
  const draw = () => {
    const W = box.clientWidth;
    if (!W) return;
    box.innerHTML = '';
    const narrow = W < 560, H = narrow ? 120 : 132, m = { l: 12, r: beyond.length ? 70 : 12, t: 28, b: 34 };
    const x = (d) => m.l + ((T(d) - T(start)) / (T(end) - T(start))) * (W - m.l - m.r);
    const svg = document.createElementNS(NS, 'svg');
    const el2 = (tag, a, parent = svg) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); parent.appendChild(n); return n; };
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('height', H); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `The sale's milestones from ${fmt.date(start)} to ${fmt.date(end)}`);
    const y = m.t + 30;
    // phase bands
    const order = ['before', 'market', 'contract', 'after'];
    order.forEach((ph, i) => {
      const a = i === 0 ? start : bounds[ph];
      if (!a || a > end) return;
      const nxt = order.slice(i + 1).map((q) => bounds[q]).find(Boolean);
      const b = nxt && nxt < end ? nxt : end;
      if (b <= a) return;
      el2('rect', { x: x(a), y: y - 3, width: Math.max(1, x(b) - x(a)), height: 6, rx: 3, class: `ms-band ph-${PHASE_TOKEN[ph]}` });
    });
    // months
    const ticks = el2('g', { class: 'axis' });
    for (let d = new Date(T(start)); d.getTime() <= T(end); d.setUTCMonth(d.getUTCMonth() + 1, 1)) {
      const k = d.toISOString().slice(0, 10); if (k < start) continue;
      el2('line', { x1: x(k), x2: x(k), y1: y + 10, y2: y + 15, class: 'base' }, ticks);
      el2('text', { x: x(k) + 3, y: y + 28 }, ticks).textContent = d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    }
    // today
    if (today >= start && today <= end) {
      el2('line', { x1: x(today), x2: x(today), y1: m.t - 6, y2: y + 12, class: 'ms-today' });
      el2('text', { x: x(today), y: m.t - 12, 'text-anchor': 'middle', class: 'story' }).textContent = 'Today';
    }
    // dots: stacked a little when two fall on the same few pixels
    const lastX = [];
    for (const it of shown) {
      const cx = x(it.date);
      let lane = 0; while (lastX[lane] != null && cx - lastX[lane] < 12) lane++;
      lastX[lane] = cx;
      const cy = y - lane * 13;
      const g = el2('g', { class: `ms-pt ${it.state}`, tabindex: '0', role: 'button', 'aria-label': it.est ? `${it.label}, done` : `${it.label}, ${fmt.date(it.date)}` });
      if (lane) el2('line', { x1: cx, x2: cx, y1: cy, y2: y, class: 'ms-stem' }, g);
      el2('circle', { cx, cy, r: it.state === 'next' ? 6.5 : 5, class: `ph-${PHASE_TOKEN[it.phase]}` }, g);
      el2('circle', { cx, cy, r: 14, class: 'hit' }, g);
      const go = () => {
        const li = el.querySelector('#ms-' + it.k);
        if (!li) return;
        el.querySelectorAll('.ms.lit').forEach((n) => n.classList.remove('lit'));
        li.classList.add('lit'); li.focus({ preventScroll: true });
        li.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
      };
      g.addEventListener('click', go);
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      g.addEventListener('mouseenter', () => tip.show(it, cx));
      g.addEventListener('mouseleave', () => tip.hide());
      g.addEventListener('focus', () => tip.show(it, cx));
      g.addEventListener('blur', () => tip.hide());
    }
    if (beyond.length) {
      const g = el2('g', { class: 'ms-beyond' });
      el2('text', { x: W - 4, y: y + 4, 'text-anchor': 'end' }, g).textContent = `${beyond.length} more →`;
    }
    box.appendChild(svg);
    box.appendChild(tip.el);
  };
  const tip = (() => {
    const t = document.createElement('div'); t.className = 'tip'; t.hidden = true;
    return {
      el: t,
      show(it, cx) {
        t.innerHTML = `<b>${esc(it.label)}</b><div class="r"><span>${it.est ? '' : esc(fmt.date(it.date))}</span><span>${it.state === 'done' ? 'Done' : it.state === 'next' ? 'Next' : it.date < todayOf(p) ? 'Scheduled' : 'Planned'}</span></div>`;
        t.hidden = false;
        const w = t.offsetWidth, W = box.clientWidth;
        t.style.left = Math.max(0, Math.min(W - w, cx - w / 2)) + 'px'; t.style.top = '-6px';
      },
      hide() { t.hidden = true; },
    };
  })();
  let w = 0;
  new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== w) { w = box.clientWidth; draw(); } }).observe(box);
}

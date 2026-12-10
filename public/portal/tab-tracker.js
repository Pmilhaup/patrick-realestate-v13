// Client portal, the Tracker tab's own charts (the map, index, field, competition and the rest live in timeline.js and
// charts.js): the odds of a contract by day on market, and what time on market costs, from the snapshot's 'timeline'
// key. Timeline rows: [y, x, list day, days to contract, days to sold, days to off, status, first asking, asking,
// sold price]. No addresses anywhere. No client data in this file.
import { fmt, esc } from './charts.js';
import { oddsOf } from './timeline.js';

const NS = 'http://www.w3.org/2000/svg';
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const el = (tag, a = {}, parent) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); if (parent) parent.appendChild(n); return n; };
function responsive(box, draw) {
  let w = 0, raf = 0;
  const run = (force) => { raf = 0; const nw = box.clientWidth; if (nw && (force === true || nw !== w)) { w = nw; draw(w); } };
  new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(run); }).observe(box);
  // Day or Night changed: draw again in the new colours
  addEventListener('portal-theme', () => run(true));
  run();
}
const lin = (d0, d1, r0, r1) => { const k = (r1 - r0) / ((d1 - d0) || 1); const f = (v) => r0 + (v - d0) * k; f.inv = (p) => d0 + (p - r0) / k; return f; };
function tipOf(box) {
  const t = document.createElement('div'); t.className = 'tip'; t.hidden = true; box.appendChild(t);
  return { show(html, x, y) { t.innerHTML = html; t.hidden = false; const w = t.offsetWidth, h = t.offsetHeight, W = box.clientWidth; let l = x + 14, tp = y - h - 12; if (l + w > W) l = x - w - 14; if (l < 0) l = 0; if (tp < 0) tp = y + 14; t.style.left = l + 'px'; t.style.top = tp + 'px'; }, hide() { t.hidden = true; } };
}
const DAY = 864e5;
const dayOf = (t0, d) => (d ? Math.round((Date.parse(String(d).slice(0, 10) + 'T12:00:00Z') - Date.parse(t0 + 'T12:00:00Z')) / DAY) : null);

// the map's own odds (timeline.js), with enough contracts to draw a curve
const odds = (A) => (A && A.dc && A.dc.length >= 12 ? oddsOf(A) : null);
// the last tick of an axis sits against the right edge, so it is set flush right rather than centred and clipped
const anchorAt = (px, right) => (px > right - 24 ? 'end' : 'middle');

// ---------------------------------------------------------------- the words above each chart
export function trackerSections(p) {
  const T = p.timeline, h = p.home;
  let html = '';
  const O = T && odds(T.ahead);
  if (O) {
    const today = String((p.as_of && p.as_of.generated) || new Date().toISOString()).slice(0, 10);
    const dom = h.list_date && ['live'].includes(h.phase) ? Math.max(0, Math.round((Date.parse(today) - Date.parse(h.list_date)) / DAY)) : null;
    const half = O.q(0.5);
    const next30 = dom != null ? O.after(dom, dom + 30) : null;
    const t = dom != null && next30 != null
      ? `Day ${fmt.int(dom)}: of comparable homes still for sale at this point, ${Math.round(next30 * 100)}% went under contract within the next thirty days`
      : half != null ? `Half of comparable homes were under contract by day ${fmt.int(half)}` : `Fewer than half of comparable homes went under contract`;
    html += `<section class="sec" id="odds"><div class="wrap"><div class="head"><div>
      <p class="kicker">Odds of a contract</p><h2>${esc(t)}</h2>
      <p class="dek">The share of ${fmt.int(O.n)} comparable homes under contract by each day after listing. ${dom != null ? 'The gold mark is your listing today. The dashed gold line starts at zero on your day and follows only the homes that were still for sale on that day: the share of them under contract by each day after.' : 'Once your home is live, your own day is marked on the curve.'}</p></div></div>
      <div class="legend"><span><i class="line" style="background:var(--cobalt)"></i>All comparable homes</span>${dom != null ? '<span><i class="line" style="background:var(--gold)"></i>From your day on</span>' : ''}</div>
      <div class="chart" data-odds></div>
      <p class="foot">Source: MLS listings between ${esc(fmt.month(T.ahead.from))} and ${esc(fmt.month(T.ahead.to))}, by days from listing to contract. A home withdrawn or still for sale counts as no contract. Contracts that fell through are not in the record.</p>
    </div></section>`;
  }
  const S = scatterRows(p);
  if (S.length >= 20) {
    const fast = S.filter((s) => s[0] <= 14).map((s) => s[1]), slow = S.filter((s) => s[0] >= 61).map((s) => s[1]);
    const ok = fast.length >= 8 && slow.length >= 8;
    const t = ok
      ? `Homes under contract within two weeks sold for a median ${(median(fast) * 100).toFixed(1)}% of their first asking price; after two months on the market, ${(median(slow) * 100).toFixed(1)}%`
      : 'What time on the market costs: sale price against first asking price, by days to contract';
    const out = S.filter((s) => s[1] < Y_LO || s[1] > Y_HI).length;
    html += `<section class="sec" id="cost"><div class="wrap"><div class="head"><div>
      <p class="kicker">The cost of time</p><h2>${esc(t)}</h2>
      <p class="dek">Each dot is one of ${fmt.int(S.length)} comparable sales: how long it took to go under contract, and what it sold for against the price it first asked${ok ? ` (${fmt.int(fast.length)} went under contract within two weeks, ${fmt.int(slow.length)} after two months or more)` : ''}. The gold line is the median at each stage. It is why the first weeks matter most.</p></div></div>
      <div class="chart" data-cost></div>
      <p class="foot">Source: MLS closed sales in your market area and price range. Sale price over first list price, so price cuts are counted.${out ? ` ${fmt.int(out)} ${out === 1 ? 'sale' : 'sales'} outside ${Math.round(Y_LO * 100)}–${Math.round(Y_HI * 100)}% ${out === 1 ? 'sits' : 'sit'} on the chart's edge.` : ''} Addresses are left out on purpose.</p>
    </div></section>`;
  }
  return html;
}

function scatterRows(p) {
  const rows = (p.timeline && p.timeline.rows) || [];
  const out = [];
  for (const r of rows) { const c = r[3], fp = r[7], z = r[9]; if (c != null && fp > 0 && z > 0 && c >= 0) { const v = z / fp; if (v > 0.5 && v < 1.4) out.push([c, v]); } }
  return out;
}
const median = (vs) => { const v = vs.slice().sort((a, b) => a - b), n = v.length; return n ? (v[Math.floor((n - 1) / 2)] + v[Math.ceil((n - 1) / 2)]) / 2 : null; };
// the chart's fixed price scale: sales outside it sit on its edge (the words above count them)
const Y_LO = 0.8, Y_HI = 1.1;
// stages for the median line: seven with a hundred sales or more, three below that so a handful of sales can't bend it
const BINS = [[0, 7], [8, 14], [15, 30], [31, 60], [61, 90], [91, 180], [181, 720]];
const BINS3 = [[0, 14], [15, 60], [61, 720]];
function binned(S) {
  return (S.length >= 100 ? BINS : BINS3).map(([lo, hi]) => { const v = S.filter((s) => s[0] >= lo && s[0] <= hi).map((s) => s[1]); return { lo, hi, n: v.length, med: median(v) }; }).filter((b) => b.n);
}
const binWords = (b) => (b.hi >= 181 ? `${b.lo}+ days` : `${b.lo}–${b.hi} days`);
const firstWords = (b) => (b.lo === 0 && b.hi === 7 ? 'in the first week' : b.lo === 0 && b.hi === 14 ? 'within two weeks' : `at ${binWords(b)}`);

// ---------------------------------------------------------------- drawing, once the tab shows
export function mountTracker(root, p) {
  const T = p.timeline, h = p.home;
  const ob = root.querySelector('[data-odds]');
  const O = T && odds(T.ahead);
  if (ob && O) {
    const today = String((p.as_of && p.as_of.generated) || new Date().toISOString()).slice(0, 10);
    const dom = h.list_date && h.phase === 'live' ? Math.max(0, Math.round((Date.parse(today) - Date.parse(h.list_date)) / DAY)) : null;
    const tip = tipOf(ob);
    const D = Math.max(120, Math.min(240, (O.q(0.75) || 120) + 30, dom != null ? dom + 45 : 0));
    responsive(ob, (W) => {
      ob.querySelector('svg')?.remove();
      const H = W < 560 ? 240 : 300, m = { l: 44, r: 20, t: 22, b: 34 };
      const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': 'Share of comparable homes under contract by day on market' });
      ob.prepend(svg);
      const x = lin(0, D, m.l, W - m.r), y = lin(0, 1, H - m.b, m.t);
      const ax = el('g', { class: 'axis' }, svg), grid = el('g', { class: 'grid' }, svg);
      for (const v of [0, 0.25, 0.5, 0.75, 1]) { el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid); el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, ax).textContent = Math.round(v * 100) + '%'; }
      for (let d = 0; d <= D; d += D > 180 || W < 560 ? 60 : 30) el('text', { x: x(d), y: H - m.b + 20, 'text-anchor': d ? anchorAt(x(d), W - m.r) : 'start' }, ax).textContent = d ? `Day ${d}` : 'Listed';
      const path = (f, a, b) => { let s = ''; for (let d = a; d <= b; d++) { const v = f(d); if (v == null) continue; s += `${s ? 'L' : 'M'}${x(d).toFixed(1)},${y(v).toFixed(1)}`; } return s; };
      el('path', { d: path(O.by, 0, D) + `L${x(D)},${y(0)}L${x(0)},${y(0)}Z`, fill: css('--cobalt-faint') || 'rgba(113,156,219,.1)' }, svg);
      el('path', { d: path(O.by, 0, D), fill: 'none', stroke: css('--cobalt'), 'stroke-width': 2 }, svg);
      if (dom != null && dom <= D) {
        // the homes still for sale on the client's day, on their own: from zero on that day, the share under contract since
        const f = (d) => (d < dom ? null : O.after(dom, d));
        el('path', { d: path(f, dom, D), fill: 'none', stroke: css('--gold'), 'stroke-width': 1.5, 'stroke-dasharray': '5 4' }, svg);
        const d30 = dom + 30, v30 = O.after(dom, d30);
        if (v30 != null && d30 <= D) {
          el('circle', { cx: x(d30), cy: y(v30), r: 4, fill: css('--gold') }, svg);
          // below and right of its point, under the rising line; above and left when the right edge is too near
          const t = el('text', { x: x(d30) + 9, y: y(v30) + 18, class: 'story' }, svg);
          t.textContent = `${Math.round(v30 * 100)}% by day ${d30}`;
          if (x(d30) + 9 + t.getComputedTextLength() > W - 4) { t.setAttribute('x', x(d30) - 9 - t.getComputedTextLength()); t.setAttribute('y', y(v30) - 10); }
        }
        el('line', { x1: x(dom), x2: x(dom), y1: m.t, y2: H - m.b, stroke: css('--gold-hair') }, svg);
        el('circle', { cx: x(dom), cy: y(O.by(dom)), r: 5.5, fill: css('--gold'), class: 'glow' }, svg);
        el('text', { x: x(dom) + 8, y: m.t + 12, class: 'story' }, svg).textContent = `Your day ${dom}`;
      }
      const half = O.q(0.5);
      if (half != null && half <= D) { el('circle', { cx: x(half), cy: y(0.5), r: 3.5, fill: css('--cobalt') }, svg); el('text', { x: x(half) + 8, y: y(0.5) + 16, class: 'lbl' }, svg).textContent = `Half by day ${half}`; }
      const hair = el('line', { y1: m.t, y2: H - m.b, stroke: css('--rule'), visibility: 'hidden' }, svg);
      svg.addEventListener('pointermove', (ev) => {
        const r = svg.getBoundingClientRect(), d = Math.max(0, Math.min(D, Math.round(x.inv(ev.clientX - r.left))));
        hair.setAttribute('x1', x(d)); hair.setAttribute('x2', x(d)); hair.setAttribute('visibility', 'visible');
        tip.show(`<b>Day ${d}</b><div class="r"><span>Under contract by then</span><span>${Math.round(O.by(d) * 100)}%</span></div>${dom != null && d > dom ? `<div class="r"><span>Of those still for sale on day ${dom}</span><span>${Math.round((O.after(dom, d) || 0) * 100)}%</span></div>` : ''}`, x(d), y(O.by(d)));
      });
      svg.addEventListener('pointerleave', () => { tip.hide(); hair.setAttribute('visibility', 'hidden'); });
    });
  }

  const cb = root.querySelector('[data-cost]');
  const S = scatterRows(p);
  if (cb && S.length >= 20) {
    const bins = binned(S);
    const tip = tipOf(cb);
    const Dmax = Math.min(240, Math.max(90, ...S.map((s) => s[0]).sort((a, b) => a - b).slice(Math.floor(S.length * 0.97))));
    const lo = Y_LO, hi = Y_HI;
    responsive(cb, (W) => {
      cb.querySelector('svg')?.remove();
      const H = W < 560 ? 280 : 340, m = { l: 48, r: 18, t: 18, b: 34 };
      const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': 'Sale price over first asking price against days to contract, comparable sales' });
      cb.prepend(svg);
      const x = lin(0, Dmax, m.l, W - m.r), y = lin(lo, hi, H - m.b, m.t);
      const ax = el('g', { class: 'axis' }, svg), grid = el('g', { class: 'grid' }, svg);
      for (let v = lo; v <= hi + 1e-9; v += 0.1) { el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid); el('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, ax).textContent = Math.round(v * 100) + '%'; }
      el('line', { x1: m.l, x2: W - m.r, y1: y(1), y2: y(1), stroke: css('--rule'), 'stroke-dasharray': '2 3' }, svg);
      for (let d = 0; d <= Dmax; d += Dmax > 150 ? 60 : 30) el('text', { x: x(d), y: H - m.b + 20, 'text-anchor': d ? anchorAt(x(d), W - m.r) : 'start' }, ax).textContent = d ? `${d} days` : '0';
      const dots = el('g', {}, svg);
      const fill = css('--cobalt'), r = S.length < 200 ? 3.5 : S.length > 1500 ? 1.8 : 2.4, op = S.length < 200 ? 0.7 : 0.42;
      for (const [d, v] of S) {
        const cx = x(Math.min(d, Dmax));
        // off the scale: a short tick on the edge it passed, pointing out of the chart
        if (v > hi || v < lo) { const e = y(v > hi ? hi : lo), s = v > hi ? -1 : 1; el('path', { d: `M${(cx - 3.5).toFixed(1)},${e.toFixed(1)}L${cx.toFixed(1)},${(e + 5 * s).toFixed(1)}L${(cx + 3.5).toFixed(1)},${e.toFixed(1)}`, fill: 'none', stroke: fill, 'stroke-opacity': op, 'stroke-width': 1.5 }, dots); continue; }
        el('circle', { cx: cx.toFixed(1), cy: y(v).toFixed(1), r, fill, 'fill-opacity': op }, dots);
      }
      // the median at each stage, the story line
      const mid = bins.filter((b) => b.n >= 5).map((b) => [Math.min((b.lo + Math.min(b.hi, Dmax)) / 2, Dmax), b.med, b]);
      if (mid.length > 1) {
        el('path', { d: mid.map(([d, v], i) => `${i ? 'L' : 'M'}${x(d).toFixed(1)},${y(v).toFixed(1)}`).join(''), fill: 'none', stroke: css('--gold'), 'stroke-width': 2, class: 'glow' }, svg);
        for (const [d, v] of mid) el('circle', { cx: x(d), cy: y(v), r: 3.5, fill: css('--gold') }, svg);
        const [d0, v0, b0] = mid[0];
        el('text', { x: x(d0) + 8, y: y(v0) - 10, class: 'story' }, svg).textContent = `${(v0 * 100).toFixed(1)}% ${firstWords(b0)}`;
      }
      svg.addEventListener('pointermove', (ev) => {
        const rc = svg.getBoundingClientRect(), px = ev.clientX - rc.left;
        const b = mid.reduce((best, cur) => (Math.abs(x(cur[0]) - px) < Math.abs(x(best[0]) - px) ? cur : best), mid[0] || [0, 1, null]);
        if (!b[2]) return;
        const B = b[2];
        tip.show(`<b>${(B.med * 100).toFixed(1)}% of first asking</b><div class="r"><span>Under contract in</span><span>${binWords(B)}</span></div><div class="r"><span>Sales</span><span>${fmt.int(B.n)}</span></div>`, x(b[0]), y(b[1]));
      });
      svg.addEventListener('pointerleave', () => tip.hide());
    });
  }
}

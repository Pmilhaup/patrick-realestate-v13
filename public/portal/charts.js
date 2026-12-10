// Client portal charts: hand-built SVG and Canvas, Heritage night tokens from portal.css.
// Every chart takes the payload slice it draws; nothing here holds client data.

const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const NS = 'http://www.w3.org/2000/svg';

export const fmt = {
  money: (v) => v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US'),
  short: (v) => {
    if (v == null) return '—';
    const a = Math.abs(v);
    if (a >= 1e6) return '$' + (v / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M';
    if (a >= 1e3) return '$' + Math.round(v / 1e3) + 'K';
    return '$' + Math.round(v);
  },
  pct: (v, d = 1) => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(d) + '%',
  ratio: (v) => v == null ? '—' : (v * 100).toFixed(1) + '%',
  int: (v) => v == null ? '—' : Math.round(v).toLocaleString('en-US'),
  date: (d) => d ? new Date(d + (d.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—',
  month: (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', year: 'numeric' }) : '—',
};

const el = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Tooltip inside a positioned container; flips at the edges.
function tip(box) {
  const t = document.createElement('div');
  t.className = 'tip';
  t.hidden = true;
  box.appendChild(t);
  return {
    show(html, x, y) {
      t.innerHTML = html;
      t.hidden = false;
      const w = t.offsetWidth, h = t.offsetHeight, W = box.clientWidth;
      let left = x + 14, top = y - h - 12;
      if (left + w > W) left = x - w - 14;
      if (left < 0) left = 0;
      if (top < 0) top = y + 14;
      t.style.left = left + 'px';
      t.style.top = top + 'px';
    },
    hide() { t.hidden = true; },
  };
}
const row = (k, v) => `<div class="r"><span>${esc(k)}</span><span>${esc(v)}</span></div>`;

// Redraw on width change, at most once a frame, and on a change of theme. Returns a function that redraws now.
function responsive(box, draw) {
  let w = 0, raf = 0;
  const run = (force) => { raf = 0; const nw = box.clientWidth; if (nw && (force === true || nw !== w)) { w = nw; draw(w); } };
  new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(run); }).observe(box);
  // Day or Night changed (theme.js): draw again, since the colours are read at draw time
  addEventListener('portal-theme', () => run(true));
  run();
  return (W) => { if (W === undefined) run(true); };
}

const lin = (d0, d1, r0, r1) => { const k = (r1 - r0) / ((d1 - d0) || 1); const f = (v) => r0 + (v - d0) * k; f.inv = (p) => d0 + (p - r0) / k; return f; };
const logs = (d0, d1, r0, r1) => { const a = Math.log(d0), b = Math.log(d1); const f = lin(a, b, r0, r1); const g = (v) => f(Math.log(Math.max(v, 1))); g.inv = (p) => Math.exp(f.inv(p)); return g; };
const ms = (d) => new Date(d + 'T12:00:00').getTime();
const DAY = 864e5;
function niceStep(span, count) { const raw = span / count, p = Math.pow(10, Math.floor(Math.log10(raw))); const m = raw / p; return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p; }
function quantile(sorted, q) { if (!sorted.length) return null; const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); }

function yearTicks(g, x, t0, t1, top, bottom, every) {
  const y0 = new Date(t0).getFullYear() + 1, y1 = new Date(t1).getFullYear();
  for (let y = y0; y <= y1; y++) {
    if ((y - y0) % every) continue;
    const px = x(new Date(y, 0, 1).getTime());
    el('line', { x1: px, x2: px, y1: bottom, y2: bottom + 5, class: 'base' }, g);
    el('text', { x: px, y: bottom + 20, 'text-anchor': 'middle' }, g).textContent = y;
  }
}

// ---------------------------------------------------------------- 1. comparable price per square foot
export function indexChart(box, index, mark) {
  const t = tip(box);
  const all = index.map(([d, v, n]) => ({ t: ms(d), d, v: Number(v), n }));
  let pts = all;
  const redraw = responsive(box, (W) => {
    box.querySelector('svg')?.remove();
    const H = W < 560 ? 260 : 320, m = { l: 52, r: W < 560 ? 18 : 92, t: 24, b: 34 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': 'Median price per square foot of comparable sales, monthly' });
    box.prepend(svg);
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
    const vs = pts.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo) * 0.12 || 10;
    const x = lin(t0, t1, m.l, W - m.r), y = lin(lo - pad, hi + pad, H - m.b, m.t);
    const ax = el('g', { class: 'axis' }, svg), grid = el('g', { class: 'grid' }, svg);
    const step = niceStep(hi - lo + 2 * pad, 4);
    for (let v = Math.ceil((lo - pad) / step) * step; v <= hi + pad; v += step) {
      el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid);
      el('text', { x: m.l - 10, y: y(v) + 4, 'text-anchor': 'end' }, ax).textContent = '$' + Math.round(v);
    }
    el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'base' }, ax);
    yearTicks(ax, x, t0, t1, m.t, H - m.b, W < 560 ? 4 : 2);
    const path = pts.map((p, i) => (i ? 'L' : 'M') + x(p.t).toFixed(1) + ' ' + y(p.v).toFixed(1)).join('');
    el('path', { d: path + `L${x(t1)} ${H - m.b}L${x(t0)} ${H - m.b}Z`, fill: css('--cobalt-faint') }, svg);
    el('path', { d: path, fill: 'none', stroke: css('--cobalt'), 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
    // story marks: the day the projected price was set (ring), today (gold point)
    if (mark.setOn && mark.setV != null) {
      const sx = x(Math.max(ms(mark.setOn), t0)), sy = y(mark.setV);
      el('line', { x1: sx, x2: sx, y1: m.t, y2: H - m.b, stroke: css('--gold-hair'), 'stroke-dasharray': '2 4' }, svg);
      el('circle', { cx: sx, cy: sy, r: 6, fill: 'none', stroke: css('--gold'), 'stroke-width': 1.5 }, svg);
      if (x(t1) - sx > 90) el('text', { x: sx + 8, y: m.t + 12, class: 'lbl' }, svg).textContent = 'Price set';
    }
    const last = pts[pts.length - 1];
    el('circle', { cx: x(last.t), cy: y(last.v), r: 9, fill: css('--gold'), opacity: 0.22 }, svg);
    el('circle', { cx: x(last.t), cy: y(last.v), r: 4.5, fill: css('--gold') }, svg);
    if (W >= 560) el('text', { x: x(last.t) + 12, y: y(last.v) + 5, class: 'story' }, svg).textContent = '$' + Math.round(last.v) + '/sf';
    // hover: crosshair to the nearest month
    const cross = el('line', { y1: m.t, y2: H - m.b, stroke: css('--ink-3'), 'stroke-width': 1, opacity: 0 }, svg);
    const dot = el('circle', { r: 4, fill: css('--bg'), stroke: css('--cobalt'), 'stroke-width': 2, opacity: 0 }, svg);
    const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
    const move = (ev) => {
      const r = svg.getBoundingClientRect(), px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      const tt = x.inv(px); let best = pts[0];
      for (const p of pts) if (Math.abs(p.t - tt) < Math.abs(best.t - tt)) best = p;
      cross.setAttribute('x1', x(best.t)); cross.setAttribute('x2', x(best.t)); cross.setAttribute('opacity', 0.4);
      dot.setAttribute('cx', x(best.t)); dot.setAttribute('cy', y(best.v)); dot.setAttribute('opacity', 1);
      t.show(`<b>$${Math.round(best.v)} / sq ft</b>${row('Twelve months to', fmt.month(best.d))}${row('Sales counted', fmt.int(best.n))}`, x(best.t), y(best.v));
    };
    hit.addEventListener('pointermove', move);
    hit.addEventListener('pointerleave', () => { t.hide(); cross.setAttribute('opacity', 0); dot.setAttribute('opacity', 0); });
  });
  // the range control: the last y years, or all of them (0)
  return { range(y) { const cut = all[all.length - 1].t - y * 365.25 * DAY; pts = y ? all.filter((p) => p.t >= cut) : all; if (pts.length < 3) pts = all; redraw(); } };
}

// ---------------------------------------------------------------- 2. every closed sale in the village, five years (Canvas)
export function fieldChart(box, field, band, projected, asOf) {
  const t = tip(box);
  const epoch = ms(field.epoch), n = field.d.length;
  // the x axis starts where the data does (field.from, January five years back); days count from field.epoch
  const tFirst = field.from ? ms(field.from) : epoch;
  let t0 = tFirst, y0 = new Date(t0).getFullYear();
  const T = new Float64Array(n), P = new Float64Array(n), S = new Float64Array(n);
  for (let i = 0; i < n; i++) { T[i] = epoch + field.d[i] * DAY; P[i] = field.p[i]; S[i] = field.s[i] || 0; }
  const sorted = Array.from(P).sort((a, b) => a - b);
  const pLo = Math.max(100000, quantile(sorted, 0.003) * 0.9), pHi = Math.max(quantile(sorted, 0.998) * 1.1, projected * 1.5);
  const t1 = asOf ? ms(asOf) : Date.now();
  const redraw = responsive(box, (W) => {
    box.querySelector('canvas')?.remove(); box.querySelector('svg.overlay')?.remove();
    const H = W < 560 ? 340 : 460, m = { l: 56, r: W < 560 ? 14 : 150, t: 16, b: 34 };
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cv = document.createElement('canvas');
    cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px';
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', `Every closed sale since ${y0}: ${n.toLocaleString()} sales, price by date`);
    box.prepend(cv);
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    const x = lin(t0, t1, m.l, W - m.r), y = logs(pLo, pHi, H - m.b, m.t);
    // the band a buyer at this price also shops, in today's dollars
    c.fillStyle = css('--cobalt-faint');
    c.fillRect(m.l, y(band.hi), W - m.l - m.r, y(band.lo) - y(band.hi));
    // grid
    c.strokeStyle = css('--rule-2'); c.fillStyle = css('--ink-3'); c.font = '11px Jost, sans-serif'; c.textAlign = 'right';
    for (const v of [100e3, 250e3, 500e3, 1e6, 2e6, 3e6, 5e6, 10e6, 20e6, 40e6]) {
      if (v < pLo || v > pHi) continue;
      c.beginPath(); c.moveTo(m.l, y(v) + 0.5); c.lineTo(W - m.r, y(v) + 0.5); c.stroke();
      c.fillText(fmt.short(v), m.l - 10, y(v) + 4);
    }
    c.textAlign = 'center';
    const every = W < 560 ? 2 : 1;
    for (let yr = y0; yr <= new Date(t1).getFullYear(); yr++) {
      if ((yr - y0) % every) continue;
      c.fillText(String(yr), x(new Date(yr, 0, 1).getTime()), H - m.b + 20);
    }
    // dots: context in slate, the band's sales in cobalt, the last twelve months a touch brighter
    const yearAgo = t1 - 365 * DAY;
    const r = W < 560 ? 1.6 : 2.1;
    const draw = (inBand) => {
      for (let i = 0; i < n; i++) {
        const ib = P[i] >= band.lo && P[i] <= band.hi;
        if (ib !== inBand || P[i] < pLo || P[i] > pHi || T[i] < t0) continue;
        c.globalAlpha = inBand ? (T[i] >= yearAgo ? 0.95 : 0.6) : 0.28;
        c.fillStyle = inBand ? css('--cobalt') : css('--dot-ctx');
        c.beginPath(); c.arc(x(T[i]), y(P[i]), r, 0, 6.2832); c.fill();
      }
    };
    draw(false); draw(true);
    c.globalAlpha = 1;
    // story: the projected price
    const py = Math.round(y(projected)) + 0.5;
    c.strokeStyle = css('--gold'); c.lineWidth = 1;
    c.beginPath(); c.moveTo(m.l, py); c.lineTo(W - m.r, py); c.stroke();
    c.shadowColor = css('--glow'); c.shadowBlur = 10; c.fillStyle = css('--gold');
    c.beginPath(); c.arc(W - m.r, py, 4.5, 0, 6.2832); c.fill(); c.shadowBlur = 0;
    // labels in SVG over the canvas, so the serif keeps its lining figures
    const ov = el('svg', { class: 'overlay', viewBox: `0 0 ${W} ${H}`, width: W, height: H, 'aria-hidden': 'true' });
    box.prepend(ov); box.prepend(cv);
    if (W >= 560) {
      el('text', { x: W - m.r + 10, y: py + 5, class: 'story' }, ov).textContent = 'Your price ' + fmt.short(projected);
      el('text', { x: W - m.r + 10, y: Math.min(y(band.lo) - 6, py + 26), class: 'lbl' }, ov).textContent = 'Your band ' + fmt.short(band.lo) + '–' + fmt.short(band.hi);
    }
    // hover: nearest sale within 14px, bucketed by x pixel
    const buckets = new Map();
    for (let i = 0; i < n; i++) { if (P[i] < pLo || P[i] > pHi || T[i] < t0) continue; const k = Math.round(x(T[i]) / 8); (buckets.get(k) || buckets.set(k, []).get(k)).push(i); }
    cv.addEventListener('pointermove', (ev) => {
      const rc = cv.getBoundingClientRect(), px = ev.clientX - rc.left, pyy = ev.clientY - rc.top;
      let best = -1, bd = 196;
      for (let k = Math.round(px / 8) - 2; k <= Math.round(px / 8) + 2; k++) for (const i of buckets.get(k) || []) {
        const dx = x(T[i]) - px, dy = y(P[i]) - pyy, d2 = dx * dx + dy * dy;
        if (d2 < bd) { bd = d2; best = i; }
      }
      if (best < 0) return t.hide();
      const d = new Date(T[best]).toISOString().slice(0, 10);
      t.show(`<b>${fmt.money(P[best])}</b>${row('Closed', fmt.date(d))}${S[best] ? row('Size', fmt.int(S[best]) + ' sq ft') + row('Per sq ft', '$' + Math.round(P[best] / S[best])) : ''}`, x(T[best]), y(P[best]));
    });
    cv.addEventListener('pointerleave', () => t.hide());
  });
  // the range control: the last y years (from a January), or every year on file (0)
  return { range(y) { t0 = y ? Math.max(tFirst, new Date(new Date(t1).getFullYear() - y + 1, 0, 1).getTime()) : tFirst; y0 = new Date(t0).getFullYear(); redraw(); } };
}

// ---------------------------------------------------------------- 3. the competition today
export function competitionChart(box, comps, band, projected) {
  const t = tip(box);
  responsive(box, (W) => {
    box.querySelector('svg')?.remove();
    const H = W < 560 ? 280 : 320, m = { l: 48, r: 24, t: 28, b: 40 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': `${comps.length} homes for sale in the price band, by list price and days on market` });
    box.prepend(svg);
    const pmin = Math.min(band.lo, ...comps.map((c) => Math.min(c.price, c.original || c.price))) * 0.97;
    const pmax = Math.max(band.hi, ...comps.map((c) => Math.max(c.price, c.original || c.price))) * 1.02;
    const dmax = Math.max(60, ...comps.map((c) => c.dom || 0)) * 1.08;
    const x = lin(pmin, pmax, m.l, W - m.r), y = lin(0, dmax, H - m.b, m.t);
    const ax = el('g', { class: 'axis' }, svg), grid = el('g', { class: 'grid' }, svg);
    const ys = niceStep(dmax, 4);
    for (let v = 0; v <= dmax; v += ys) {
      el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid);
      el('text', { x: m.l - 10, y: y(v) + 4, 'text-anchor': 'end' }, ax).textContent = v;
    }
    el('text', { x: m.l - 10, y: m.t - 12, 'text-anchor': 'start' }, ax).textContent = 'Days on market';
    const xs = niceStep(pmax - pmin, W < 560 ? 3 : 6);
    for (let v = Math.ceil(pmin / xs) * xs; v <= pmax; v += xs) {
      el('line', { x1: x(v), x2: x(v), y1: H - m.b, y2: H - m.b + 5, class: 'base' }, ax);
      el('text', { x: x(v), y: H - m.b + 20, 'text-anchor': 'middle' }, ax).textContent = fmt.short(v);
    }
    el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'base' }, ax);
    // story: the projected price
    el('line', { x1: x(projected), x2: x(projected), y1: m.t, y2: H - m.b, stroke: css('--gold'), 'stroke-width': 1 }, svg);
    el('text', { x: x(projected) + (x(projected) > W - 150 ? -8 : 8), y: m.t + 4, class: 'story', 'text-anchor': x(projected) > W - 150 ? 'end' : 'start' }, svg).textContent = 'Your price ' + fmt.short(projected);
    for (const c of comps) {
      const cx = x(c.price), cy = y(c.dom || 0);
      if (c.cut && c.original) {
        el('line', { x1: x(c.original), x2: cx, y1: cy, y2: cy, stroke: css('--slate-solid'), 'stroke-width': 1 }, svg);
        el('circle', { cx: x(c.original), cy, r: 4, fill: 'none', stroke: css('--slate-solid'), 'stroke-width': 1.2 }, svg);
      }
      const d = el('circle', { cx, cy, r: 5.5, fill: css('--cobalt'), stroke: css('--bg'), 'stroke-width': 2 }, svg);
      const hit = el('circle', { cx, cy, r: 12, fill: 'transparent', tabindex: 0 }, svg);
      const show = () => { d.setAttribute('r', 7); t.show(`<b>${fmt.money(c.price)}</b>${c.cut ? row('First asked', fmt.money(c.original)) + row('Cut', fmt.pct(c.price / c.original - 1)) : ''}${row('On market', (c.dom ?? '—') + ' days')}${c.sqft ? row('Size', fmt.int(c.sqft) + ' sq ft') : ''}${c.beds ? row('Bedrooms', c.beds) : ''}`, cx, cy); };
      hit.addEventListener('pointerenter', show); hit.addEventListener('focus', show);
      hit.addEventListener('pointerleave', () => { d.setAttribute('r', 5.5); t.hide(); });
      hit.addEventListener('blur', () => { d.setAttribute('r', 5.5); t.hide(); });
    }
  });
}

// ---------------------------------------------------------------- 4. launch: saves by day against every tracked launch
export function launchChart(box, launch, opts = {}) {
  const typical = opts.typical || 'Typical launch';
  const t = tip(box);
  const mine = launch.mine.map(([d, v, s]) => ({ d, v, s })).filter((p) => p.s != null);
  const byDay = new Map();
  for (const [d, s] of launch.field) (byDay.get(d) || byDay.set(d, []).get(d)).push(s);
  const days = [...byDay.keys()].sort((a, b) => a - b);
  // the band and the typical line need a crowd: a day with fewer than ten launches (the newest days) is dots only
  const stats = days.map((d) => { const a = byDay.get(d).sort((p, q) => p - q); return { d, q1: quantile(a, 0.25), med: quantile(a, 0.5), q3: quantile(a, 0.75), n: a.length, all: a }; }).filter((p) => p.n >= 10);
  const dmax = Math.max(14, ...days, ...mine.map((p) => p.d));
  const smax = Math.max(10, quantile([...launch.field.map((f) => f[1])].sort((a, b) => a - b), 0.98) || 0, ...mine.map((p) => p.s)) * 1.1;
  responsive(box, (W) => {
    box.querySelector('svg')?.remove();
    const H = W < 560 ? 260 : 320, m = { l: 44, r: W < 560 ? 18 : 110, t: 24, b: 36 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': opts.aria || 'Zillow saves by day on market, this listing against every tracked launch' });
    box.prepend(svg);
    const x = lin(0, dmax, m.l, W - m.r), y = lin(0, smax, H - m.b, m.t);
    const ax = el('g', { class: 'axis' }, svg), grid = el('g', { class: 'grid' }, svg);
    const ys = niceStep(smax, 4);
    for (let v = 0; v <= smax; v += ys) {
      el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid);
      el('text', { x: m.l - 10, y: y(v) + 4, 'text-anchor': 'end' }, ax).textContent = v;
    }
    for (let d = 0; d <= dmax; d += 7) el('text', { x: x(d), y: H - m.b + 20, 'text-anchor': 'middle' }, ax).textContent = d === 0 ? 'Day 0' : d;
    el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'base' }, ax);
    // every launch, every day: faint context dots
    const g = el('g', { opacity: 0.5 }, svg);
    for (const [d, s] of launch.field) if (s <= smax) el('circle', { cx: x(d) + ((s * 7919) % 7 - 3) * 0.6, cy: y(s), r: 1.8, fill: css('--dot-ctx'), opacity: 0.45 }, g);
    // middle half of launches and their median
    if (stats.length > 1) {
      const top = stats.map((p, i) => (i ? 'L' : 'M') + x(p.d) + ' ' + y(p.q3)).join('');
      const bot = stats.slice().reverse().map((p) => 'L' + x(p.d) + ' ' + y(p.q1)).join('');
      el('path', { d: top + bot + 'Z', fill: css('--cobalt-faint') }, svg);
      el('path', { d: stats.map((p, i) => (i ? 'L' : 'M') + x(p.d) + ' ' + y(p.med)).join(''), fill: 'none', stroke: css('--slate-solid'), 'stroke-width': 1.5, 'stroke-dasharray': '4 4' }, svg);
      const l = stats[stats.length - 1];
      if (W >= 560) el('text', { x: x(l.d) + 8, y: y(l.med) + 4, class: 'lbl' }, svg).textContent = typical;
    }
    if (mine.length) {
      el('path', { d: mine.map((p, i) => (i ? 'L' : 'M') + x(p.d) + ' ' + y(p.s)).join(''), fill: 'none', stroke: css('--cobalt'), 'stroke-width': 2 }, svg);
      for (const p of mine) el('circle', { cx: x(p.d), cy: y(p.s), r: 3, fill: css('--cobalt') }, svg);
      const l = mine[mine.length - 1];
      el('circle', { cx: x(l.d), cy: y(l.s), r: 9, fill: css('--gold'), opacity: 0.22 }, svg);
      el('circle', { cx: x(l.d), cy: y(l.s), r: 4.5, fill: css('--gold') }, svg);
      if (W >= 560) el('text', { x: x(l.d) + 12, y: y(l.s) - 8, class: 'story' }, svg).textContent = 'Your home';
    }
    const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
    hit.addEventListener('pointermove', (ev) => {
      const r = svg.getBoundingClientRect(), dd = Math.round(x.inv(ev.clientX - r.left));
      const me = mine.reduce((b, p) => (!b || Math.abs(p.d - dd) < Math.abs(b.d - dd) ? p : b), null);
      const st = stats.reduce((b, p) => (!b || Math.abs(p.d - dd) < Math.abs(b.d - dd) ? p : b), null);
      const day = me ? me.d : st?.d;
      const s = stats.find((p) => p.d === day);
      const pctile = me && s ? Math.round(100 * s.all.filter((v) => v < me.s).length / s.all.length) : null;
      t.show(`<b>Day ${day}</b>${me ? row('Your saves', fmt.int(me.s)) + row('Your views', fmt.int(me.v)) : ''}${s ? row('Typical saves', fmt.int(s.med)) + row('Launches that day', fmt.int(s.n)) : ''}${pctile != null ? row('Ahead of', pctile + '%') : ''}`, x(day), me ? y(me.s) : y(s?.med || 0));
    });
    hit.addEventListener('pointerleave', () => t.hide());
  });
  return { mine, stats };
}

// ---------------------------------------------------------------- showings: day by time of day
// One column per day since the listing went live, the time of day down the side, one dot per appointment: filled
// once shown, a ring while booked, an ivory halo when the buyer's agent sent feedback. Weekends are shaded; a gold
// rule marks today. shows: [{at: 'YYYY-MM-DD HH:MM' Central, status: 'shown'|'booked'}]; fbAt: the slots with feedback.
export function showingsChart(box, since, shows, today, fbAt = []) {
  const t = tip(box);
  const DAYMS = 864e5;
  const day = (k) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
  const d0 = day(since), dT = day(today);
  const last = shows.reduce((m, s) => Math.max(m, day(s.at)), dT);
  const n = Math.max(21, Math.round((last - d0) / DAYMS) + 2);
  const fb = new Set(fbAt), fbDay = new Set(fbAt.map((a) => a.slice(0, 10)));
  const mins = (a) => { const [H, M] = a.slice(11, 16).split(':').map(Number); return Math.max(480, Math.min(1200, H * 60 + M)); };
  const hm = (a) => { const [H, M] = a.slice(11, 16).split(':').map(Number); return `${((H + 11) % 12) + 1}:${String(M).padStart(2, '0')} ${H < 12 ? 'AM' : 'PM'}`; };
  const label = (ms, o) => new Date(ms).toLocaleDateString('en-US', { timeZone: 'UTC', ...o });
  responsive(box, (W) => {
    box.querySelector('svg')?.remove();
    const narrow = W < 560;
    const H = narrow ? 240 : 300, m = { l: narrow ? 40 : 56, r: narrow ? 10 : 24, t: 30, b: 30 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': 'Showings by day and time of day since the listing went live' });
    box.prepend(svg);
    const cw = (W - m.l - m.r) / n;
    const xd = (ms) => m.l + (Math.round((ms - d0) / DAYMS) + 0.5) * cw;
    const y = lin(480, 1200, m.t, H - m.b);
    const ax = el('g', { class: 'axis' }, svg), grid = el('g', { class: 'grid' }, svg);
    // weekends, then the hours
    for (let i = 0; i < n; i++) {
      const wd = new Date(d0 + i * DAYMS).getUTCDay();
      if (wd === 0 || wd === 6) el('rect', { x: m.l + i * cw, y: m.t, width: cw, height: H - m.t - m.b, fill: css('--ink'), opacity: 0.035 }, svg);
    }
    for (const [v, txt] of [[540, '9 AM'], [720, 'Noon'], [900, '3 PM'], [1080, '6 PM']]) {
      el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid);
      el('text', { x: m.l - 10, y: y(v) + 4, 'text-anchor': 'end' }, ax).textContent = txt;
    }
    el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, class: 'base' }, ax);
    // dates: the first day, then each Monday (every other one when the columns are narrow)
    let mondays = 0;
    for (let i = 0; i < n; i++) {
      const ms = d0 + i * DAYMS, wd = new Date(ms).getUTCDay();
      if (i === 0 || (wd === 1 && i > 2 && (cw * 7 > 64 || mondays++ % 2 === 0))) {
        el('line', { x1: xd(ms), x2: xd(ms), y1: H - m.b, y2: H - m.b + 5, class: 'base' }, ax);
        el('text', { x: xd(ms), y: H - m.b + 19, 'text-anchor': i === 0 ? 'start' : 'middle', dx: i === 0 ? -cw / 2 : 0 }, ax).textContent = label(ms, { month: 'short', day: 'numeric' });
      }
    }
    el('text', { x: m.l, y: m.t - 12, class: 'lbl' }, svg).textContent = 'Went live';
    // today
    if (dT >= d0) {
      el('line', { x1: xd(dT), x2: xd(dT), y1: m.t - 6, y2: H - m.b, stroke: css('--gold'), 'stroke-width': 1, 'stroke-dasharray': '3 3' }, svg);
      el('text', { x: xd(dT), y: m.t - 12, 'text-anchor': 'middle', class: 'story' }, svg).textContent = 'Today';
    }
    // appointments: two at the same minute sit side by side
    const r = Math.max(3, Math.min(7, cw * 0.3));
    const seen = new Map();
    for (const s of shows) {
      const k = s.at.slice(0, 16), nth = seen.get(k) || 0; seen.set(k, nth + 1);
      const cx = xd(day(s.at)) + nth * r * 1.2, cy = y(mins(s.at));
      if (fb.has(k)) el('circle', { cx, cy, r: r + 3.5, fill: 'none', stroke: css('--ink'), 'stroke-width': 1, opacity: 0.75 }, svg);
      if (s.status === 'booked') el('circle', { cx, cy, r: r - 0.75, fill: 'none', stroke: css('--cobalt'), 'stroke-width': 1.5 }, svg);
      else el('circle', { cx, cy, r, fill: css('--cobalt') }, svg);
      const hit = el('circle', { cx, cy, r: Math.max(r + 5, 10), fill: 'transparent' }, svg);
      const same = shows.filter((x) => x.at.slice(0, 10) === s.at.slice(0, 10));
      hit.addEventListener('pointerenter', () => t.show(`<b>${label(day(s.at), { weekday: 'short', month: 'short', day: 'numeric' })}, ${hm(s.at)}</b>${row('Status', s.status === 'booked' ? 'Booked' : 'Shown')}${fb.has(k) ? row('Feedback', 'received') : fbDay.has(s.at.slice(0, 10)) && same.length > 1 ? row('Feedback', 'for one showing this day') : ''}${same.length > 1 ? row('That day', same.length + ' showings') : ''}`, cx, cy));
      hit.addEventListener('pointerleave', () => t.hide());
    }
  });
}

// ---------------------------------------------------------------- 5. Zestimate change since each month-end
// Zillow gives a Zestimate's history only as the percentage change from each past month-end to today, never the past
// values, and its rules allow nothing else: each stem is one of those percentages exactly as returned (in percent,
// 14.8 = today's Zestimate is 14.8% above that month-end's). No dollar figure is ever derived from them.
export function zillowChanges(changes) {
  return (Array.isArray(changes) ? changes : [])
    .filter((c) => Array.isArray(c) && /^\d{4}-\d{2}-\d{2}$/.test(c[0]) && typeof c[1] === 'number' && Number.isFinite(c[1]))
    .map(([d, v]) => ({ t: ms(d), d, v })).sort((a, b) => a.t - b.t);
}
// the month-end nearest a year before the Zestimate's date, within three weeks of it; null when there is none
export function zillowYear(pts, asOf) {
  if (!pts.length || !asOf) return null;
  const want = ms(asOf) - 365 * DAY;
  const b = pts.reduce((q, p) => (Math.abs(p.t - want) < Math.abs(q.t - want) ? p : q), pts[0]);
  return Math.abs(b.t - want) <= 21 * DAY ? b : null;
}
const signed = (v) => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%';
export function zillowChart(box, changes, asOf) {
  const t = tip(box);
  const pts = zillowChanges(changes);
  const story = zillowYear(pts, asOf);
  responsive(box, (W) => {
    box.querySelector('svg')?.remove();
    const H = 240, m = { l: 52, r: 24, t: 34, b: 32 };
    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': 'Change in Zillow\u2019s estimate from each month-end to today, as Zillow reports it' });
    box.prepend(svg);
    const vs = pts.map((p) => p.v), lo = Math.min(0, ...vs), hi = Math.max(0, ...vs), pad = (hi - lo) * 0.1 || 1;
    const half = Math.min(6, (W - m.l - m.r) / pts.length / 2);
    const x = lin(pts[0].t, pts[pts.length - 1].t, m.l + half, W - m.r - half), y = lin(lo - (lo < 0 ? pad : 0), hi + pad, H - m.b, m.t);
    const ax = el('g', { class: 'axis' }, svg), grid = el('g', { class: 'grid' }, svg);
    const step = niceStep(hi - lo || 1, 4);
    for (let v = Math.ceil(lo / step) * step; v <= hi + pad / 2; v += step) {
      if (Math.abs(v) < step / 1e6) continue;
      el('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid);
      el('text', { x: m.l - 10, y: y(v) + 4, 'text-anchor': 'end' }, ax).textContent = signed(v);
    }
    el('line', { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), class: 'base' }, ax);
    el('text', { x: m.l - 10, y: y(0) + 4, 'text-anchor': 'end' }, ax).textContent = '0%';
    yearTicks(ax, x, pts[0].t, pts[pts.length - 1].t, m.t, H - m.b, pts.length > 48 && W < 560 ? 2 : 1);
    const sw = Math.max(1, Math.min(2.5, (W - m.l - m.r) / pts.length / 3));
    for (const p of pts) {
      el('line', { x1: x(p.t), x2: x(p.t), y1: y(0), y2: y(p.v), stroke: css(p === story ? '--gold' : '--cobalt-soft'), 'stroke-width': sw }, svg);
      if (p !== story) el('circle', { cx: x(p.t), cy: y(p.v), r: Math.max(1.75, sw), fill: css('--cobalt') }, svg);
    }
    // story: the change over the last year, the one gilt mark
    if (story) {
      el('circle', { cx: x(story.t), cy: y(story.v), r: 9, fill: css('--gold'), opacity: 0.22 }, svg);
      el('circle', { cx: x(story.t), cy: y(story.v), r: 4.5, fill: css('--gold') }, svg);
      if (W >= 420) {
        // the label starts at the mark and runs right (left when it would leave the chart), lifted clear of every stem under it
        const lbl = el('text', { class: 'story' }, svg);
        lbl.textContent = `${signed(story.v)} over the year`;
        const w = lbl.getComputedTextLength(), x0 = Math.max(m.l, Math.min(x(story.t) - 6, W - m.r - w));
        const top = Math.max(0, story.v, ...pts.filter((p) => x(p.t) >= x0 - 4 && x(p.t) <= x0 + w + 4).map((p) => p.v));
        lbl.setAttribute('x', x0);
        lbl.setAttribute('y', y(top) - 14);
      }
    }
    const hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
    hit.addEventListener('pointermove', (ev) => {
      const r = svg.getBoundingClientRect(), tt = x.inv(ev.clientX - r.left);
      const b = pts.reduce((q, p) => (Math.abs(p.t - tt) < Math.abs(q.t - tt) ? p : q), pts[0]);
      t.show(`<b>${signed(b.v)}</b>${row('Since', fmt.date(b.d))}${row('To', 'today\u2019s Zestimate')}`, x(b.t), y(b.v));
    });
    hit.addEventListener('pointerleave', () => t.hide());
  });
}

// ---------------------------------------------------------------- tables (the Table side of each toggle)
export function table(cols, rows) {
  const th = cols.map((c) => `<th${c.r ? ' class="r"' : ''}>${esc(c.h)}</th>`).join('');
  const tr = rows.map((r) => '<tr>' + cols.map((c) => `<td${c.r ? ' class="r"' : ''}>${esc(c.f ? c.f(r) : r[c.k])}</td>`).join('') + '</tr>').join('');
  return `<div class="tablewrap"><table class="data"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table></div>`;
}
export { esc, quantile };

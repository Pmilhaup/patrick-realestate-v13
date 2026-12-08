// Dense, sale-level-looking figures drawn from aggregates: thousands of marks on Canvas, no chart engine.
//   field     every single-family sale since 2008 as one dot, placed by quarter and price band (field.json)
//   calendar  every day since 2008 as one dot, sized by that day's closings (calendar.json), or with metric="contracts"
//             by the homes that went under contract that day and later closed (contracts.json)
//   schools   median price by elementary-school area and year, as a ranked heat strip (schools.json)
// The files are counts and medians baked by tools/build_atlas_data.py from Supabase (tools/sql/atlas_*.sql).
// A dot in the field is placed inside its quarter-and-band cell by a low-discrepancy sequence: it stands for a
// real sale, but its exact position inside the cell carries no information. No address or date of a sale is used.

const C = { navy0: '#0B1626', navy1: '#13273F', navy2: '#1A3150', gold: '#C2A265', pale: '#E3CF9F', ink: '#F3EDE2', ivory: '#F7F3EA', slate: '#C5CEDC', mute: '#97A3B8', hair: 'rgba(243,237,226,.16)', grid: 'rgba(243,237,226,.07)' };
// Brand chart tokens, night values (BRAND.md v2.1). Magnitude as depths of the one cobalt hue: cobalt-faint #0047AB
// (fills only), cobalt-soft #246EE2, cobalt #6499E8, two lighter tints at the same hue (OKLCH h 258), ivory at the top.
const RAMP = ['#0047AB', '#246EE2', '#6499E8', '#9CC0F5', '#D1E3FD', '#F7F3EA'];
const VILLAGES = ['Lake Bluff', 'Lake Forest', 'Highland Park', 'Glencoe', 'Winnetka', 'Kenilworth', 'Wilmette'];
const A62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SERIF = "'Cormorant Garamond', Georgia, serif", SANS = 'Jost, system-ui, sans-serif';
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const money = (v) => (v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : '$' + Math.round(v / 1e3) + 'K');
const moneyK = (k) => (k == null ? '–' : money(k * 1000));
const pct = (v) => Math.round(v * 100) + '%';
const files = {};
const get = (n) => (files[n] = files[n] || fetch(`/data/atlas/${n}.json`).then((r) => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); }));

// ── shared pieces ───────────────────────────────────────────────────────
function canvasIn(el) {
  const plot = el.querySelector('.viz-plot');
  plot.querySelector('.viz-wait')?.remove();
  const cv = document.createElement('canvas'); cv.style.cssText = 'display:block;width:100%;height:100%';
  plot.appendChild(cv);
  const tip = document.createElement('div'); tip.className = 'dense-tip'; tip.hidden = true; plot.appendChild(tip);
  const ctx = cv.getContext('2d');
  const size = () => { const r = plot.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d); ctx.setTransform(d, 0, 0, d, 0, 0); return { w: r.width, h: r.height }; };
  el.classList.add('is-ready');
  return { plot, cv, ctx, tip, size };
}
function picks(host, label, options, current, onPick) {
  const wrap = document.createElement('div'); wrap.className = 'viz-group';
  wrap.innerHTML = `<span class="label label--quiet">${label}</span>`;
  const g = document.createElement('div'); g.className = 'picks'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
  options.forEach(([value, text]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pick'; b.textContent = text; b.dataset.value = value;
    b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => { g.querySelectorAll('.pick').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); onPick(value); });
    g.appendChild(b);
  });
  wrap.appendChild(g); host.appendChild(wrap);
}
function showTip(tip, plot, x, y, html) {
  tip.innerHTML = html; tip.hidden = false;
  const w = plot.clientWidth, tw = tip.offsetWidth || 220, th = tip.offsetHeight || 60;
  tip.style.left = (x + 16 + tw > w ? x - tw - 16 : x + 16) + 'px';
  tip.style.top = Math.max(6, Math.min(plot.clientHeight - th - 6, y - th / 2)) + 'px';
}
function table(el, head, rows, summary) {
  let t = el.querySelector('.viz-table-wrap');
  if (!t) { t = document.createElement('details'); t.className = 'viz-table-wrap'; el.appendChild(t); }
  t.innerHTML = `<summary class="label label--quiet">${summary}</summary><table class="viz-table"><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>` +
    rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${c}</td>` : `<th scope="row">${c}</th>`)).join('')}</tr>`).join('') + '</tbody></table>';
}

// ── 1. The field: every sale since 2008 ─────────────────────────────────
async function field(el) {
  const F = await get('field');
  const bar = el.querySelector('.viz-bar'), cap = el.querySelector('.viz-cap');
  const Q = F.quarters, NB = F.band.count, Z = F.band.zero, PER = F.band.per_octave, base = F.band.base;
  const bandLo = (b) => base * Math.pow(2, (b - Z) / PER);
  // counts[v][q][b]
  const counts = F.order.map((v) => F.d[v].split('|').map((s) => { const a = new Uint16Array(NB); for (let i = 0; i < s.length; i++) a[i] = A62.indexOf(s[i]); return a; }));
  const locked = el.hasAttribute('data-lock-village');
  const st = { v: F.order.includes(el.dataset.village) ? el.dataset.village : 'all' };
  if (!locked) picks(bar, 'Village', [['all', 'All seven'], ...F.order.map((v) => [v, v])], st.v, (v) => { st.v = v; draw(); story(); });
  // Vertical range: the bands that hold 99.9% of sales.
  const tot = new Float64Array(NB); counts.forEach((vq) => vq.forEach((a) => a.forEach((n, b) => (tot[b] += n))));
  let acc = 0, b0 = 0; const all = tot.reduce((s, n) => s + n, 0);
  for (let b = 0; b < NB; b++) { acc += tot[b]; if (acc > all * 0.0005) { b0 = b; break; } }
  let b1 = NB - 1; while (b1 > 0 && !tot[b1]) b1--;
  b0 = Math.max(0, b0); b1 = Math.min(NB, b1 + 1);
  const { plot, ctx, tip, size } = canvasIn(el);
  let L, dots = null, grow = reduce ? 1 : 0;
  const scope = () => (st.v === 'all' ? counts : [counts[F.order.indexOf(st.v)]]);

  function layout() {
    const { w, h } = size();
    const m = { l: w < 600 ? 46 : 62, r: 14, t: 18, b: 30 };
    const pw = w - m.l - m.r, ph = h - m.t - m.b;
    L = { w, h, m, pw, ph, cw: pw / Q, bh: ph / (b1 - b0),
      x: (q) => m.l + q * (pw / Q), y: (b) => m.t + ph - (b - b0) * (ph / (b1 - b0)) };
    // One dot per sale: placed in its cell by the R2 sequence, seeded per cell so cells do not repeat a pattern.
    const n = counts.reduce((s, vq) => s + vq.reduce((t, a) => t + a.reduce((u, k) => u + k, 0), 0), 0);
    const xs = new Float32Array(n), ys = new Float32Array(n), vi = new Uint8Array(n), hi = new Uint8Array(n);
    let k = 0, maxCell = 0;
    counts.forEach((vq, v) => vq.forEach((a, q) => a.forEach((c, b) => {
      if (b < b0 || b >= b1) return;
      for (let i = 0; i < c; i++) {
        const s = (q * 41 + b) * 0.6180339887 + v * 0.31;
        xs[k] = L.x(q) + L.cw * (0.08 + 0.84 * ((s + (i + 1) * 0.7548776662) % 1));
        ys[k] = L.y(b) - L.bh * (0.06 + 0.88 * ((s * 1.3 + (i + 1) * 0.5698402910) % 1));
        vi[k] = v; hi[k] = b >= Z ? 1 : 0; k++;
      }
    })));
    for (let q = 0; q < Q; q++) for (let b = b0; b < b1; b++) { let c = 0; counts.forEach((vq) => (c += vq[q][b])); maxCell = Math.max(maxCell, c); }
    L.r = Math.max(0.7, Math.min(1.7, Math.sqrt((L.cw * L.bh) / Math.max(1, maxCell)) * 0.46));
    dots = { xs, ys, vi, hi, n: k };
  }

  function draw() {
    const { w, h, m, pw, ph } = L;
    ctx.clearRect(0, 0, w, h);
    // Grid: years and price octaves.
    ctx.font = `400 ${w < 600 ? 12 : 13.5}px ${SERIF}`; ctx.textBaseline = 'middle';
    for (let b = Math.ceil(b0 / PER) * PER; b <= b1; b += PER) {
      const y = L.y(b); ctx.strokeStyle = b === Z ? 'rgba(0,0,0,0)' : C.grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(m.l, y + 0.5); ctx.lineTo(m.l + pw, y + 0.5); ctx.stroke();
      ctx.fillStyle = C.mute; ctx.textAlign = 'right'; ctx.fillText(money(bandLo(b)), m.l - 8, y);
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (let yr = 2008; yr <= 2026; yr++) {
      const x = L.x((yr - 2008) * 4); ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(x + 0.5, m.t); ctx.lineTo(x + 0.5, m.t + ph); ctx.stroke();
      if (w >= 700 || yr % 2 === 0) { ctx.fillStyle = C.mute; ctx.fillText(String(yr), x + L.cw * 2, m.t + ph + 9); }
    }
    // Dots: other villages recede to faint context; in the chosen scope, sales under $1M are context grey and
    // sales of $1M and over are cobalt, the side the story is about.
    const sel = st.v === 'all' ? -1 : F.order.indexOf(st.v), r = L.r, lim = Math.round(dots.n * grow);
    const pass = (test, color) => { ctx.fillStyle = color; ctx.beginPath(); for (let i = 0; i < lim; i++) { if (!test(i)) continue; ctx.moveTo(dots.xs[i] + r, dots.ys[i]); ctx.arc(dots.xs[i], dots.ys[i], r, 0, 6.2832); } ctx.fill(); };
    if (sel >= 0) pass((i) => dots.vi[i] !== sel, 'rgba(151,163,184,0.13)');
    pass((i) => (sel < 0 || dots.vi[i] === sel) && !dots.hi[i], 'rgba(151,163,184,0.55)');
    pass((i) => (sel < 0 || dots.vi[i] === sel) && dots.hi[i], 'rgba(100,153,232,0.95)');
    // The gilt line: one million dollars, the boundary the story is about.
    const y = L.y(Z);
    ctx.save(); ctx.shadowColor = 'rgba(194,162,101,.7)'; ctx.shadowBlur = 8; ctx.strokeStyle = C.gold; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(m.l, y); ctx.lineTo(m.l + pw, y); ctx.stroke(); ctx.restore();
    ctx.fillStyle = C.pale; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.font = `500 ${w < 600 ? 12 : 14}px ${SERIF}`; ctx.fillText('$1M', m.l - 8, y);
  }

  function shares() {
    const S = scope(), yr = (a, b) => { let n = 0, hi = 0; S.forEach((vq) => { for (let q = (a - 2008) * 4; q < Math.min(Q, (b - 2007) * 4); q++) vq[q].forEach((c, bb) => { n += c; if (bb >= Z) hi += c; }); }); return { n, hi, s: n ? hi / n : 0 }; };
    return yr;
  }
  function story() {
    const yr = shares(), early = yr(2008, 2011), late = yr(2024, 2026), whole = yr(2008, 2026);
    const where = st.v === 'all' ? 'the seven villages' : st.v;
    cap.innerHTML = `Each dot is one single-family sale: <b>${whole.n.toLocaleString('en-US')}</b> in ${where} since January 2008, set by quarter and by price; cobalt dots sold for $1 million or more, above the gilt line. ` +
      `From 2008 to 2011, <b>${pct(early.s)}</b> sold at that level; since 2024, <b>${pct(late.s)}</b>. ` +
      `Prices are in quarter-octave bands, so a dot's place inside its band is not its exact price. Data as of <b>${day(F.asof)}</b> · Source: MLS.`;
    const rows = []; for (let y = 2008; y <= 2026; y++) { const r = yr(y, y); rows.push([y === 2026 ? '2026 to date' : String(y), r.n.toLocaleString('en-US'), r.hi.toLocaleString('en-US'), pct(r.s)]); }
    table(el, ['Year', 'Sales', '$1M and over', 'Share'], rows, `Table: sales by year, ${where}`);
  }
  plot.addEventListener('mousemove', (e) => {
    const r = plot.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const q = Math.floor((x - L.m.l) / L.cw), b = Math.floor(b0 + (L.m.t + L.ph - y) / L.bh);
    if (q < 0 || q >= Q || b < b0 || b >= b1) { tip.hidden = true; return; }
    let n = 0; const per = []; scope().forEach((vq, i) => { const c = vq[q][b]; n += c; if (c && st.v === 'all') per.push([F.order[i], c]); });
    const yr = 2008 + Math.floor(q / 4), qq = (q % 4) + 1;
    showTip(tip, plot, x, y, `<div class="t">Q${qq} ${yr}</div><div class="r"><span>${money(bandLo(b))} to ${money(bandLo(b + 1))}</span><b>${n} sale${n === 1 ? '' : 's'}</b></div>` +
      per.sort((a, c) => c[1] - a[1]).slice(0, 4).map(([v, c]) => `<div class="r s"><span>${v}</span><b>${c}</b></div>`).join(''));
  });
  plot.addEventListener('mouseleave', () => (tip.hidden = true));
  layout(); draw(); story();
  new ResizeObserver(() => { layout(); draw(); }).observe(plot);
  if (!reduce) {
    const io = new IntersectionObserver((es) => { if (!es.some((x) => x.isIntersecting)) return; io.disconnect(); const t0 = performance.now();
      const step = (t) => { grow = Math.min(1, (t - t0) / 1400); draw(); if (grow < 1) requestAnimationFrame(step); }; requestAnimationFrame(step); }, { threshold: 0.3 });
    io.observe(plot);
  }
}

// ── 2. The calendar: every day since 2008 ───────────────────────────────
// metric="contracts" draws the same homes on the day they went under contract (contracts.json) instead of the day they
// closed. Contracts from the last 90 days before the data date are mostly still closing: they are drawn pale and left
// out of the story figures.
async function calendar(el) {
  const byContract = el.dataset.metric === 'contracts';
  const K = await get(byContract ? 'contracts' : 'calendar');
  const noun = byContract ? 'contracts' : 'closings', Noun = byContract ? 'Contracts' : 'Closings';
  const cap = el.querySelector('.viz-cap');
  const years = K.d.map((s) => Array.from(s, (c) => A62.indexOf(c)));
  const leap = (y) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  // Day of year to a calendar date. Columns follow the month-day, so 29 February has its own column every year.
  const dateOf = (y, d) => { const t = new Date(Date.UTC(y, 0, d)); return t.toISOString().slice(0, 10); };
  const col = (y, d) => { const t = new Date(Date.UTC(y, 0, d)), m = t.getUTCMonth(), dd = t.getUTCDate(); return new Date(Date.UTC(2024, m, dd)).getTime() / 864e5 - new Date(Date.UTC(2024, 0, 1)).getTime() / 864e5; };
  const doyOf = (iso) => (Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) - Date.UTC(+iso.slice(0, 4), 0, 1)) / 864e5 + 1;
  const open = K.still_closing_from || null, oy = open ? +open.slice(0, 4) : 0, od = open ? doyOf(open) : 0;
  const isOpen = (y, d) => !!open && (y > oy || (y === oy && d >= od));
  let max = 0, best = [], tot = 0, wkd = 0; const md = new Float64Array(366), mdn = new Float64Array(366);
  years.forEach((a, yi) => a.forEach((c, i) => {
    const y = K.from + yi; tot += c;
    const dow = new Date(Date.UTC(y, 0, i + 1)).getUTCDay(); if (dow === 0 || dow === 6) wkd += c;
    if (isOpen(y, i + 1)) return;
    if (c > max) { max = c; best = [[y, i + 1]]; } else if (c === max && c) best.push([y, i + 1]);
    const k = col(y, i + 1); md[k] += c; mdn[k]++;
  }));
  years.forEach((a) => a.forEach((c) => { if (c > max) max = c; }));   // dot scale covers the pale days too
  // The story column: the month-day with the most on average (ties are named in the caption).
  const avg = (k) => (mdn[k] ? md[k] / mdn[k] : 0);
  let top = 0; for (let k = 0; k < 366; k++) if (avg(k) > avg(top)) top = k;
  const mdName = (k) => { const t = new Date(Date.UTC(2024, 0, 1 + k)); return MON[t.getUTCMonth()] + ' ' + t.getUTCDate(); };
  const topName = mdName(top);
  const topTies = []; for (let k = 0; k < 366; k++) if (k !== top && Math.abs(avg(k) - avg(top)) < 1e-9) topTies.push(mdName(k));
  const { plot, ctx, tip, size } = canvasIn(el);
  let L;
  function draw() {
    const { w, h } = size();
    const m = { l: w < 600 ? 40 : 52, r: 12, t: 28, b: 10 };
    const pw = w - m.l - m.r, ph = h - m.t - m.b, cw = pw / 366, rh = ph / years.length;
    L = { m, cw, rh, w, h };
    ctx.clearRect(0, 0, w, h);
    ctx.font = `400 ${w < 600 ? 11 : 13}px ${SERIF}`; ctx.textBaseline = 'middle'; ctx.textAlign = 'right';
    years.forEach((_, yi) => { if (w >= 600 || yi % 2 === 0) { ctx.fillStyle = C.mute; ctx.fillText(String(K.from + yi), m.l - 8, m.t + rh * (yi + 0.5)); } });
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.font = `400 10px ${SANS}`;
    for (let mo = 0; mo < 12; mo++) {
      const k = (Date.UTC(2024, mo, 1) - Date.UTC(2024, 0, 1)) / 864e5, x = m.l + k * cw;
      ctx.fillStyle = C.mute; ctx.fillText(MON[mo].toUpperCase(), x + 2, m.t - 10);
      ctx.strokeStyle = C.grid; ctx.beginPath(); ctx.moveTo(x + 0.5, m.t - 6); ctx.lineTo(x + 0.5, m.t + ph); ctx.stroke();
    }
    // Still closing: a quiet band from the cut-off to the data date, in the last year's row.
    if (open && oy === K.from + years.length - 1) {
      const x0 = m.l + col(oy, od) * cw, x1 = m.l + (col(oy, doyOf(K.asof)) + 1) * cw, y0 = m.t + rh * (oy - K.from);
      ctx.fillStyle = 'rgba(197,206,220,0.07)'; ctx.fillRect(x0, y0 + 1, x1 - x0, rh - 2);
    }
    const rmax = Math.min(cw * 0.95, rh * 0.46), cls = (c) => RAMP[Math.min(RAMP.length - 1, Math.floor(Math.sqrt(c / max) * RAMP.length))];
    // Days with none (weekends and holidays for closings) stay as faint points, so the week shows through as grain.
    ctx.fillStyle = 'rgba(151,163,184,0.16)'; ctx.beginPath();
    years.forEach((a, yi) => a.forEach((c, i) => { if (c) return; const x = m.l + (col(K.from + yi, i + 1) + 0.5) * cw, y = m.t + rh * (yi + 0.5); ctx.moveTo(x + 0.6, y); ctx.arc(x, y, 0.6, 0, 6.2832); }));
    ctx.fill();
    const byColor = {}, PALE = 'rgba(197,206,220,0.42)';
    years.forEach((a, yi) => a.forEach((c, i) => { if (!c) return; const k = isOpen(K.from + yi, i + 1) ? PALE : cls(c); (byColor[k] = byColor[k] || []).push([m.l + (col(K.from + yi, i + 1) + 0.5) * cw, m.t + rh * (yi + 0.5), Math.max(0.9, rmax * Math.sqrt(c / max))]); }));
    Object.entries(byColor).forEach(([color, pts]) => { ctx.fillStyle = color; ctx.beginPath(); pts.forEach(([x, y, r]) => { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, 6.2832); }); ctx.fill(); });
    // The gilt line: the busiest day of the year, on average.
    const x = m.l + (top + 0.5) * cw;
    ctx.save(); ctx.shadowColor = 'rgba(194,162,101,.7)'; ctx.shadowBlur = 8; ctx.strokeStyle = 'rgba(194,162,101,.85)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, m.t - 4); ctx.lineTo(x, m.t + ph); ctx.stroke(); ctx.restore();
  }
  const where = 'the seven villages';
  const yearTot = years.map((a) => a.reduce((s, c) => s + c, 0));
  const tied = (list) => (list.length ? ` (tied with ${list.join(' and ')})` : '');
  const record = `<b>${day(dateOf(best[0][0], best[0][1]))}</b>, ${max} ${noun}${tied(best.slice(1).map(([y, d]) => day(dateOf(y, d))))}`;
  cap.innerHTML = byContract
    ? `Each dot is one day since January 2008, sized and shaded by how many single-family homes in ${where} went under contract that day and later closed; faint points are days with none. ` +
      `${Math.round((wkd / tot) * 100)}% went under contract on a Saturday or Sunday, so the weekend grain of the closings all but disappears. ` +
      `The gilt line is <b>${topName}</b>${tied(topTies)}, the busiest date of the year on average (${avg(top).toFixed(1)} contracts). The busiest single day on record: ${record}. ` +
      `${tot.toLocaleString('en-US')} contracts in all; half closed within ${K.lag_median_days} days. ` +
      (open ? `Many contracts since <b>${day(open)}</b> have yet to close (${Math.round(K.close_within_90 * 10)} in 10 close within 90 days), so those days show pale and sit outside the averages; ` : '') +
      `deals that fell through are not in the record. Data as of <b>${day(K.asof)}</b> · Source: MLS.`
    : `Each dot is one day since January 2008, sized and shaded by how many single-family sales closed that day in ${where}; faint points are days with none, which is why every weekend shows. ` +
      `The gilt line is <b>${topName}</b>${tied(topTies)}, the busiest date of the year on average (${avg(top).toFixed(1)} closings). The busiest single day on record: ${record}. ` +
      `${tot.toLocaleString('en-US')} closings in all. Data as of <b>${day(K.asof)}</b> · Source: MLS.`;
  table(el, ['Year', Noun, 'Busiest day', 'On it'], years.map((a, yi) => { let bi = 0; a.forEach((c, i) => { if (c > a[bi]) bi = i; }); return [K.from + yi === 2026 ? '2026 to date' : String(K.from + yi), yearTot[yi].toLocaleString('en-US'), day(dateOf(K.from + yi, bi + 1)), a[bi]]; }), `Table: ${noun} by year`);
  plot.addEventListener('mousemove', (e) => {
    const r = plot.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const yi = Math.floor((y - L.m.t) / L.rh), k = Math.floor((x - L.m.l) / L.cw);
    if (yi < 0 || yi >= years.length || k < 0 || k >= 366) { tip.hidden = true; return; }
    const yr = K.from + yi, d0 = new Date(Date.UTC(2024, 0, 1 + k)), mo = d0.getUTCMonth(), dd = d0.getUTCDate();
    if (mo === 1 && dd === 29 && !leap(yr)) { tip.hidden = true; return; }
    const doy = (Date.UTC(yr, mo, dd) - Date.UTC(yr, 0, 1)) / 864e5;
    const iso = new Date(Date.UTC(yr, mo, dd)).toISOString().slice(0, 10);
    const pale = isOpen(yr, doy + 1);
    const c = years[yi][doy] ?? (pale && iso <= K.asof ? 0 : null); if (c == null) { tip.hidden = true; return; }
    showTip(tip, plot, x, y, `<div class="t">${new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div><div class="r"><span>${pale ? 'Closed so far' : Noun}</span><b>${c}</b></div>`);
  });
  plot.addEventListener('mouseleave', () => (tip.hidden = true));
  draw(); new ResizeObserver(draw).observe(plot);
}

// ── 3. School areas: the leaderboard heat strip ─────────────────────────
async function schools(el) {
  const S = await get('schools');
  const plot = el.querySelector('.viz-plot'), cap = el.querySelector('.viz-cap');
  plot.querySelector('.viz-wait')?.remove(); plot.classList.add('is-strip');
  const Y = S.areas[0].k.length, last = (a) => { for (let i = Y - 1; i >= 0; i--) if (a.k[i] != null) return a.k[i]; return null; };
  const i19 = 2019 - S.from;
  const areas = S.areas.map((a) => ({ ...a, now: last(a), ch: a.k[i19] && last(a) ? last(a) / a.k[i19] - 1 : null })).sort((a, b) => b.now - a.now);
  const vals = areas.flatMap((a) => a.k.filter((v) => v != null)).sort((a, b) => a - b);
  const brk = []; for (let i = 1; i < RAMP.length; i++) brk.push(vals[Math.floor((vals.length - 1) * (i / RAMP.length))]);
  const color = (v) => { let i = 0; while (i < brk.length && v >= brk[i]) i++; return RAMP[i]; };
  const riser = areas.reduce((a, b) => ((b.ch ?? -1) > (a.ch ?? -1) ? b : a));
  const yrs = Array.from({ length: Y }, (_, i) => S.from + i);
  const head = `<div class="hs-row hs-head"><span class="hs-name"></span><span class="hs-cells">${yrs.map((y) => `<span>${y % 2 === 0 || y === yrs[Y - 1] ? "'" + String(y).slice(2) : ''}</span>`).join('')}</span><span class="hs-now">Latest</span><span class="hs-ch">Since 2019</span></div>`;
  const rows = areas.map((a, ri) => `<div class="hs-row${a === riser ? ' is-story' : ''}" role="row"><span class="hs-name" role="rowheader"><b>${a.school}</b> ${a.village}</span>` +
    `<span class="hs-cells">${a.k.map((v, i) => `<i style="background:${v == null ? 'transparent' : color(v)}" data-r="${ri}" data-y="${i}"${v == null ? ' class="na"' : ''}></i>`).join('')}</span>` +
    `<span class="hs-now">${moneyK(a.now)}</span><span class="hs-ch">${a.ch == null ? '–' : (a.ch > 0 ? '+' : '') + Math.round(a.ch * 100) + '%'}</span></div>`).join('');
  const key = `<div class="hs-key"><span class="label label--quiet">Median sale price</span><span class="ramp">${RAMP.map((c) => `<i style="background:${c}"></i>`).join('')}</span><span class="ticks"><span>${moneyK(vals[0])}</span>${brk.map((b) => `<span>${moneyK(b)}</span>`).join('')}<span>${moneyK(vals[vals.length - 1])}</span></span></div>`;
  plot.innerHTML = `<div class="hs" role="table" aria-label="Median sale price by elementary-school area and year">${head}${rows}</div>${key}`;
  const tip = document.createElement('div'); tip.className = 'dense-tip'; tip.hidden = true; plot.appendChild(tip);
  plot.addEventListener('mousemove', (e) => {
    const t = e.target.closest('.hs-cells i'); if (!t) { tip.hidden = true; return; }
    const a = areas[+t.dataset.r], yi = +t.dataset.y, v = a.k[yi], r = plot.getBoundingClientRect();
    showTip(tip, plot, e.clientX - r.left, e.clientY - r.top, `<div class="t">${a.school} · ${a.village}</div><div class="r"><span>${S.from + yi === 2026 ? '2026 to date' : S.from + yi}</span><b>${v == null ? 'too few sales' : moneyK(v)}</b></div>`);
  });
  plot.addEventListener('mouseleave', () => (tip.hidden = true));
  el.classList.add('is-ready');
  cap.innerHTML = `Each row is an elementary-school attendance area with ${S.areas.reduce((m, a) => Math.min(m, a.n), Infinity)} or more single-family sales since 2008, ranked by its latest median. ` +
    `A cell is blank when fewer than ${S.min_sales_per_year} homes sold that year. The gilt rule marks the biggest rise since 2019: <b>${riser.school}</b> in ${riser.village}, <b>+${Math.round(riser.ch * 100)}%</b>. ` +
    `School areas as recorded on MLS listings; attendance boundaries can change, so confirm with the district. Data as of <b>${day(S.asof)}</b> · Source: MLS.`;
  table(el, ['School area', 'Village', '2019', 'Latest', 'Change'], areas.map((a) => [a.school, a.village, moneyK(a.k[i19]), moneyK(a.now), a.ch == null ? '–' : (a.ch > 0 ? '+' : '') + Math.round(a.ch * 100) + '%']), 'Table: school areas');
}

const KINDS = { field, calendar, schools };
export function mount(els) {
  els.forEach((el) => {
    if (el.dataset.vizOn) return; const run = KINDS[el.dataset.viz]; if (!run) return; el.dataset.vizOn = '1';
    Promise.resolve().then(() => run(el)).catch((err) => { el.classList.add('is-failed'); const c = el.querySelector('.viz-cap'); if (c) c.textContent = 'The chart could not load right now.'; console.warn('dense', el.dataset.viz, err); });
  });
}

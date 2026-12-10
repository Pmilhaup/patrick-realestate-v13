// Client portal: the listing on the map and in time (geo desk). A night basemap drawn from the site's own vector tiles
// (/atlas/tiles: same origin, so the page still loads nothing from another site), the market area's listings over
// time on it, and a track from the listing agreement through the list date and forward, with the odds of a contract
// drawn from comparable homes. The data is the snapshot's 'timeline' key; nothing here holds client data.
import { fmt, esc } from './charts.js';

// ---------------------------------------------------------------- palette (maps may break from the brand palette)
const C = {
  field: '#080b11', water: '#0b1626', shore: 'rgba(113, 156, 219, 0.42)', green: 'rgba(98, 150, 120, 0.075)',
  bld: 'rgba(246, 242, 235, 0.05)', place: 'rgba(220, 204, 166, 0.13)', rail: 'rgba(199, 206, 218, 0.14)',
  sale: '#3fd0ff', contract: '#ff4fa8', sold: '#ffc452', off: '#8a7fd0',
  gold: '#dccca6', goldDeep: '#b99f6e', ink: '#f6f2eb',
};
const ROAD = { 1: [0.34, 1.8], 2: [0.3, 1.5], 3: [0.24, 1.25], 4: [0.19, 1.05], 5: [0.12, 0.75], 6: [0.065, 0.55], 7: [0.04, 0.45] };
const STATE = { a: ['For sale', C.sale], c: ['Under contract', C.contract], s: ['Sold', C.sold], o: ['Came off the market', C.off], r: ['Came off, relisted', C.off] };

// ---------------------------------------------------------------- Mapbox Vector Tile reader (protobuf)
const td = new TextDecoder();
function varint(b, st) { let r = 0, m = 1, x; do { x = b[st.p++]; r += (x & 0x7f) * m; m *= 128; } while (x & 0x80); return r; }
function skip(b, st, w) { if (w === 0) varint(b, st); else if (w === 1) st.p += 8; else if (w === 2) { const n = varint(b, st); st.p += n; } else if (w === 5) st.p += 4; }
function packed(b, st) { const end = varint(b, st) + st.p, out = []; while (st.p < end) out.push(varint(b, st)); return out; }
const zz = (n) => (n % 2 ? -(n + 1) / 2 : n / 2);
function value(b, st, end) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let v = null;
  while (st.p < end) {
    const t = varint(b, st), f = t >> 3, w = t & 7;
    if (f === 1) { const n = varint(b, st); v = td.decode(b.subarray(st.p, st.p + n)); st.p += n; }
    else if (f === 2) { v = dv.getFloat32(st.p, true); st.p += 4; }
    else if (f === 3) { v = dv.getFloat64(st.p, true); st.p += 8; }
    else if (f === 4 || f === 5) v = varint(b, st);
    else if (f === 6) v = zz(varint(b, st));
    else if (f === 7) v = !!varint(b, st);
    else skip(b, st, w);
  }
  return v;
}
// geometry commands to rings or lines: arrays of flat [x0, y0, x1, y1, ...] in tile units
function geometry(cmds) {
  const parts = []; let cur = null, x = 0, y = 0, i = 0;
  while (i < cmds.length) {
    const c = cmds[i++], id = c & 7, n = c >> 3;
    if (id === 1 || id === 2) {
      for (let j = 0; j < n; j++) {
        x += zz(cmds[i++]); y += zz(cmds[i++]);
        if (id === 1) { cur = [x, y]; parts.push(cur); } else cur.push(x, y);
      }
    } else if (id === 7 && cur) cur.push(cur[0], cur[1]);
  }
  return parts;
}
// A tile is a run of layer messages (the builder concatenates separately encoded layers), so a name can repeat.
export function readTile(buf) {
  const b = new Uint8Array(buf), st = { p: 0 }, layers = {};
  while (st.p < b.length) {
    const t = varint(b, st);
    if (t >> 3 !== 3 || (t & 7) !== 2) { skip(b, st, t & 7); continue; }
    const end = varint(b, st) + st.p;
    const L = { name: '', extent: 4096, keys: [], values: [], feats: [] };
    while (st.p < end) {
      const u = varint(b, st), f = u >> 3, w = u & 7;
      if (f === 1) { const n = varint(b, st); L.name = td.decode(b.subarray(st.p, st.p + n)); st.p += n; }
      else if (f === 2) { const n = varint(b, st); L.feats.push([st.p, st.p + n]); st.p += n; }
      else if (f === 3) { const n = varint(b, st); L.keys.push(td.decode(b.subarray(st.p, st.p + n))); st.p += n; }
      else if (f === 4) { const n = varint(b, st); L.values.push(value(b, st, st.p + n)); }
      else if (f === 5) L.extent = varint(b, st);
      else skip(b, st, w);
    }
    const feats = L.feats.map(([s, e]) => {
      const fs = { p: s }; let tags = [], type = 0, geom = [];
      while (fs.p < e) {
        const u = varint(b, fs), f = u >> 3, w = u & 7;
        if (f === 2) tags = packed(b, fs); else if (f === 3) type = varint(b, fs); else if (f === 4) geom = packed(b, fs); else skip(b, fs, w);
      }
      const props = {};
      for (let k = 0; k + 1 < tags.length; k += 2) props[L.keys[tags[k]]] = L.values[tags[k + 1]];
      return { type, props, parts: geometry(geom) };
    });
    (layers[L.name] ||= []).push({ extent: L.extent, feats });
  }
  return layers;
}

// ---------------------------------------------------------------- web mercator
const lx = (lng, z) => ((lng + 180) / 360) * 256 * 2 ** z;
const ly = (lat, z) => { const s = Math.sin((lat * Math.PI) / 180); return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z; };
const MI_LAT = 1 / 69.05;   // degrees of latitude per mile

// ---------------------------------------------------------------- data
const DAY = 864e5;
const dayOf = (t0, d) => d ? Math.round((Date.parse(String(d).slice(0, 10) + 'T12:00:00Z') - Date.parse(t0 + 'T12:00:00Z')) / DAY) : null;
const dateOf = (t0, i) => new Date(Date.parse(t0 + 'T12:00:00Z') + i * DAY).toISOString().slice(0, 10);
const lat = (r) => 42 + r[0] / 1e4, lng = (r) => -88 + r[1] / 1e4;

// where a listing stands on day D: [state, days since that state began], or null before it lists
function stateAt(r, D) {
  const d = r[2]; if (D < d) return null;
  const c = r[3] != null ? d + r[3] : null, k = r[4] != null ? d + r[4] : null, o = r[5] != null ? d + r[5] : null;
  if (k != null && D >= k) return ['s', D - k];
  if (o != null && D >= o) return [r[6] === 'r' ? 'r' : 'o', D - o];
  if (c != null && D >= c) return ['c', D - c];
  if (o == null && 'xetr'.includes(r[6]) && D > d + 120) return null;   // came off on a day no record kept
  return ['a', D - d];
}

// the odds of a contract by day x after listing, from comparable homes: dc sorted, the rest never (within the record).
// Shared with the Tracker tab's odds chart (tab-tracker.js), so the map's tiles and the chart read one definition.
export function oddsOf(A) {
  if (!A || !A.n) return null;
  const dc = A.dc || [], n = A.n;
  const by = (x) => { let lo = 0, hi = dc.length; while (lo < hi) { const m = (lo + hi) >> 1; if (dc[m] <= x) lo = m + 1; else hi = m; } return lo / n; };
  const q = (p) => { const i = Math.ceil(p * n) - 1; return i < dc.length ? dc[Math.max(0, i)] : null; };
  // given a home still for sale on day s, the share of the rest under contract by day x
  const after = (s, x) => { const S = by(s - 1); return S >= 1 ? null : (by(x) - S) / (1 - S); };
  const qAfter = (s, p) => { const S = by(s - 1), need = S + p * (1 - S); const i = Math.ceil(need * n) - 1; return i < dc.length ? dc[Math.max(0, i)] : null; };
  const survivors = (s) => n - Math.round(by(s - 1) * n);
  return { n, by, q, after, qAfter, survivors, off: A.off || 0, open: A.open || 0 };
}

// Today's competition on the map: for sale now (by the snapshot's status and on the day itself) at an asking price
// inside the band, the same terms as the competition chart. Rows hold prices in thousands, hence the half-thousand.
function rivalsOf(T, band, today) {
  const out = new Set();
  if (!band || !T || !Array.isArray(T.rows)) return out;
  T.rows.forEach((r, i) => {
    const ask = (r[8] ?? r[7]) * 1000, st = stateAt(r, today);
    if (r[6] === 'a' && st && st[0] === 'a' && ask >= band.lo - 500 && ask <= band.hi + 500) out.add(i);
  });
  return out;
}

// A link that moves the map to a day: #where?d=YYYY-MM-DD (or #tracker?d=...). The date, or null.
export function whereDay(hash) {
  const m = /^#?(?:where|tracker)\?(?:.*&)?d=(\d{4}-\d{2}-\d{2})\b/.exec(String(hash || ''));
  return m && !Number.isNaN(Date.parse(m[1] + 'T12:00:00Z')) ? m[1] : null;
}

// ---------------------------------------------------------------- the section's words
const miles = (r) => `${String(r).replace(/\.0+$/, '')} ${r === 1 ? 'mile' : 'miles'}`;
const pct0 = (v) => Math.round(v * 100) + '%';
const dayWord = (n) => `day ${fmt.int(n)}`;

export function timelineSection(p) {
  const T = p.timeline;
  if (!T || !Array.isArray(T.rows) || !T.t0) return '';
  const h = p.home, band = p.band, area = p.area && p.area.radius_mi ? p.area : null;
  const where = area ? `within ${miles(area.radius_mi)} of your home` : `in ${esc(h.village)}`;
  const t0 = T.t0, today = dayOf(t0, String(p.as_of?.generated || '').slice(0, 10) || new Date().toISOString().slice(0, 10));
  const rows = T.rows;
  const L = dayOf(t0, h.list_date), Cd = dayOf(t0, h.contract_date);
  const signed = h.agreement_on && dayOf(t0, h.agreement_on) <= today ? h.agreement_on : null;
  const S = signed ? dayOf(t0, signed) : Math.max(0, Math.min(today, dayOf(t0, h.price_set_on) ?? today));
  const O = oddsOf(T.ahead);
  const basisWhere = !T.ahead ? where : T.ahead.basis === 'area' ? where : T.ahead.basis === 'village' ? `in ${esc(h.village)}` : 'across the North Shore';

  let n_new = 0, n_con = 0, n_sold = 0;
  for (const r of rows) {
    if (r[2] >= S && r[2] <= today) n_new++;
    if (r[3] != null && r[2] + r[3] >= S && r[2] + r[3] <= today) n_con++;
    if (r[4] != null && r[2] + r[4] >= S && r[2] + r[4] <= today) n_sold++;
  }
  const sinceWord = signed ? `since you signed on ${fmt.date(signed)}` : `since your price was set on ${fmt.date(h.price_set_on)}`;
  let h2;
  if (Cd != null && L != null && Cd >= L && O) {
    const x = Cd - L, slower = 1 - O.by(x);
    h2 = `Under contract on ${dayWord(x)} of the listing: ${pct0(slower)} of homes like yours took longer`;
  } else if (L != null && L <= today && O) {
    const s = today - L, half = O.qAfter(s, 0.5), surv = O.survivors(s);
    h2 = half != null && surv >= 8
      ? `Day ${fmt.int(s)} on market. Of homes like yours still for sale at this point, half were under contract by ${dayWord(half)}`
      : `Day ${fmt.int(s)} on market, with ${fmt.int(n_new)} ${n_new === 1 ? 'home' : 'homes'} in your range listed ${where} ${sinceWord}`;
  } else {
    h2 = `${fmt.int(n_new)} ${n_new === 1 ? 'home' : 'homes'} in your range ${n_new === 1 ? 'has' : 'have'} come to market ${where} ${sinceWord}; ${fmt.int(n_con)} went under contract`;
  }
  const from = fmt.month(t0);
  const fromLabel = signed ? 'the day you signed' : 'the day your price was set';
  const nRivals = rivalsOf(T, band, today).size, nComps = Array.isArray(p.competition) ? p.competition.length : 0;
  const offMap = Math.max(0, nComps - nRivals);
  const tiles = O ? (() => {
    const q50 = O.q(0.5), q25 = O.q(0.25), q75 = O.q(0.75);
    const tile = (k, v, n) => `<div class="tile"><div class="k">${k}</div><div class="v">${v}</div><div class="n">${n}</div></div>`;
    return `<div class="pulse four tl-odds">
      ${tile('Half under contract by', q50 != null ? `Day ${fmt.int(q50)}` : '—', 'after listing')}
      ${tile('The middle half', q25 != null && q75 != null ? `Day ${fmt.int(q25)}–${fmt.int(q75)}` : '—', q75 == null ? 'fewer than three in four sold' : 'after listing')}
      ${tile('Within 90 days', pct0(O.by(90)), 'went under contract')}
      ${tile('Came off unsold', pct0(O.off / O.n), `of ${fmt.int(O.n)} comparable homes`)}
    </div>`;
  })() : '';
  return `<section class="sec" id="where"><div class="wrap">
    <div class="head"><div><p class="kicker">On the map</p><h2>${h2}</h2>
      <p class="dek">Every MLS listing between ${fmt.short(band.lo)} and ${fmt.short(band.hi)} ${where} since ${from}: the day it came to market, went under contract, sold or came off. ${nRivals ? `Today, the ${nRivals === 1 ? 'home' : `${fmt.int(nRivals)} homes`} competing with yours for a buyer ${nRivals === 1 ? 'is' : 'are'} ringed; tap one for its price and days on market. ` : ''}Press play to watch the market move from ${fromLabel} to today, drag the timeline, or tap a gold milestone to see the market that day. Ahead, how comparable homes fared after listing.</p></div>
      <div class="toggle" role="group" aria-label="Timeline"><button type="button" data-play aria-pressed="false">Play</button><button type="button" data-today aria-pressed="true">Today</button></div></div>
    <div class="legend"><span><i style="background:${C.sale}"></i>For sale</span><span><i style="background:${C.contract}"></i>Under contract</span><span><i style="background:${C.sold}"></i>Sold</span><span><i style="background:${C.off}"></i>Came off</span>${nRivals ? '<span><i class="ring rival"></i>Competes with you today</span>' : ''}<span><i class="ring"></i>Your home</span><span><i class="line" style="background:${C.gold}"></i>Odds of a contract</span></div>
    <div class="tl-map" data-map><canvas role="img" aria-label="Map of listings around your home"></canvas>
      <div class="tl-read" aria-live="polite"><em data-mark hidden></em><b data-date></b><span data-counts></span><span class="tl-note" data-note hidden></span></div>
      <div class="tip" hidden></div>
      <div class="tl-attr">© OpenStreetMap contributors · Overture Maps</div></div>
    <div class="tl-track" data-track><svg aria-hidden="true"></svg><input type="range" min="0" max="${today}" value="${today}" step="1" aria-label="Day on the timeline"></div>
    ${tiles}
    <p class="foot">Source: MLS listings and the nightly MLS feed${p.as_of?.market ? ` through ${fmt.date(p.as_of.market)}` : ''}. Each dot is a listing's parcel, with its address left out; your own listing is not among the dots.${offMap ? ` ${fmt.int(offMap)} of the ${fmt.int(nComps)} ${nComps === 1 ? 'home' : 'homes'} competing today ${offMap === 1 ? 'has' : 'have'} no location on record, so ${offMap === 1 ? 'it is' : 'they are'} not ringed.` : ''} ${T.ahead ? `The odds count ${fmt.int(T.ahead.n)} homes ${basisWhere} in your range listed between ${fmt.month(T.ahead.from)} and ${fmt.month(T.ahead.to)}, by days from listing to contract; a home that came off and relisted counts once, from its first listing. Contracts that fell through are not in the record.` : ''} Basemap © OpenStreetMap contributors and Overture Maps.</p>
  </div></section>`;
}

// ---------------------------------------------------------------- the map and the track
export function mountTimeline(sec, p) {
  const T = p.timeline; if (!sec || !T) return;
  const t0 = T.t0, rows = T.rows, h = p.home;
  const today = dayOf(t0, String(p.as_of?.generated || '').slice(0, 10) || new Date().toISOString().slice(0, 10));
  const area = p.area && p.area.radius_mi ? p.area : null;
  const anchor = (p.area && p.area.list_price) || h.projected_price;
  const home = h.lat != null && h.lng != null ? [h.lat, h.lng] : null;
  const L = dayOf(t0, h.list_date), Cd = dayOf(t0, h.contract_date), Kd = dayOf(t0, h.close_date);
  const signed = h.agreement_on ? dayOf(t0, h.agreement_on) : null;
  const priceSet = dayOf(t0, h.price_set_on), lpAgreed = dayOf(t0, p.area?.list_price_on);
  const start = Math.max(0, Math.min(today, signed ?? priceSet ?? 0));
  const O = oddsOf(T.ahead);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the homes competing with this one today, ringed while the map shows today
  const rivals = rivalsOf(T, p.band, today);
  // the home's own story: [day, name on the track, name on the map's readout]
  const MS = [
    [signed, 'Agreement', 'You signed'], [priceSet, 'Price set', 'Price set'],
    [lpAgreed !== priceSet ? lpAgreed : null, 'List price', 'List price agreed'],
    [L, L != null && L > today ? 'Lists' : 'Listed', 'Listed'], [Cd, 'Contract', 'Under contract'], [Kd, 'Closed', 'Closed'],
  ].filter(([i]) => i != null);

  const box = sec.querySelector('[data-map]'), cv = box.querySelector('canvas'), tipEl = box.querySelector('.tip');
  const readDate = box.querySelector('[data-date]'), readCounts = box.querySelector('[data-counts]');
  const readMark = box.querySelector('[data-mark]'), readNote = box.querySelector('[data-note]');
  const track = sec.querySelector('[data-track]'), svg = track.querySelector('svg'), range = track.querySelector('input');
  const bPlay = sec.querySelector('[data-play]'), bToday = sec.querySelector('[data-today]');
  let D = today, W = 0, H = 0, dpr = 1, view = null, base = null, hits = [], tiles = null, raf = 0;
  let reach = null;   // the earliest day a link asked the map for (drawTrack keeps it on a phone's shorter track)

  // the frame: the market area's circle, else the listings (trimmed of strays) and the home
  function frame() {
    let n, s, e, w;
    if (area) {
      const r = area.radius_mi * 1.12;
      n = area.lat + r * MI_LAT; s = area.lat - r * MI_LAT;
      const dl = (r * MI_LAT) / Math.cos((area.lat * Math.PI) / 180); e = area.lng + dl; w = area.lng - dl;
    } else {
      const ys = rows.map(lat).sort((a, b) => a - b), xs = rows.map(lng).sort((a, b) => a - b);
      const at = (a, f) => a[Math.min(a.length - 1, Math.max(0, Math.floor(f * (a.length - 1))))];
      if (home) { ys.push(home[0]); xs.push(home[1]); ys.sort((a, b) => a - b); xs.sort((a, b) => a - b); }
      if (!ys.length) return null;
      s = at(ys, 0.02); n = at(ys, 0.98); w = at(xs, 0.02); e = at(xs, 0.98);
      const py = Math.max((n - s) * 0.1, 0.004), px = Math.max((e - w) * 0.1, 0.005);
      s -= py; n += py; w -= px; e += px;
    }
    // room at the top for the date readout (on a phone it runs to four lines: the day's name, the date, the counts, a note)
    // and on a phone, room at the foot for the radius label, clear of the attribution line
    const padT = W < 560 ? 104 : 36, padB = W < 560 ? 22 : 0, sx = lx(e, 0) - lx(w, 0), sy = ly(s, 0) - ly(n, 0);
    const z = Math.min(16, Math.log2(Math.min(W / sx, (H - padT - padB) / sy)));
    const cx = (lx(e, z) + lx(w, z)) / 2, cy = (ly(n, z) + ly(s, z)) / 2;
    return { z, ox: cx - W / 2, oy: cy - padT - (H - padT - padB) / 2 };
  }
  const P = (la, ln) => [lx(ln, view.z) - view.ox, ly(la, view.z) - view.oy];

  async function loadTiles() {
    let zt = Math.max(8, Math.min(14, Math.round(view.z + 0.25)));
    let ts, x0, x1, y0, y1;
    for (;;) {
      ts = 256 * 2 ** (view.z - zt);
      x0 = Math.floor(view.ox / ts); x1 = Math.floor((view.ox + W) / ts); y0 = Math.floor(view.oy / ts); y1 = Math.floor((view.oy + H) / ts);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 36 || zt === 8) break;
      zt--;
    }
    const jobs = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      jobs.push(fetch(`/atlas/tiles/${zt}/${x}/${y}.pbf`, { credentials: 'omit' })
        .then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b ? { x, y, layers: readTile(b) } : null)).catch(() => null));
    }
    return { zt, ts, list: (await Promise.all(jobs)).filter(Boolean) };
  }

  // the basemap, drawn once per size into its own canvas
  function drawBase() {
    base = document.createElement('canvas'); base.width = W * dpr; base.height = H * dpr;
    const g = base.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = C.field; g.fillRect(0, 0, W, H);
    if (!tiles) return;
    const { ts } = tiles;
    const each = (name, fn) => { for (const t of tiles.list) for (const L of t.layers[name] || []) { const k = ts / L.extent, ox = t.x * ts - view.ox, oy = t.y * ts - view.oy; for (const f of L.feats) fn(f, k, ox, oy); } };
    const trace = (path, f, k, ox, oy) => { for (const part of f.parts) { path.moveTo(ox + part[0] * k, oy + part[1] * k); for (let i = 2; i < part.length; i += 2) path.lineTo(ox + part[i] * k, oy + part[i + 1] * k); } };
    const fill = (name, color, keep) => { const path = new Path2D(); each(name, (f, k, ox, oy) => { if (f.type === 3 && (!keep || keep(f.props))) trace(path, f, k, ox, oy); }); g.fillStyle = color; g.fill(path, 'nonzero'); };   // nonzero: tiles overlap at their edges, and evenodd would cut seams there
    fill('water', C.water);
    fill('green', C.green);
    fill('buildings', C.bld);
    // village lines, faint, for bearings
    { const path = new Path2D(); each('places', (f, k, ox, oy) => { if (f.type === 3 && f.props.core) trace(path, f, k, ox, oy); }); g.strokeStyle = C.place; g.lineWidth = 1; g.setLineDash([2, 5]); g.stroke(path); g.setLineDash([]); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const rk of [7, 6, 5, 4, 3, 2, 1]) {
      const path = new Path2D(); each('roads', (f, k, ox, oy) => { if (f.type === 2 && f.props.k === rk) trace(path, f, k, ox, oy); });
      const [a, w] = ROAD[rk]; g.strokeStyle = `rgba(199, 206, 218, ${a})`; g.lineWidth = w * Math.max(0.8, Math.min(1.3, (view.z - 11) / 2.4)); g.stroke(path);
    }
    { const path = new Path2D(); each('rail', (f, k, ox, oy) => { if (f.type === 2) trace(path, f, k, ox, oy); }); g.strokeStyle = C.rail; g.lineWidth = 1; g.setLineDash([3, 3]); g.stroke(path); g.setLineDash([]); }
    { const path = new Path2D(); each('shore', (f, k, ox, oy) => { if (f.type === 2) trace(path, f, k, ox, oy); }); g.strokeStyle = C.shore; g.lineWidth = 1.2; g.stroke(path); }
    // outside the market area, the map steps back
    if (area) {
      const [cx, cy] = P(area.lat, area.lng), r = ly(area.lat - area.radius_mi * MI_LAT, view.z) - ly(area.lat, view.z);
      g.fillStyle = 'rgba(5, 7, 13, 0.46)'; g.beginPath(); g.rect(0, 0, W, H); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill('evenodd');
      g.strokeStyle = 'rgba(220, 204, 166, 0.5)'; g.lineWidth = 1; g.setLineDash([1, 4]); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      g.fillStyle = 'rgba(220, 204, 166, 0.62)'; g.font = '500 9.5px Jost, sans-serif'; g.textAlign = 'center';
      if ('letterSpacing' in g) g.letterSpacing = '2px';
      g.fillText(`${String(area.radius_mi).replace(/\.0+$/, '')} MI`, cx, cy + r + 15);   // below the circle: the readout holds the top
    }
  }

  // one soft halo per colour, drawn once and scaled
  const halos = {};
  function halo(color) {
    if (halos[color]) return halos[color];
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, color); gr.addColorStop(0.22, color + 'aa'); gr.addColorStop(0.55, color + '22'); gr.addColorStop(1, color + '00');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (halos[color] = c);
  }
  const sizeOf = (r) => { const v = (r[9] || r[8] || r[7]) * 1000; return Math.max(2.4, Math.min(6.2, 2.2 + 2.3 * Math.sqrt(v / anchor))); };

  function draw() {
    if (!view) return;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    if (base) g.drawImage(base, 0, 0, W, H);
    hits = [];
    let na = 0, nc = 0, ns = 0;
    const marks = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], st = stateAt(r, D); if (!st) continue;
      const [s, age] = st;
      let a = 1;
      if (s === 's') { a = Math.max(0.24, 1 - age / 300); if (age < 30) ns++; }
      else if (s === 'o') { a = Math.max(0, 0.85 - age / 90); }
      else if (s === 'r') { a = Math.max(0, 0.7 - age / 12); }
      else if (s === 'a') na++; else if (s === 'c') nc++;
      if (a <= 0.01) continue;
      const [x, y] = P(lat(r), lng(r));
      if (x < -20 || y < -20 || x > W + 20 || y > H + 20) continue;
      marks.push([x, y, s, a, age, sizeOf(r), i]);
    }
    // older marks first, so what just happened sits on top
    marks.sort((m1, m2) => m2[4] - m1[4]);
    g.globalCompositeOperation = 'lighter';
    for (const [x, y, s, a, , rr] of marks) {
      const col = (STATE[s] || STATE.a)[1], hs = rr * 5.2;
      g.globalAlpha = a * (s === 's' ? 0.55 : 0.7); g.drawImage(halo(col), x - hs, y - hs, hs * 2, hs * 2);
    }
    g.globalCompositeOperation = 'source-over';
    for (const [x, y, s, a, age, rr, i] of marks) {
      const col = (STATE[s] || STATE.a)[1];
      g.globalAlpha = a; g.fillStyle = col; g.beginPath(); g.arc(x, y, rr, 0, Math.PI * 2); g.fill();
      g.globalAlpha = a * 0.9; g.strokeStyle = 'rgba(8, 11, 17, 0.8)'; g.lineWidth = 0.8; g.stroke();
      // a ring for two weeks after a change: listed, under contract, sold
      if (age <= 14 && s !== 'r') { const k = age / 14; g.globalAlpha = (1 - k) * 0.85; g.strokeStyle = col; g.lineWidth = 1.2; g.beginPath(); g.arc(x, y, rr + 3 + k * 16, 0, Math.PI * 2); g.stroke(); }
      hits.push([x, y, rr, i]);
    }
    // today's competition: a fine ivory ring with a dark keyline, so it reads on any dot and any halo
    let nr = 0;
    if (D === today && rivals.size) {
      for (const [x, y, s, , , rr, i] of marks) {
        if (s !== 'a' || !rivals.has(i)) continue;
        nr++;
        g.globalAlpha = 0.9; g.strokeStyle = 'rgba(8, 11, 17, 0.85)'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, rr + 4.2, 0, Math.PI * 2); g.stroke();
        g.globalAlpha = 0.95; g.strokeStyle = C.ink; g.lineWidth = 1.3; g.beginPath(); g.arc(x, y, rr + 4.2, 0, Math.PI * 2); g.stroke();
      }
    }
    g.globalAlpha = 1;
    // the home: the one gilt mark, with its soft glow
    if (home) {
      const [x, y] = P(home[0], home[1]);
      g.save(); g.shadowColor = 'rgba(218, 190, 130, 0.7)'; g.shadowBlur = 16;
      g.fillStyle = C.goldDeep; g.beginPath(); g.arc(x, y, 5.5, 0, Math.PI * 2); g.fill(); g.restore();
      g.strokeStyle = C.gold; g.lineWidth = 1.4; g.beginPath(); g.arc(x, y, 10, 0, Math.PI * 2); g.stroke();
      g.fillStyle = C.ink; g.beginPath(); g.arc(x, y, 2, 0, Math.PI * 2); g.fill();
      g.font = '500 9.5px Jost, sans-serif'; g.textAlign = x > W - 110 ? 'right' : 'left'; g.fillStyle = C.gold;
      if ('letterSpacing' in g) g.letterSpacing = '2.2px';
      g.fillText('YOUR HOME', x + (g.textAlign === 'right' ? -16 : 16), y + 3.5);
    }
    // the readout: the day (named, when it is today or one of the home's own milestones), what the map holds, and
    // either today's competition or, on another day, today's counts to hold it against
    readDate.textContent = new Date(dateOf(t0, D) + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    readCounts.textContent = `${na} for sale · ${nc} under contract · ${ns} sold in the prior 30 days`;
    const named = [D === today ? 'Today' : null, ...MS.filter(([i]) => i === D).map((m) => m[2])].filter(Boolean);
    readMark.textContent = [...new Set(named)].join(' · '); readMark.hidden = !named.length;
    let note = '';
    if (D === today) note = nr ? `${nr} ${nr === 1 ? 'home competes' : 'homes compete'} with yours, ringed` : '';
    else { nowCounts ||= countsAt(today); note = `Today: ${nowCounts[0]} for sale · ${nowCounts[1]} under contract`; }
    readNote.textContent = note; readNote.hidden = !note;
    cv.setAttribute('aria-label', `Map on ${readDate.textContent}: ${readCounts.textContent}, ${area ? `within ${miles(area.radius_mi)} of your home` : `in ${h.village}`}, in your price range.${note ? ' ' + note + '.' : ''}`);
    moveCursor();
  }
  // for sale and under contract on a day, the way the map counts them (on the map's frame or not)
  let nowCounts = null;
  function countsAt(day) {
    let a = 0, c = 0;
    for (const r of rows) { const st = stateAt(r, day); if (st && st[0] === 'a') a++; else if (st && st[0] === 'c') c++; }
    return [a, c];
  }

  // ---------------------------------------------------------------- the track
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, a, parent) => { const n = document.createElementNS(NS, tag); for (const k in a) n.setAttribute(k, a[k]); parent.appendChild(n); return n; };
  // days ahead of the list date (or of today, before there is one) that the odds are drawn for
  const fwdFrom = Cd != null ? null : L != null ? L : today;
  const fwdTo = fwdFrom == null ? today + 21 : Math.max(fwdFrom + 180, today + 45);
  const span = Math.max(fwdTo, today + 21);
  let counts = null;
  function dailyCounts() {
    const a = new Array(today + 1).fill(0), c = new Array(today + 1).fill(0);
    for (const r of rows) {
      const d = Math.max(0, r[2]);
      const cday = r[3] != null ? r[2] + r[3] : null, k = r[4] != null ? r[2] + r[4] : null, o = r[5] != null ? r[2] + r[5] : null;
      const end = Math.min(today + 1, k ?? o ?? ('xetr'.includes(r[6]) ? r[2] + 121 : today + 1));
      for (let i = d; i < end; i++) { if (cday != null && i >= cday) c[i]++; else a[i]++; }
    }
    return { a, c, max: Math.max(4, ...a.map((v, i) => v + c[i])) };
  }
  function drawTrack() {
    const w = track.clientWidth, H2 = 166;
    svg.setAttribute('viewBox', `0 0 ${w} ${H2}`); svg.setAttribute('height', H2);
    svg.replaceChildren();
    // a phone's track starts later, but always holds the earliest day a link asked for
    const narrow = w < 560, t1 = narrow ? Math.max(0, Math.min(Math.min(start, today - 60) - 150, (reach ?? Infinity) - 14)) : 0;
    const m = { l: 6, r: 6 }, X = (i) => m.l + ((i - t1) / (span - t1)) * (w - m.l - m.r);
    const top = 12, bot = 72;
    counts ||= dailyCounts();
    // the past: for sale (cyan) and under contract (magenta), stacked, day by day
    const stack = (f, col, op) => {
      let d = `M${X(t1)},${bot}`;
      for (let i = t1; i <= today; i++) d += `L${X(i)},${bot - (f(i) / counts.max) * (bot - top)}`;
      d += `L${X(today)},${bot}Z`;
      el('path', { d, fill: col, 'fill-opacity': op }, svg);
    };
    stack((i) => counts.a[i] + counts.c[i], C.sale, 0.2);
    stack((i) => counts.c[i], C.contract, 0.34);
    { let d = ''; for (let i = t1; i <= today; i++) d += `${i > t1 ? 'L' : 'M'}${X(i)},${bot - ((counts.a[i] + counts.c[i]) / counts.max) * (bot - top)}`; el('path', { d, fill: 'none', stroke: C.sale, 'stroke-opacity': 0.7, 'stroke-width': 1 }, svg); }
    for (const r of rows) if (r[4] != null && r[2] + r[4] >= t1 && r[2] + r[4] <= today) el('line', { x1: X(r[2] + r[4]), x2: X(r[2] + r[4]), y1: bot, y2: bot - 7, stroke: C.sold, 'stroke-opacity': 0.75, 'stroke-width': 1.2 }, svg);
    el('line', { x1: X(t1), x2: X(span), y1: bot + 0.5, y2: bot + 0.5, stroke: 'rgba(246, 242, 235, 0.14)' }, svg);
    // ahead: the odds of a contract, from the list date (or from today, before there is one)
    if (O && fwdFrom != null) {
      const s0 = Math.max(0, today - fwdFrom);   // days already on market
      const f = (x) => (s0 > 0 ? O.after(s0, x) : O.by(x)) ?? 0;
      const x0 = Math.max(fwdFrom, today);
      el('rect', { x: X(today), y: top - 4, width: X(span) - X(today), height: bot - top + 4, fill: 'rgba(220, 204, 166, 0.035)' }, svg);
      el('line', { x1: X(today), x2: X(span), y1: top + (bot - top) / 2, y2: top + (bot - top) / 2, stroke: 'rgba(220, 204, 166, 0.16)', 'stroke-dasharray': '2 4' }, svg);
      let d = `M${X(x0)},${bot}`, line = '';
      for (let i = x0; i <= fwdTo; i++) { const y = bot - f(i - fwdFrom) * (bot - top); d += `L${X(i)},${y}`; line += `${i === x0 ? 'M' : 'L'}${X(i)},${y}`; }
      d += `L${X(fwdTo)},${bot}Z`;
      el('path', { d, fill: C.gold, 'fill-opacity': 0.1 }, svg);
      el('path', { d: line, fill: 'none', stroke: C.gold, 'stroke-width': 1.6, class: 'tl-glow' }, svg);
      const half = s0 > 0 ? O.qAfter(s0, 0.5) : O.q(0.5);
      if (half != null && fwdFrom + half <= fwdTo) {
        const hx = X(fwdFrom + half), hy = bot - 0.5 * (bot - top);
        el('circle', { cx: hx, cy: hy, r: 3.2, fill: C.gold }, svg);
        const t = el('text', { x: hx + 7, y: hy - 7, class: 'tl-story' }, svg);
        t.textContent = `Half by day ${half}`;
        // right of the dot when it fits; on a phone, at the head of the days ahead; else to its left, where the rising
        // line stays below the words
        const tw = t.getComputedTextLength();
        if (hx + 7 + tw > w) {
          if (narrow && X(x0) + 6 + tw <= w) { t.setAttribute('x', X(x0) + 6); t.setAttribute('y', top - 1); }
          else { t.setAttribute('x', hx - 7); t.setAttribute('text-anchor', 'end'); }
        }
      }
      if (!narrow) {
        const lab = el('text', { x: X(span) - 2, y: top - 1, class: 'tl-lbl', 'text-anchor': 'end' }, svg);
        lab.textContent = fwdFrom > today ? 'Odds from your list date' : L == null ? 'Odds if listed today' : 'Odds from here';
      }
    }
    // milestones: the gilt line of the home's own story
    const ms = MS.filter(([i]) => i >= t1 && i <= span);
    for (const [i] of ms) el('line', { x1: X(i), x2: X(i), y1: top - 6, y2: bot + 6, stroke: C.gold, 'stroke-opacity': 0.75, 'stroke-width': 1 }, svg);
    // showings, as fine ticks under the band
    for (const s of p.listing?.showings || []) { const i = dayOf(t0, s.at); if (i != null && i >= t1 && i <= span) el('line', { x1: X(i), x2: X(i), y1: bot + 2, y2: bot + 6, stroke: C.gold, 'stroke-opacity': s.status === 'shown' ? 0.6 : 0.3 }, svg); }
    // labels in up to four rows, so neighbours never collide
    const rowsEnd = [-1e9, -1e9, -1e9, -1e9];
    for (const [i, name] of ms.sort((a, b) => a[0] - b[0])) {
      const x = X(i), t = el('text', { x: x + 3, y: bot + 20, class: 'tl-ms' }, svg);
      t.textContent = `${name} ${fmt.date(dateOf(t0, i)).replace(/, \d{4}$/, '')}`;
      const wd = t.getComputedTextLength() + 12, anchorEnd = x + wd > w, left = anchorEnd ? x - wd : x;
      let row = rowsEnd.findIndex((e) => e < left); if (row < 0) row = rowsEnd.indexOf(Math.min(...rowsEnd));
      rowsEnd[row] = left + wd;
      t.setAttribute('y', bot + 20 + row * 14);
      if (anchorEnd) { t.setAttribute('x', x - 3); t.setAttribute('text-anchor', 'end'); }
      // a milestone that has happened moves the map to its day
      if (i <= today) {
        t.classList.add('go'); t.setAttribute('tabindex', '0'); t.setAttribute('role', 'button');
        t.setAttribute('aria-label', `Show the map on ${fmt.date(dateOf(t0, i))}, ${name}`);
        const go = () => { stop(); set(i); };
        t.addEventListener('click', go);
        t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      }
    }
    // today and the month axis
    el('line', { x1: X(today), x2: X(today), y1: top - 8, y2: bot + 6, stroke: C.ink, 'stroke-opacity': 0.42, 'stroke-dasharray': '1 3' }, svg);
    const perMonth = ((w - m.l - m.r) / (span - t1)) * 30.44, stepM = [1, 2, 3, 4, 6].find((k) => k * perMonth >= 46) || 12;
    const d0 = new Date(t0 + 'T12:00:00Z');
    for (let y = d0.getUTCFullYear(), mo = d0.getUTCMonth() + 1; ; mo++) {
      if (mo > 11) { mo = 0; y++; }
      const iso = `${y}-${String(mo + 1).padStart(2, '0')}-01`, i = dayOf(t0, iso);
      if (i > span) break;
      if (i < t1 || (y * 12 + mo) % stepM) continue;
      const t = el('text', { x: X(i), y: H2 - 4, class: 'tl-lbl', 'text-anchor': 'middle' }, svg);
      t.textContent = mo === 0 ? String(y) : new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
      el('line', { x1: X(i), x2: X(i), y1: H2 - 16, y2: H2 - 13, stroke: 'rgba(246, 242, 235, 0.2)' }, svg);
    }
    // the cursor, moved on its own as the day changes
    cursor = el('g', { class: 'tl-cursor' }, svg);
    el('line', { x1: 0, x2: 0, y1: top - 10, y2: bot + 8, stroke: C.ink, 'stroke-width': 1.4 }, cursor);
    el('circle', { cx: 0, cy: top - 10, r: 4, fill: C.ink }, cursor);
    Xd = X;
    // the range input lies over the past, where the map can follow
    range.min = t1; range.value = D; range.style.left = X(t1) + 'px'; range.style.width = X(today) - X(t1) + 'px';
    moveCursor();
  }
  let cursor = null, Xd = null;
  function moveCursor() {
    if (!cursor) return;
    cursor.setAttribute('transform', `translate(${Xd(D)},0)`);
    range.setAttribute('aria-valuetext', readDate.textContent || '');
  }

  // ---------------------------------------------------------------- size, tiles, input
  async function layout() {
    const w = box.clientWidth, hgt = w < 560 ? Math.round(w * 1.3) : Math.min(560, Math.max(380, Math.round(w * 0.52)));
    if (!w) return; // mounted in a hidden tab: the ResizeObserver lays it out once the tab is shown
    if (w === W && hgt === H && view) { draw(); return drawTrack(); }
    W = w; H = hgt; dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px'; box.style.height = H + 'px';
    view = frame();
    if (!view) { box.hidden = true; return; }
    drawBase(); draw(); drawTrack();
    tiles = await loadTiles().catch(() => null);
    await (document.fonts ? document.fonts.ready : Promise.resolve());
    drawBase(); draw(); drawTrack();
  }
  let pending = 0;
  new ResizeObserver(() => { cancelAnimationFrame(pending); pending = requestAnimationFrame(() => layout()); }).observe(box);
  layout();

  const set = (d) => { D = Math.max(+range.min || 0, Math.min(today, Math.round(d))); range.value = D; bToday.setAttribute('aria-pressed', String(D === today)); draw(); };
  range.addEventListener('input', () => { stop(); set(+range.value); });
  bToday.onclick = () => { stop(); set(today); };
  function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } bPlay.setAttribute('aria-pressed', 'false'); bPlay.textContent = 'Play'; }
  bPlay.onclick = () => {
    if (raf) return stop();
    const from = D >= today ? start : D;
    if (reduce) return set(today);
    const ms = Math.max(4000, Math.min(9000, (today - from) * 22)), t1 = performance.now();
    bPlay.setAttribute('aria-pressed', 'true'); bPlay.textContent = 'Pause';
    const tick = (t) => {
      const k = Math.min(1, (t - t1) / ms), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      set(from + (today - from) * e);
      if (k < 1) raf = requestAnimationFrame(tick); else stop();
    };
    raf = requestAnimationFrame(tick);
  };

  // hover: what a dot is, never where exactly
  const hover = (ev) => {
    const b = cv.getBoundingClientRect(), x = ev.clientX - b.left, y = ev.clientY - b.top;
    let best = null, bd = 144;
    for (const [hx, hy, rr, i] of hits) { const d2 = (hx - x) ** 2 + (hy - y) ** 2; if (d2 < Math.max(bd, rr * rr)) { bd = d2; best = i; } }
    if (best == null) { tipEl.hidden = true; return; }
    const r = rows[best], st = stateAt(r, D), [word] = STATE[st[0]] || STATE.a, sold = st[0] === 's' && r[9];
    const k = (v) => fmt.short(v * 1000);
    const life = st[0] === 'a' ? `${fmt.int(D - r[2])} days on market` : r[3] != null && D >= r[2] + r[3] ? `under contract on day ${fmt.int(r[3])}` : '';
    if (D === today && st[0] === 'a' && rivals.has(best)) {
      // a competitor today: its asking price now, its days on market and any cut; never where it is
      const cut = r[8] != null && r[8] < r[7] ? r[8] / r[7] - 1 : null;
      tipEl.innerHTML = `<div>Competes with you</div><b>${k(r[8] ?? r[7])}</b>
        <div>${cut != null ? `Cut ${fmt.pct(cut).replace('-', '−')} from ${k(r[7])}` : r[8] != null ? `Raised from ${k(r[7])}` : 'No price cut'}</div>
        <div>${fmt.int(D - r[2])} days on market</div>`;
    } else tipEl.innerHTML = `<div>${esc(word)}</div><b>${sold ? k(r[9]) : k(r[7])}</b>
      <div>${sold ? `First asked ${k(r[7])}` : r[8] ? `Asked ${k(r[8])} later` : 'Asking price'}</div>
      <div>Listed ${fmt.date(dateOf(t0, r[2]))}${life ? ' · ' + life : ''}</div>`;
    tipEl.hidden = false;
    const tw = tipEl.offsetWidth, th = tipEl.offsetHeight;
    tipEl.style.left = Math.min(W - tw - 8, Math.max(8, x + 14)) + 'px';
    tipEl.style.top = Math.max(8, y - th - 12) + 'px';
  };
  cv.addEventListener('pointermove', hover);
  cv.addEventListener('pointerdown', hover);   // a tap, on a phone
  cv.addEventListener('pointerleave', () => { tipEl.hidden = true; });

  // a link to a day (#where?d=YYYY-MM-DD): the map moves to it, within the record and no later than today
  function show(iso) {
    const i = dayOf(t0, iso);
    if (i == null || Number.isNaN(i)) return;
    const d = Math.max(0, Math.min(today, i));
    stop(); tipEl.hidden = true;
    reach = Math.min(reach ?? d, d);
    D = d; range.value = d; bToday.setAttribute('aria-pressed', String(D === today));
    if (view && track.clientWidth) drawTrack();   // a phone's track may need to reach further back; it sets the range
    draw();
  }
  return { show };
}

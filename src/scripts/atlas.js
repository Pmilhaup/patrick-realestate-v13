// The Atlas: the North Shore on a detailed night basemap, with neighbourhood hexagons rising as 3D columns.
// Basemap: Overture Maps (OpenStreetMap and others), cut into static vector tiles at /atlas/tiles
//   (tools/atlas/*: extract_layers.py, build_tiles.mjs). Labels are HTML in the brand type, so no glyph server.
// Data: /data/atlas/hexes.json, aggregates of MLS single-family closed sales (tools/sql/atlas_hexes.sql,
//   tools/build_atlas_data.py). A hexagon is 300 m across and is published only when 5 or more homes sold in it;
//   no sale, address or coordinate is ever sent to the browser.
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';

// Brand chart tokens, night values (BRAND.md v2.1): cobalt #6499E8, cobalt-soft #246EE2, cobalt-faint #0047AB (fills only),
// slate #C5CEDC for the contrasting side. Cobalt only, never teal (Patrick, 2026-12-06).
const C = { navy0: '#0B1626', navy1: '#13273F', navy2: '#1A3150', gold: '#C2A265', ink: '#F3EDE2', ivory: '#F7F3EA', slate: '#C5CEDC', slateDim: '#87909D', mute: '#97A3B8', cobalt: '#6499E8' };
// Magnitude as depths of the one cobalt hue, rising in lightness on the night ground: cobalt-faint, cobalt-soft, cobalt,
// two lighter tints computed at the same hue (OKLCH h 258), then ivory for the very top of the market.
const RAMP = ['#0047AB', '#246EE2', '#6499E8', '#9CC0F5', '#D1E3FD', '#F7F3EA'];
const VILLAGES = ['Lake Bluff', 'Lake Forest', 'Highland Park', 'Glencoe', 'Winnetka', 'Kenilworth', 'Wilmette'];
const SERIF = "'Cormorant Garamond', Georgia, serif", SANS = 'Jost, system-ui, sans-serif';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FRAME = [[-87.95, 42.04], [-87.65, 42.31]];
const NEIGHBOURS = ['North Chicago', 'Highwood', 'Bannockburn', 'Deerfield', 'Riverwoods', 'Northbrook', 'Glenview', 'Skokie', 'Evanston'];
const VIEW = -116;   // looking west-south-west, from the lake towards the shore

const money = (k) => (k == null ? '–' : k >= 1000 ? '$' + (k / 1000).toFixed(k >= 10000 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : '$' + Math.round(k) + 'K');
const METRICS = {
  price:  { label: 'Median sale price', key: 'price', short: 'Median price', fmt: money, window: 'Dec 2021 to today', story: 'Highest median' },
  ppsf:   { label: 'Median price per square foot', key: 'ppsf', short: 'Price per sq ft', fmt: (v) => (v == null ? '–' : '$' + Math.round(v)), window: 'Dec 2021 to today', story: 'Highest per sq ft' },
  change: { label: 'Change in median price', key: 'change', short: 'Change since 2019', fmt: (v) => (v == null ? '–' : (v > 0 ? '+' : '') + Math.round(v) + '%'), window: 'Dec 2023 to today against Dec 2016 to Nov 2019', story: 'Largest rise' },
  sales:  { label: 'Homes sold', key: 'sales', short: 'Homes sold', fmt: (v) => (v == null ? '–' : Math.round(v).toLocaleString('en-US')), window: 'Dec 2016 to today', story: 'Most sales' },
};
const day = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

let _data;
const load = () => (_data = _data || Promise.all(['hexes', 'labels'].map((n) => fetch(`/data/atlas/${n}.json`).then((r) => { if (!r.ok) throw new Error(n + ' ' + r.status); return r.json(); }))));

// Axial hexagon (q, r) back to its six corners in lon/lat, drawn a little inside its cell so the columns read as separate.
function hexagons(H) {
  const R = H.radius_m, [lon0, lat0] = H.origin, [mx, my] = H.m_per_deg, inset = 0.86, idx = {};
  H.cols.forEach((c, i) => (idx[c] = i));
  return H.rows.map((row, id) => {
    const q = row[idx.q], r = row[idx.r];
    const cx = R * Math.sqrt(3) * (q + r / 2), cy = R * 1.5 * r;
    const ring = [];
    for (let i = 0; i <= 6; i++) {
      const a = (Math.PI / 180) * (60 * (i % 6) - 30);
      ring.push([+(lon0 + (cx + R * inset * Math.cos(a)) / mx).toFixed(6), +(lat0 + (cy + R * inset * Math.sin(a)) / my).toFixed(6)]);
    }
    return {
      type: 'Feature', id,
      geometry: { type: 'Polygon', coordinates: [ring] },
      properties: { village: H.order[row[idx.village]], sales: row[idx.sales], price: row[idx.price_k], ppsf: row[idx.ppsf], change: row[idx.change_pct], lon: lon0 + cx / mx, lat: lat0 + cy / my },
    };
  });
}
const quantile = (s, p) => { const i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo); };
const nice = (v, key) => (key === 'price' ? (v >= 1000 ? Math.round(v / 50) * 50 : Math.round(v / 25) * 25) : key === 'ppsf' ? Math.round(v / 10) * 10 : key === 'change' ? Math.round(v / 5) * 5 : Math.round(v));

// Colour classes from the published values (quantiles), height from the value itself, clipped at the 98th percentile.
function encode(features, key) {
  const vals = features.map((f) => f.properties[key]).filter((v) => v != null).sort((a, b) => a - b);
  const breaks = [];
  for (let i = 1; i < RAMP.length; i++) breaks.push(nice(quantile(vals, i / RAMP.length), key));
  const lo = vals[0], hi = quantile(vals, 0.98);
  let top = null;
  features.forEach((f) => {
    const v = f.properties[key];
    f.properties.v = v;
    f.properties.h = v == null ? 0 : 70 + 1500 * Math.pow(Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1))), 0.9);
    if (v != null && (!top || v > top.properties.v)) top = f;
  });
  return { breaks, lo, hi, top, n: vals.length };
}

function style(origin) {
  const tiles = [`${origin}/atlas/tiles/{z}/{x}/{y}.pbf`];
  // Width by rank (1 expressway ... 7 path) at z10, z12 and z16; the zoom curve must be the outermost expression.
  const W = { 1: [1.6, 9], 2: [1.3, 8], 3: [1, 7], 4: [0.8, 6], 5: [0.6, 5], 6: [0.4, 2.6], 7: [0.3, 1.2] };
  const byRank = (i, f) => ['match', ['get', 'k'], ...Object.entries(W).flatMap(([k, w]) => [+k, f(w)]), 0.5];
  const roadW = ['interpolate', ['exponential', 1.6], ['zoom'], 10, byRank(0, (w) => w[0] * 0.45), 12, byRank(0, (w) => w[0]), 16, byRank(0, (w) => w[1])];
  return {
    version: 8,
    sources: {
      base: { type: 'vector', tiles, minzoom: 8, maxzoom: 14, bounds: [FRAME[0][0], FRAME[0][1], FRAME[1][0], FRAME[1][1]] },
      // Everything east of the tile frame is open lake, so the water carries on past the data.
      frame: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[FRAME[0], [FRAME[1][0], FRAME[0][1]], FRAME[1], [FRAME[0][0], FRAME[1][1]], FRAME[0]]] } } },
      farlake: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-87.65, 41.6], [-86.6, 41.6], [-86.6, 42.8], [-87.65, 42.8], [-87.65, 41.6]]] } } },
    },
    sky: { 'sky-color': '#08111F', 'horizon-color': '#0B1626', 'fog-color': '#08111F', 'fog-ground-blend': 0.6, 'horizon-fog-blend': 0.5, 'sky-horizon-blend': 0.5, 'atmosphere-blend': 0 },
    layers: [
      { id: 'night', type: 'background', paint: { 'background-color': '#08111F' } },
      { id: 'land', type: 'fill', source: 'frame', paint: { 'fill-color': '#0F1D31' } },
      { id: 'green', type: 'fill', source: 'base', 'source-layer': 'green', paint: { 'fill-color': ['match', ['get', 'k'], ['golf', 'fairway'], '#13263C', 'bunker', '#1B2A3C', 'beach', '#1E2C3C', '#122539'], 'fill-opacity': 0.95 } },
      { id: 'water', type: 'fill', source: 'base', 'source-layer': 'water', paint: { 'fill-color': '#08111F' } },
      { id: 'water-edge', type: 'line', source: 'base', 'source-layer': 'water', filter: ['!=', ['get', 'k'], 'lake'], minzoom: 12, paint: { 'line-color': 'rgba(143,160,186,0.18)', 'line-width': 0.6 } },
      // Villages outside the seven are dimmed, so the corridor reads first.
      { id: 'others', type: 'fill', source: 'base', 'source-layer': 'places', filter: ['==', ['get', 'core'], 0], paint: { 'fill-color': '#0B1626', 'fill-opacity': 0.5 } },
      { id: 'roads-minor', type: 'line', source: 'base', 'source-layer': 'roads', filter: ['>=', ['get', 'k'], 5], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': C.ink, 'line-opacity': ['match', ['get', 'k'], 5, 0.13, 6, 0.08, 0.07], 'line-width': roadW } },
      { id: 'rail', type: 'line', source: 'base', 'source-layer': 'rail', paint: { 'line-color': C.mute, 'line-opacity': 0.4, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.5, 15, 1.4], 'line-dasharray': [3, 2] } },
      { id: 'roads-major', type: 'line', source: 'base', 'source-layer': 'roads', filter: ['<=', ['get', 'k'], 4], layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': C.ink, 'line-opacity': ['match', ['get', 'k'], 1, 0.34, 2, 0.3, 3, 0.24, 0.19], 'line-width': roadW } },
      { id: 'buildings', type: 'fill', source: 'base', 'source-layer': 'buildings', minzoom: 13,
        paint: { 'fill-color': '#22385A', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 13.6, 0.75, 16, 0.9], 'fill-outline-color': 'rgba(197,206,220,0.18)' } },
      { id: 'shore', type: 'line', source: 'base', 'source-layer': 'shore', paint: { 'line-color': C.ink, 'line-opacity': 0.42, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 15, 1.6] } },
      { id: 'bounds-other', type: 'line', source: 'base', 'source-layer': 'places', filter: ['==', ['get', 'core'], 0], paint: { 'line-color': C.mute, 'line-opacity': 0.22, 'line-width': 0.7, 'line-dasharray': [2, 2] } },
      { id: 'bounds', type: 'line', source: 'base', 'source-layer': 'places', filter: ['==', ['get', 'core'], 1], paint: { 'line-color': C.ink, 'line-opacity': 0.42, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.7, 15, 1.4] } },
      // The one gilt line: the village in focus, with a soft glow beneath it.
      { id: 'focus', type: 'line', source: 'base', 'source-layer': 'places', filter: ['==', ['get', 'name'], '__none'], paint: { 'line-color': C.ivory, 'line-opacity': 0.9, 'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.1, 15, 2] } },
    ],
  };
}

function labelEl(cls, html) { const d = document.createElement('div'); d.className = 'atlas-label ' + cls; d.innerHTML = html; return d; }

async function atlas(el) {
  const host = el.querySelector('.atlas-map'), bar = el.querySelector('.atlas-bar'), legend = el.querySelector('.atlas-legend'), cap = el.querySelector('.atlas-cap'), table = el.querySelector('.atlas-table');
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) { host.querySelector('.atlas-wait').textContent = 'This map needs WebGL, which this browser has turned off.'; return; }
  const [H, LABELS] = await load();
  const feats = hexagons(H);
  const st = { metric: METRICS[el.dataset.metric] ? el.dataset.metric : 'price', focus: el.dataset.focus || 'all' };
  const full = el.hasAttribute('data-full');
  const byName = Object.fromEntries(LABELS.map((l) => [l.name, l]));
  const camFor = (name) => {
    const l = byName[name];
    if (!l || name === 'all') return { pitch: 58, bearing: VIEW };
    return { bounds: [[l.bbox[0], l.bbox[1]], [l.bbox[2], l.bbox[3]]], pitch: 60, bearing: VIEW };
  };
  const cam0 = camFor(st.focus);

  const map = new maplibregl.Map({
    container: host, style: style(location.origin), center: [-87.79, 42.18], zoom: 10.4, pitch: cam0.pitch, bearing: cam0.bearing,
    maxBounds: [[-88.2, 41.9], [-87.4, 42.45]], minZoom: 9, maxZoom: 17.5, maxPitch: 70,
    attributionControl: false, cooperativeGestures: !full, dragRotate: true, pitchWithRotate: true, fadeDuration: 0,
    pixelRatio: Math.min(devicePixelRatio || 1, 2),
  });
  // The whole shore is seen from the lake, so the lakefront reads as a skyline; a village is framed on its own bounds.
  const fit = (name) => {
    const c = camFor(name), w = host.clientWidth || 1200, h = host.clientHeight || 700;
    if (!c.bounds) {
      // A wide frame looks in from the lake; a squarer one (beside the village list, on phones) runs the shore up the page.
      if (w / h >= 1.3) return { center: [-87.822, 42.162], zoom: 11.08 + Math.log2(w / 1240), pitch: c.pitch, bearing: c.bearing };
      return { center: [-87.786, 42.184], zoom: 10.3 + Math.log2(Math.min(w * 1.55, h * 0.9) / 560), pitch: 52, bearing: -26 };
    }
    const cam = map.cameraForBounds(c.bounds, { padding: 36, bearing: c.bearing, offset: [0, Math.round(h * 0.2)] });
    return cam ? { ...cam, pitch: c.pitch, bearing: c.bearing } : null;
  };
  { const c = fit(st.focus); if (c) map.jumpTo(c); }
  map.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · <a href="https://overturemaps.org">Overture Maps</a> · Sales: MLS, aggregated' }), 'bottom-right');
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: false, showZoom: true, showCompass: true }), 'top-right');
  host.querySelector('.atlas-wait')?.remove();

  // Picker
  const group = document.createElement('div'); group.className = 'viz-group';
  group.innerHTML = '<span class="label label--quiet">Columns show</span>';
  const picks = document.createElement('div'); picks.className = 'picks'; picks.setAttribute('role', 'group'); picks.setAttribute('aria-label', 'Columns show');
  Object.entries(METRICS).forEach(([k, m]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pick'; b.textContent = m.short; b.dataset.value = k; b.setAttribute('aria-pressed', String(k === st.metric));
    b.addEventListener('click', () => { picks.querySelectorAll('.pick').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); st.metric = k; paint(true); });
    picks.appendChild(b);
  });
  group.appendChild(picks); bar.appendChild(group);
  const reset = document.createElement('button'); reset.type = 'button'; reset.className = 'pick atlas-reset'; reset.textContent = 'Whole shore';
  reset.addEventListener('click', () => focus('all', true));
  const rg = document.createElement('div'); rg.className = 'viz-group'; rg.innerHTML = '<span class="label label--quiet">View</span>'; rg.appendChild(reset); bar.appendChild(rg);

  // Tooltip
  const tip = document.createElement('div'); tip.className = 'atlas-tip'; tip.hidden = true; host.appendChild(tip);
  const row = (k, v, on) => `<div class="r${on ? ' on' : ''}"><span>${k}</span><b>${v}</b></div>`;
  const tipHtml = (p) => `<div class="t">${p.village}</div>` +
    row('Median price', money(p.price), st.metric === 'price') + row('Per sq ft', METRICS.ppsf.fmt(p.ppsf), st.metric === 'ppsf') +
    row('Since 2019', METRICS.change.fmt(p.change), st.metric === 'change') + row('Homes sold', METRICS.sales.fmt(p.sales), st.metric === 'sales') +
    '<div class="n">One hexagon, 300 m across. Blank where too few sales to publish.</div>';

  let enc, grow = reduce ? 1 : 0, hovered = null, storyMarker = null, layout = () => {};
  const labels = [];

  map.on('load', () => {
    map.addSource('hex', { type: 'geojson', data: { type: 'FeatureCollection', features: feats } });
    map.addLayer({ id: 'hex-ghost', type: 'fill-extrusion', source: 'hex', filter: ['==', ['get', 'v'], null],
      paint: { 'fill-extrusion-color': '#2A3D5C', 'fill-extrusion-height': 14, 'fill-extrusion-opacity': 0.55 } }, 'shore');
    map.addLayer({ id: 'hex', type: 'fill-extrusion', source: 'hex', filter: ['!=', ['get', 'v'], null],
      paint: { 'fill-extrusion-color': C.cobalt, 'fill-extrusion-height': 0, 'fill-extrusion-base': 0, 'fill-extrusion-opacity': 0.94, 'fill-extrusion-vertical-gradient': true } });
    map.setLight({ anchor: 'viewport', color: '#FFF6E6', intensity: 0.42, position: [1.4, 200, 35] });
    // Village names in the brand type; the seven in Cormorant, their neighbours in quiet capitals.
    LABELS.filter((l) => l.core === 1 || NEIGHBOURS.includes(l.name)).forEach((l) => {
      const core = l.core === 1;
      const e = labelEl(core ? 'is-core' : 'is-other', core ? `<span>${l.name}</span>` : l.name);
      if (core) { e.setAttribute('role', 'button'); e.tabIndex = 0; e.setAttribute('aria-label', 'Show ' + l.name);
        const go = () => pick(l.name); e.addEventListener('click', go); e.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); go(); } }); }
      labels.push({ l, m: new maplibregl.Marker({ element: e, anchor: 'center' }).setLngLat([l.lon, l.lat]).addTo(map) });
    });
    const water = new maplibregl.Marker({ element: labelEl('is-water', 'Lake Michigan'), anchor: 'center' }).setLngLat([-87.70, 42.20]).addTo(map);
    // Names never collide or get cut by the frame: a village name steps down or up a line to clear the one
    // before it; a neighbour's name that would collide or be clipped is hidden, and on a narrow frame they all are.
    const sizes = labels.map(({ m }) => [m.getElement().offsetWidth / 2 + 4, m.getElement().offsetHeight / 2 + 1]);
    const edges = layout = () => {
      const w = host.clientWidth, h = host.clientHeight, narrow = w < 560, placed = [];
      const hits = (r) => placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
      // The story plate is placed first, so names step around it rather than under it.
      const plate = storyMarker && storyMarker.getElement().querySelector('span');
      if (plate) { const q = map.project(storyMarker.getLngLat()), b = q.y - 122; placed.push([q.x - 1, b - plate.offsetHeight, q.x - 1 + plate.offsetWidth, b]); }
      labels.forEach(({ l, m }, i) => {
        const e = m.getElement(), [hw, hh] = sizes[i], p = map.project([l.lon, l.lat]);
        const box = (dx, dy) => [p.x - hw + dx, p.y - hh + dy, p.x + hw + dx, p.y + hh + dy];
        const out = (r) => r[0] < 0 || r[2] > w || r[1] < 0 || r[3] > h;
        if (l.core === 1) {
          // Try a line down or up; failing that, slide left of whatever is in the way (the plate hangs to the right).
          let mv = [0, 0];
          for (const dy of [0, 2 * hh, -2 * hh, 4 * hh, -4 * hh]) {
            const r = box(0, dy), q = placed.find((z) => r[0] < z[2] && r[2] > z[0] && r[1] < z[3] && r[3] > z[1]);
            if (!q) { mv = [0, dy]; break; }
            const dx = q[0] - r[2] - 4;
            if (dy === 0 && dx > -2 * hw && !hits(box(dx, 0))) { mv = [dx, 0]; break; }
          }
          e.firstChild.style.transform = mv[0] || mv[1] ? `translate(${mv[0]}px, ${mv[1]}px)` : '';
          const r = box(mv[0], mv[1]); e.style.visibility = out(r) ? 'hidden' : ''; if (!out(r)) placed.push(r);
        } else {
          const r = box(0, 0), show = !narrow && !out(r) && !hits(r);
          e.style.visibility = show ? '' : 'hidden'; if (show) placed.push(r);
        }
      });
      const we = water.getElement(), wp = map.project(water.getLngLat()), ww = we.offsetWidth / 2;
      we.style.visibility = (wp.x - ww < 0 || wp.x + ww > w || wp.y < 0 || wp.y > h) ? 'hidden' : '';
    };
    map.on('move', edges); edges();
    paint(false);
    setFocus(el.dataset.mark || st.focus);
    // Columns rise once, when the map is first in view.
    if (!reduce) {
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); rise(); } }, { threshold: 0.25 });
      io.observe(host);
    }
  });

  function rise() {
    const t0 = performance.now(), dur = 1600;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); grow = 1 - Math.pow(1 - k, 3); heights(); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  // Columns are drawn in metres: shorter as you zoom in, so a single village never turns into a wall.
  const heights = () => map.getLayer('hex') && map.setPaintProperty('hex', 'fill-extrusion-height',
    ['interpolate', ['linear'], ['zoom'], 10.5, ['*', ['get', 'h'], grow], 13, ['*', ['get', 'h'], grow * 0.42], 16, ['*', ['get', 'h'], grow * 0.16]]);

  function paint(animate) {
    if (!map.getSource('hex')) return;   // picked before the map loaded: the load handler paints with st.metric
    const m = METRICS[st.metric];
    enc = encode(feats, m.key);
    map.getSource('hex').setData({ type: 'FeatureCollection', features: feats });
    const step = ['step', ['get', 'v'], RAMP[0]]; enc.breaks.forEach((b, i) => step.push(b, RAMP[i + 1]));
    // A fall in price is the contrasting side: slate, not a depth of cobalt.
    const fell = m.key === 'change' ? feats.filter((f) => f.properties.v != null && f.properties.v < 0).length : 0;
    const fill = fell ? ['case', ['<', ['get', 'v'], 0], C.slateDim, step] : step;
    map.setPaintProperty('hex', 'fill-extrusion-color', ['case', ['boolean', ['feature-state', 'hover'], false], '#FFFFFF', fill]);
    if (animate && !reduce) { grow = 0; rise(); } else heights();
    // Legend
    const sw = RAMP.map((c, i) => `<i style="background:${c}" title="${i === 0 ? 'under ' + m.fmt(enc.breaks[0]) : i === RAMP.length - 1 ? m.fmt(enc.breaks[i - 1]) + ' and over' : m.fmt(enc.breaks[i - 1]) + ' to ' + m.fmt(enc.breaks[i])}"></i>`).join('');
    const neg = fell ? ` · <i class="neg" style="background:${C.slateDim}"></i>${fell} fell` : '';
    legend.innerHTML = `<span class="label label--quiet">${m.label} · ${m.window}${neg}</span><span class="ramp">${sw}</span>` +
      `<span class="ticks">${[enc.lo, ...enc.breaks, Math.max(...feats.map((f) => f.properties.v ?? -Infinity))].map((v, i) => `<span style="left:${(i / RAMP.length) * 100}%">${m.fmt(v)}</span>`).join('')}</span>`;
    story();
    caption();
  }
  // The story mark: the tallest column in view (the shore, or the village in focus), ringed in gilt, named on a hairline.
  function story() {
    const m = METRICS[st.metric];
    const pool = feats.filter((f) => f.properties.v != null && (st.focus === 'all' || f.properties.village === st.focus));
    if (storyMarker) { storyMarker.remove(); storyMarker = null; }
    if (!pool.length) return;
    const p = pool.reduce((a, b) => (b.properties.v > a.properties.v ? b : a)).properties;
    const s = labelEl('is-story', `<i></i><span><b>${m.fmt(p.v)}</b>${m.story}<br>${p.village}</span>`);
    storyMarker = new maplibregl.Marker({ element: s, anchor: 'center' }).setLngLat([p.lon, p.lat]).addTo(map);
    layout();
  }

  function caption() {
    const m = METRICS[st.metric], inV = st.focus !== 'all' ? feats.filter((f) => f.properties.village === st.focus) : feats;
    const pub = inV.filter((f) => f.properties.v != null).sort((a, b) => b.properties.v - a.properties.v);
    const sales = inV.reduce((s, f) => s + f.properties.sales, 0);
    const where = st.focus === 'all' ? 'the seven villages' : st.focus;
    const lead = pub[0] ? `The ${m.story.toLowerCase()} in ${where}: <b>${m.fmt(pub[0].properties.v)}</b>${st.focus === 'all' ? ' in ' + pub[0].properties.village : ''}.` : '';
    cap.innerHTML = `${lead} ${inV.length.toLocaleString('en-US')} hexagons hold <b>${sales.toLocaleString('en-US')}</b> single-family sales in ${where} since December 2016; ` +
      `${pub.length.toLocaleString('en-US')} have enough recent sales to show ${m.label.toLowerCase()}. ` +
      `Each hexagon is 300 m across and is shown only when five or more homes sold in it; no single sale is mapped. ` +
      `Data as of <b>${day(H.asof)}</b> · Source: MLS · Basemap: OpenStreetMap contributors, Overture Maps.`;
    if (table) {
      const top = pub.slice(0, 10);
      table.innerHTML = `<summary class="label label--quiet">Table: the ten highest hexagons, ${m.short.toLowerCase()}</summary>` +
        `<table class="viz-table"><thead><tr><th>Rank</th><th>Village</th><th>${m.short}</th><th>Homes sold</th></tr></thead><tbody>` +
        top.map((f, i) => `<tr><td>${i + 1}</td><th scope="row">${f.properties.village}</th><td>${m.fmt(f.properties.v)}</td><td>${f.properties.sales}</td></tr>`).join('') + '</tbody></table>';
    }
  }

  function setFocus(name) {
    const f = name && name !== 'all' ? name : '__none';
    map.setFilter('focus', ['==', ['get', 'name'], f]);
    labels.forEach(({ l, m }) => m.getElement().classList.toggle('is-on', l.name === name));
    reset.setAttribute('aria-pressed', String(name === 'all'));
  }
  function focus(name, fly) {
    st.focus = name; setFocus(name); story(); caption();
    const cam = fit(name);
    if (cam) map[fly && !reduce ? 'flyTo' : 'jumpTo']({ ...cam, duration: 1800, essential: true });
  }
  // A village picked on the map tells the page (the coast panel listens), and the page can steer the map.
  function pick(name) { focus(name, true); el.dispatchEvent(new CustomEvent('atlas:pick', { bubbles: true, detail: name })); }
  el.addEventListener('atlas:focus', (e) => { if (e.detail && e.detail !== st.focus) focus(e.detail, true); });

  map.on('mousemove', 'hex', (e) => {
    const f = e.features && e.features[0]; if (!f) return;
    if (hovered !== null && hovered !== f.id) map.setFeatureState({ source: 'hex', id: hovered }, { hover: false });
    hovered = f.id; map.setFeatureState({ source: 'hex', id: hovered }, { hover: true });
    map.getCanvas().style.cursor = 'pointer';
    tip.innerHTML = tipHtml(f.properties); tip.hidden = false;
    const w = host.clientWidth, x = e.point.x, y = e.point.y;
    tip.style.left = Math.min(x + 16, w - 236) + 'px'; tip.style.top = Math.max(8, y - 20) + 'px';
  });
  map.on('mouseleave', 'hex', () => {
    if (hovered !== null) map.setFeatureState({ source: 'hex', id: hovered }, { hover: false });
    hovered = null; tip.hidden = true; map.getCanvas().style.cursor = '';
  });
  map.on('click', 'hex', (e) => { const f = e.features && e.features[0]; if (f && matchMedia('(hover: none)').matches) { tip.innerHTML = tipHtml(f.properties); tip.hidden = false; tip.style.left = '8px'; tip.style.top = '8px'; } });
  new ResizeObserver(() => map.resize()).observe(host);
  el.classList.add('is-ready');
}

export function mount(els) { els.forEach((el) => atlas(el).catch((err) => { console.error(err); const w = el.querySelector('.atlas-wait'); if (w) w.textContent = 'The map could not load right now.'; })); }

// Interactive market visualizations for patrick.realestate.
// Apache ECharts (tree-shaken), loaded only when a chart nears the viewport.
// Data: /data/history.json (monthly record, 2008 onward; tools/sync_history.py) and the live
// daily_snapshots table (March 2026 onward). /data/budget.json and /data/eras.json are aggregates of
// MLS closed sales baked by tools/build_market_extras.py. Nothing here is hand-typed.
import * as echarts from 'echarts/core';
import { LineChart, ScatterChart, HeatmapChart, BarChart, CustomChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, DataZoomComponent, MarkLineComponent, MarkAreaComponent, MarkPointComponent, VisualMapComponent, GraphicComponent, AriaComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
echarts.use([LineChart, ScatterChart, HeatmapChart, BarChart, CustomChart, GridComponent, TooltipComponent, DataZoomComponent, MarkLineComponent, MarkAreaComponent, MarkPointComponent, VisualMapComponent, GraphicComponent, AriaComponent, CanvasRenderer]);

// Brand chart tokens, night values (BRAND.md v2.1). The only hues are cobalt and Mystic Navy with their tints:
// cobalt #6499E8 (the favorable side, the year in focus), cobalt-soft #246EE2, cobalt-faint #0047AB (fills only),
// slate #C5CEDC (the contrasting side) and muted #97A3B8 for context. Gold marks only the one story mark in each chart,
// with a soft glow on screen; never a fill, never on other marks. No teal, no clay (Patrick, 2026-12-06).
const C = { navy0: '#0B1626', navy1: '#13273F', navy2: '#1A3150', gold: '#C2A265', pale: '#E3CF9F', ink: '#F3EDE2', ivory: '#F7F3EA', cobalt: '#6499E8', soft: '#246EE2', faint: '#0047AB', slate: '#C5CEDC', mute: '#97A3B8', hair: 'rgba(243,237,226,.16)', grid: 'rgba(243,237,226,.07)' };
const SANS = "Jost, system-ui, sans-serif", MONO = "Jost, sans-serif", SERIF = "'Cormorant Garamond', Georgia, serif";
const VILLAGES = ['Lake Bluff', 'Lake Forest', 'Highland Park', 'Glencoe', 'Winnetka', 'Kenilworth', 'Wilmette'];
// North to south, seven depths of the one cobalt hue, computed at a constant OKLCH hue (258) so none drifts to periwinkle.
const HUE = { 'Lake Bluff': '#D1E3FD', 'Lake Forest': '#B9D3F9', 'Highland Park': '#9CC0F5', 'Glencoe': '#81ACED', 'Winnetka': '#6499E8', 'Kenilworth': '#4385E5', 'Wilmette': '#246EE2' };
// Where the seven villages are drawn as lines or circles, Lake Forest (the office's village) is the gilt story mark.
const STAR = 'Lake Forest', hue = (v) => (v === STAR ? C.gold : HUE[v]);
// Sequential (heat grids): navy rising through the cobalts to ivory, the same depths as the Atlas map.
const MOLTEN = ['#1A3150', '#0047AB', '#246EE2', '#6499E8', '#9CC0F5', '#D1E3FD', '#F7F3EA'];
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
const glow = (hex, blur, a) => ({ shadowBlur: blur, shadowColor: rgba(hex, a == null ? 0.65 : a) });
const fade = (hex, top, bottom) => new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: rgba(hex, top) }, { offset: 1, color: rgba(hex, bottom || 0) }]);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = () => innerWidth < 700;

const money = (v) => (v == null ? '–' : v === 0 ? '$0' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : '$' + Math.round(v / 1e3) + 'K');
const METRICS = {
  price:  { label: 'Median sale price', short: 'Median price', fmt: money, live: 'trailing30_median_price' },
  closed: { label: 'Closed sales per month', short: 'Closed sales', fmt: (v) => (v == null ? '–' : String(Math.round(v))), live: 'trailing30_closed_sales', count: true },
  // No nightly extension: the nightly table counts inventory differently from the monthly record (see docs/REDESIGN-2026-11.md).
  supply: { label: 'Months of supply', short: 'Supply', fmt: (v) => (v == null ? '–' : v.toFixed(1) + ' mo') },
  dom:    { label: 'Median days on market', short: 'Days on market', fmt: (v) => (v == null ? '–' : Math.round(v) + ' days'), live: 'trailing30_median_dom' },
  ppsf:   { label: 'Median price per square foot', short: 'Price per sq ft', fmt: (v) => (v == null ? '–' : '$' + Math.round(v)), live: 'trailing30_median_ppsf' },
  pct:    { label: 'Sale price as a share of original asking', short: 'Sale to original', fmt: (v) => (v == null ? '–' : v.toFixed(1) + '%') },
  active: { label: 'Homes for sale', short: 'For sale', fmt: (v) => (v == null ? '–' : String(Math.round(v))), count: true },
};
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (m) => MON[+m.slice(5, 7) - 1] + ' ' + m.slice(0, 4);

// ── data ────────────────────────────────────────────────────────────────
let _hist, _live;
const history = () => (_hist = _hist || fetch('/data/history.json').then((r) => { if (!r.ok) throw new Error('history ' + r.status); return r.json(); }));
const SUPA = 'https://itupjrknklzvmmqicuyc.supabase.co/rest/v1/', KEY = 'sb_publishable_fQnZLJnaC-dAHBuGBHJgjQ_RUHCe_7S';
const LIVE_COLS = 'village,snapshot_date,trailing30_median_price,trailing30_closed_sales,months_supply,trailing30_median_dom,trailing30_median_ppsf,homes_for_sale';
const live = () => (_live = _live || (window.NS && window.NS.snapshots ? window.NS.snapshots() :
  fetch(SUPA + 'daily_snapshots?select=' + LIVE_COLS + '&scope=eq.all&order=snapshot_date.desc&limit=6000', { headers: { apikey: KEY, Authorization: 'Bearer ' + KEY } }).then((r) => (r.ok ? r.json() : [])))
  .then((rows) => {
    const by = {};
    (rows || []).forEach((r) => { (by[r.village] = by[r.village] || []).push(r); });
    Object.values(by).forEach((a) => a.sort((p, q) => (p.snapshot_date < q.snapshot_date ? -1 : 1)));
    return by;
  }).catch(() => ({})));

const roll = (a, n, min) => a.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - n + 1); j <= i; j++) if (a[j] != null) { s += a[j]; c++; } return c >= (min || Math.ceil(n / 2)) ? s / c : null; });
const rollSum = (a, n) => a.map((_, i) => { if (i < n - 1) return null; let s = 0; for (let j = i - n + 1; j <= i; j++) s += a[j] || 0; return s; });

// ── shared pieces ───────────────────────────────────────────────────────
const tip = () => ({ backgroundColor: 'rgba(11,22,38,.96)', borderColor: 'rgba(194,162,101,.55)', borderWidth: 1, padding: [10, 12], textStyle: { color: C.ink, fontFamily: SANS, fontSize: 12.5 }, extraCssText: 'border-radius:2px;box-shadow:0 12px 40px rgba(0,0,0,.45);max-width:260px;white-space:normal;', confine: true });
const axisText = () => ({ color: C.mute, fontFamily: MONO, fontSize: small() ? 10 : 11 });
const row = (color, name, val) => `<div style="display:flex;gap:10px;align-items:baseline;justify-content:space-between"><span><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${color};margin-right:7px"></i>${name}</span><b style="font:500 12.5px ${MONO}">${val}</b></div>`;
const head = (t, sub) => `<div style="font:500 10px ${MONO};letter-spacing:.14em;text-transform:uppercase;color:${C.ink};margin-bottom:6px">${t}${sub ? ` <span style="color:${C.mute}">· ${sub}</span>` : ''}</div>`;

function picks(host, label, options, current, onPick) {
  const wrap = document.createElement('div'); wrap.className = 'viz-group';
  const cap = document.createElement('span'); cap.className = 'label label--quiet'; cap.textContent = label; wrap.appendChild(cap);
  const g = document.createElement('div'); g.className = 'picks'; g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
  options.forEach(([value, text]) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pick'; b.textContent = text; b.dataset.value = value;
    b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => { g.querySelectorAll('.pick').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); onPick(value); });
    g.appendChild(b);
  });
  wrap.appendChild(g); host.appendChild(wrap);
  return { set(v) { g.querySelectorAll('.pick').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.value === v))); } };
}
function make(el, dprCap) {
  const plot = el.querySelector('.viz-plot');
  const chart = echarts.init(plot, null, { renderer: 'canvas', devicePixelRatio: Math.min(window.devicePixelRatio || 1, dprCap || 3) });
  new ResizeObserver(() => chart.resize()).observe(plot);
  el.classList.add('is-ready');
  return chart;
}
const base = () => ({ animation: !reduce, animationDuration: 900, animationEasing: 'cubicOut', textStyle: { fontFamily: SANS }, aria: { enabled: true, decal: { show: false } } });

// ── 1. The long record: monthly history with the live tail ─────────────
async function historyChart(el) {
  const bar = el.querySelector('.viz-bar'), cap = el.querySelector('.viz-cap');
  const st = { village: el.dataset.village || 'Lake Forest', metric: el.dataset.metric || 'price', span: el.dataset.span || 'all' };
  const locked = el.hasAttribute('data-lock-village');
  const [h, lv] = await Promise.all([history(), live()]);
  const chart = make(el);
  const x = h.months.map((m) => m + '-15');
  const lastMonth = h.months[h.months.length - 1];
  const seam = (() => { const d = new Date(lastMonth + '-01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); return d.toISOString().slice(0, 10); })();

  // Daily figures (trailing 30 days), lightly smoothed, for one village.
  const liveSeries = (v, key) => {
    const f = METRICS[key].live, rows = (lv[v] || []).filter((r) => r.snapshot_date >= seam);
    if (!f || !rows.length) return [];
    const vals = roll(rows.map((r) => (r[f] == null ? null : +r[f])), 7, 3);
    return rows.map((r, i) => [r.snapshot_date, vals[i]]).filter((p) => p[1] != null);
  };
  // The months since the settled record ends, read from the last nightly figure in each month,
  // so the 12-month trend carries through to today on the same footing.
  const sinceSeam = (v, key) => {
    const f = METRICS[key].live, byM = {}; if (!f) return [];
    (lv[v] || []).forEach((r) => { if (r.snapshot_date >= seam && r[f] != null && +r[f] > 0) byM[r.snapshot_date.slice(0, 7)] = [r.snapshot_date, +r[f]]; });
    return Object.keys(byM).sort().map((m) => byM[m]);
  };
  function render() {
    const M = METRICS[st.metric], all = st.village === 'all', list = all ? VILLAGES : [st.village];
    const series = []; let end = x[x.length - 1], latest = null;
    list.forEach((v, n) => {
      const ext = sinceSeam(v, st.metric), xs = x.concat(ext.map((e) => e[0])), raw = h.villages[v][st.metric].concat(ext.map((e) => e[1]));
      const trend = roll(raw, 12, 6), cut = x.length - 1, star = all && v === STAR, color = all ? hue(v) : C.cobalt, pts = xs.map((d, i) => [d, trend[i]]);
      if (xs[xs.length - 1] > end) end = xs[xs.length - 1];
      const mark = n === 0 ? { silent: true, symbol: 'none', lineStyle: { color: C.mute, type: [3, 5], width: 1, opacity: 0.55 }, label: { color: C.mute, fontFamily: MONO, fontSize: 9.5, formatter: 'NIGHTLY DATA BEGINS', position: 'insideEndTop', distance: 6 }, data: [{ xAxis: seam }] } : undefined;
      if (all) {
        series.push({ id: 'trend-' + v, name: v, type: 'line', data: pts, showSymbol: false, smooth: 0.25, connectNulls: true, lineStyle: { width: star ? 1.5 : 1.15, color, ...(star ? glow(C.gold, 9, 0.7) : {}) }, itemStyle: { color }, z: star ? 4 : 3, markLine: mark,
          endLabel: { show: true, formatter: v, color, fontFamily: SANS, fontWeight: star ? 500 : 400, fontSize: small() ? 10 : 11.5, distance: 6 }, emphasis: { focus: 'series', lineStyle: { width: 2.4 } }, blur: { lineStyle: { opacity: 0.14 } } });
      } else {
        series.push({ id: 'raw', name: 'Month', type: 'line', data: xs.map((d, i) => [d, raw[i]]), showSymbol: false, connectNulls: true, lineStyle: { width: 1, color: C.mute, opacity: 0.4 }, itemStyle: { color: C.mute }, z: 1 });
        let pk = -1; trend.slice(0, cut + 1).forEach((t, k) => { if (t != null && (pk < 0 || t > trend[pk])) pk = k; });
        const peak = pk >= 0 ? { symbol: 'circle', symbolSize: 9, itemStyle: { color: C.gold, borderColor: C.navy0, borderWidth: 2, ...glow(C.gold, 10, 0.7) }, label: { show: true, position: 'top', distance: 10, align: pk > xs.length * 0.78 ? 'right' : pk < xs.length * 0.22 ? 'left' : 'center', color: C.pale, fontFamily: SANS, fontSize: 10.5, letterSpacing: 1, formatter: () => (st.metric === 'price' || st.metric === 'ppsf' ? 'TREND PEAK' : 'TREND HIGH') + ' · ' + M.fmt(trend[pk]) + ' · ' + monthLabel(h.months[pk]).toUpperCase() }, data: [{ coord: [xs[pk], trend[pk]] }] } : undefined;
        series.push({ id: 'trend-' + v, name: '12-month trend', type: 'line', data: pts.slice(0, cut + 1), showSymbol: false, smooth: 0.25, connectNulls: true, lineStyle: { width: 2.2, color: C.cobalt }, itemStyle: { color: C.cobalt }, z: 3, markLine: mark, markPoint: peak,
          areaStyle: { color: fade(C.faint, 0.5, 0) } });
        if (ext.length) series.push({ id: 'ext-' + v, name: '12-month trend', type: 'line', data: pts.slice(cut), showSymbol: false, smooth: 0.25, lineStyle: { width: 2.2, color: C.cobalt, type: [6, 4] }, itemStyle: { color: C.cobalt }, z: 4 });
        const lvs = liveSeries(v, st.metric);
        if (lvs.length) { latest = lvs[lvs.length - 1];
          series.push({ id: 'live-' + v, name: 'Nightly, trailing 30 days', type: 'line', data: lvs, showSymbol: false, smooth: 0.3, lineStyle: { width: 1.4, color: C.ivory, opacity: 0.85 }, itemStyle: { color: C.ivory }, z: 5,
            markPoint: { symbol: 'circle', symbolSize: 11, itemStyle: { color: C.ivory, borderColor: C.navy0, borderWidth: 2 }, label: { show: true, position: 'top', distance: 8, color: C.ink, fontFamily: MONO, fontSize: 11, formatter: () => M.fmt(latest[1]) }, data: [{ coord: latest }] } }); }
      }
    });
    const back = { '10y': 10, '5y': 5, '2y': 2 }[st.span];
    const from = st.span === 'live' ? seam : back ? (() => { const d = new Date(end + 'T00:00:00Z'); d.setUTCFullYear(d.getUTCFullYear() - back); return d.toISOString().slice(0, 10); })() : x[0];
    chart.setOption({ ...base(),
      grid: { left: 6, right: all ? (small() ? 82 : 104) : (small() ? 22 : 40), top: 26, bottom: 62, containLabel: true },
      xAxis: { type: 'time', axisLine: { lineStyle: { color: C.hair } }, axisTick: { show: false }, axisLabel: { ...axisText(), hideOverlap: true }, splitLine: { show: false } },
      yAxis: { type: 'value', scale: true, axisLabel: { ...axisText(), formatter: (v) => M.fmt(v) }, splitLine: { lineStyle: { color: C.grid } } },
      tooltip: { ...tip(), trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: C.ink, width: 1, opacity: 0.35 } },
        formatter: (ps) => { ps = ps.filter((p) => p.value[1] != null); if (!ps.length) return ''; const d = ps[0].value[0], nightly = String(ps[0].seriesId).startsWith('live');
          const when = nightly ? new Date(d + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : monthLabel(d);
          return head(when, nightly ? 'nightly' : d >= seam ? 'from nightly data' : 'monthly record') + ps.sort((a, b) => b.value[1] - a.value[1]).map((p) => row(p.color, p.seriesName, M.fmt(p.value[1]))).join(''); } },
      dataZoom: [{ type: 'inside', filterMode: 'none', startValue: from, endValue: end, zoomOnMouseWheel: 'shift' },
        { type: 'slider', filterMode: 'none', startValue: from, endValue: end, height: 20, bottom: 14, borderColor: 'transparent', backgroundColor: 'rgba(26,49,80,.55)', fillerColor: 'rgba(243,237,226,.08)', handleSize: '120%', handleStyle: { color: C.mute, borderColor: C.mute }, moveHandleSize: 0, brushSelect: false, showDataShadow: false,
          textStyle: { color: C.mute, fontFamily: MONO, fontSize: 10 }, labelFormatter: (v) => new Date(v).getUTCFullYear() }],
      series }, { notMerge: true });
    if (all) {   // direct labels at the line ends: spread them so none overlap
      const ends = series.map((q) => { const last = [...q.data].reverse().find((d) => d[1] != null); return { id: q.id, y: last ? chart.convertToPixel({ yAxisIndex: 0 }, last[1]) : null }; }).filter((e) => e.y != null).sort((a, b) => a.y - b.y);
      const gap = small() ? 12 : 14; const placed = ends.map((e) => e.y);
      for (let n = 1; n < placed.length; n++) if (placed[n] - placed[n - 1] < gap) placed[n] = placed[n - 1] + gap;
      const shift = (placed[placed.length - 1] - ends[ends.length - 1].y) / 2;
      chart.setOption({ series: ends.map((e, n) => ({ id: e.id, endLabel: { offset: [0, placed[n] - shift - e.y] } })) });
    }
    el.querySelector('.viz-plot').setAttribute('aria-label', `${M.label}, ${all ? 'all seven villages' : st.village}, ${monthLabel(h.months[0])} to today.${latest ? ' Latest nightly figure: ' + M.fmt(latest[1]) + '.' : ''}`);
    if (cap) cap.innerHTML = `<b>${M.label}${all ? ', seven villages' : ', ' + st.village}.</b> ${all ? 'Each line is a 12-month trend of the monthly record' : 'The cobalt line is a 12-month trend of the monthly record'}, ${monthLabel(h.months[0])} to ${monthLabel(lastMonth)}${METRICS[st.metric].live ? ', carried to today with the nightly MLS figures' + (all ? '' : ' (dashed)') : ''}${all ? '; Lake Forest is the gilt line' : '; the thin line is each month, and gilt marks the trend\'s high'}. Detached single-family homes. Source: MRED. Drag the handles to change the period.`;
  }
  const opts = Object.keys(METRICS).filter((k) => k !== 'active').map((k) => [k, METRICS[k].short]);
  picks(bar, 'Measure', opts, st.metric, (v) => { st.metric = v; render(); });
  if (!locked) picks(bar, 'Village', [['all', 'All seven'], ...VILLAGES.map((v) => [v, v])], st.village, (v) => { st.village = v; render(); });
  picks(bar, 'Period', [['all', 'Since 2008'], ['10y', '10 years'], ['5y', '5 years'], ['2y', '2 years'], ['live', 'Live']], st.span, (v) => { st.span = v; render(); });
  render();
}

// ── 2. Eighteen years in motion: supply against price, village by village ─
async function motionChart(el) {
  const bar = el.querySelector('.viz-bar'), cap = el.querySelector('.viz-cap');
  const h = await history();
  const chart = make(el, 1.5);
  const T = (m) => Math.sqrt(Math.max(0, m));                      // square-root scale: room for today's tight market and for 2009
  const data = {}; let yMax = 0;
  VILLAGES.forEach((v) => { const s = h.villages[v]; data[v] = { x: roll(s.supply, 12, 9), y: roll(s.price, 12, 9), n: rollSum(s.closed, 12) }; data[v].y.forEach((p) => { if (p > yMax) yMax = p; }); });
  const first = 11, N = h.months.length; let i = first, timer = null;
  const ticks = [0, 1, 2, 4, 6, 9, 12, 18, 24, 36], xMax = T(36);
  const frame = (k) => {
    const pts = VILLAGES.filter((v) => data[v].x[k] != null && data[v].y[k] != null).map((v) => ({ name: v, value: [T(Math.min(36, data[v].x[k])), data[v].y[k], data[v].n[k] || 0, data[v].x[k]], itemStyle: { color: hue(v), ...(v === STAR ? glow(C.gold, 12, 0.7) : {}) } }));
    // Two villages that sit close together take their names on opposite sides, so the names never collide.
    const placed = [];
    pts.slice().sort((a, b) => b.value[1] - a.value[1]).forEach((p) => {
      const used = placed.filter((q) => Math.abs(q.value[1] - p.value[1]) < yMax * 0.06 && Math.abs(q.value[0] - p.value[0]) < xMax * 0.14).map((q) => q.label.position);
      p.label = { position: !used.includes('right') ? 'right' : !used.includes('left') ? 'left' : 'bottom' }; placed.push(p); });
    return pts; };
  const trail = (v, k) => { const out = []; for (let j = Math.max(first, k - 24); j <= k; j += 2) if (data[v].x[j] != null && data[v].y[j] != null) out.push([T(Math.min(36, data[v].x[j])), data[v].y[j]]); return out; };
  const size = (val) => Math.max(9, Math.sqrt(val[2]) * (small() ? 1.25 : 1.9));
  const yearStyle = (k) => ({ text: h.months[k].slice(0, 4), fontFamily: 'Cormorant Garamond, Georgia, serif', fontWeight: 300, fontSize: small() ? 72 : 150, fill: 'rgba(243,237,226,.06)' });
  chart.setOption({ ...base(), aria: { enabled: false }, animationDurationUpdate: reduce ? 0 : 200, animationEasingUpdate: 'linear',
    grid: { left: 8, right: small() ? 18 : 34, top: 34, bottom: 46, containLabel: true },
    xAxis: { type: 'value', min: 0, max: xMax, name: 'Months of supply  →  more homes than buyers', nameLocation: 'middle', nameGap: 30, nameTextStyle: { color: C.mute, fontFamily: MONO, fontSize: 10 },
      axisLine: { lineStyle: { color: C.hair } }, splitLine: { show: false }, axisTick: { customValues: ticks.map(T), lineStyle: { color: C.hair } }, axisLabel: { ...axisText(), customValues: ticks.map(T), formatter: (v) => String(Math.round(v * v)) } },
    yAxis: { type: 'value', min: 0, max: Math.ceil(yMax / 5e5) * 5e5, axisLabel: { ...axisText(), formatter: money }, splitLine: { lineStyle: { color: C.grid } } },
    tooltip: { ...tip(), trigger: 'item', formatter: (p) => (p.seriesId !== 'dots' ? '' : head(p.name, monthLabel(h.months[i])) + row(hue(p.name), 'Median price', money(p.value[1])) + row(hue(p.name), 'Months of supply', p.value[3].toFixed(1)) + row(hue(p.name), 'Closed, 12 months', String(p.value[2]))) },
    graphic: [{ id: 'year', type: 'text', right: small() ? 18 : 46, bottom: small() ? 64 : 76, silent: true, z: 0, style: yearStyle(i) }],
    series: [
      { id: 'bands', type: 'scatter', data: [], silent: true, markArea: { silent: true, label: { color: C.mute, fontFamily: MONO, fontSize: small() ? 8.5 : 10, position: 'insideTop', distance: 8 },
        data: [[{ xAxis: 0, name: small() ? "SELLER'S" : "SELLER'S MARKET", itemStyle: { color: fade(C.faint, 0.22, 0.02) } }, { xAxis: T(4) }], [{ xAxis: T(4), name: small() ? '' : 'BALANCED', itemStyle: { color: fade(C.ivory, 0.045, 0) } }, { xAxis: T(6) }], [{ xAxis: T(6), name: small() ? "BUYER'S" : "BUYER'S MARKET", itemStyle: { color: fade(C.slate, 0.08, 0.01) } }, { xAxis: xMax }]] },
        markLine: { silent: true, symbol: 'none', label: { show: false }, lineStyle: { color: rgba(C.ink, 0.16), type: 'solid', width: 1 }, data: [{ xAxis: T(4) }, { xAxis: T(6) }] } },
      ...VILLAGES.map((v) => ({ id: 't-' + v, type: 'line', zlevel: 1, data: trail(v, i), showSymbol: false, silent: true, animation: false, lineStyle: { color: hue(v), width: 1.4, opacity: 0.5, cap: 'round' }, z: 2 })),
      { id: 'dots', type: 'scatter', zlevel: 1, data: frame(i), symbolSize: size, z: 5, itemStyle: { opacity: 0.95, borderColor: 'rgba(11,22,38,.6)', borderWidth: 1 },
        label: { show: true, formatter: (p) => p.name, position: 'right', distance: 6, color: C.ink, fontFamily: SANS, fontSize: small() ? 10 : 11.5, textBorderColor: C.navy0, textBorderWidth: 3 }, emphasis: { scale: 1.15 } },
    ] });
  // controls
  const wrap = document.createElement('div'); wrap.className = 'viz-scrub';
  wrap.innerHTML = `<button type="button" class="viz-play" aria-label="Play from 2008"><span aria-hidden="true">▶</span></button><input type="range" min="${first}" max="${N - 1}" value="${i}" step="1" aria-label="Month"><output class="viz-when"></output>`;
  bar.appendChild(wrap);
  const btn = wrap.querySelector('.viz-play'), rng = wrap.querySelector('input'), when = wrap.querySelector('output');
  let shownYear = h.months[i].slice(0, 4);
  const go = (k) => { i = k; rng.value = String(k); when.textContent = monthLabel(h.months[k]); rng.setAttribute('aria-valuetext', monthLabel(h.months[k]));
    const opt = { series: [...VILLAGES.map((v) => ({ id: 't-' + v, data: trail(v, k) })), { id: 'dots', data: frame(k) }] };
    const y = h.months[k].slice(0, 4); if (y !== shownYear) { shownYear = y; opt.graphic = [{ id: 'year', style: yearStyle(k) }]; }
    chart.setOption(opt, { lazyUpdate: true, silent: true }); };
  const stop = () => { clearInterval(timer); timer = null; btn.firstElementChild.textContent = '▶'; btn.setAttribute('aria-label', 'Play from 2008'); };
  const play = () => { if (i >= N - 1) go(first); btn.firstElementChild.textContent = '❚❚'; btn.setAttribute('aria-label', 'Pause');
    timer = setInterval(() => { if (i >= N - 1) return stop(); go(Math.min(N - 1, i + 2)); }, reduce ? 320 : 200); };
  btn.addEventListener('click', () => (timer ? stop() : play()));
  rng.addEventListener('input', () => { stop(); go(+rng.value); });
  // On a desktop the eighteen years play once when the chart is first seen. On phones, and with reduced motion,
  // it opens on the latest month and plays when asked, so nothing moves or works the processor uninvited.
  const auto = !reduce && matchMedia('(min-width: 900px) and (pointer: fine)').matches;
  go(auto ? first : N - 1);
  if (cap) cap.innerHTML = `<b>How to read it.</b> Each circle is a village, Lake Forest in gilt; its size is the number of homes sold in the prior twelve months. Left means fewer homes for sale relative to demand. Up means a higher median price. Values are twelve-month averages of the monthly record, ${monthLabel(h.months[0])} to ${monthLabel(h.months[N - 1])}. Detached single-family homes. Source: MRED.`;
  // Plays once when first seen; always stops when it leaves the screen.
  let played = false;
  new IntersectionObserver((es) => { const on = es[0].isIntersecting; if (on && !played && auto) { played = true; setTimeout(() => { if (!timer) play(); }, 600); } else if (!on && timer) stop(); }, { threshold: 0.5 }).observe(el);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
}

// ── 3. The year's rhythm: month by year ────────────────────────────────
async function seasonsChart(el) {
  const bar = el.querySelector('.viz-bar'), cap = el.querySelector('.viz-cap');
  const st = { village: el.dataset.village || 'Lake Forest', metric: el.dataset.metric || 'closed' };
  const h = await history();
  const chart = make(el);
  const years = [...new Set(h.months.map((m) => m.slice(0, 4)))];
  function render() {
    const M = METRICS[st.metric], s = h.villages[st.village][st.metric], cells = [], byMonth = MON.map(() => []); let lo = Infinity, hi = -Infinity;
    h.months.forEach((m, k) => { const v = s[k]; if (v == null) return; const yi = years.indexOf(m.slice(0, 4)), mi = +m.slice(5, 7) - 1; cells.push([mi, yi, v]); if (v < lo) lo = v; if (v > hi) hi = v; if (+m.slice(0, 4) < +years[years.length - 1]) byMonth[mi].push(v); });
    const avg = byMonth.map((a) => (a.length ? a.reduce((p, q) => p + q, 0) / a.length : null));
    const sorted = cells.map((c) => c[2]).sort((a, b) => a - b), p95 = sorted[Math.floor(sorted.length * 0.96)];
    const peak = avg.indexOf(Math.max(...avg)), trough = avg.indexOf(Math.min(...avg));
    chart.setOption({ ...base(),
      grid: [{ left: 44, right: small() ? 8 : 20, top: 8, height: 64 }, { left: 44, right: small() ? 8 : 20, top: 92, bottom: 58 }],
      xAxis: [{ gridIndex: 0, type: 'category', data: MON, show: false }, { gridIndex: 1, type: 'category', data: MON, position: 'top', axisLine: { show: false }, axisTick: { show: false }, axisLabel: { ...axisText(), interval: 0, formatter: (v) => (small() ? v[0] : v) }, splitArea: { show: false } }],
      yAxis: [{ gridIndex: 0, type: 'value', show: false, scale: st.metric !== 'closed' }, { gridIndex: 1, type: 'category', data: years, inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { ...axisText(), interval: small() ? 1 : 0 } }],
      tooltip: { ...tip(), formatter: (p) => (p.seriesId === 'avg' ? head(MON[p.dataIndex], 'average since ' + years[0]) + row(p.dataIndex === peak ? C.gold : C.cobalt, M.short, M.fmt(p.value)) : head(MON[p.value[0]] + ' ' + years[p.value[1]], st.village) + row(typeof p.color === 'string' ? p.color : C.cobalt, M.short, M.fmt(p.value[2]))) },
      visualMap: { type: 'continuous', seriesIndex: 1, min: Math.floor(lo), max: Math.ceil(p95), calculable: false, orient: 'horizontal', left: 'center', bottom: 6, itemWidth: 10, itemHeight: small() ? 150 : 220, text: [M.fmt(p95), M.fmt(lo)], textStyle: { color: C.mute, fontFamily: MONO, fontSize: 10 },
        inRange: { color: MOLTEN } },
      series: [{ id: 'avg', type: 'bar', xAxisIndex: 0, yAxisIndex: 0, barWidth: '62%',
          data: avg.map((v, k) => (k === peak ? { value: v, itemStyle: { color: C.cobalt, borderColor: C.gold, borderWidth: 1.5, ...glow(C.gold, 9, 0.6) },
            label: { show: true, position: 'top', distance: 4, color: C.pale, fontFamily: SANS, fontSize: 10, letterSpacing: 1, formatter: () => 'PEAK' } } : v)),
          itemStyle: { color: fade(C.soft, 0.85, 0.3), borderRadius: 0 } },
        { id: 'heat', type: 'heatmap', xAxisIndex: 1, yAxisIndex: 1, data: cells, itemStyle: { borderColor: C.navy0, borderWidth: small() ? 1 : 2, borderRadius: 0 }, emphasis: { itemStyle: { borderColor: C.ink, borderWidth: 1.5 } }, progressive: 0 }] }, { notMerge: true });
    el.querySelector('.viz-plot').setAttribute('aria-label', `${M.label} by month and year, ${st.village}. Highest on average in ${MON[peak]}, lowest in ${MON[trough]}.`);
    if (cap) cap.innerHTML = `<b>${st.village}: ${M.label.toLowerCase()}.</b> On average since ${years[0]}, ${MON[peak]} is the ${st.metric === 'dom' ? 'slowest' : 'highest'} month and ${MON[trough]} the ${st.metric === 'dom' ? 'fastest' : 'lowest'}. The bars show the average for each month, the peak ringed in gilt; each square is one month, deeper cobalt for less and ivory for the most. A closing follows its accepted offer, so demand peaks earlier than these dates suggest. Detached single-family homes. Source: MRED.`;
  }
  picks(bar, 'Measure', [['closed', 'Closed sales'], ['price', 'Median price'], ['dom', 'Days on market'], ['pct', 'Sale to original']], st.metric, (v) => { st.metric = v; render(); });
  picks(bar, 'Village', VILLAGES.map((v) => [v, v]), st.village, (v) => { st.village = v; render(); });
  render();
}

// ── 4. The record: every published sale, by year and price ─────────────
function recordChart(el) {
  const cap = el.querySelector('.viz-cap'), bar = el.querySelector('.viz-bar');
  const sales = JSON.parse(el.querySelector('script[type="application/json"]').textContent);
  const chart = make(el);
  const tier = +el.dataset.tier || 2500000, st = { side: 'all' };
  const years = sales.map((s) => s.year), y0 = Math.min(...years), y1 = Math.max(...years);
  const jit = (s, k) => { const same = sales.filter((q) => q.year === s.year); const n = same.length, j = same.indexOf(s); return s.year + (n === 1 ? 0 : (j / (n - 1) - 0.5) * 0.62); };
  // A lollipop timeline: each sale rises from the $1M floor to its price; the gilt line marks the trophy tier.
  const SIDE = { listing: ['Listing side', C.cobalt], buyer: ['Buyer side', C.slate], both: ['Both sides', C.ivory] };
  const FLOOR = 1000000, rad = (s) => 5 + Math.sqrt(s.price / 1e6) * (small() ? 2.6 : 4);
  function render() {
    const list = sales.filter((s) => st.side === 'all' || s.side === st.side);
    const stem = (params, api) => {
      const s = list[params.dataIndex], top = api.coord([api.value(0), api.value(1)]), foot = api.coord([api.value(0), FLOOR]), col = SIDE[s.side][1], hot = s.price >= tier;
      return { type: 'line', shape: { x1: foot[0], y1: foot[1], x2: top[0], y2: top[1] + rad(s) },
        style: { stroke: new echarts.graphic.LinearGradient(0, 1, 0, 0, [{ offset: 0, color: rgba(col, 0) }, { offset: 1, color: rgba(col, hot ? 0.85 : 0.45) }]), lineWidth: hot ? 1.6 : 1 }, silent: true };
    };
    chart.setOption({ ...base(),
      grid: { left: 6, right: small() ? 14 : 30, top: 30, bottom: 12, containLabel: true },
      xAxis: { type: 'value', min: y0 - 1, max: y1 + 1, interval: 1, axisLine: { lineStyle: { color: C.hair } }, axisTick: { show: false }, splitLine: { show: false }, axisLabel: { ...axisText(), formatter: (v) => (v >= y0 && v <= y1 ? String(v) : '') } },
      yAxis: { type: 'value', min: FLOOR, axisLabel: { ...axisText(), formatter: money }, splitLine: { lineStyle: { color: C.grid } } },
      tooltip: { ...tip(), trigger: 'item', formatter: (p) => { const s = p.data && p.data.s; if (!s) return ''; return head(s.address, s.town) + row(SIDE[s.side][1], 'Closed ' + s.year, '$' + s.price.toLocaleString('en-US')) + `<div style="color:${C.mute};margin-top:4px">${s.side_label}${s.rank ? `<br>No. ${s.rank} of ${s.n} ${s.town} sales in ${s.year}${s.ytd ? ' to date' : ''}` : ''}${s.href ? '<br><span style="color:' + C.ink + '">Select to open the story</span>' : ''}</div>`; } },
      series: [
        { id: 'stems', type: 'custom', renderItem: stem, data: list.map((s) => [jit(s), s.price]), silent: true, z: 2, animationDuration: 1100 },
        ...Object.keys(SIDE).map((k) => ({ id: k, name: SIDE[k][0], type: 'scatter', z: 3, data: list.filter((s) => s.side === k).map((s) => { const hot = s.price >= tier, col = SIDE[k][1];
          return { value: [jit(s), s.price], s, symbolSize: rad(s) * 2, itemStyle: { color: hot ? col : rgba(col, 0.5), borderColor: s.href ? C.ivory : rgba(C.navy0, 0.8), borderWidth: s.href ? 1.5 : 1 } }; }),
          emphasis: { scale: 1.25, itemStyle: { borderColor: C.ink, borderWidth: 1.5 } },
          markLine: k === 'listing' ? { silent: true, symbol: 'none', lineStyle: { color: C.gold, width: 1.5, type: [3, 5], opacity: 0.95, ...glow(C.gold, 8, 0.6) }, label: { formatter: 'TROPHY TIER · ' + money(tier) + ' AND ABOVE', color: C.pale, fontFamily: MONO, fontSize: small() ? 8.5 : 10, letterSpacing: 1, position: 'insideStartTop' }, data: [{ yAxis: tier }] } : undefined }))] }, { notMerge: true });
  }
  chart.on('click', (p) => { if (p.data && p.data.s && p.data.s.href) location.href = p.data.s.href; });
  chart.getZr().on('mousemove', (e) => { chart.getZr().setCursorStyle(e.target ? 'pointer' : 'default'); });
  picks(bar, 'Representation', [['all', 'All'], ['listing', 'Listing side'], ['buyer', 'Buyer side'], ['both', 'Both sides']], 'all', (v) => { st.side = v; render(); });
  const key = document.createElement('ul'); key.className = 'viz-key'; key.setAttribute('aria-hidden', 'true');
  key.innerHTML = Object.keys(SIDE).map((k) => `<li><i style="background:${SIDE[k][1]}"></i>${SIDE[k][0]}</li>`).join(''); el.querySelector('.viz-plot').before(key);
  render();
  const total = sales.reduce((a, s) => a + s.price, 0), top = sales.filter((s) => s.price >= tier).length;
  el.querySelector('.viz-plot').setAttribute('aria-label', `${sales.length} closed sales of one million dollars and above, ${y0} to ${y1}; ${top} at ${money(tier)} and above. The full list follows.`);
  if (cap) cap.innerHTML = `<b>${sales.length} closed sales of $1,000,000 and above, ${y0} to ${y1}.</b> ${top} at ${money(tier)} and above; ${money(total)} in total. Each stem rises from $1,000,000 to the sale price; size follows price, and sales at the gilt line and above are drawn in full colour. Circles ringed in ivory open the full story of the sale.`;
}


// ── 5. What a budget buys: one figure against seven villages ───────────
let _budget; const budgetData = () => (_budget = _budget || fetch('/data/budget.json').then((r) => { if (!r.ok) throw new Error('budget ' + r.status); return r.json(); }));
async function budgetChart(el) {
  const bar = el.querySelector('.viz-bar'), cap = el.querySelector('.viz-cap'), plot = el.querySelector('.viz-plot');
  const d = await budgetData();
  const chart = make(el);
  const V = d.order, G = d.grid, X = (p) => Math.log2(p / 5e5), MIN_N = 5;
  let gi = G.indexOf(+el.dataset.budget || 1500000); if (gi < 0) gi = 10;
  const asof = new Date(d.asof + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const sits = (v) => { const below = d.villages[v].g[gi][0], n = d.villages[v].n; if (below >= n) return { p: 100, t: 'Above every sale', s: 'Top' }; if (below <= 0) return { p: 0, t: 'Below every sale', s: 'Below' }; const p = Math.max(1, Math.min(99, Math.round((below / n) * 100))); return { p, t: `Above ${p}% of sales`, s: `${p}%` }; };
  const acres = (a) => (a >= 1 ? `${(+a.toFixed(1)).toString()} acres` : `${a.toFixed(2)} acre`);

  // The readout is a real table: the chart shows the shape, the table carries the figures.
  const table = document.createElement('table'); table.className = 'viz-table';
  table.innerHTML = '<caption class="vh">What this budget buys in each village</caption><thead><tr><th scope="col">Village</th><th scope="col">Where it sits</th><th scope="col">Sold near this price</th><th scope="col">Typical home</th><th scope="col">Days to contract</th><th scope="col">At or above asking</th></tr></thead><tbody></tbody>';
  plot.after(table); const body = table.querySelector('tbody');

  const strips = V.map((name, i) => ({ name, value: [i, ...d.villages[name].q.map(X)] }));
  const renderItem = (params, api) => {
    const k = api.value(0), y = api.coord([0, k])[1], x = (j) => api.coord([api.value(j), k])[0];
    const band = Math.max(10, Math.min(24, api.size([0, 1])[1] * 0.4)), lr = (a, b) => new echarts.graphic.LinearGradient(0, 0, 1, 0, [{ offset: 0, color: a }, { offset: 0.5, color: b }, { offset: 1, color: a }]);
    return { type: 'group', children: [
      { type: 'rect', shape: { x: x(1), y: y - 0.5, width: x(7) - x(1), height: 1 }, style: { fill: lr(rgba(C.ink, 0.12), rgba(C.ink, 0.5)) } },
      { type: 'rect', shape: { x: x(2), y: y - band * 0.3, width: x(6) - x(2), height: band * 0.6 }, style: { fill: lr(rgba(C.ink, 0.06), rgba(C.ink, 0.2)) } },
      { type: 'rect', shape: { x: x(3), y: y - band / 2, width: x(5) - x(3), height: band }, style: { fill: lr(rgba(C.faint, 0.75), rgba(C.soft, 0.95)) } },
      { type: 'rect', shape: { x: x(4) - 1, y: y - band * 0.8, width: 2, height: band * 1.6 }, style: { fill: C.ivory, stroke: C.navy0, lineWidth: 1 } }] };
  };
  chart.setOption({ ...base(),
    grid: { left: 8, right: small() ? 18 : 34, top: 34, bottom: 8, containLabel: true },
    xAxis: { type: 'value', min: -1, max: 4.3, interval: 1, position: 'bottom', axisLine: { lineStyle: { color: C.hair } }, axisTick: { show: false }, splitLine: { lineStyle: { color: C.grid } }, axisLabel: { ...axisText(), showMaxLabel: false, formatter: (v) => (Number.isInteger(v) ? money(5e5 * Math.pow(2, v)) : '') } },   // a log scale: each step doubles the price
    yAxis: { type: 'category', data: V, inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: C.ink, fontFamily: SANS, fontSize: small() ? 11.5 : 13, margin: small() ? 10 : 16 } },
    tooltip: { ...tip(), trigger: 'item', formatter: (p) => { const v = d.villages[p.name]; if (!v) return ''; const s = sits(p.name), c = v.g[gi];
      return head(p.name, `${v.n} sales`) + row(C.soft, 'Middle half', `${money(v.q[2])} to ${money(v.q[4])}`) + row(C.ink, 'Median', money(v.q[3])) + row(C.gold, money(G[gi]), s.t.replace(' of sales', '')) + `<div style="color:${C.mute};margin-top:4px">${c[1]} sold within 15% of ${money(G[gi])}</div>`; } },
    series: [{ id: 'strip', type: 'custom', renderItem, data: strips, encode: { x: [1, 2, 3, 4, 5, 6, 7], y: 0 }, z: 2 },
      { id: 'mark', type: 'scatter', z: 4, data: [], symbol: 'circle', itemStyle: { color: C.gold, borderColor: C.navy0, borderWidth: 1.5, ...glow(C.gold, 10, 0.6) }, label: { show: true, color: C.ink, fontFamily: MONO, fontSize: small() ? 10 : 11.5, distance: 7, backgroundColor: 'rgba(11,22,38,.88)', padding: [4, 7], borderRadius: 2 }, animationDurationUpdate: reduce ? 0 : 420 }] }, { notMerge: true });

  let ctl;
  function update() {
    const b = G[gi], bx = X(b), flip = bx > X(2600000);
    chart.setOption({ series: [{ id: 'mark',
      data: V.map((name, i) => { const s = sits(name), near = d.villages[name].g[gi][1]; return { name, value: [bx, i], symbolSize: small() ? 9 + Math.min(9, Math.sqrt(near)) : 11 + Math.min(16, Math.sqrt(near) * 1.5), label: { position: flip ? 'left' : 'right', formatter: small() ? s.s : s.t.replace(' of sales', '') } }; }),
      markLine: { silent: true, symbol: 'none', animation: false, lineStyle: { color: C.gold, width: 1.5, type: [4, 4], opacity: 0.95, ...glow(C.gold, 8, 0.6) }, label: { formatter: money(b), color: C.pale, fontFamily: MONO, fontSize: 12, fontWeight: 500, position: 'start', distance: 8 }, data: [{ xAxis: bx }] } }] });
    body.innerHTML = V.map((name) => { const v = d.villages[name], c = v.g[gi], s = sits(name), ok = c[1] >= MIN_N;
      const home = ok ? [c[2] ? c[2].toLocaleString('en-US') + ' sq ft' : '', c[3] ? acres(c[3]) : '', c[4] ? 'built ' + c[4] : ''].filter(Boolean).join(' · ') : (c[1] ? 'Too few sales to say' : 'None sold near this price');
      return `<tr><th scope="row">${name}</th><td data-th="Where it sits"><b>${s.t}</b></td><td data-th="Sold near this price">${c[1]}</td><td data-th="Typical home">${home}</td><td data-th="Days to contract">${ok ? c[5] : '–'}</td><td data-th="At or above asking">${ok ? `${c[6]} of ${c[1]}` : '–'}</td></tr>`; }).join('');
    const hi = V.slice().sort((p, q) => sits(q).p - sits(p).p), top = hi[0], low = hi[hi.length - 1];
    plot.setAttribute('aria-label', `A budget of ${money(b)} against closed sales in seven villages. ${top}: ${sits(top).t.toLowerCase()}. ${low}: ${sits(low).t.toLowerCase()}. The table that follows gives each village.`);
    if (cap) cap.innerHTML = `<b>${money(b)} sits highest in ${top} (${sits(top).t.toLowerCase()}) and lowest in ${low} (${sits(low).t.toLowerCase()}).</b> Each bar is a village's closed sales: the thin line runs from the 5th to the 95th percentile, the cobalt block is the middle half, the ivory tick the median. The gilt marker grows with the number of sales near the budget. &ldquo;Typical home&rdquo; is the median of sales within 15 percent of the budget, shown where at least ${MIN_N} sold. Detached single-family homes closed in the ${d.months} months to ${asof}. Source: MRED.`;
    if (ctl) { ctl.rng.value = gi; ctl.out.textContent = money(b); ctl.rng.setAttribute('aria-valuetext', money(b)); ctl.quick.set(String(b)); }
  }
  const set = (k) => { gi = Math.max(0, Math.min(G.length - 1, k)); update(); };

  const wrap = document.createElement('div'); wrap.className = 'viz-scrub viz-scrub--plain';
  wrap.innerHTML = `<span class="label label--quiet" id="budget-l">Budget</span><input type="range" min="0" max="${G.length - 1}" step="1" value="${gi}" aria-labelledby="budget-l"><output class="viz-when"></output>`;
  bar.appendChild(wrap);
  const quick = picks(bar, 'Jump to', [800000, 1000000, 1500000, 2000000, 3000000, 5000000].map((b) => [String(b), money(b)]), String(G[gi]), (v) => set(G.indexOf(+v)));
  ctl = { rng: wrap.querySelector('input'), out: wrap.querySelector('output'), quick };
  ctl.rng.addEventListener('input', () => set(+ctl.rng.value));
  chart.getZr().on('click', (e) => { const pt = chart.convertFromPixel({ gridIndex: 0 }, [e.offsetX, e.offsetY]); if (!pt) return; const p = 5e5 * Math.pow(2, pt[0]); let best = 0; G.forEach((g, k) => { if (Math.abs(Math.log(g / p)) < Math.abs(Math.log(G[best] / p))) best = k; }); set(best); });
  addEventListener('resize', () => update(), { passive: true });
  update();
}

// ── 6. When the shore was built: homes by decade, village by village ───
let _eras; const erasData = () => (_eras = _eras || fetch('/data/eras.json').then((r) => { if (!r.ok) throw new Error('eras ' + r.status); return r.json(); }));
async function erasChart(el) {
  const bar = el.querySelector('.viz-bar'), cap = el.querySelector('.viz-cap'), plot = el.querySelector('.viz-plot');
  const d = await erasData();
  const chart = make(el);
  const st = { village: el.dataset.village || 'all', metric: el.dataset.metric || 'homes' }, MIN_N = 5;
  const D = d.decades, name = (y) => (y <= 1870 ? 'Before 1880' : y + 's'), tick = (y) => (y <= 1870 ? (small() ? '<1880' : 'Before 1880') : small() ? String(y) : y + 's');
  const key = document.createElement('ul'); key.className = 'viz-key'; key.setAttribute('aria-hidden', 'true');
  key.innerHTML = d.order.map((v) => `<li><i style="background:${HUE[v]}"></i>${v}</li>`).join(''); plot.before(key);
  function render() {
    const names = st.village === 'all' ? d.order : [st.village], all = st.village === 'all', homes = st.metric === 'homes';
    key.hidden = !(all && homes);
    if (all && !homes) {            // seven villages by sixteen decades reads best as a grid
      const cells = [], vals = [];
      d.order.forEach((v, r) => D.forEach((_, k) => { const c = d.villages[v].d[k]; if (c[1] >= MIN_N) { cells.push({ value: [k, r, c[2] * 1000], n: c[1] }); vals.push(c[2] * 1000); } }));
      vals.sort((a, b) => a - b);
      // On the light top of the ramp the figure is set in navy, so it reads on every square.
      const vTop = vals[Math.floor(vals.length * 0.95)];
      cells.forEach((c) => { if ((c.value[2] - vals[0]) / (vTop - vals[0] || 1) > 0.45) c.label = { color: C.navy0, textBorderWidth: 0 }; });
      chart.setOption({ ...base(),
        grid: { left: 6, right: small() ? 8 : 18, top: 10, bottom: 56, containLabel: true },
        xAxis: { type: 'category', data: D.map(tick), axisLine: { show: false }, axisTick: { show: false }, axisLabel: { ...axisText(), interval: small() ? 2 : 0, hideOverlap: true }, splitArea: { show: false } },
        yAxis: { type: 'category', data: d.order, inverse: true, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: C.ink, fontFamily: SANS, fontSize: small() ? 11 : 13 } },
        tooltip: { ...tip(), formatter: (p) => head(d.order[p.value[1]], 'built ' + name(D[p.value[0]]).toLowerCase()) + row(p.color, 'Median sale', money(p.value[2])) + `<div style="color:${C.mute};margin-top:4px">${p.data.n} sales in the past ${d.recent_months} months</div>` },
        visualMap: { type: 'continuous', min: vals[0], max: vals[Math.floor(vals.length * 0.95)], calculable: false, orient: 'horizontal', left: 'center', bottom: 6, itemWidth: 10, itemHeight: small() ? 150 : 220, text: [money(vals[Math.floor(vals.length * 0.95)]) + '+', money(vals[0])], textStyle: { color: C.mute, fontFamily: MONO, fontSize: 10 }, inRange: { color: MOLTEN } },
        series: [{ id: 'grid', type: 'heatmap', data: cells, itemStyle: { borderColor: C.navy0, borderWidth: small() ? 1 : 2, borderRadius: 0 }, emphasis: { itemStyle: { borderColor: C.ink, borderWidth: 1.5 } }, progressive: 0,
          label: { show: !small(), formatter: (p) => money(p.value[2]), fontFamily: MONO, fontSize: 10, color: '#F3EDE2', textBorderColor: 'rgba(11,22,38,.75)', textBorderWidth: 2 } }] }, { notMerge: true });
      let best = null; cells.forEach((c) => { if (!best || c.value[2] > best.value[2]) best = c; });
      const lead = `The highest median belongs to ${d.order[best.value[1]]} homes built in the ${name(D[best.value[0]])}: ${money(best.value[2])} across ${best.n} sales.`;
      plot.setAttribute('aria-label', `Median sale price by village and decade built. ${lead}`);
      if (cap) cap.innerHTML = `<b>${lead}</b> Each square is the median price of homes from that decade sold in the past ${d.recent_months} months; a blank square means fewer than ${MIN_N} sold. Detached single-family homes. Source: MRED.`;
      return;
    }
    const val = (v, k) => { const c = d.villages[v].d[k]; return homes ? c[0] : c[1] >= MIN_N ? c[2] * 1000 : null; };
    const series = names.map((v) => (homes || !all
      ? { id: v, name: v, type: 'bar', stack: homes ? 'a' : undefined, barMaxWidth: 54, emphasis: { focus: 'series' }, blur: { itemStyle: { opacity: 0.25 } },
          data: D.map((_, k) => { const y = val(v, k); if (all || y == null) return y; const top = Math.max(...D.map((__, j) => val(v, j) || 0)); return y === top ? { value: y, itemStyle: { color: C.cobalt, borderColor: C.gold, borderWidth: 1.5, ...glow(C.gold, 9, 0.6) } } : y; }),
          itemStyle: all ? { color: HUE[v], borderColor: C.navy0, borderWidth: 0.6, borderRadius: 0 } : { color: fade(C.cobalt, 0.9, 0.35), borderRadius: 0 } }
      : { id: v, name: v, type: 'line', data: D.map((_, k) => val(v, k)), connectNulls: false, smooth: 0.25, symbol: 'circle', symbolSize: 6, showSymbol: true, lineStyle: { color: HUE[v], width: 2 }, itemStyle: { color: HUE[v] }, emphasis: { focus: 'series' } }));
    chart.setOption({ ...base(),
      grid: { left: 6, right: small() ? 10 : 22, top: 22, bottom: 6, containLabel: true },
      xAxis: { type: 'category', data: D.map(tick), axisLine: { lineStyle: { color: C.hair } }, axisTick: { show: false }, axisLabel: { ...axisText(), interval: small() ? 2 : 0, hideOverlap: true } },
      yAxis: { type: 'value', axisLabel: { ...axisText(), formatter: homes ? (v) => v.toLocaleString('en-US') : money }, splitLine: { lineStyle: { color: C.grid } } },
      tooltip: { ...tip(), trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(243,237,226,.05)' } }, formatter: (ps) => { const k = ps[0].dataIndex; let tot = 0;
        const rows = names.map((v) => { const c = d.villages[v].d[k]; tot += c[0]; const sw = all ? HUE[v] : C.cobalt; return homes ? (c[0] ? row(sw, v, c[0].toLocaleString('en-US')) : '') : row(sw, v, c[1] >= MIN_N ? `${money(c[2] * 1000)} <span style="color:${C.mute};font-weight:400">· ${c[1]}</span>` : `<span style="color:${C.mute};font-weight:400">${c[1] || 'no'} sale${c[1] === 1 ? '' : 's'}</span>`); }).join('');
        return head('Built ' + name(D[k]).toLowerCase(), homes ? 'homes' : 'median · sales') + rows + (homes && all ? `<div style="border-top:1px solid ${C.hair};margin-top:6px;padding-top:6px">${row('transparent', 'All seven', tot.toLocaleString('en-US'))}</div>` : ''); } },
      series }, { notMerge: true });
    // The sentence under the chart is computed from the same figures.
    const sum = D.map((_, k) => names.reduce((a, v) => a + d.villages[v].d[k][0], 0)), total = sum.reduce((a, b) => a + b, 0);
    const order = sum.map((n, k) => [n, k]).sort((a, b) => b[0] - a[0]), pre1950 = Math.round((sum.filter((_, k) => D[k] < 1950).reduce((a, b) => a + b, 0) / total) * 100);
    let dear = null; if (!all) D.forEach((_, k) => { const c = d.villages[st.village].d[k]; if (c[1] >= MIN_N && (!dear || c[2] > dear[2])) dear = [k, c[1], c[2]]; });
    const where = all ? 'Across the seven villages' : 'In ' + st.village;
    const lead = `${where}, the ${name(D[order[0][1]])} built the most homes that still trade (${order[0][0].toLocaleString('en-US')}), then the ${name(D[order[1][1]])} (${order[1][0].toLocaleString('en-US')}). ${pre1950}% were built before 1950.`;
    plot.setAttribute('aria-label', `${homes ? 'Homes by decade built' : 'Median sale price by decade built'}, ${all ? 'seven villages' : st.village}. ${lead}`);
    if (cap) cap.innerHTML = `<b>${lead}</b>${dear ? ` Homes from the ${name(D[dear[0]])} have sold for the most lately: a ${money(dear[2] * 1000)} median across ${dear[1]} sales.` : ''} A home is counted once if it has sold since ${d.since}; homes that have not changed hands since then are not in the count. Prices are the median of sales in the past ${d.recent_months} months, shown where at least ${MIN_N} sold. Detached single-family homes. Source: MRED.`;
  }
  picks(bar, 'Show', [['homes', 'Homes built'], ['price', 'What they sell for now']], st.metric, (v) => { st.metric = v; render(); });
  picks(bar, 'Village', [['all', 'All seven'], ...VILLAGES.map((v) => [v, v])], st.village, (v) => { st.village = v; render(); });
  render();
}

const KINDS = { history: historyChart, motion: motionChart, seasons: seasonsChart, record: recordChart, budget: budgetChart, eras: erasChart };
export function mount(els) {
  els.forEach((el) => {
    if (el.dataset.vizOn) return; el.dataset.vizOn = '1';
    const run = KINDS[el.dataset.viz]; if (!run) return;
    Promise.resolve().then(() => run(el)).catch((err) => { el.classList.add('is-failed'); const c = el.querySelector('.viz-cap'); if (c) c.textContent = 'The chart could not load. Call or write and I will send the figures.'; console.warn('viz', el.dataset.viz, err); });
  });
}

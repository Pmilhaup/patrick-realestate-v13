/* Intelligence data layer — extracted verbatim from v11 intelligence.html (proven in production). */
const SUPA = {
  URL: 'https://itupjrknklzvmmqicuyc.supabase.co',
  KEY: 'sb_publishable_fQnZLJnaC-dAHBuGBHJgjQ_RUHCe_7S'
};

const VILLAGES = ['North Shore','Glencoe','Highland Park','Kenilworth','Lake Bluff','Lake Forest','Wilmette','Winnetka'];

const CUTOFF_DATE = '2026-03-01';

const KPIS = [
  { id:'median_price',   label:'Median Price',         help:'Median closed-sale price.',                          metric:'median_sale_price',          fmt:'money',  invert:false },
  { id:'units_sold',     label:'Closed Sales',          help:'Number of closed transactions.',                     metric:'closed_sales',               fmt:'int',    invert:false },
  { id:'dom',            label:'Days on Market',        help:'Median days on market for closed sales.',            metric:'median_dom',                 fmt:'int',    invert:true  },
  { id:'sp_lp',          label:'Sale to Original List', help:'Sale price as % of original list price.',            metric:'median_sp_lp_ratio',         fmt:'pct',    invert:false },
  { id:'new_listings',   label:'New Listings',          help:'Newly listed properties.',                           metric:'new_listings',               fmt:'int',    invert:false },
  { id:'inventory_ratio',label:'Inventory Ratio',       help:'Active inventory / new listings.',                   metric:'inventory_to_new_ratio',     fmt:'dec1',   invert:false },
  { id:'absorption',     label:'Absorption Rate',       help:'Closed ÷ Active. >25% favors sellers.',              metric:'absorption_rate',            fmt:'pct01',  invert:false },
  { id:'months_supply',  label:'Months of Supply',      help:'Active inventory at current pace.',                  metric:'months_supply',              fmt:'dec1',   invert:true  },
  { id:'ppsf_reduc',     label:'Price per Sq Ft',       help:'Median sale price per finished sqft.',               metric:'median_price_per_sqft',      fmt:'money0', invert:false },
  { id:'pending',        label:'Pending Sales',         help:'Under contract count.',                              metric:'under_contract',             fmt:'int',    invert:false },
  { id:'r7_contracts',   label:'7-day Contract Pace',   help:'Pending velocity, last 7 days.',                     metric:'pending_last_7_days',        fmt:'int',    invert:false }
];

const FMT = {
  money:  v => v==null?'—':'$'+Number(v).toLocaleString(undefined,{maximumFractionDigits:0}),
  money0: v => v==null?'—':'$'+Number(v).toLocaleString(undefined,{maximumFractionDigits:0}),
  int:    v => v==null?'—':Number(v).toLocaleString(undefined,{maximumFractionDigits:0}),
  pct:    v => v==null?'—':Number(v).toFixed(1)+'%',
  pct01:  v => v==null?'—':(Number(v)*100).toFixed(1)+'%',
  ratio:  v => v==null?'—':Number(v).toFixed(2)+'×',
  dec1:   v => v==null?'—':Number(v).toFixed(1)
};

async function supaFetch(path, params={}) {
  const url = new URL(SUPA.URL + '/rest/v1/' + path);
  Object.entries(params).forEach(([k,v]) => url.searchParams.append(k,v));
  const r = await fetch(url, { headers: { apikey: SUPA.KEY, Authorization: 'Bearer ' + SUPA.KEY }});
  if (!r.ok) throw new Error('supabase '+r.status);
  return r.json();
}

async function supaRpc(name, body={}) {
  const r = await fetch(SUPA.URL + '/rest/v1/rpc/' + name, {
    method: 'POST',
    headers: { apikey: SUPA.KEY, Authorization: 'Bearer ' + SUPA.KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new Error('supabase rpc '+r.status);
  return r.json();
}

async function loadVillageSeries(village, scope) {
  if (village === 'North Shore') {
    return supaFetch('mv_market_intelligence', {
      select: 'village,scope,d,source,metric,value',
      'village': 'in.(' + VILLAGES.filter(v=>v!=='North Shore').map(v=>`"${v}"`).join(',') + ')',
      'scope': 'in.(all,luxury)',
      order: 'd.asc', limit: 250000
    });
  }
  return supaFetch('mv_market_intelligence', {
    select: 'village,scope,d,source,metric,value',
    village: `eq.${village}`, 'scope': 'in.(all,luxury)',
    order: 'd.asc', limit: 250000
  });
}

function aggregateNorthShore(rows, scopeFilter) {
  const SUMS = new Set(['closed_sales','new_listings','under_contract','active_inventory','pending_last_7_days']);
  const buckets = {};
  for (const r of rows) {
    if (r.source === 'mls_daily' && r.scope !== scopeFilter) continue;
    const key = r.d + '|' + r.metric + '|' + r.source;
    if (!buckets[key]) buckets[key] = [];
    buckets[key].push(Number(r.value));
  }
  const out = [];
  for (const key in buckets) {
    const [d, metric, source] = key.split('|');
    const arr = buckets[key].filter(v => !isNaN(v));
    if (!arr.length) continue;
    const v = SUMS.has(metric) ? arr.reduce((a,b)=>a+b,0) : (arr.sort((a,b)=>a-b)[Math.floor(arr.length/2)]);
    out.push({ d, source, metric, value: v });
  }
  return out;
}

function indexByMetric(rows, scopeFilter) {
  const data = {};
  for (const r of rows) {
    if (r.source === 'mls_daily' && r.scope !== scopeFilter) continue;
    if (r.source === 'infosparks' && r.scope !== 'all') continue;
    if (!data[r.metric]) data[r.metric] = [];
    data[r.metric].push({ d: r.d, source: r.source, value: Number(r.value) });
  }
  for (const m in data) data[m].sort((a,b)=>a.d.localeCompare(b.d));
  return data;
}

function rollingMean(series, days) {
  const out = []; let sum = 0; const q = []; const ms = days * 86400000;
  for (let i = 0; i < series.length; i++) {
    const t = new Date(series[i].d+'T00:00:00Z').getTime();
    q.push({ t, v: series[i].value }); sum += series[i].value;
    while (q.length && t - q[0].t > ms) { sum -= q[0].v; q.shift(); }
    out.push({ d: series[i].d, value: sum / q.length });
  }
  return out;
}

function linearInterpolate(series) {
  if (!series.length) return [];
  const sorted = [...series].filter(p=>p.value!=null && !isNaN(p.value)).sort((a,b)=>a.d.localeCompare(b.d));
  if (sorted.length < 2) return sorted;
  const out = [];
  for (let i = 0; i < sorted.length-1; i++) {
    out.push(sorted[i]);
    const t0 = new Date(sorted[i].d+'T00:00:00Z').getTime();
    const t1 = new Date(sorted[i+1].d+'T00:00:00Z').getTime();
    const gap = Math.round((t1-t0)/86400000);
    if (gap > 1 && gap < 60) {
      for (let j = 1; j < gap; j++) {
        const t = new Date(t0 + j*86400000);
        const f = j/gap;
        const v = sorted[i].value + (sorted[i+1].value - sorted[i].value)*f;
        out.push({ d: t.toISOString().slice(0,10), value: v });
      }
    }
  }
  out.push(sorted[sorted.length-1]);
  return out;
}

function latestOf(series) { return series.length ? series[series.length-1] : null; }

function findNearDaysAgo(series, days) {
  if (!series.length) return null;
  const last = new Date(series[series.length-1].d+'T00:00:00Z').getTime();
  const target = last - days*86400000;
  let best=null, bd=Infinity;
  for (const p of series) {
    const t = new Date(p.d+'T00:00:00Z').getTime();
    const d = Math.abs(t-target);
    if (d < bd) { bd=d; best=p; }
  }
  return best;
}

function pctChange(now, prev) { if (now==null||prev==null||prev===0) return null; return ((now-prev)/prev)*100; }

/* ─────────────────────────────────────────────────────────────────────────
   PARTIAL-PERIOD GUARD (2026-07-25)
   The newest daily snapshot is normally an incomplete period — one morning's
   closings. Read as "today's value" it produced published nonsense such as
   "Median Price −89.0% vs 30d" and "Closed Sales 2". Represent "current" as
   the median of the trailing complete window, and sum flow metrics (event
   counts, which are legitimately zero on individual days) across a window.
   ───────────────────────────────────────────────────────────────────────── */
function medianOf(nums) {
  const s = nums.filter(n => n != null && isFinite(n)).slice().sort((a,b) => a-b);
  if (!s.length) return null;
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m-1] + s[m]) / 2;
}
function validPoints(series) {
  return (series || []).filter(p => p && p.value != null && isFinite(p.value));
}
function robustLatest(series, win) {
  const v = validPoints(series);
  if (!v.length) return null;
  const tail = v.slice(-(win || 7));
  const med = medianOf(tail.map(p => p.value));
  if (med == null) return null;
  return { d: v[v.length-1].d, value: med, n: tail.length };
}
function robustNearDaysAgo(series, days, win) {
  const v = validPoints(series);
  if (!v.length) return null;
  const anchor = findNearDaysAgo(v, days);
  if (!anchor) return null;
  const i = v.indexOf(anchor);
  if (i < 0) return { d: anchor.d, value: anchor.value, n: 1 };
  const half = Math.floor((win || 7) / 2);
  const slice = v.slice(Math.max(0, i - half), Math.min(v.length, i + half + 1));
  const med = medianOf(slice.map(p => p.value));
  if (med == null) return null;
  return { d: anchor.d, value: med, n: slice.length };
}
/* The points of a series inside a calendar window of `days` ending
   `offsetDays` before `endD` (default: the newest point). Nightly rows are
   sparse, with no row on a day without closings, so a count of points is not
   a count of days: thirty points ran to about 35 days on 2026-12-07. */
function windowSlice(series, days, offsetDays, endD) {
  const v = validPoints(series);
  if (!v.length) return [];
  const end = Date.parse((endD || v[v.length-1].d) + 'T00:00:00Z') - (offsetDays || 0) * 864e5;
  const start = end - days * 864e5;
  return v.filter(p => { const t = Date.parse(p.d + 'T00:00:00Z'); return t > start && t <= end; });
}
/* Sum of a flow (closed sales) over a calendar window. */
function windowSum(series, days, offsetDays, endD) {
  const slice = windowSlice(series, days, offsetDays, endD);
  if (!slice.length) return null;
  return { d: slice[slice.length-1].d,
           value: slice.reduce((s,p) => s + p.value, 0),
           n: slice.length };
}
/* Median of points that may carry a weight `w` (default 1). */
function weightedMedian(points) {
  const s = points.filter(p => p.value != null && isFinite(p.value)).sort((a,b) => a.value - b.value);
  const total = s.reduce((t,p) => t + (p.w || 1), 0);
  let cum = 0;
  for (let i = 0; i < s.length; i++) {
    cum += s[i].w || 1;
    if (cum * 2 > total) return s[i].value;
    if (cum * 2 === total) return (s[i].value + s[i+1].value) / 2;
  }
  return null;
}
/* Median over a calendar window, weighted when the points carry weights.
   Prices, $/sq ft, sale-to-list and days on market come from a handful of
   closings a day, so a 7-point median swung the headline strip 40% in a
   month (2026-12-07). Two 30-day windows compare like with like. Returns
   null below 5 closings (or 5 points when unweighted). */
function windowMedian(series, days, offsetDays, endD) {
  const slice = windowSlice(series, days, offsetDays, endD);
  const n = slice.reduce((t,p) => t + (p.w || 1), 0);
  if (n < 5) return null;
  return { d: slice[slice.length-1].d, value: weightedMedian(slice), n: n };
}
/* Village-day values of a closing-based level metric (price, $/sq ft,
   sale-to-list, days on market), each weighted by that village-day's closed
   sales, so a median over the pool is a median over closings. A median of the
   daily North Shore figure is a median of village medians: one Kenilworth
   closing counts as much as a day of Highland Park closings, and it read
   Median Price -31.6% on 2026-12-07 where the closings read about -18%.
   Village-days without a closing are left out: sale-to-list rows carry the
   last value forward on those days. Empty when the scope has no closed-sales
   rows, and the caller falls back to the daily series. */
function closingPool(rows, metric, scope) {
  const w = {};
  for (const r of rows) {
    if (r.source === 'mls_daily' && r.scope === scope && r.metric === 'closed_sales' && r.value != null)
      w[r.village + '|' + r.d] = Number(r.value);
  }
  const out = [];
  for (const r of rows) {
    if (r.source !== 'mls_daily' || r.scope !== scope || r.metric !== metric || r.value == null) continue;
    const v = Number(r.value), k = w[r.village + '|' + r.d];
    if (!isFinite(v) || !(k > 0)) continue;
    out.push({ d: r.d, value: v, w: k });
  }
  return out.sort((a,b) => a.d.localeCompare(b.d));
}
/* Flow metrics must be summed over a window, never read at a point. Nightly
   new_listings is already a trailing count (a level), so it is not summed. */
const FLOW_METRICS = { closed_sales: 1 };

/* ─────────────────────────────────────────────────────────────────────────
   WHERE THE RECORD CHANGES FOOTING (2026-12-07)
   Counts of homes (for sale, new, under contract, newly pending) and the
   ratios built on them are not comparable across these dates:
   · 2026-03-01  the monthly Infosparks record ends and the nightly MLS table
     begins. The two count inventory differently (docs/REDESIGN-2026-11.md:
     Lake Forest, 46 homes for sale in one, 113 in the other).
   · 2026-11-18  the MLS feed changed what it counts. Homes for sale fell
     426 to 341 and new listings 77 to 23 overnight, in all seven villages at
     once, and new contracts have read near zero since.
   Prices, days on market and sale-to-list come from closed sales and agree
   across both dates, so they are still drawn as one line. A count line
   breaks at each date instead of joining two different measures.
   ───────────────────────────────────────────────────────────────────────── */
const SEAMS = [
  { d: '2026-03-01', label: 'Nightly MLS' },
  { d: '2026-11-18', label: 'MLS feed change' }
];
const COUNT_BASIS = { active_inventory: 1, new_listings: 1, under_contract: 1, pending_last_7_days: 1,
  months_supply: 1, absorption_rate: 1, inventory_to_new_ratio: 1 };
function seamsFor(metric) { return COUNT_BASIS[metric] ? SEAMS : []; }
/* The nightly table starts on 1 Mar 2026, but its inventory counts hold one
   placeholder value per village until 22 Apr 2026, the first day they move
   (checked 2026-12-07: one distinct value per village for every count below
   across those seven weeks). Those weeks are left out rather than drawn as a
   flat line that reads like a steady market. */
const PLACEHOLDER = { from: '2026-03-01', to: '2026-04-22', metrics: { active_inventory: 1, new_listings: 1,
  under_contract: 1, months_supply: 1, absorption_rate: 1, inventory_to_new_ratio: 1 } };
function dropPlaceholder(series, metric) {
  if (!PLACEHOLDER.metrics[metric]) return series;
  return series.filter(p => p.d < PLACEHOLDER.from || p.d >= PLACEHOLDER.to);
}
/* Split a dated series into runs that each sit on one footing. */
function segmentsOf(series, metric) {
  const cuts = seamsFor(metric).map(s => s.d);
  const out = [[]];
  let k = 0;
  for (const p of series) {
    while (k < cuts.length && p.d >= cuts[k]) { if (out[out.length - 1].length) out.push([]); k++; }
    out[out.length - 1].push(p);
  }
  return out.filter(a => a.length);
}
/* True when a comparison from date a to date b straddles a change of footing. */
function crossesSeam(metric, a, b) {
  return seamsFor(metric).some(s => a < s.d && b >= s.d);
}

/* ─────────────────────────────────────────────────────────────────────────
   CONTRACT-PACE CHECK (2026-12-07)
   The momentum model weighs new contracts (pending_last_7_days against new
   listings) at 35%. When the feed under-reports contracts the model reads
   every village as cooling, which is what happened after 2026-11-18: two
   new contracts a week across the seven villages, against a dozen or more a
   week all autumn. In the monthly record the slowest month for new contracts is
   never below 40% of the four months before it, so a week below a quarter
   of the prior four months' median is a feed fault, not a market.
   Returns { ok, latest, base, d } from the North Shore series.
   ───────────────────────────────────────────────────────────────────────── */
function contractPace(series) {
  const v = validPoints(series);
  if (v.length < 30) return null;
  const last = v[v.length - 1];
  const t = new Date(last.d + 'T00:00:00Z').getTime();
  const hi = new Date(t - 21 * 864e5).toISOString().slice(0, 10);
  const lo = new Date(t - 141 * 864e5).toISOString().slice(0, 10);
  const base = medianOf(v.filter(p => p.d >= lo && p.d < hi).map(p => p.value));
  if (base == null || base < 4) return null;   // too thin to judge
  return { ok: last.value >= 0.25 * base, latest: last.value, base: base, d: last.d };
}

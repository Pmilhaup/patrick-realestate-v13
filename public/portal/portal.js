// Private client portal: one home's sale, in nine tabs under the home's value: To-do, Intake, Home (features and the
// Home Book), Timeline, Listing, Showings, Offers, Tracker (the market and the map) and Media.
// The page at /portal/<page> is a shell served after its password; this script fetches <page>/data from the same
// site (Cloudflare, behind the sign-in cookie) and draws it. Nothing here holds client data, and nothing is fetched
// from anywhere else.
import { fmt, esc, indexChart, fieldChart, competitionChart, launchChart, zillowChart, zillowChanges, zillowYear, showingsChart, table } from './charts.js';
import { timelineSection, mountTimeline, whereDay } from './timeline.js';
import { todoPanel, mountTodo, openCount } from './tab-todo.js';
import { intakePanel, mountIntake } from './tab-intake.js';
import { homePanel, mountHome } from './tab-home.js';
import { sopPanel, mountSop } from './tab-sop.js';
import { listingPanel, docsSection, mountListing } from './tab-listing.js';
import { offersPanel, liveOffers } from './tab-offers.js';
import { mediaPanel, mountMedia } from './tab-media.js';
import { trackerSections, mountTracker } from './tab-tracker.js';

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const PHASES = [['pre_listing', 'Pre-listing'], ['launch', 'Launch'], ['live', 'On market'], ['under_contract', 'Under contract'], ['closed', 'Closed']];
const base = location.pathname.replace(/\/+$/, '');
const STALE_HOURS = 72;

boot();
async function boot() {
  let r;
  try { r = await fetch(base + '/data', { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } }); }
  catch { return message('The page could not load just now. Try again in a minute.'); }
  if (r.status === 401) return location.reload();        // signed out or the password changed: back to the sign-in card
  if (!r.ok) return message('The page could not load just now. Try again in a minute.');
  const p = await r.json();
  if (p.pending) return message('Your page is ready; its first figures arrive with the next morning’s market refresh.');
  render(p);
}
function message(t) { app.innerHTML = `<div class="wrap loading">${esc(t)}</div>`; }

// ---------------------------------------------------------------- the page
const phaseLabel = (k) => (PHASES.find((p) => p[0] === k) || [k, k])[1];
let AREA = null;   // the market area Patrick set for this home (radius and price range), or null for the whole village
const miles = (r) => `${String(r).replace(/\.0+$/, '')} ${r === 1 ? 'mile' : 'miles'}`;
const basisLabel = (b, v) => (b === 'area' && AREA ? `within ${miles(AREA.radius_mi)}` : b === 'village' ? v : 'North Shore');
const basisWhere = (b, v) => (b === 'area' && AREA ? `within ${miles(AREA.radius_mi)} of your home` : b === 'village' ? `in ${v}` : 'across the North Shore');
const fresh = (d, days) => d && (Date.now() - new Date(d + 'T12:00:00').getTime()) / 864e5 <= days;
function delta(v) {
  if (v == null) return '—';
  const dn = v < 0;
  return `<span class="arrow${dn ? ' dn' : ''}" aria-hidden="true">${dn ? '▼' : '▲'}</span>${fmt.pct(v)}`;
}
function section(id, title, dek, foot, opts = {}) {
  return `<section class="sec" id="${id}"><div class="wrap">
    <div class="head"><div>${opts.kicker ? `<p class="kicker">${opts.kicker}</p>` : ''}<h2>${title}</h2>${dek ? `<p class="dek">${dek}</p>` : ''}</div>${(opts.range && opts.range.length > 1) || opts.toggle ? `<div class="ctl">${opts.range ? rangeKeys(opts.range, opts.rangeOn) : ''}` : ''}${opts.toggle ? `<div class="toggle" role="group" aria-label="View"><button type="button" aria-pressed="true" data-v="chart">Chart</button><button type="button" aria-pressed="false" data-v="table">Table</button></div>` : ''}${(opts.range && opts.range.length > 1) || opts.toggle ? '</div>' : ''}</div>
    ${opts.legend || ''}<div class="chart" data-chart></div><div data-table hidden></div>${opts.after || ''}
    ${foot ? `<p class="foot">${foot}</p>` : ''}</div></section>`;
}
// a range control, [[key, label], ...]; it opens on onKey, or on the longest range short of All
function rangeKeys(keys, onKey) {
  if (keys.length < 2) return '';
  const at = keys.findIndex(([k]) => k === onKey), on = at >= 0 ? at : keys.length > 1 ? keys.length - 2 : 0;
  return `<div class="toggle range" role="group" aria-label="Years shown">${keys.map(([k, l], i) => `<button type="button" aria-pressed="${i === on}" data-r="${k}">${l}</button>`).join('')}</div>`;
}
function wireRange(id, chart) {
  const s = $('#' + id); if (!s || !chart) return;
  const bs = s.querySelectorAll('.range button');
  const pick = (b) => chart.range(b.dataset.r === 'all' ? 0 : +b.dataset.r);
  bs.forEach((b) => b.onclick = () => { bs.forEach((x) => x.setAttribute('aria-pressed', String(x === b))); pick(b); });
  const on = s.querySelector('.range button[aria-pressed="true"]');
  if (on) pick(on);
}
function wireToggle(id, tableHtml) {
  const s = $('#' + id); if (!s) return;
  const c = $('[data-chart]', s), t = $('[data-table]', s);
  s.querySelectorAll('.toggle button[data-v]').forEach((b) => b.onclick = () => {
    const tab = b.dataset.v === 'table';
    s.querySelectorAll('.toggle button[data-v]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (tab && !t.innerHTML) t.innerHTML = tableHtml();
    t.hidden = !tab; c.hidden = tab;
  });
}

function render(p) {
  const h = p.home, v = p.value || {}, band = p.band, asOf = p.as_of || {};
  const village = esc(h.village);
  AREA = p.area && p.area.radius_mi ? p.area : null;
  // the price everything is measured against: the agreed list price once there is one, the projected price before
  const listed = !!(p.area && p.area.list_price);
  const anchor = listed ? p.area.list_price : h.projected_price;
  const anchorOn = listed ? p.area.list_price_on : h.price_set_on;
  const where = AREA ? `within ${miles(AREA.radius_mi)} of your home` : `in ${village}`;
  document.title = `${h.address} · Private client portal`;
  // how fresh the figures are, on the page itself: a refresh that stops is visible to the client and to Patrick
  const built = p.built_at ? new Date(String(p.built_at).replace(' ', 'T') + 'Z') : null;
  const stale = !built || (Date.now() - built.getTime()) / 36e5 > STALE_HOURS;
  const asofLine = `<p class="asof${stale ? ' stale' : ''}">${stale ? 'Not refreshed since ' : 'Figures as of '}${built ? built.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }) : '—'} · MLS sales through ${fmt.date(asOf.sales)}${asOf.market ? ` · MLS feed ${fmt.date(asOf.market)}` : ''}</p>`;
  const lo = fmt.short(band.lo), hi = fmt.short(band.hi);

  // hero ------------------------------------------------------------
  const facts = [h.beds && `${h.beds} bedrooms`, h.sqft && `${fmt.int(h.sqft)} sq ft`, h.year_built && `built ${h.year_built}`, h.lot_sqft && `${(h.lot_sqft / 43560).toFixed(2)} acres`].filter(Boolean).join(' · ');
  const at = PHASES.findIndex((x) => x[0] === h.phase);
  const when = { pre_listing: h.price_set_on && 'Price set ' + fmt.date(h.price_set_on), launch: h.list_date && 'Lists ' + fmt.date(h.list_date), live: h.list_date && 'Since ' + fmt.date(h.list_date), under_contract: h.contract_date && fmt.date(h.contract_date), closed: h.close_date && fmt.date(h.close_date) };
  const phases = PHASES.map(([k, l], i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}>${l}${when[k] && i <= at ? `<small>${esc(when[k])}</small>` : ''}</li>`).join('');
  let big, label, sub;
  const setWord = listed ? 'List price agreed at' : 'Projected at';
  if (v.adjusted_price != null) {
    label = 'Market-adjusted value'; big = fmt.money(v.adjusted_price);
    sub = v.chg_since_set === 0 || anchorOn === new Date().toISOString().slice(0, 10)
      ? `${setWord} ${fmt.money(anchor)} on ${fmt.date(anchorOn)}. From here this figure moves with the price per square foot of homes like yours, every <em>week</em>.`
      : `${setWord} ${fmt.money(anchor)} on ${fmt.date(anchorOn)}. Homes like yours have moved ${fmt.pct(v.chg_since_set)} per square foot <em>since</em>.`;
  } else {
    label = listed ? 'Agreed list price' : 'Projected price'; big = fmt.money(anchor);
    sub = `Fewer than eight homes like yours sold in the last year, too few to move this figure <em>honestly</em>. It holds at your ${listed ? 'list' : 'projected'} price; the market around it is below.`;
  }
  const basisN = v.basis === 'too_few' ? '—' : fmt.int(v.n_now);
  const tab = { tracker: '', showings: '', listing: '' };
  const hero = `
  <section class="hero"><div class="wrap">
    <p class="eyebrow">${village} · ${esc(phaseLabel(h.phase))}</p>
    <h1>${esc(h.address)}</h1>
    ${facts ? `<p class="facts">${esc(facts)}</p>` : ''}
    ${asofLine}
    <ol class="phases" aria-label="Where your sale stands">${phases}</ol>
    <div class="value">
      <div><div class="label">${label}</div><div class="big">${big}</div><p class="sub">${sub}</p><a class="tomarket" href="#tracker" data-go="tracker">How the market moved it</a></div>
      <div class="tiles">
        <div class="tile"><div class="k">90 days</div><div class="v">${delta(v.chg_90d)}</div><div class="n">per sq ft</div></div>
        <div class="tile"><div class="k">12 months</div><div class="v">${delta(v.chg_12m)}</div><div class="n">per sq ft</div></div>
        <div class="tile"><div class="k">Sales behind it</div><div class="v">${basisN}</div><div class="n">${v.basis === 'too_few' ? 'too few to index' : esc(basisLabel(v.basis, h.village)) + ', 12 months'}</div></div>
      </div>
    </div>
  </div></section>`;

  // 0. the listing on the map and in time (geo desk), then the odds and the cost of time ---------
  tab.tracker += timelineSection(p) + trackerSections(p);

  // 1. the index ------------------------------------------------------
  const idx = p.index || [];
  // ranges offered only where the index runs longer than them
  const idxYears = idx.length > 2 ? (new Date(idx[idx.length - 1][0]) - new Date(idx[0][0])) / 31557600000 : 0;
  const idxRange = [[5, '5Y'], [10, '10Y']].filter(([y]) => idxYears > y + 0.5).concat([['all', 'All']]);
  if (idx.length > 2) {
    const c = v.chg_12m;
    const t = c == null ? 'The price per square foot of homes like yours, month by month'
      : Math.abs(c) < 0.005 ? 'The price per square foot of homes like yours is flat over twelve months'
      : `The price per square foot of homes like yours is ${c > 0 ? 'up' : 'down'} ${fmt.pct(Math.abs(c)).replace('+', '')} over twelve months`;
    tab.tracker += section('index', t,
      `Median price per square foot of sales ${esc(basisWhere(v.basis, h.village))} between ${fmt.short(band.index_lo)} and ${fmt.short(band.index_hi)}, twelve months trailing, each month since ${idx[0][0].slice(0, 4)}. The ring marks the day your ${listed ? 'list price was agreed' : 'price was set'}; the gold point is today.`,
      `Source: MLS closed sales through ${fmt.date(asOf.sales)}. Homes under 800 sq ft left out; a month shows when at least eight sales qualify. This index, not a single sale, moves your market-adjusted value.`,
      { kicker: 'Price index', toggle: true, range: idxRange, legend: `<div class="legend"><span><i class="line" style="background:var(--cobalt)"></i>Comparable $ per sq ft</span><span><i style="border:1.5px solid var(--gold)"></i>Price set</span><span><i style="background:var(--gold)"></i>Today</span></div>` });
  }

  // 2. the field -------------------------------------------------------
  const F = p.field || { d: [], p: [], s: [] };
  const nF = F.d.length;
  const epoch = F.epoch ? new Date(F.epoch + 'T12:00:00').getTime() : 0;
  const fromYear = F.from ? String(F.from).slice(0, 4) : '2008';
  const yearAgoDay = asOf.sales ? (new Date(asOf.sales + 'T12:00:00').getTime() - epoch) / 864e5 - 365 : 0;
  let k12 = 0; for (let i = 0; i < nF; i++) if (F.d[i] >= yearAgoDay && F.p[i] >= band.lo && F.p[i] <= band.hi) k12++;
  const fieldYears = nF ? (new Date(asOf.sales || Date.now()) - new Date(F.from || F.epoch || Date.now())) / 31557600000 : 0;
  const fieldRange = [[2, '2Y'], [5, '5Y'], [10, '10Y']].filter(([y]) => fieldYears > y + 0.5).concat([['all', 'All']]);
  if (nF > 20) {
    tab.tracker += section('field', `${fmt.int(nF)} homes have sold in ${village} since ${fromYear}. ${k12 ? `${fmt.int(k12)} of them sold in your band in the last twelve months.` : 'None sold in your band in the last twelve months.'}`,
      `Each dot is one closed sale. Blue dots sold between ${lo} and ${hi}, the range a buyer at your price also tours; the gold line is your ${listed ? 'list' : 'projected'} price.`,
      `Source: MLS closed sales in ${village}, January ${fromYear} to ${fmt.date(F.as_of || asOf.sales)}, sales of $50,000 and up. Price scale is logarithmic.`,
      { kicker: 'Every sale', toggle: true, range: fieldRange, rangeOn: 'all', legend: `<div class="legend"><span><i style="background:var(--cobalt)"></i>Sold in your band</span><span><i style="background:var(--dot-ctx);opacity:.5"></i>Other sales</span><span><i class="line" style="background:var(--gold)"></i>Your price</span></div>` });
  }

  // 3. the competition ----------------------------------------------------
  const comps = p.competition || [];
  const cuts = comps.filter((c) => c.cut).length;
  tab.tracker += section('competition',
    comps.length ? `${comps.length} ${comps.length === 1 ? 'home competes' : 'homes compete'} for your buyer today${cuts ? `; ${cuts} ${cuts === 1 ? 'has' : 'have'} cut ${cuts === 1 ? 'its' : 'their'} price` : ''}` : `No home in your band is for sale ${where} today`,
    `Homes for sale ${where} between ${lo} and ${hi}, by asking price and days on market. A ring and a line show where a seller started before cutting. ${p.contracts ? `${p.contracts} more in the band ${p.contracts === 1 ? 'is' : 'are'} already under contract.` : 'None in the band is under contract.'}`,
    `Source: MLS, active and new listings as of ${fmt.date(asOf.market || asOf.sales)}. Addresses are left out on purpose.`,
    { kicker: 'Competition', toggle: comps.length > 0 });

  // 4. recent closings ------------------------------------------------------
  const rec = Object.fromEntries((p.recent || []).map((r) => [r.window, r]));
  const now = rec.now || {}, ago = rec.year_ago || {};
  const chP = now.median_price && ago.median_price ? now.median_price / ago.median_price - 1 : null;
  const cmp = (k, f, label) => `<div class="tile"><div class="k">${label}</div><div class="v">${f(now[k])}</div><div class="was">A year ago: ${f(ago[k])}</div></div>`;
  tab.tracker += `<section class="sec" id="recent"><div class="wrap"><div class="head"><div>
    <p class="kicker">Recent closings</p><h2>${now.n ? `Homes in your band sold for a median ${fmt.short(now.median_price)} in the last ninety days${chP != null ? `, ${fmt.pct(chP)} against the same weeks a year ago` : ''}` : 'No home in your band closed in the last ninety days'}</h2>
    <p class="dek">${fmt.int(now.n || 0)} closings ${where} between ${lo} and ${hi} in the last ninety days, against ${fmt.int(ago.n || 0)} in the same weeks a year earlier.</p></div></div>
    <div class="compare">${cmp('median_price', fmt.short, 'Median sale price')}${cmp('median_sp_lp', fmt.ratio, 'Sale to list price')}${cmp('median_dom', (x) => x == null ? '—' : Math.round(x) + ' days', 'Days on market')}${cmp('median_ppsf', (x) => x == null ? '—' : '$' + Math.round(x), 'Per sq ft')}</div>
    <p class="foot">Source: MLS closed sales through ${fmt.date(asOf.sales)}. Medians; sale to list compares the closing price with the last asking price.</p></div></section>`;

  // 5. the village this week ---------------------------------------------------
  const vk = p.village || {};
  const g = (k) => (vk['all.' + k] || [])[0];
  const ms = g('months_supply');
  if (Object.keys(vk).length && fresh(asOf.market, 14)) {
    const kind = ms == null ? '' : ms < 4 ? 'a seller’s market' : ms <= 6 ? 'a balanced market' : 'a buyer’s market';
    const tile = (k, l, f) => `<div class="tile"><div class="k">${l}</div><div class="v">${g(k) == null ? '—' : f(g(k))}</div></div>`;
    tab.tracker += `<section class="sec" id="village"><div class="wrap"><div class="head"><div>
      <p class="kicker">${village} this week</p><h2>${ms != null ? `${village} has ${Number(ms).toFixed(1)} months of supply, ${kind}` : `${village} this week`}</h2>
      <p class="dek">The whole village, every price. Months of supply is homes for sale divided by the monthly pace of sales; under four usually favours sellers, over six buyers.</p></div></div>
      <div class="pulse">${tile('homes_for_sale', 'For sale', fmt.int)}${tile('under_contract', 'Under contract', fmt.int)}${tile('rolling7_new_unique', 'New, 7 days', fmt.int)}${tile('trailing30_closed_sales', 'Closed, 30 days', fmt.int)}${tile('trailing30_median_price', 'Median, 30 days', fmt.short)}${tile('trailing30_median_dom', 'Days on market', (x) => Math.round(x))}</div>
      <p class="foot">Source: daily MLS feed for ${village}, as of ${fmt.date(asOf.market)}. Counts follow the feed’s definition since November 18, 2026.</p></div></section>`;
  }

  // 6. Zillow ---------------------------------------------------------------
  const z = p.zillow?.latest;
  // Zillow's history comes only as the change from each month-end to today's Zestimate, in percent, exactly as returned
  const zch = zillowChanges(p.zillow?.changes), zyr = z ? zillowYear(zch, z.as_of) : null;
  if (z && z.zestimate) {
    const vsP = z.zestimate / anchor - 1;
    tab.tracker += `<section class="sec" id="zillow"><div class="wrap"><div class="head"><div>
      <p class="kicker">Zillow</p><h2>Zillow’s estimate is ${fmt.short(z.zestimate)}, ${Math.abs(vsP) < 0.005 ? 'level with' : `${fmt.pct(Math.abs(vsP)).replace('+', '')} ${vsP > 0 ? 'above' : 'below'}`} your ${listed ? 'list' : 'projected'} price</h2>
      <p class="dek">Buyers see this number first. Where it sits against your price shapes how they read the listing.</p></div></div>
      <div class="zgrid"><div>
        <div class="tile"><div class="k">Zestimate</div><div class="v">${fmt.money(z.zestimate)}</div></div>
        ${z.range_low && z.range_high ? `<div class="tile"><div class="k">Zillow’s range</div><div class="v">${fmt.short(z.range_low)} – ${fmt.short(z.range_high)}</div></div>` : ''}
        ${zyr ? `<div class="tile"><div class="k">Change since ${fmt.month(zyr.d)}</div><div class="v">${delta(zyr.v / 100)}</div></div>` : ''}
        ${z.rent_zestimate ? `<div class="tile"><div class="k">Rent Zestimate</div><div class="v">${fmt.money(z.rent_zestimate)}/mo</div></div>` : ''}
      </div><div>${zch.length > 1 ? `<div class="chart" data-z></div>
        <p class="foot">Each stem is how far today’s Zestimate sits above or below Zillow’s estimate at that month-end, as Zillow reports it. Zillow publishes these changes, not the past estimates themselves.</p>` : ''}</div></div>
      <p class="disclaimer">${esc(z.note || '')}</p>
      <p class="foot">Source: Zillow, as of ${fmt.date(z.as_of)}.</p></div></section>`;
  }

  // 7. launch ---------------------------------------------------------------
  const L = p.launch;
  // first against launches in the home's own village (when enough are tracked), then against the whole North Shore
  const vIdx = L && L.villages ? L.villages.indexOf(h.village) : -1;
  const vN = vIdx >= 0 ? (L.n_by_village || {})[h.village] || 0 : 0;
  const villageField = vN >= 5 ? L.field.filter((f) => f[2] === vIdx) : null;
  const launchLegend = (who) => `<div class="legend"><span><i class="line" style="background:var(--cobalt)"></i>Your listing</span><span><i class="line" style="background:var(--slate-solid)"></i>Typical ${who} launch</span><span><i style="background:var(--cobalt-faint);border:1px solid var(--cobalt-soft)"></i>Middle half of ${who} launches</span></div>`;
  if (L && L.mine && L.mine.length) {
    if (villageField) tab.tracker += section('launch-village', '', '', `Source: Zillow listing activity, tracked daily for ${fmt.int(vN)} ${village} launches since June 2026.`, { kicker: 'Your launch', toggle: true, legend: launchLegend(village) });
    tab.tracker += section('launch', '', '', `Source: Zillow listing activity, tracked daily for ${fmt.int(L.n_launches)} North Shore launches since June 2026.`,
      { kicker: villageField ? 'Against the North Shore' : 'Your launch', toggle: true, legend: launchLegend('North Shore') });
  } else if (L) {
    tab.tracker += `<section class="sec" id="launch"><div class="wrap"><h2>Your listing’s Zillow activity appears here after its first day on market.</h2></div></section>`;
  }

  // 8. showings and feedback (ShowingTime) ---------------------------------------
  const LS = p.listing || {};
  const shows = LS.showings || [], fbs = LS.feedback || [];
  const shown = shows.filter((x) => x.status === 'shown'), booked = shows.filter((x) => x.status === 'booked');
  const onMarket = ['live', 'under_contract', 'closed'].includes(h.phase);
  if (shows.length || fbs.length || onMarket) {
    const since = h.list_date || (shows[0] && shows[0].at.slice(0, 10));
    const dom = since ? Math.max(1, Math.round((Date.now() - new Date(since + 'T12:00:00').getTime()) / 864e5)) : null;
    const answered = fbs.filter((f) => f.interest);
    const keen = answered.filter((f) => /interest/i.test(f.interest) && !/\bnot\b/i.test(f.interest)).length;
    const pv = {}; fbs.forEach((f) => { if (f.price_view) pv[f.price_view] = (pv[f.price_view] || 0) + 1; });
    const pvTop = Object.entries(pv).sort((a, b) => b[1] - a[1])[0];
    const rated = fbs.filter((f) => f.rating);
    const avgR = rated.length ? rated.reduce((a, f) => a + f.rating, 0) / rated.length : null;
    const t = shown.length
      ? `${fmt.int(shown.length)} ${shown.length === 1 ? 'showing' : 'showings'}${dom ? ` in ${fmt.int(dom)} ${dom === 1 ? 'day' : 'days'} on market` : ''}${fbs.length ? `; ${fmt.int(fbs.length)} ${fbs.length === 1 ? 'agent' : 'agents'} sent feedback` : ''}`
      : booked.length ? `Your first ${booked.length === 1 ? 'showing is' : `${booked.length} showings are`} booked` : 'Showings appear here as they are booked';
    tab.showings += `<section class="sec" id="showing-log"><div class="wrap"><div class="head"><div>
      <h2>${t}</h2>
      <p class="dek">Every confirmed showing from ShowingTime, by day and time of day since your listing went live${booked.length ? `, with ${booked.length} more booked` : ''}. Feedback is what the buyer’s agent sent afterwards, in their words; names are left out.</p></div></div>
      <div class="legend"><span><i style="background:var(--cobalt)"></i>Shown</span><span><i style="border:1.5px solid var(--cobalt)"></i>Booked</span><span><i style="border:1px solid var(--ink)"></i>Feedback received</span><span><i class="line" style="background:var(--gold)"></i>Today</span></div>
      <div class="chart" data-shows></div>
      <div class="pulse four">
        <div class="tile"><div class="k">Showings</div><div class="v">${fmt.int(shown.length)}</div><div class="n">${booked.length ? `${booked.length} more booked` : 'confirmed and past'}</div></div>
        <div class="tile"><div class="k">Feedback</div><div class="v">${fmt.int(fbs.length)}</div><div class="n">${shown.length ? `from ${Math.round((100 * Math.min(fbs.length, shown.length)) / shown.length)}% of showings` : 'from buyers’ agents'}</div></div>
        <div class="tile"><div class="k">Interested</div><div class="v">${answered.length ? `${keen} of ${answered.length}` : '—'}</div><div class="n">agents who answered</div></div>
        <div class="tile"><div class="k">On price</div><div class="v sm">${pvTop ? esc(pvTop[0]) : '—'}</div><div class="n">${pvTop ? `${pvTop[1]} of ${Object.values(pv).reduce((a, b) => a + b, 0)} who answered${avgR ? ` · rated ${avgR.toFixed(1)} of 5` : ''}` : avgR ? `rated ${avgR.toFixed(1)} of 5` : 'no answers yet'}</div></div>
      </div>
      ${fbs.length ? `<ul class="feedback">${fbs.map((f) => `<li${f.hidden ? ' class="off"' : ''}>
        <div class="when">${fmt.date(f.at.slice(0, 10))}${f.hidden ? '<small>Hidden from your client</small>' : ''}</div>
        <div class="what">
          <div class="chips">${[f.interest, f.experience && `Showing: ${f.experience}`, f.price_view && `Price: ${f.price_view}`].filter(Boolean).map((c) => `<span>${esc(c)}</span>`).join('')}${f.rating ? `<span class="rate" title="${f.rating} of 5">${'●'.repeat(f.rating)}<b>${'●'.repeat(5 - f.rating)}</b></span>` : ''}</div>
          ${f.comment ? `<blockquote>${esc(f.comment)}</blockquote>` : ''}
        </div></li>`).join('')}</ul>` : ''}
      <p class="foot">Source: ShowingTime notices for your listing${LS.now ? `, through ${fmt.date(LS.now.slice(0, 10))}` : ''}. Cancelled and declined requests are left out.</p></div></section>`;
  }

  // 9. the listing online -----------------------------------------------------------
  const links = LS.links || [];
  const chk = LS.check;
  if (links.length) {
    const bySite = Object.fromEntries(((chk && chk.sites) || []).map((x) => [x.site, x]));
    const clean = ((chk && chk.sites) || []).filter((x) => !x.issues && x.ok.length > 1);
    const fieldWord = { found: 'the listing', mls: 'MLS number', price: 'price', status: 'status', beds: 'bedrooms', baths: 'bathrooms', sqft: 'size', photos: 'photos', description: 'description' };
    const ORDER = Object.keys(fieldWord);
    const list = (fs) => { const w = fs.filter((f) => f !== 'found').sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b)).map((f) => fieldWord[f]); return w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w[0] || 'the listing'; };
    const NW = ['no', 'one', 'two', 'three', 'four', 'five', 'six'];
    const h2 = `Your listing is live on ${NW[links.length] || links.length} ${links.length === 1 ? 'site' : 'sites'}${clean.length ? (clean.length === links.length ? (links.length === 1 ? ', and it matches the MLS record' : ', and every one matches the MLS record') : `; ${clean.length === 1 ? `${clean[0].label} matches` : `${NW[clean.length] || clean.length} match`} the MLS record`) : ''}`;
    tab.listing += `<section class="sec" id="online"><div class="wrap"><div class="head"><div>
      <h2>${esc(h2)}</h2>
      <p class="dek">Where buyers find your home. A day after the listing goes live, and a day after any price or status change, each site is checked against the MLS record: price, status, rooms and size.</p></div></div>
      <ul class="sites">${links.map((l) => {
        const c = bySite[l.site];
        let note = '';
        if (c && !c.issues && c.ok.length) note = `<span class="okline">Checked ${fmt.date(chk.at.slice(0, 10))}: ${esc(list(c.ok))} ${c.ok.filter((f) => f !== 'found').length > 1 ? 'match' : 'matches'} the MLS</span>`;
        if (c && c.issues && p.advisor) note = `<span class="issue">${c.issues} ${c.issues === 1 ? 'issue' : 'issues'} at the last check: ${esc(c.rows.filter((r) => r.result === 'issue').map((r) => `${fieldWord[r.field]} shows ${r.shown ?? '—'} (MLS ${r.mls ?? '—'})`).join('; '))}</span>`;
        return `<li><span class="nm">${esc(l.label)}</span><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">View the listing</a>${note}</li>`;
      }).join('')}</ul>
      ${chk ? '' : '<p class="foot">The first check runs a day after the listing goes live.</p>'}
      </div></section>`;
  }

  // 10. letters --------------------------------------------------------------
  const letters = p.letters || [];
  if (letters.length || p.advisor) {
    tab.listing += `<section class="sec" id="letters"><div class="wrap"><div class="head"><div><h2>Friday letters</h2>
      <p class="dek">${p.advisor ? 'Every letter written for this home. Held letters wait for you; your client sees only letters that went out.' : 'Each Friday, the week’s market and your number. Every letter sent to you is kept here.'}</p></div></div>
      ${letters.length ? `<ul class="letters">${letters.map((l) => `<li><span class="d">${fmt.date(l.week_of)}</span><span class="s"><a class="linkbtn" href="${base}/letter/${esc(l.week_of)}" target="_blank" rel="noopener">Read the letter</a></span>${p.advisor ? `<span class="st ${esc(l.status)}">${esc(l.status)}</span>` : ''}</li>`).join('')}</ul>` : `<p class="dek">${p.advisor ? 'No letter yet. The first is written on Friday and held for you.' : 'No letter yet.'}</p>`}
      </div></section>`;
  }

  const colophon = `<footer class="colophon"><div class="wrap">
    <div><b>Patrick Milhaupt</b>, Global Real Estate Advisor and Associate Broker, Jameson Sotheby’s International Realty. 1050 N Western Ave, Lake Forest, IL 60045. License 475.177332.</div>
    <div>Updated ${built ? fmt.date(built.toISOString().slice(0, 10)) : fmt.date(String(asOf.generated || '').slice(0, 10))}. Market figures come from MLS records and are not an appraisal. Your number moves with the market every week; the price we list at is a decision we make together.</div>
  </div></footer>`;

  // the tabs ----------------------------------------------------------------
  const panels = {
    todo: todoPanel(p),
    intake: intakePanel(p),
    home: homePanel(p),
    timeline: sopPanel(p),
    listing: listingPanel(p) + tab.listing,
    showings: blocksNote(p) + (tab.showings || `<section class="sec"><div class="wrap"><div class="head"><div><h2>Showings appear here once your home is live</h2><p class="dek">Every confirmed showing from ShowingTime, by day and time, with the buyers’ agents’ feedback in their own words. Requests that need your word go on your To-do list.</p></div></div></div></section>`),
    offers: offersPanel(p),
    tracker: tab.tracker,
    media: mediaPanel(p),
  };
  const bar = `<nav class="tabbar" aria-label="Your sale"><div class="wrap"><div class="tabs" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" id="t-${k}" aria-controls="tab-${k}" aria-selected="false" tabindex="-1" data-tab="${k}">${l}<span class="bd" data-badge="${k}" hidden></span></button>`).join('')}</div></div></nav>`;
  app.innerHTML = hero + bar + TABS.map(([k]) => `<div class="panel" id="tab-${k}" role="tabpanel" aria-labelledby="t-${k}" tabindex="-1" hidden>${panels[k]}</div>`).join('') + colophon;
  const where0 = $('#where');
  const map = where0 ? mountTimeline(where0, p) : null;

  // charts ------------------------------------------------------------------
  const chartOf = (id) => $(`#${id} [data-chart]`);
  if (idx.length > 2) {
    wireRange('index', indexChart(chartOf('index'), idx, { setOn: h.price_set_on, setV: v.ppsf_at_set }));
    wireToggle('index', () => table([{ h: 'Twelve months to', f: (r) => fmt.month(r[0]) }, { h: '$ per sq ft', r: 1, f: (r) => '$' + Math.round(r[1]) }, { h: 'Sales', r: 1, f: (r) => fmt.int(r[2]) }], idx.slice().reverse()));
  }
  if (nF > 20) {
    wireRange('field', fieldChart(chartOf('field'), F, band, anchor, asOf.sales));
    wireToggle('field', () => {
      const rows = []; for (let i = nF - 1; i >= 0 && rows.length < 40; i--) if (F.p[i] >= band.lo && F.p[i] <= band.hi) rows.push(i);
      return table([{ h: 'Closed', f: (i) => fmt.date(new Date(epoch + F.d[i] * 864e5).toISOString().slice(0, 10)) }, { h: 'Price', r: 1, f: (i) => fmt.money(F.p[i]) }, { h: 'Sq ft', r: 1, f: (i) => F.s[i] ? fmt.int(F.s[i]) : '—' }, { h: 'Per sq ft', r: 1, f: (i) => F.s[i] ? '$' + Math.round(F.p[i] / F.s[i]) : '—' }], rows) + '<p class="foot">The forty most recent sales in your band.</p>';
    });
  }
  if (comps.length) {
    competitionChart(chartOf('competition'), comps, band, anchor);
    wireToggle('competition', () => table([{ h: 'Asking', r: 1, f: (c) => fmt.money(c.price) }, { h: 'First asked', r: 1, f: (c) => c.cut ? fmt.money(c.original) : '—' }, { h: 'Days', r: 1, k: 'dom' }, { h: 'Sq ft', r: 1, f: (c) => c.sqft ? fmt.int(c.sqft) : '—' }, { h: 'Beds', r: 1, f: (c) => c.beds ?? '—' }], comps));
  } else chartOf('competition')?.remove();
  if (z && z.zestimate && zch.length > 1) zillowChart($('[data-z]'), p.zillow.changes, z.as_of);
  const sbox = $('[data-shows]');
  if (sbox) {
    const since = h.list_date || (shows[0] && shows[0].at.slice(0, 10));
    if (since) showingsChart(sbox, since, shows, LS.now ? LS.now.slice(0, 10) : new Date().toISOString().slice(0, 10), fbs.map((f) => f.at));
    else sbox.remove();
  }
  if (L && L.mine && L.mine.length) {
    if (villageField) drawLaunch('launch-village', { ...L, field: villageField }, h.village, true);
    drawLaunch('launch', L, 'North Shore', false);
  }

  // the tabs' own behaviour ------------------------------------------------------
  const ctx = tabsUI(p, map);
  mountTodo($('#tab-todo'), p, ctx);
  mountIntake($('#tab-intake'), p, ctx);
  mountHome($('#tab-home'), p, ctx);
  mountSop($('#tab-timeline'), p);
  mountListing($('#tab-listing'), p, ctx);
  mountTracker($('#tab-tracker'), p);
  mountMedia($('#tab-media'), p);
  ctx.badges();
  ctx.start();
}

// ---------------------------------------------------------------- the tab bar
const TABS = [['todo', 'To-do'], ['intake', 'Your plans'], ['home', 'Home'], ['timeline', 'Timeline'], ['listing', 'Listing'], ['showings', 'Showings'], ['offers', 'Offers'], ['tracker', 'Market'], ['media', 'Media']];
const IS_TAB = new Set(TABS.map(([k]) => k));
// older links into the single page, and Friday letters, still land on the right tab
const LEGACY = { where: 'tracker', odds: 'tracker', cost: 'tracker', index: 'tracker', field: 'tracker', competition: 'tracker', recent: 'tracker', village: 'tracker', zillow: 'tracker', launch: 'tracker', 'launch-village': 'tracker', online: 'listing', letters: 'listing', docs: 'listing', points: 'listing' };

function tabsUI(p, map) {
  const btns = [...document.querySelectorAll('.tabs [role=tab]')];
  const list = $('.tabs');
  const bar = $('.tabbar');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // more tabs than fit (a phone): fade the edge that has more behind it
  const fade = () => { if (!list) return; const x = list.scrollLeft, max = list.scrollWidth - list.clientWidth; list.classList.toggle('fl', x > 2); list.classList.toggle('fr', max - x > 2); };
  if (list) { list.addEventListener('scroll', fade, { passive: true }); addEventListener('resize', fade); }
  function go(k, o = {}) {
    if (!IS_TAB.has(k)) return;
    for (const b of btns) { const on = b.dataset.tab === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; }
    for (const [x] of TABS) $('#tab-' + x).hidden = x !== k;
    // the full value block heads the Market tab; every other tab carries it as one slim line
    document.body.dataset.tab = k;
    if (!o.keepHash) history.replaceState(null, '', '#' + k);
    const b = $('#t-' + k);
    if (o.focus) b.focus();
    if (list) { list.scrollLeft = Math.max(0, b.offsetLeft - list.clientWidth / 2 + b.clientWidth / 2); fade(); }
    if (o.at) { const t = document.getElementById(o.at); if (t) { t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); return; } }
    if (!o.stay && bar && window.scrollY > bar.offsetTop) window.scrollTo({ top: bar.offsetTop });
  }
  function badges() {
    const set = (k, n) => { const el = $(`[data-badge="${k}"]`); if (!el) return; el.hidden = !n; el.textContent = n ? String(n) : ''; };
    set('todo', openCount(p));
    set('offers', liveOffers(p));
  }
  function redraw(k) {
    if (k === 'todo') $('#tab-todo').innerHTML = todoPanel(p);
    if (k === 'showings') { const el = $('[data-showblocks]'); if (el) el.innerHTML = blocksInner(p); }
    if (k === 'docs') { const el = $('#docs'); if (el) el.outerHTML = docsSection(p); }
  }
  function fromHash(first) {
    const hsh = decodeURIComponent(location.hash.slice(1));
    // #where?d=YYYY-MM-DD (or #tracker?d=...): the Market tab, with the map moved to that day
    const day = whereDay(hsh);
    if (day) { go('tracker', { keepHash: true, at: 'where' }); if (map) map.show(day); return; }
    if (IS_TAB.has(hsh)) return go(hsh, { keepHash: true, stay: first });
    if (LEGACY[hsh]) return go(LEGACY[hsh], { keepHash: true, at: hsh });
    if (first) go(openCount(p) ? 'todo' : 'timeline', { keepHash: true, stay: true });
  }
  list.addEventListener('click', (e) => { const b = e.target.closest('[role=tab]'); if (b) go(b.dataset.tab); });
  list.addEventListener('keydown', (e) => {
    const i = btns.indexOf(document.activeElement);
    if (i < 0) return;
    const j = e.key === 'ArrowRight' ? (i + 1) % btns.length : e.key === 'ArrowLeft' ? (i - 1 + btns.length) % btns.length : e.key === 'Home' ? 0 : e.key === 'End' ? btns.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    go(btns[j].dataset.tab, { focus: true });
  });
  // a link anywhere on the page that names a tab: data-go="offers", optionally data-at="<section id>"
  app.addEventListener('click', (e) => {
    // a link to a day on the map works on a second tap too, when the address already holds it
    const d = e.target.closest('a[href^="#where?"], a[href^="#tracker?"]');
    if (d && whereDay(d.getAttribute('href'))) { e.preventDefault(); history.pushState(null, '', d.getAttribute('href')); return fromHash(false); }
    const a = e.target.closest('[data-go]');
    if (!a || !IS_TAB.has(a.dataset.go)) return;
    e.preventDefault();
    go(a.dataset.go, { at: a.dataset.at });
  });
  window.addEventListener('hashchange', () => fromHash(false));
  return { go, badges, redraw, start: () => fromHash(true) };
}

// The Showings tab opens with the house's showing rules and the dates blocked, from the client's intake.
function blocksNote(p) { return `<div data-showblocks>${blocksInner(p)}</div>`; }
function blocksInner(p) {
  const a = p.intake || {}, bs = p.blocks || [];
  const rules = [a.show_notice && `${a.show_notice === 'None' ? 'No notice needed' : `${a.show_notice} notice`}`, a.show_days && a.show_days.split(' · ').length < 7 && a.show_days.split(' · ').map((d) => d.slice(0, 3)).join(' '), a.show_hours, a.show_length && `Up to ${a.show_length.toLowerCase()}`, a.show_confirm].filter(Boolean);
  if (!rules.length && !bs.length && !['pre_listing', 'launch', 'live'].includes(p.home.phase)) return '';
  return `<section class="sec" id="rules"><div class="wrap"><div class="head"><div>
    <h2>${bs.length ? `${bs.length} ${bs.length === 1 ? 'stretch is' : 'stretches are'} blocked for showings` : rules.length ? 'Your showing rules' : 'Need the house to yourselves on certain days?'}</h2>
    <p class="dek">${rules.length ? 'Patrick sets these in ShowingTime, so every request already fits them.' : 'Tell us how showings should work at your house and which days to keep free.'} <a href="#intake" data-go="intake" data-at="ia-show">Change them under Your plans</a>.</p></div></div>
    ${rules.length ? `<p class="rules">${rules.map((r) => `<span>${esc(r)}</span>`).join('')}</p>` : ''}
    ${bs.length ? `<ul class="blocks">${bs.map((b) => `<li><span class="d">${esc(fmt.date(b.from))}${b.to !== b.from ? ` – ${esc(fmt.date(b.to))}` : ''}</span><span class="h">${esc(b.hours || 'All day')}</span><span class="n">${esc(b.note || '')}</span><span class="s">${b.set ? 'Set in ShowingTime' : 'Patrick is setting it'}</span></li>`).join('')}</ul>` : ''}
  </div></section>`;
}

// One launch chart and its words: the listing's Zillow saves by day against the launches in scope.
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
function drawLaunch(id, L, who, local) {
  const st0 = launchChart($(`#${id} [data-chart]`), L, { typical: 'Typical launch', aria: `Zillow saves by day on market, this listing against ${who} launches` });
  const me = st0.mine[st0.mine.length - 1];
  const st = st0.stats.find((s) => s.d === me?.d);
  const ahead = me && st ? Math.round(100 * st.all.filter((x) => x < me.s).length / st.all.length) : null;
  const s = $('#' + id);
  $('h2', s).textContent = me
    ? local
      ? `Day ${me.d} on market: ${fmt.int(me.s)} saves on Zillow${ahead != null ? `, ahead of ${ahead}% of ${who} launches at the same day` : ''}`
      : `Against the whole North Shore${ahead != null ? `, your listing is ahead of ${ahead}% of launches at day ${me.d}` : ''}`
    : 'Your launch';
  if (!local && !$('#launch-village')) $('h2', s).textContent = me ? `Day ${me.d} on market: ${fmt.int(me.s)} saves on Zillow${ahead != null ? `, ahead of ${ahead}% of launches at the same day` : ''}` : 'Your launch';
  const dek = document.createElement('p'); dek.className = 'dek';
  dek.textContent = local
    ? `Zillow saves by day on market: your listing in blue against every ${who} launch we follow. The shaded band holds the middle half; the dashed line is the typical launch. A save is a buyer bookmarking the home, the earliest sign of a showing.`
    : `The same line against every North Shore launch we follow, a wider field across the ${NUM[(L.villages || []).length] || (L.villages || []).length} villages we track.`;
  if (!local && !$('#launch-village')) dek.textContent = `Zillow saves by day on market: your listing in blue against every North Shore launch we follow. The shaded band holds the middle half; the dashed line is the typical launch. A save is a buyer bookmarking the home, the earliest sign of a showing.`;
  $('.head > div', s).appendChild(dek);
  wireToggle(id, () => table([{ h: 'Day', k: 'd' }, { h: 'Views', r: 1, f: (r) => fmt.int(r.v) }, { h: 'Saves', r: 1, f: (r) => fmt.int(r.s) }, { h: `Typical ${who} saves`, r: 1, f: (r) => { const q = st0.stats.find((x) => x.d === r.d); return q ? fmt.int(q.med) : '—'; } }], st0.mine));
}

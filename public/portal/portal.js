// Private client portal: one home's value against the market, before listing, at launch and after.
// Reads one payload from Supabase (client_portal_view, SQL 303 in claude-os). Holds no client data: everything shown
// arrives at sign-in, for the signed-in client's own home only. A wrong or expired code shows nothing.
import { fmt, esc, indexChart, fieldChart, competitionChart, launchChart, zillowChart, table } from './charts.js';
import { renderLetter } from './letter.js';

const SB = { url: 'https://itupjrknklzvmmqicuyc.supabase.co', key: 'sb_publishable_fQnZLJnaC-dAHBuGBHJgjQ_RUHCe_7S' };
const TOKEN = 'pm.portal.token';      // client session (localStorage, 30 days, server-checked every load)
const ADV = 'pm.portal.advisor';      // Patrick's Supabase session (sessionStorage: gone when the tab closes)
const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const PHASES = [['pre_listing', 'Pre-listing'], ['launch', 'Launch'], ['live', 'On market'], ['under_contract', 'Under contract'], ['closed', 'Closed']];

// ---------------------------------------------------------------- Supabase
async function rpc(name, body = {}, bearer) {
  const r = await fetch(`${SB.url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SB.key, Authorization: 'Bearer ' + (bearer || SB.key), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) { const e = new Error('rpc ' + r.status); e.status = r.status; throw e; }
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
async function gotrue(path, body) {
  const r = await fetch(`${SB.url}/auth/v1/${path}`, { method: 'POST', headers: { apikey: SB.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.msg || j.error_description || j.message || 'auth ' + r.status);
  return j;
}
const adv = {
  get() { try { return JSON.parse(sessionStorage.getItem(ADV)); } catch { return null; } },
  set(s) { sessionStorage.setItem(ADV, JSON.stringify({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600) })); },
  clear() { sessionStorage.removeItem(ADV); },
  async token() {
    const s = this.get(); if (!s) return null;
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    try { const n = await gotrue('token?grant_type=refresh_token', { refresh_token: s.refresh_token }); this.set(n); return n.access_token; }
    catch { this.clear(); return null; }
  },
};

// ---------------------------------------------------------------- boot
const params = new URLSearchParams(location.search);
boot();
async function boot() {
  $('#signout').onclick = signOut;
  if (adv.get()) return advisorStart();
  const tok = localStorage.getItem(TOKEN);
  if (!tok) return gate();
  try {
    const p = await rpc('client_portal_view', { p_token: tok });
    if (!p) { localStorage.removeItem(TOKEN); return gate('That sign-in has ended. Enter your email and access code again.'); }
    $('#signout').hidden = false;
    render(p);
  } catch (e) { gate('The portal could not reach its data just now. Try again in a minute.'); }
}
async function signOut() {
  const tok = localStorage.getItem(TOKEN);
  if (tok) { rpc('client_portal_sign_out', { p_token: tok }).catch(() => {}); localStorage.removeItem(TOKEN); }
  if (adv.get()) { const t = await adv.token(); if (t) fetch(`${SB.url}/auth/v1/logout`, { method: 'POST', headers: { apikey: SB.key, Authorization: 'Bearer ' + t } }).catch(() => {}); adv.clear(); }
  $('#advisor').hidden = true; $('#advisor').innerHTML = '';
  $('#signout').hidden = true;
  history.replaceState(null, '', location.pathname);
  gate('You are signed out.');
}

// ---------------------------------------------------------------- sign in
function gate(message = '') {
  document.title = 'Private client portal · Patrick Milhaupt';
  app.innerHTML = `
  <section class="gate"><div class="card">
    <p class="eyebrow">Private client portal</p>
    <h1>Your home, against the market.</h1>
    <p>Sign in with your email and the access code Patrick sent you.</p>
    <form id="client" autocomplete="on" novalidate>
      <label class="field"><span>Email</span><input name="email" type="email" autocomplete="email" required></label>
      <label class="field"><span>Access code</span><input class="code" name="code" autocomplete="one-time-code" maxlength="8" spellcheck="false" autocapitalize="characters" required></label>
      <button class="btn wide" type="submit">Sign in</button>
      <p class="msg" role="status">${esc(message)}</p>
    </form>
    <div class="alt"><button class="linkbtn" id="toAdvisor" type="button">Advisor sign-in</button></div>
  </div></section>`;
  const f = $('#client');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const msg = $('.msg', f), b = $('button', f);
    const email = f.email.value.trim(), code = f.code.value.replace(/\s/g, '').toUpperCase();
    if (!email || code.length !== 8) { msg.textContent = 'Enter your email and the eight-character code.'; return; }
    b.disabled = true; msg.textContent = '';
    try {
      const r = await rpc('client_portal_sign_in', { p_email: email, p_code: code });
      if (r?.ok && r.token) { localStorage.setItem(TOKEN, r.token); return boot(); }
      msg.textContent = r?.locked ? 'Too many tries. Wait fifteen minutes, or ask Patrick for a new code.' : 'That email and code don’t match. Check the code in Patrick’s note.';
    } catch { msg.textContent = 'The portal could not reach its data just now. Try again in a minute.'; }
    b.disabled = false;
  };
  $('#toAdvisor').onclick = advisorGate;
}

function advisorGate() {
  app.innerHTML = `
  <section class="gate"><div class="card">
    <p class="eyebrow">Advisor</p>
    <h1>Patrick’s sign-in</h1>
    <p>Your cockpit account. We email a six-digit code, or use your password.</p>
    <form id="adv" novalidate>
      <label class="field"><span>Email</span><input name="email" type="email" autocomplete="username" required></label>
      <label class="field" id="pwf"><span>Password (or leave blank for a code)</span><input name="password" type="password" autocomplete="current-password"></label>
      <label class="field" id="codef" hidden><span>Six-digit code</span><input class="code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6"></label>
      <button class="btn wide" type="submit">Continue</button>
      <p class="msg" role="status"></p>
    </form>
    <div class="alt"><button class="linkbtn" id="toClient" type="button">Client sign-in</button></div>
  </div></section>`;
  const f = $('#adv'), msg = $('.msg', f);
  let codeSent = false;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const email = f.email.value.trim(); if (!email) { msg.textContent = 'Enter your email.'; return; }
    const b = $('button', f); b.disabled = true; msg.textContent = '';
    try {
      if (codeSent) adv.set(await gotrue('verify', { type: 'email', email, token: f.code.value.trim() }));
      else if (f.password.value) adv.set(await gotrue('token?grant_type=password', { email, password: f.password.value }));
      else {
        await gotrue('otp', { email, create_user: false });
        codeSent = true; $('#codef').hidden = false; $('#pwf').hidden = true;
        msg.textContent = 'Check your email for the six-digit code.'; b.disabled = false; f.code.focus(); return;
      }
      return advisorStart();
    } catch (err) {
      msg.textContent = /signups not allowed|not found/i.test(err.message) ? 'That email is not the advisor account.' : /expired|invalid/i.test(err.message) ? 'That code or password didn’t work.' : err.message;
    }
    b.disabled = false;
  };
  $('#toClient').onclick = () => gate();
}

// ---------------------------------------------------------------- advisor
let homes = [];
async function advisorStart() {
  const t = await adv.token();
  if (!t) return advisorGate();
  app.innerHTML = '<div class="loading">Loading your clients’ homes</div>';
  let list;
  try { list = await rpc('client_portal_homes', {}, t); } catch { list = null; }
  if (!list) { adv.clear(); gate('That account is not the portal’s advisor.'); return; }
  homes = list;
  $('#signout').hidden = false;
  if (!homes.length) { app.innerHTML = '<div class="wrap loading">No active seller homes yet. Run client_portal_sync().</div>'; return; }
  const id = homes.some((h) => h.id === params.get('home')) ? params.get('home') : homes[0].id;
  advisorOpen(id);
}
async function advisorOpen(id) {
  const t = await adv.token(); if (!t) return advisorGate();
  params.set('home', id); history.replaceState(null, '', '?' + params);
  app.innerHTML = '<div class="loading">Loading</div>';
  const p = await rpc('client_portal_view', { p_home: id }, t).catch(() => null);
  if (!p) { app.innerHTML = '<div class="wrap loading">That home could not be loaded.</div>'; return; }
  advisorBar(p);
  render(p);
}
function advisorBar(p) {
  const bar = $('#advisor'); bar.hidden = false;
  const d = p.delivery || {}, access = p.access || [];
  bar.innerHTML = `<div class="wrap">
    <div class="row">
      <label class="field grow"><span>Advisor view · ${homes.length} homes</span>
        <select id="homeSel">${homes.map((h) => `<option value="${esc(h.id)}"${h.id === p.home.id ? ' selected' : ''}>${esc(h.address)} · ${esc(h.village)} · ${esc(phaseLabel(h.phase))} · ${fmt.short(h.projected_price)}${h.invited ? ' · invited' : ''}</option>`).join('')}</select></label>
      <span class="badge ${d.send_mode === 'send' ? 'send' : 'hold'}">${d.send_mode === 'send' ? 'Friday letters sending' : 'Friday letters held'}</span>
    </div>
    <details${params.get('manage') ? ' open' : ''}><summary>Manage this home</summary><div class="panel">
      <div class="stack"><h3>Projected price</h3>
        <p>Step 3.06B. The market-adjusted value runs from the day you set it. Today: ${fmt.money(p.home.projected_price)}, set ${fmt.date(p.home.price_set_on)}.</p>
        <form id="priceF" class="row"><label class="field grow"><span>New projected price</span><input name="price" inputmode="numeric" placeholder="${esc(p.home.projected_price)}"></label><button class="btn">Set</button></form>
        <p class="msg" id="priceMsg"></p></div>
      <div class="stack"><h3>Client access</h3>
        <ul class="access">${access.length ? access.map((a) => `<li><span>${esc(a.email)}</span><small>${a.revoked ? 'withdrawn' : a.last_seen ? 'seen ' + fmt.date(String(a.last_seen).slice(0, 10)) : 'not yet signed in'}</small>${a.revoked ? '' : `<button class="linkbtn" data-revoke="${esc(a.email)}" type="button">Withdraw</button>`}</li>`).join('') : '<li><span>No one invited yet.</span></li>'}</ul>
        <form id="inviteF" class="row"><label class="field grow"><span>Client email</span><input name="email" type="email"></label><button class="btn">Create code</button></form>
        <div id="codeOut"></div></div>
      <div class="stack"><h3>Friday letters</h3>
        ${d.send_mode === 'send'
          ? `<p>Sending every Friday from ${esc(d.sender)} since ${fmt.date(String(d.approved_at || '').slice(0, 10))}.</p><button class="btn" id="holdB" type="button">Hold letters</button>`
          : `<p>Letters are written every Friday and held here for you to read. Nothing goes out until you switch sending on.</p>
             <form id="sendF" class="row"><label class="field grow"><span>Send from</span><input name="sender" type="email" placeholder="your work address"></label><button class="btn">Start sending</button></form>`}
        <button class="linkbtn" id="previewL" type="button">Preview this Friday’s letter</button>
        <p class="msg" id="delMsg"></p></div>
    </div></details></div>`;
  $('#homeSel').onchange = (e) => advisorOpen(e.target.value);
  $('#priceF').onsubmit = async (e) => {
    e.preventDefault();
    const v = parseInt(String(e.target.price.value).replace(/[^0-9]/g, ''), 10);
    if (!(v > 0)) { $('#priceMsg').textContent = 'Enter a price in dollars.'; return; }
    const ok = await rpc('client_portal_set_price', { p_home: p.home.id, p_price: v }, await adv.token()).catch(() => null);
    if (ok) { homes = (await rpc('client_portal_homes', {}, await adv.token()).catch(() => null)) || homes; advisorOpen(p.home.id); }
    else $('#priceMsg').textContent = 'Not saved.';
  };
  $('#inviteF').onsubmit = async (e) => {
    e.preventDefault();
    const r = await rpc('client_portal_invite', { p_home: p.home.id, p_email: e.target.email.value }, await adv.token()).catch(() => null);
    const out = $('#codeOut');
    if (!r?.ok) { out.innerHTML = '<p class="msg">Check the email address.</p>'; return; }
    out.innerHTML = `<p>Code for ${esc(r.email)}, shown once. Send it to your client yourself, with the link patrick.realestate/portal.</p><span class="codebox">${esc(r.code)}</span> <button class="linkbtn" id="copyC" type="button">Copy</button>`;
    $('#copyC').onclick = () => navigator.clipboard?.writeText(r.code);
    e.target.reset();
  };
  bar.querySelectorAll('[data-revoke]').forEach((b) => b.onclick = async () => {
    await rpc('client_portal_revoke', { p_home: p.home.id, p_email: b.dataset.revoke }, await adv.token()).catch(() => null);
    params.set('manage', '1'); advisorOpen(p.home.id);
  });
  const sendF = $('#sendF');
  if (sendF) sendF.onsubmit = async (e) => {
    e.preventDefault();
    const s = e.target.sender.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) { $('#delMsg').textContent = 'Enter the address letters go out from.'; return; }
    if (!window.confirm(`Start sending Friday letters to every invited client, from ${s}?`)) return;
    const r = await rpc('client_portal_set_delivery', { p_mode: 'send', p_sender: s }, await adv.token()).catch(() => null);
    $('#delMsg').textContent = r?.ok ? 'Sending is on from this Friday.' : 'Not saved.';
    if (r?.ok) advisorOpen(p.home.id);
  };
  $('#previewL').onclick = () => {
    const friday = new Date(); friday.setDate(friday.getDate() + ((5 - friday.getDay() + 7) % 7));
    showLetter(renderLetter(p, { weekOf: friday.toISOString().slice(0, 10) }).html);
  };
  const holdB = $('#holdB');
  if (holdB) holdB.onclick = async () => { await rpc('client_portal_set_delivery', { p_mode: 'hold', p_sender: null }, await adv.token()).catch(() => null); advisorOpen(p.home.id); };
}

// ---------------------------------------------------------------- the page
const phaseLabel = (k) => (PHASES.find((p) => p[0] === k) || [k, k])[1];
const basisLabel = (b, v) => (b === 'village' ? v : 'North Shore');
const fresh = (d, days) => d && (Date.now() - new Date(d + 'T12:00:00').getTime()) / 864e5 <= days;
function delta(v) {
  if (v == null) return '—';
  const dn = v < 0;
  return `<span class="arrow${dn ? ' dn' : ''}" aria-hidden="true">${dn ? '▼' : '▲'}</span>${fmt.pct(v)}`;
}
function section(id, title, dek, foot, opts = {}) {
  return `<section class="sec" id="${id}"><div class="wrap">
    <div class="head"><div><h2>${title}</h2>${dek ? `<p class="dek">${dek}</p>` : ''}</div>${opts.toggle ? `<div class="toggle" role="group" aria-label="View"><button type="button" aria-pressed="true" data-v="chart">Chart</button><button type="button" aria-pressed="false" data-v="table">Table</button></div>` : ''}</div>
    ${opts.legend || ''}<div class="chart" data-chart></div><div data-table hidden></div>${opts.after || ''}
    ${foot ? `<p class="foot">${foot}</p>` : ''}</div></section>`;
}
function wireToggle(id, tableHtml) {
  const s = $('#' + id); if (!s) return;
  const c = $('[data-chart]', s), t = $('[data-table]', s);
  s.querySelectorAll('.toggle button').forEach((b) => b.onclick = () => {
    const tab = b.dataset.v === 'table';
    s.querySelectorAll('.toggle button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    if (tab && !t.innerHTML) t.innerHTML = tableHtml();
    t.hidden = !tab; c.hidden = tab;
  });
}

function render(p) {
  const h = p.home, v = p.value || {}, band = p.band, asOf = p.as_of || {};
  const village = esc(h.village);
  document.title = `${h.address} · Private client portal`;
  const lo = fmt.short(band.lo), hi = fmt.short(band.hi);

  // hero ------------------------------------------------------------
  const facts = [h.beds && `${h.beds} bedrooms`, h.sqft && `${fmt.int(h.sqft)} sq ft`, h.year_built && `built ${h.year_built}`, h.lot_sqft && `${(h.lot_sqft / 43560).toFixed(2)} acres`].filter(Boolean).join(' · ');
  const at = PHASES.findIndex((x) => x[0] === h.phase);
  const when = { pre_listing: h.price_set_on && 'Price set ' + fmt.date(h.price_set_on), launch: h.list_date && 'Lists ' + fmt.date(h.list_date), live: h.list_date && 'Since ' + fmt.date(h.list_date), under_contract: h.contract_date && fmt.date(h.contract_date), closed: h.close_date && fmt.date(h.close_date) };
  const phases = PHASES.map(([k, l], i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"${i === at ? ' aria-current="step"' : ''}>${l}${when[k] && i <= at ? `<small>${esc(when[k])}</small>` : ''}</li>`).join('');
  let big, label, sub;
  if (v.adjusted_price != null) {
    label = 'Market-adjusted value'; big = fmt.money(v.adjusted_price);
    sub = v.chg_since_set === 0 || h.price_set_on === new Date().toISOString().slice(0, 10)
      ? `Projected at ${fmt.money(h.projected_price)} on ${fmt.date(h.price_set_on)}. From here this figure moves with the price per square foot of homes like yours, every <em>week</em>.`
      : `Projected at ${fmt.money(h.projected_price)} on ${fmt.date(h.price_set_on)}. Homes like yours have moved ${fmt.pct(v.chg_since_set)} per square foot <em>since</em>.`;
  } else {
    label = 'Projected price'; big = fmt.money(h.projected_price);
    sub = `Fewer than eight homes like yours sold in the last year, too few to move this figure <em>honestly</em>. It holds at your projected price; the market around it is below.`;
  }
  const basisN = v.basis === 'too_few' ? '—' : fmt.int(v.n_now);
  let html = `
  <section class="hero"><div class="wrap">
    <p class="eyebrow">${village} · ${esc(phaseLabel(h.phase))}</p>
    <h1>${esc(h.address)}</h1>
    ${facts ? `<p class="facts">${esc(facts)}</p>` : ''}
    <ol class="phases" aria-label="Where your sale stands">${phases}</ol>
    <div class="value">
      <div><div class="label">${label}</div><div class="big">${big}</div><p class="sub">${sub}</p></div>
      <div class="tiles">
        <div class="tile"><div class="k">90 days</div><div class="v">${delta(v.chg_90d)}</div><div class="n">per sq ft</div></div>
        <div class="tile"><div class="k">12 months</div><div class="v">${delta(v.chg_12m)}</div><div class="n">per sq ft</div></div>
        <div class="tile"><div class="k">Sales behind it</div><div class="v">${basisN}</div><div class="n">${v.basis === 'too_few' ? 'too few to index' : esc(basisLabel(v.basis, h.village)) + ', 12 months'}</div></div>
      </div>
    </div>
  </div></section>`;

  // 1. the index ------------------------------------------------------
  const idx = p.index || [];
  if (idx.length > 2) {
    const c = v.chg_12m;
    const t = c == null ? 'The price per square foot of homes like yours, month by month'
      : Math.abs(c) < 0.005 ? 'The price per square foot of homes like yours is flat over twelve months'
      : `The price per square foot of homes like yours is ${c > 0 ? 'up' : 'down'} ${fmt.pct(Math.abs(c)).replace('+', '')} over twelve months`;
    html += section('index', t,
      `Median price per square foot of ${esc(basisLabel(v.basis, h.village))} sales between ${fmt.short(band.index_lo)} and ${fmt.short(band.index_hi)}, twelve months trailing, each month since ${idx[0][0].slice(0, 4)}. The ring marks the day your price was set; the gold point is today.`,
      `Source: MLS closed sales through ${fmt.date(asOf.sales)}. Homes under 800 sq ft left out; a month shows when at least eight sales qualify. This index, not a single sale, moves your market-adjusted value.`,
      { toggle: true, legend: `<div class="legend"><span><i class="line" style="background:var(--cobalt)"></i>Comparable $ per sq ft</span><span><i style="border:1.5px solid var(--gold)"></i>Price set</span><span><i style="background:var(--gold)"></i>Today</span></div>` });
  }

  // 2. the field -------------------------------------------------------
  const F = p.field || { d: [], p: [], s: [] };
  const nF = F.d.length;
  const epoch = F.epoch ? new Date(F.epoch + 'T12:00:00').getTime() : 0;
  const yearAgoDay = asOf.sales ? (new Date(asOf.sales + 'T12:00:00').getTime() - epoch) / 864e5 - 365 : 0;
  let k12 = 0; for (let i = 0; i < nF; i++) if (F.d[i] >= yearAgoDay && F.p[i] >= band.lo && F.p[i] <= band.hi) k12++;
  if (nF > 20) {
    html += section('field', `${fmt.int(nF)} homes have sold in ${village} since 2008. ${k12 ? `${fmt.int(k12)} of them sold in your band in the last twelve months.` : 'None sold in your band in the last twelve months.'}`,
      `Each dot is one closed sale. Blue dots sold between ${lo} and ${hi}, the range a buyer at your price also tours; the gold line is your projected price.`,
      `Source: MLS closed sales in ${village}, January 2008 to ${fmt.date(asOf.sales)}, sales of $50,000 and up. Price scale is logarithmic.`,
      { toggle: true, legend: `<div class="legend"><span><i style="background:var(--cobalt)"></i>Sold in your band</span><span><i style="background:#C5CEDC;opacity:.5"></i>Other sales</span><span><i class="line" style="background:var(--gold)"></i>Your price</span></div>` });
  }

  // 3. the competition ----------------------------------------------------
  const comps = p.competition || [];
  const cuts = comps.filter((c) => c.cut).length;
  html += section('competition',
    comps.length ? `${comps.length} ${comps.length === 1 ? 'home competes' : 'homes compete'} for your buyer today${cuts ? `; ${cuts} ${cuts === 1 ? 'has' : 'have'} cut ${cuts === 1 ? 'its' : 'their'} price` : ''}` : `No home in your band is for sale in ${village} today`,
    `Homes for sale in ${village} between ${lo} and ${hi}, by asking price and days on market. A ring and a line show where a seller started before cutting. ${p.contracts ? `${p.contracts} more in the band ${p.contracts === 1 ? 'is' : 'are'} already under contract.` : 'None in the band is under contract.'}`,
    `Source: MLS, active and new listings as of ${fmt.date(asOf.market || asOf.sales)}. Addresses are left out on purpose.`,
    { toggle: comps.length > 0 });

  // 4. recent closings ------------------------------------------------------
  const rec = Object.fromEntries((p.recent || []).map((r) => [r.window, r]));
  const now = rec.now || {}, ago = rec.year_ago || {};
  const chP = now.median_price && ago.median_price ? now.median_price / ago.median_price - 1 : null;
  const cmp = (k, f, label) => `<div class="tile"><div class="k">${label}</div><div class="v">${f(now[k])}</div><div class="was">A year ago: ${f(ago[k])}</div></div>`;
  html += `<section class="sec" id="recent"><div class="wrap"><div class="head"><div>
    <h2>${now.n ? `Homes in your band sold for a median ${fmt.short(now.median_price)} in the last ninety days${chP != null ? `, ${fmt.pct(chP)} against the same weeks a year ago` : ''}` : 'No home in your band closed in the last ninety days'}</h2>
    <p class="dek">${fmt.int(now.n || 0)} closings in ${village} between ${lo} and ${hi} in the last ninety days, against ${fmt.int(ago.n || 0)} in the same weeks a year earlier.</p></div></div>
    <div class="compare">${cmp('median_price', fmt.short, 'Median sale price')}${cmp('median_sp_lp', fmt.ratio, 'Sale to list price')}${cmp('median_dom', (x) => x == null ? '—' : Math.round(x) + ' days', 'Days on market')}${cmp('median_ppsf', (x) => x == null ? '—' : '$' + Math.round(x), 'Per sq ft')}</div>
    <p class="foot">Source: MLS closed sales through ${fmt.date(asOf.sales)}. Medians; sale to list compares the closing price with the last asking price.</p></div></section>`;

  // 5. the village this week ---------------------------------------------------
  const vk = p.village || {};
  const g = (k) => (vk['all.' + k] || [])[0];
  const ms = g('months_supply');
  if (Object.keys(vk).length && fresh(asOf.market, 14)) {
    const kind = ms == null ? '' : ms < 4 ? 'a seller’s market' : ms <= 6 ? 'a balanced market' : 'a buyer’s market';
    const tile = (k, l, f) => `<div class="tile"><div class="k">${l}</div><div class="v">${g(k) == null ? '—' : f(g(k))}</div></div>`;
    html += `<section class="sec" id="village"><div class="wrap"><div class="head"><div>
      <h2>${ms != null ? `${village} has ${Number(ms).toFixed(1)} months of supply, ${kind}` : `${village} this week`}</h2>
      <p class="dek">The whole village, every price. Months of supply is homes for sale divided by the monthly pace of sales; under four usually favours sellers, over six buyers.</p></div></div>
      <div class="pulse">${tile('homes_for_sale', 'For sale', fmt.int)}${tile('under_contract', 'Under contract', fmt.int)}${tile('rolling7_new_unique', 'New, 7 days', fmt.int)}${tile('trailing30_closed_sales', 'Closed, 30 days', fmt.int)}${tile('trailing30_median_price', 'Median, 30 days', fmt.short)}${tile('trailing30_median_dom', 'Days on market', (x) => Math.round(x))}</div>
      <p class="foot">Source: nightly MLS feed for ${village}, as of ${fmt.date(asOf.market)}. Counts follow the feed’s definition since November 18, 2026.</p></div></section>`;
  }

  // 6. Zillow ---------------------------------------------------------------
  const z = p.zillow?.latest;
  if (z && z.zestimate) {
    const vsP = z.zestimate / h.projected_price - 1;
    html += `<section class="sec" id="zillow"><div class="wrap"><div class="head"><div>
      <h2>Zillow’s estimate is ${fmt.short(z.zestimate)}, ${Math.abs(vsP) < 0.005 ? 'level with' : `${fmt.pct(Math.abs(vsP)).replace('+', '')} ${vsP > 0 ? 'above' : 'below'}`} your projected price</h2>
      <p class="dek">Buyers see this number first. Where it sits against your price shapes how they read the listing.</p></div></div>
      <div class="zgrid"><div>
        <div class="tile"><div class="k">Zestimate</div><div class="v">${fmt.money(z.zestimate)}</div></div>
        ${z.range_low && z.range_high ? `<div class="tile"><div class="k">Zillow’s range</div><div class="v">${fmt.short(z.range_low)} – ${fmt.short(z.range_high)}</div></div>` : ''}
        ${z.rent_zestimate ? `<div class="tile"><div class="k">Rent Zestimate</div><div class="v">${fmt.money(z.rent_zestimate)}/mo</div></div>` : ''}
      </div><div><div class="chart" data-z></div></div></div>
      <p class="disclaimer">${esc(z.note || '')}</p>
      <p class="foot">Source: Zillow, as of ${fmt.date(z.as_of)}.</p></div></section>`;
  }

  // 7. launch ---------------------------------------------------------------
  const L = p.launch;
  let launchStats = null;
  if (L && L.mine && L.mine.length) {
    html += section('launch', '', '', `Source: Zillow listing activity, tracked daily for ${fmt.int(L.n_launches)} North Shore launches since June 2026.`,
      { toggle: true, legend: `<div class="legend"><span><i class="line" style="background:var(--cobalt)"></i>Your listing</span><span><i class="line" style="background:var(--slate-solid)"></i>Typical launch</span><span><i style="background:var(--cobalt-faint);border:1px solid var(--cobalt-soft)"></i>Middle half of launches</span></div>` });
  } else if (L) {
    html += `<section class="sec" id="launch"><div class="wrap"><h2>Your listing’s Zillow activity appears here after its first day on market.</h2></div></section>`;
  }

  // 8. letters --------------------------------------------------------------
  const letters = p.letters || [];
  if (letters.length || p.advisor) {
    html += `<section class="sec" id="letters"><div class="wrap"><div class="head"><div><h2>Friday letters</h2>
      <p class="dek">${p.advisor ? 'Every letter written for this home. Held letters wait for you; clients see only letters that went out.' : 'Each Friday, the week’s market and your number, in your inbox. Every one sent is listed here.'}</p></div></div>
      ${letters.length ? `<ul class="letters">${letters.map((l, i) => `<li><span class="d">${fmt.date(l.week_of)}</span><span class="s">${esc(l.subject)}</span>${p.advisor ? `<span class="st ${l.status}">${esc(l.status)}</span>${l.html ? `<button class="linkbtn" data-letter="${i}" type="button">Preview</button>` : ''}` : ''}</li>`).join('')}</ul>` : '<p class="dek">No letter yet. The first is written on Friday.</p>'}
      <div id="letterPreview"></div></div></section>`;
  }

  html += `<footer class="colophon"><div class="wrap">
    <div><b>Patrick Milhaupt</b>, Global Real Estate Advisor and Associate Broker, Jameson Sotheby’s International Realty. 1050 N Western Ave, Lake Forest, IL 60045. License 475.177332.</div>
    <div>Updated ${fmt.date(String(asOf.generated || '').slice(0, 10))}. Market figures come from MLS records and are not an appraisal. Your number moves with the market every week; the price we list at is a decision we make together.</div>
  </div></footer>`;

  app.innerHTML = html;

  // charts ------------------------------------------------------------------
  const chartOf = (id) => $(`#${id} [data-chart]`);
  if (idx.length > 2) {
    indexChart(chartOf('index'), idx, { setOn: h.price_set_on, setV: v.ppsf_at_set });
    wireToggle('index', () => table([{ h: 'Twelve months to', f: (r) => fmt.month(r[0]) }, { h: '$ per sq ft', r: 1, f: (r) => '$' + Math.round(r[1]) }, { h: 'Sales', r: 1, f: (r) => fmt.int(r[2]) }], idx.slice().reverse()));
  }
  if (nF > 20) {
    fieldChart(chartOf('field'), F, band, h.projected_price, asOf.sales);
    wireToggle('field', () => {
      const rows = []; for (let i = nF - 1; i >= 0 && rows.length < 40; i--) if (F.p[i] >= band.lo && F.p[i] <= band.hi) rows.push(i);
      return table([{ h: 'Closed', f: (i) => fmt.date(new Date(epoch + F.d[i] * 864e5).toISOString().slice(0, 10)) }, { h: 'Price', r: 1, f: (i) => fmt.money(F.p[i]) }, { h: 'Sq ft', r: 1, f: (i) => F.s[i] ? fmt.int(F.s[i]) : '—' }, { h: 'Per sq ft', r: 1, f: (i) => F.s[i] ? '$' + Math.round(F.p[i] / F.s[i]) : '—' }], rows) + '<p class="foot">The forty most recent sales in your band.</p>';
    });
  }
  if (comps.length) {
    competitionChart(chartOf('competition'), comps, band, h.projected_price);
    wireToggle('competition', () => table([{ h: 'Asking', r: 1, f: (c) => fmt.money(c.price) }, { h: 'First asked', r: 1, f: (c) => c.cut ? fmt.money(c.original) : '—' }, { h: 'Days', r: 1, k: 'dom' }, { h: 'Sq ft', r: 1, f: (c) => c.sqft ? fmt.int(c.sqft) : '—' }, { h: 'Beds', r: 1, f: (c) => c.beds ?? '—' }], comps));
  } else chartOf('competition')?.remove();
  if (z && z.zestimate && (p.zillow.series || []).length > 1) zillowChart($('[data-z]'), p.zillow.series);
  if (L && L.mine && L.mine.length) {
    launchStats = launchChart(chartOf('launch'), L);
    const me = launchStats.mine[launchStats.mine.length - 1];
    const st = launchStats.stats.find((s) => s.d === me?.d);
    const ahead = me && st ? Math.round(100 * st.all.filter((x) => x < me.s).length / st.all.length) : null;
    const s = $('#launch');
    $('h2', s).textContent = me ? `Day ${me.d} on market: ${fmt.int(me.s)} saves on Zillow${ahead != null ? `, ahead of ${ahead}% of launches at the same day` : ''}` : 'Your launch';
    const dek = document.createElement('p'); dek.className = 'dek';
    dek.textContent = `Zillow saves by day on market: your listing in blue against every North Shore launch we follow. The shaded band holds the middle half; the dashed line is the typical launch. A save is a buyer bookmarking the home, the earliest sign of a showing.`;
    $('.head > div', s).appendChild(dek);
    wireToggle('launch', () => table([{ h: 'Day', k: 'd' }, { h: 'Views', r: 1, f: (r) => fmt.int(r.v) }, { h: 'Saves', r: 1, f: (r) => fmt.int(r.s) }, { h: 'Typical saves', r: 1, f: (r) => { const q = launchStats.stats.find((x) => x.d === r.d); return q ? fmt.int(q.med) : '—'; } }], launchStats.mine));
  }
  document.querySelectorAll('[data-letter]').forEach((b) => b.onclick = () => showLetter(letters[+b.dataset.letter].html));
}
// Letters render in a sandboxed frame: no scripts, no access to this page.
function showLetter(html) {
  const box = $('#letterPreview'); if (!box) return;
  box.innerHTML = '';
  const f = document.createElement('iframe');
  f.className = 'preview'; f.setAttribute('sandbox', ''); f.title = 'Letter preview'; f.srcdoc = html;
  box.appendChild(f); f.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

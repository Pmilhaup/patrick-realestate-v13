// Client portal: the server-rendered pages (sign-in, the page shell, Patrick's admin). Plain strings, no client data
// in this file: everything shown comes from D1 at request time.

export const VILLAGES = ['Glencoe', 'Highland Park', 'Kenilworth', 'Lake Bluff', 'Lake Forest', 'Wilmette', 'Winnetka'];
export const PHASES = [['pre_listing', 'Pre-listing'], ['launch', 'Launch'], ['live', 'On market'], ['under_contract', 'Under contract'], ['closed', 'Closed']];
const phaseLabel = (k) => (PHASES.find((p) => p[0] === k) || [k, k])[1];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => (v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US'));
const TZ = 'America/Chicago';
export const todayCT = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const day = (d) => (d ? new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '—');
// D1 datetime('now') is UTC without a zone; show it on Chicago time
const when = (t) => (t ? new Date(String(t).replace(' ', 'T') + 'Z').toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: TZ }) : '—');
export const hoursSince = (t) => (t ? (Date.now() - new Date(String(t).replace(' ', 'T') + 'Z').getTime()) / 36e5 : Infinity);

function doc(title, body, opts = {}) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="same-origin">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#0B1626">
<title>${esc(title)}</title>
<link rel="icon" href="/brand/mark/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/brand/fonts.css">
<link rel="stylesheet" href="/portal/portal.css">
${opts.script ? '<script type="module" src="/portal/portal.js"></script>' : ''}
</head>
<body${opts.bodyClass ? ` class="${opts.bodyClass}"` : ''}>
${body}
</body>
</html>`;
}

function mast(tag, right = '') {
  return `<header class="mast">
  <div class="wrap">
    <img src="/brand/mark/p-gilt.svg" alt="" width="26" height="34">
    <div class="who">Patrick Milhaupt<small>Jameson Sotheby's International Realty</small></div>
    <div class="sp"></div>
    <span class="tag">${esc(tag)}</span>
    ${right}
  </div>
</header>`;
}

// /portal itself, and any address that is not a page
export function notice() {
  return doc('Private client portal · Patrick Milhaupt', `${mast('Private client portal')}
<section class="gate"><div class="card">
  <p class="eyebrow">Private client portal</p>
  <h1>This page is private.</h1>
  <p>Each client has a page of their own. Open the link Patrick sent you, or ask him for it.</p>
  <div class="alt"><a href="/">patrick.realestate</a></div>
</div></section>`);
}

export function unavailable() {
  return doc('Private client portal · Patrick Milhaupt', `${mast('Private client portal')}
<section class="gate"><div class="card">
  <p class="eyebrow">Private client portal</p>
  <h1>Back shortly.</h1>
  <p>The portal is closed for a moment. Please try again later, or call Patrick.</p>
</div></section>`);
}

// The sign-in card for one page. An address that is not a page gets exactly this card too.
export function gate(slug, message = '', locked = false) {
  return doc('Private client portal · Patrick Milhaupt', `${mast('Private client portal')}
<section class="gate"><div class="card">
  <p class="eyebrow">Private client portal</p>
  <h1>Your home, against the market.</h1>
  <p>Enter the password Patrick sent you.</p>
  <form method="post" action="/portal/${esc(slug)}" autocomplete="on">
    <input type="text" name="username" value="Patrick Milhaupt client portal" autocomplete="username" hidden readonly>
    <label class="field"><span>Password</span><input class="code" name="password" type="password" autocomplete="current-password" spellcheck="false" autocapitalize="characters" required${locked ? ' disabled' : ''} autofocus></label>
    <button class="btn wide" type="submit"${locked ? ' disabled' : ''}>Open my page</button>
    <p class="msg" role="status">${esc(message)}</p>
  </form>
  <div class="alt">Case, spaces and dashes don’t matter. Lost the password? Patrick can send a new one.</div>
</div></section>`);
}

// The page itself: an empty shell; portal.js fetches the data from <page>/data after sign-in.
export function shell(home, advisor) {
  const right = advisor
    ? `<a class="linkbtn" href="/portal/admin">Back to admin</a>`
    : `<form method="post" action="/portal/${esc(home.slug)}/signout"><button class="linkbtn" type="submit">Sign out</button></form>`;
  const bar = advisor ? `<div class="advisor"><div class="wrap"><div class="row">
    <span class="badge hold">Advisor preview</span>
    <span class="grow">You are seeing ${esc(home.title)} as your client sees it. ${home.pw_hash ? '' : 'No password yet, so your client cannot open it. '}${home.active ? '' : 'This page is locked. '}</span>
    <a class="linkbtn" href="/portal/admin/letter/${esc(home.slug)}/next" target="_blank" rel="noopener">Preview this Friday’s letter</a>
  </div></div></div>` : '';
  return doc(`${home.title} · Private client portal`, `${mast('Private client portal', right)}
${bar}
<main id="app"><div class="loading" id="boot">Opening your page</div></main>
<noscript><div class="wrap loading">This page needs JavaScript turned on.</div></noscript>`, { script: true });
}

// ---------------------------------------------------------------- admin
export function adminLogin(message = '', unset = false, locked = false) {
  return doc('Portal admin · Patrick Milhaupt', `${mast('Portal admin')}
<section class="gate"><div class="card">
  <p class="eyebrow">Portal admin</p>
  <h1>Patrick’s sign-in</h1>
  ${unset
    ? '<p>The admin password is not set up yet. In Cloudflare, open the Pages project patrick-realestate-v13, then Settings, Variables and Secrets, and add a secret named PORTAL_ADMIN_PASSWORD. It works from the next deploy.</p>'
    : `<p>The admin password you set in Cloudflare.</p>
  <form method="post" action="/portal/admin">
    <input type="hidden" name="op" value="login">
    <input type="text" name="username" value="Portal admin" autocomplete="username" hidden readonly>
    <label class="field"><span>Admin password</span><input name="password" type="password" autocomplete="current-password" required${locked ? ' disabled' : ''} autofocus></label>
    <button class="btn wide" type="submit"${locked ? ' disabled' : ''}>Sign in</button>
    <p class="msg" role="status">${esc(message)}</p>
  </form>`}
</div></section>`);
}

const opt = (v, l, cur) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`;
function homeFields(h = {}) {
  return `<div class="fgrid">
    <label class="field span2"><span>Street address</span><input name="address" required maxlength="120" value="${esc(h.address)}" placeholder="As it appears on the listing"></label>
    <label class="field"><span>Village</span><select name="village" required>${h.village ? '' : '<option value="">Choose</option>'}${VILLAGES.map((v) => opt(v, v, h.village)).join('')}</select></label>
    <label class="field"><span>Phase</span><select name="phase">${PHASES.map(([k, l]) => opt(k, l, h.phase || 'pre_listing')).join('')}</select></label>
    <label class="field"><span>Projected price</span><input name="projected_price" required inputmode="numeric" value="${h.projected_price ? esc(h.projected_price) : ''}" placeholder="2450000"></label>
    <label class="field"><span>Price set on</span><input name="price_set_on" type="date" required value="${esc(h.price_set_on || todayCT())}"></label>
    <label class="field"><span>List date</span><input name="list_date" type="date" value="${esc(h.list_date)}"></label>
    <label class="field"><span>Contract date</span><input name="contract_date" type="date" value="${esc(h.contract_date)}"></label>
    <label class="field"><span>Close date</span><input name="close_date" type="date" value="${esc(h.close_date)}"></label>
    <label class="field span2"><span>Page title (optional)</span><input name="title" maxlength="120" value="${h.title && h.title !== h.address ? esc(h.title) : ''}" placeholder="The address, unless you write something else"></label>
    <label class="field span2"><span>Letter recipients (for later; nothing is sent)</span><input name="recipients" maxlength="300" value="${esc(h.recipients)}" placeholder="name@example.com, second@example.com"></label>
  </div>`;
}

function dataCell(h, snap) {
  if (!snap) return `<span class="st warn">Waiting for the morning refresh</span>`;
  const age = hoursSince(snap.built_at);
  const st = age <= 26 ? `<span class="st ok">Current</span>` : `<span class="st warn">Stale, ${Math.floor(age / 24)} ${Math.floor(age / 24) === 1 ? 'day' : 'days'}</span>`;
  return `${st}<small>Sales through ${day(snap.as_of)} · built ${when(snap.built_at)}</small>`;
}

export function adminPage({ origin, homes, snaps, markets, run, letters, config, flash, password }) {
  const snap = Object.fromEntries(snaps.map((s) => [s.slug, s]));
  const lettersBy = {};
  for (const l of letters) (lettersBy[l.slug] ||= []).push(l);
  const open = homes.filter((h) => h.active);
  const current = open.filter((h) => snap[h.slug] && hoursSince(snap[h.slug].built_at) <= 26).length;
  const runAge = run ? hoursSince(run.run_at) : Infinity;
  const runOk = run && run.ok && runAge <= 26;
  const launch = markets.find((m) => m.key === 'launch');
  // every village with an open page needs its field, rebuilt weekly
  const need = [...new Set(open.map((h) => h.village))];
  const fresh = new Set(markets.filter((m) => m.key.startsWith('field:') && hoursSince(m.built_at) <= 24 * 8).map((m) => m.key.slice(6)));
  const fieldsOk = need.filter((v) => fresh.has(v)).length;

  const banner = password
    ? `<div class="flash pw" role="status"><p class="eyebrow">New password, shown once</p>
        <p>For <b>${esc(password.title)}</b>. Send the link and the password to your client yourself, ideally by two different routes (the link by email, the password by text). It will not be shown again; if it is lost, make a new one.</p>
        <div class="row"><span class="codebox">${esc(password.pw)}</span></div>
        <p class="link">${esc(origin)}/portal/${esc(password.slug)}</p></div>`
    : flash ? `<div class="flash" role="status"><p>${esc(flash)}</p></div>` : '';

  const rows = homes.map((h) => {
    const ls = lettersBy[h.slug] || [];
    return `<tr id="h-${esc(h.slug)}" class="${h.active ? '' : 'locked'}">
      <td><b>${esc(h.title)}</b>${h.title !== h.address ? `<small>${esc(h.address)}</small>` : ''}<small>${esc(h.village)} · ${esc(phaseLabel(h.phase))}</small></td>
      <td class="r"><span class="fig">${money(h.projected_price)}</span><small>set ${day(h.price_set_on)}</small></td>
      <td>${h.active ? dataCell(h, snap[h.slug]) : '<span class="st">Locked</span><small>Not refreshed while locked</small>'}</td>
      <td>${h.pw_hash ? `Set<small>${when(h.pw_set_at)}</small>` : '<span class="st warn">None yet</span>'}</td>
      <td class="acts">
        <a class="linkbtn" href="/portal/${esc(h.slug)}">Open page</a>
        ${snap[h.slug] ? `<a class="linkbtn" href="/portal/admin/letter/${esc(h.slug)}/next" target="_blank" rel="noopener">Friday letter</a>` : ''}
        <form method="post" action="/portal/admin"><input type="hidden" name="op" value="password"><input type="hidden" name="slug" value="${esc(h.slug)}"><button class="linkbtn" type="submit">${h.pw_hash ? 'New password' : 'Make password'}</button></form>
        <form method="post" action="/portal/admin"><input type="hidden" name="op" value="${h.active ? 'lock' : 'unlock'}"><input type="hidden" name="slug" value="${esc(h.slug)}"><button class="linkbtn" type="submit">${h.active ? 'Lock' : 'Unlock'}</button></form>
      </td></tr>
      <tr class="more${h.active ? '' : ' locked'}"><td colspan="5"><details><summary>Edit${ls.length ? ` · ${ls.length} held ${ls.length === 1 ? 'letter' : 'letters'}` : ''}</summary>
        <form method="post" action="/portal/admin" class="edit"><input type="hidden" name="op" value="edit"><input type="hidden" name="slug" value="${esc(h.slug)}">
          ${homeFields(h)}<button class="btn" type="submit">Save</button> <span class="hint">Changes reach the page after the next morning’s refresh.</span></form>
        ${ls.length ? `<ul class="letters">${ls.map((l) => `<li><span class="d">${day(l.week_of)}</span><span class="s"><a class="linkbtn" href="/portal/admin/letter/${esc(h.slug)}/${esc(l.week_of)}" target="_blank" rel="noopener">Read the letter</a></span><span class="st ${esc(l.status)}">${esc(l.status)}</span></li>`).join('')}</ul>` : ''}
      </details></td></tr>`;
  }).join('');

  return doc('Portal admin · Patrick Milhaupt', `${mast('Portal admin', `<form method="post" action="/portal/admin"><input type="hidden" name="op" value="logout"><button class="linkbtn" type="submit">Sign out</button></form>`)}
<main class="admin"><div class="wrap">
  ${banner}
  <section class="ahead">
    <p class="eyebrow">Client pages</p>
    <h1>${open.length} open ${open.length === 1 ? 'page' : 'pages'}, ${current} with current figures</h1>
    <p class="dek">Each home has a private page with its own password. Figures refresh every morning from your market data; nothing here reads MASTER, and nothing is emailed.</p>
  </section>
  <div class="health">
    <div class="tile"><div class="k">Morning refresh</div><div class="v ${runOk ? 'ok' : 'bad'}">${run ? (runOk ? 'On time' : runAge > 26 ? 'Missed' : 'Failed') : 'Not run yet'}</div><div class="n">${run ? `${when(run.run_at)} · ${run.written} written${run.refused ? `, ${run.refused} refused` : ''}` : 'Starts once the job is switched on'}</div></div>
    <div class="tile"><div class="k">Village fields</div><div class="v ${need.length && fieldsOk === need.length ? 'ok' : 'bad'}">${fieldsOk} of ${need.length}</div><div class="n">villages with pages; five years of sales, weekly</div></div>
    <div class="tile"><div class="k">Launch field</div><div class="v ${launch && hoursSince(launch.built_at) <= 24 * 8 ? 'ok' : 'bad'}">${launch ? day(launch.as_of) : 'None yet'}</div><div class="n">Zillow saves by day on market, weekly</div></div>
    <div class="tile"><div class="k">Friday letters</div><div class="v">${config?.send_mode === 'send' ? 'Sending' : 'Held'}</div><div class="n">Written each Friday for you to read; sending is a later step</div></div>
  </div>
  ${homes.length ? `<div class="tablewrap flat"><table class="data homes">
    <thead><tr><th>Home</th><th class="r">Projected</th><th>Figures</th><th>Password</th><th>Page</th></tr></thead>
    <tbody>${rows}</tbody></table></div>` : '<p class="dek">No homes yet. Add the first below.</p>'}
  <section class="add" id="add">
    <h2>Add a home</h2>
    <p class="dek">Address and projected price are all it needs; the page matches the parcel and any listing on its own. Make the password after adding.</p>
    <form method="post" action="/portal/admin"><input type="hidden" name="op" value="add">${homeFields()}<button class="btn" type="submit">Add home</button></form>
  </section>
</div></main>`, { bodyClass: 'adm' });
}

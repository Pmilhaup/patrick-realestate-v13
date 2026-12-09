// Client portal, the Home tab: the home's features from the MLS and the public record, then the Home Book, which the
// client fills in over the listing and which goes to the buyer with the keys. A fact the records know fills its field
// until the client writes over it; clearing an entry brings the fact back. Saves as you type (POST <page>/book).
// Snapshot key 'features': {as_of, src, groups: [[title, [[label, value | [values]], ...]], ...], book: {field: value}}.
// No client data in this file.
import { fmt, esc } from './charts.js';
import { BOOK } from './homebook.js';
import { saver, savedWords } from './net.js';

function partKeys(pt) {
  if (pt.t === 'kv') return pt.f.map((f) => f[0]);
  const names = pt.rows.map((r) => r[0]);
  const out = [];
  for (let i = 1; i <= pt.added; i++) { names.push('x' + i); out.push(`${pt.p}_x${i}_item`); }
  for (const nm of names) for (const c of pt.cols) out.push(`${pt.p}_${nm}_${c[0]}`);
  return out;
}
const SEC_KEYS = Object.fromEntries(BOOK.map((s) => [s.id, s.parts.flatMap(partKeys)]));
const ALL = Object.values(SEC_KEYS).reduce((n, a) => n + a.length, 0);

function featureGroups(p) {
  const F = p.features;
  if (F && Array.isArray(F.groups) && F.groups.length) return F.groups;
  const h = p.home;
  const xs = [['Bedrooms', h.beds], ['Baths', h.baths], ['Living area', h.sqft && `${fmt.int(h.sqft)} sq ft`], ['Built', h.year_built], ['Lot', h.lot_sqft && `${(h.lot_sqft / 43560).toFixed(2)} acres`]].filter((x) => x[1] != null && x[1] !== '');
  return xs.length ? [['The house', xs]] : [];
}

export function homePanel(p) {
  const groups = featureGroups(p);
  const F = p.features || {};
  const mine = p.book || {}, auto = F.book || {};
  const filled = (k) => !!(mine[k] || auto[k]);
  const n = Object.values(SEC_KEYS).flat().filter(filled).length;
  const head = groups.length ? `<section class="sec" id="features"><div class="wrap">
    <div class="head"><div><h2>${esc(p.home.address || 'Your home')}, as the records describe it</h2>
      <p class="dek">What the MLS and the public record say about the house. If anything is wrong, correct it in the Home Book below: your entry wins, and Patrick fixes the listing.</p></div></div>
    <div class="feat">${groups.map(([title, rows]) => `<div class="fcard"><p class="eyebrow">${esc(title)}</p><dl>${rows.map(([l, v]) => `<div><dt>${esc(l)}</dt><dd>${Array.isArray(v) ? `<span class="chips">${v.map((x) => `<span>${esc(x)}</span>`).join('')}</span>` : esc(v)}</dd></div>`).join('')}</dl></div>`).join('')}</div>
    ${F.src || F.as_of ? `<p class="foot">Source: ${esc(F.src || 'MLS and the county record')}${F.as_of ? `, as of ${esc(fmt.date(F.as_of))}` : ''}.</p>` : ''}
  </div></section>` : '';
  return `${head}<section class="sec" id="book"><div class="wrap">
    <div class="head"><div>
      <h2>The Home Book: ${n} of ${ALL} filled</h2>
      <p class="dek">Everything only you know about the house: where the shutoffs are, the paint colors, who services the furnace. It goes to the buyer with the keys, and it is what makes a house easy to love on day one. Fill in what you can, any time; it saves as you type. Fields marked “From the record” came from the MLS or the county.</p>
    </div><p class="saved" data-saved role="status"></p></div>
    <div class="ia-prog" aria-hidden="true"><i style="width:${Math.round((100 * n) / ALL)}%"></i></div>
    <div class="hb">${BOOK.map((s) => {
      const ks = SEC_KEYS[s.id], m = ks.filter(filled).length;
      return `<details class="hb-sec" data-sec="${s.id}"><summary><span class="t">${esc(s.title)}</span><span class="c" data-count="${s.id}">${m} of ${ks.length}</span></summary><div class="hb-body" data-body></div></details>`;
    }).join('')}</div>
  </div></section>`;
}

function cell(k, label, kind, mine, auto) {
  const v = mine[k] ?? auto[k] ?? '';
  const fromRecord = mine[k] == null && auto[k] != null;
  if (kind === 'check') return `<label class="hb-check"><input type="checkbox" data-k="${k}"${v ? ' checked' : ''} aria-label="${esc(label)}"><span>${esc(label)}</span></label>`;
  return `<input data-k="${k}" value="${esc(v)}" maxlength="2000" aria-label="${esc(label)}"${fromRecord ? ' class="auto" title="From the record"' : ''}>`;
}

function sectionBody(s, mine, auto) {
  return (s.dek ? `<p class="dek">${esc(s.dek)}</p>` : '') + s.parts.map((pt) => {
    if (pt.t === 'kv') {
      return `<div class="hb-kv">${pt.f.map(([k, l, kind]) => kind === 'check' ? `<div class="kv">${cell(k, l, kind, mine, auto)}</div>`
        : `<label class="kv"><span>${esc(l)}${mine[k] == null && auto[k] != null ? ' <em>From the record</em>' : ''}</span>${cell(k, l, kind, mine, auto)}</label>`).join('')}</div>`;
    }
    const names = [...pt.rows.map((r) => [r[0], r[1], r[2]]), ...Array.from({ length: pt.added }, (_, i) => ['x' + (i + 1), null, null])];
    return `${pt.title ? `<h4>${esc(pt.title)}</h4>` : ''}<div class="hb-grid"><table>
      <thead><tr><th>${esc(pt.first)}</th>${pt.static ? `<th>${esc(pt.static)}</th>` : ''}${pt.cols.map((c) => `<th>${esc(c[1])}</th>`).join('')}</tr></thead>
      <tbody>${names.map(([nm, label, st]) => `<tr>
        <th scope="row" data-l="${esc(pt.first)}">${label ? esc(label) : cell(`${pt.p}_${nm}_item`, `${pt.first}, added row`, 'text', mine, auto)}</th>
        ${pt.static ? `<td class="st" data-l="${esc(pt.static)}">${esc(st || '')}</td>` : ''}
        ${pt.cols.map(([c, cl, kind]) => `<td data-l="${esc(cl)}">${cell(`${pt.p}_${nm}_${c}`, `${label || pt.first}: ${cl}`, kind, mine, auto)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }).join('');
}

export function mountHome(el, p, ctx) {
  const mine = (p.book = p.book || {});
  const auto = (p.features && p.features.book) || {};
  const savedEl = el.querySelector('[data-saved]');
  const sv = saver('book', (st, msg) => { if (savedEl) savedEl.textContent = savedWords(st, msg); });
  const filled = (k) => !!(mine[k] || auto[k]);
  const recount = () => {
    for (const s of BOOK) { const c = el.querySelector(`[data-count="${s.id}"]`); if (c) c.textContent = `${SEC_KEYS[s.id].filter(filled).length} of ${SEC_KEYS[s.id].length}`; }
    const n = Object.values(SEC_KEYS).flat().filter(filled).length;
    const h2 = el.querySelector('#book h2'); if (h2) h2.textContent = `The Home Book: ${n} of ${ALL} filled`;
    const bar = el.querySelector('#book .ia-prog i'); if (bar) bar.style.width = Math.round((100 * n) / ALL) + '%';
    ctx.badges();
  };
  // a section's fields are drawn the first time it opens
  el.querySelectorAll('details.hb-sec').forEach((d) => d.addEventListener('toggle', () => {
    const body = d.querySelector('[data-body]');
    if (d.open && !body.childElementCount) body.innerHTML = sectionBody(BOOK.find((s) => s.id === d.dataset.sec), mine, auto);
  }));
  const set = (t) => {
    const k = t.dataset.k;
    const v = t.type === 'checkbox' ? (t.checked ? '1' : '') : t.value.trim();
    if (v) mine[k] = v; else delete mine[k];
    if (t.classList.contains('auto')) { t.classList.remove('auto'); t.removeAttribute('title'); }
    // cleared: the record's fact shows faintly and comes back next time the page opens
    if (!v && auto[k] != null && t.type !== 'checkbox') t.placeholder = auto[k];
    sv.set(k, v);
    recount();
  };
  el.addEventListener('input', (e) => { if (e.target.matches('input[data-k]:not([type=checkbox])')) set(e.target); });
  el.addEventListener('change', (e) => { if (e.target.matches('input[data-k][type=checkbox]')) set(e.target); });
  // writing over a record fact: select it all on first focus, so typing replaces it
  el.addEventListener('focusin', (e) => { if (e.target.matches('input.auto')) e.target.select(); });
}

export const bookOpen = (p) => {
  const mine = p.book || {}, auto = (p.features && p.features.book) || {};
  return ALL - Object.values(SEC_KEYS).flat().filter((k) => mine[k] || auto[k]).length;
};

// Client portal, the Offers tab: each offer Patrick has shown the client, its terms in plain words, and the offers side
// by side when there is more than one. Offers arrive from the website mailbox each morning and every two hours while
// the home is for sale; they stay hidden until Patrick has read them. Buyers are labels (Buyer A), never names.
// No client data in this file.
import { fmt, esc } from './charts.js';
import { fileUrl } from './net.js';

const FIN = { cash: 'Cash', conventional: 'Conventional loan', jumbo: 'Jumbo loan', fha: 'FHA loan', va: 'VA loan', other: 'Other' };
const STATUS = { received: 'Received', countered: 'Countered', accepted: 'Accepted', declined: 'Declined', expired: 'Expired', withdrawn: 'Withdrawn', superseded: 'Replaced by a later round' };
const LIVE = new Set(['received', 'countered']);
const at = (s) => Date.parse(String(s).replace(' ', 'T') + ':00Z');   // Central wall time, compared with Central wall time
const whenCT = (s) => {
  if (!s) return '—';
  const d = new Date(String(s).replace(' ', 'T') + ':00Z');
  return d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
};
const days = (n) => n == null ? '—' : n === 0 ? 'Waived' : `${n} days`;
// Each term in one plain sentence, opened with a tap. General meaning only: what a given offer says is in the offer.
const HELP = {
  'Earnest money': 'The deposit the buyer puts down once the contract is accepted, held in escrow and credited to the price at closing.',
  Financing: 'How the buyer will pay: with a loan, or in cash with no lender involved.',
  Appraisal: 'What happens if the lender’s appraiser values the home below the price: whether the buyer may renegotiate or cancel.',
  Inspection: 'The days the buyer has to inspect the home and ask for repairs or a credit, or to cancel.',
  'Attorney review': 'The days both attorneys have to approve the contract or propose changes; either side may cancel during it.',
  'Mortgage contingency': 'The days the buyer has to get a firm loan commitment; without one they may cancel and have their earnest money back.',
  'Sale of their home': 'Whether the buyer must sell their current home before they can buy yours.',
  Possession: 'When you hand over the keys: at closing, or on a later day you agree.',
  'Credits asked': 'Money the buyer asks you to give back at closing; it lowers what you net.',
  Escalation: 'A promise to beat any other offer by a set amount, up to a ceiling.',
  Closing: 'The day the sale completes and the money changes hands.',
  'Inclusions and exclusions': 'What stays with the house, and what goes with you.',
};
const term = (k) => HELP[k] ? `<details class="th"><summary>${esc(k)}</summary><span>${esc(HELP[k])}</span></details>` : esc(k);

function net(o) { return o.price == null ? null : o.price - (o.credits || 0); }
function left(o, now) {
  if (!o.expires_at || !LIVE.has(o.status)) return '';
  const h = (at(o.expires_at) - at(now)) / 36e5;
  if (h <= 0) return 'Its deadline has passed';
  return h < 1 ? 'Less than an hour to answer' : h < 48 ? `${Math.floor(h)} hours to answer` : `${Math.round(h / 24)} days to answer`;
}

function card(o, list, now) {
  const vs = o.price != null && list ? o.price / list - 1 : null;
  const rows = [
    ['Earnest money', o.earnest != null ? fmt.money(o.earnest) : '—'],
    ['Financing', o.financing ? `${FIN[o.financing] || o.financing}${o.down_pct != null && o.financing !== 'cash' ? `, ${Math.round(o.down_pct)}% down` : ''}` : '—'],
    ['Appraisal', o.appraisal || '—'],
    ['Inspection', days(o.inspection_days)],
    ['Attorney review', days(o.attorney_days)],
    ['Mortgage contingency', o.financing === 'cash' ? 'None (cash)' : days(o.mortgage_days)],
    ['Sale of their home', o.sale_contingency == null ? '—' : o.sale_contingency ? 'Contingent on it' : 'Not contingent'],
    ['Closing', o.closing_on ? fmt.date(o.closing_on) : '—'],
    ['Possession', o.possession || '—'],
    ['Credits asked', o.credits ? fmt.money(o.credits) : 'None'],
  ];
  if (o.escalation) rows.push(['Escalation', o.escalation]);
  if (o.inclusions) rows.push(['Inclusions and exclusions', o.inclusions]);
  const t = left(o, now);
  return `<article class="offer ${esc(o.status)}" id="offer-${esc(o.id)}">
    <header><p class="eyebrow">${esc(o.buyer)}${o.round > 1 ? ` · round ${o.round}` : ''} · ${esc(STATUS[o.status] || o.status)}</p>
      <div class="op"><span class="big">${fmt.money(o.price)}</span>${vs != null ? `<span class="vs">${Math.abs(vs) < 0.0005 ? 'at your list price' : `${fmt.pct(vs)} against your list price`}</span>` : ''}</div>
      <p class="ow">Arrived ${esc(whenCT(o.received_at))}${o.expires_at ? ` · answer by ${esc(whenCT(o.expires_at))}` : ''}${t ? ` · <b>${esc(t)}</b>` : ''}</p></header>
    ${o.summary ? `<p class="osum">${esc(o.summary)}</p>` : ''}
    <dl class="oterms">${rows.map(([k, v]) => `<div><dt>${term(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${o.terms && o.terms.length ? `<ul class="pts">${o.terms.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <footer>${o.file ? `<a class="linkbtn" href="${esc(fileUrl(o.file))}" target="_blank" rel="noopener">Read the offer</a><a class="linkbtn" href="${esc(fileUrl(o.file, true))}">Download</a>` : ''}</footer>
  </article>`;
}

// Side by side: the best figure on each line is marked, where there is a better and a worse.
function compare(offers, list) {
  const best = (vals, hi = true) => { const xs = vals.filter((v) => v != null); if (xs.length < 2 || new Set(xs).size < 2) return null; return hi ? Math.max(...xs) : Math.min(...xs); };
  const line = (label, get, show, hi) => {
    const vals = offers.map(get), b = hi == null ? null : best(vals, hi);
    return `<tr><th scope="row">${term(label)}</th>${offers.map((o, i) => `<td class="${b != null && vals[i] === b ? 'best' : ''}">${esc(show(o, vals[i]))}</td>`).join('')}</tr>`;
  };
  const finRank = { cash: 3, conventional: 2, jumbo: 2, fha: 1, va: 1, other: 1 };
  return `<div class="tablewrap flat ocmp"><table class="data">
    <thead><tr><th></th>${offers.map((o) => `<th>${esc(o.buyer)}${o.round > 1 ? ` · ${o.round}` : ''}</th>`).join('')}</tr></thead><tbody>
    ${line('Price', (o) => o.price, (o) => fmt.money(o.price), true)}
    ${list ? line('Against your list price', (o) => (o.price != null ? o.price / list - 1 : null), (o, v) => (v == null ? '—' : fmt.pct(v)), true) : ''}
    ${line('After credits', net, (o, v) => fmt.money(v), true)}
    ${line('Earnest money', (o) => o.earnest, (o) => (o.earnest != null ? fmt.money(o.earnest) : '—'), true)}
    ${line('Financing', (o) => (o.financing ? finRank[o.financing] : null), (o) => FIN[o.financing] || '—', true)}
    ${line('Down payment', (o) => (o.financing === 'cash' ? 100 : o.down_pct), (o, v) => (v == null ? '—' : o.financing === 'cash' ? 'Cash' : `${Math.round(v)}%`), true)}
    ${line('Inspection', (o) => o.inspection_days, (o) => days(o.inspection_days), false)}
    ${line('Attorney review', (o) => o.attorney_days, (o) => days(o.attorney_days), false)}
    ${line('Mortgage contingency', (o) => (o.financing === 'cash' ? 0 : o.mortgage_days), (o) => (o.financing === 'cash' ? 'None' : days(o.mortgage_days)), false)}
    ${line('Sale of their home', (o) => (o.sale_contingency == null ? null : o.sale_contingency ? 0 : 1), (o) => (o.sale_contingency == null ? '—' : o.sale_contingency ? 'Contingent' : 'No'), true)}
    ${line('Closing', () => null, (o) => (o.closing_on ? fmt.date(o.closing_on) : '—'))}
    ${line('Possession', () => null, (o) => o.possession || '—')}
    ${line('Answer by', () => null, (o) => (o.expires_at ? whenCT(o.expires_at) : '—'))}
    </tbody></table></div>`;
}

// The offers on one line against the list price.
function strip(offers, list) {
  const ps = offers.map((o) => o.price).filter((v) => v != null);
  if (!ps.length || !list) return '';
  const lo = Math.min(list, ...ps) * 0.97, hi = Math.max(list, ...ps) * 1.03;
  const x = (v) => (100 * (v - lo)) / (hi - lo);
  return `<div class="ostrip" role="img" aria-label="The offers against your list price">
    <i class="list" style="left:${x(list).toFixed(2)}%"><span>List ${esc(fmt.short(list))}</span></i>
    ${offers.filter((o) => o.price != null).map((o) => `<b style="left:${x(o.price).toFixed(2)}%" title="${esc(o.buyer)}: ${esc(fmt.money(o.price))}"><span>${esc(o.buyer.replace(/^Buyer\s+/i, ''))}</span></b>`).join('')}
  </div>`;
}

export const liveOffers = (p) => (p.offers || []).filter((o) => LIVE.has(o.status)).length;

export function offersPanel(p) {
  const offers = p.offers || [];
  const list = (p.area && p.area.list_price) || p.home.projected_price || null;
  const now = (p.listing && p.listing.now) || new Date().toISOString().slice(0, 16).replace('T', ' ');
  const live = offers.filter((o) => LIVE.has(o.status));
  const past = offers.filter((o) => !LIVE.has(o.status));
  if (!offers.length) {
    return `<section class="sec" id="offers-none"><div class="wrap"><div class="head"><div>
      <h2>No offer yet</h2>
      <p class="dek">When an offer arrives, Patrick calls you first. Then it appears here: the price against your list price, the money down, every contingency and date in plain words, and, when there is more than one, every offer side by side with the strongest term on each line marked. You will also find it on your To-Do list.</p>
    </div></div></div></section>`;
  }
  return `<section class="sec" id="offers-now"><div class="wrap">
    <div class="head"><div>
      <h2>${live.length ? `${live.length} ${live.length === 1 ? 'offer is' : 'offers are'} on the table` : 'No offer is open now'}</h2>
      <p class="dek">${live.length > 1 ? 'Each offer’s terms, then all of them side by side. The strongest term on each line is marked; price is only one of them.' : 'The terms in plain words. Patrick will talk them through with you before any answer goes back.'}</p>
    </div></div>
    ${live.length ? strip(live, list) : ''}
    ${live.length > 1 ? compare(live, list) : ''}
    <div class="offers">${live.map((o) => card(o, list, now)).join('')}</div>
    ${past.length ? `<details class="td-done"><summary>Earlier offers · ${past.length}</summary><div class="offers">${past.map((o) => card(o, list, now)).join('')}</div></details>` : ''}
    <p class="foot">Tap a term for what it means. Offers come from the buyers’ agents; the figures here are as written in each offer. Nothing on this page is an answer to a buyer: every answer goes through Patrick, with your word.</p>
  </div></section>`;
}

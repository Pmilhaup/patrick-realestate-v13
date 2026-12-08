// The Friday letter: one email-safe page per home, rendered from the same payload the portal reads
// (client_portal_letter_data, SQL 303 in claude-os). Pure string building, no DOM, so it runs in the browser (the
// advisor's preview) and in Node (the Friday agent). Paper theme: ivory, Mystic Navy, gold hairlines.
// Every figure comes from the payload; when a figure is missing the line is left out, never guessed.

const C = { paper: '#F7F3EA', card: '#FFFDF8', navy: '#13273F', ink: '#13273F', ink2: '#3C4B60', ink3: '#5F7699', rule: '#E4DCCB', gold: '#C2A265', goldText: '#7A5F33', cobalt: '#0047AB', faint: '#D6E0F0' };
// Times New Roman, not Georgia, as the fallback: Georgia only has old-style figures, and every brand numeral is lining.
const SERIF = "'Cormorant Garamond', 'Times New Roman', Times, serif";
const LNUM = "font-variant-numeric:lining-nums;font-feature-settings:'lnum' 1;";
const SANS = "Jost, 'Helvetica Neue', Helvetica, Arial, sans-serif";

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => '$' + Math.round(v).toLocaleString('en-US');
const short = (v) => { const a = Math.abs(v); if (a >= 1e6) return '$' + (v / 1e6).toFixed(a >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M'; if (a >= 1e3) return '$' + Math.round(v / 1e3) + 'K'; return '$' + Math.round(v); };
const pct = (v, d = 1) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(d) + '%';
const date = (d) => new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const mon = (d) => new Date(String(d).slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short' });
const has = (v) => v !== null && v !== undefined && !Number.isNaN(v);

function stat(k, v, n) {
  return `<td valign="top" style="padding:16px 14px;border-top:1px solid ${C.rule};">
    <div style="font:500 10px/1.3 ${SANS};letter-spacing:2px;text-transform:uppercase;color:${C.ink3};">${k}</div>
    <div style="font:400 28px/1.2 ${SERIF};${LNUM}color:${C.ink};padding-top:6px;">${v}</div>
    ${n ? `<div style="font:400 12px/1.4 ${SANS};color:${C.ink3};">${n}</div>` : ''}</td>`;
}
function h2(t) { return `<tr><td style="padding:34px 40px 8px;font:400 25px/1.2 ${SERIF};${LNUM}color:${C.ink};">${t}</td></tr>`; }
function para(t) { return `<tr><td style="padding:0 40px 6px;font:400 15px/1.6 ${SANS};color:${C.ink2};">${t}</td></tr>`; }

// The last 24 months of the comparable index as a dot plot built from table cells (renders in every mail
// client). Dots, not bars: the scale starts near the lowest month, and a bar from a cut baseline would
// exaggerate the move.
function dots(index) {
  const pts = index.slice(-24);
  if (pts.length < 6) return '';
  const vs = pts.map((p) => Number(p[1])), lo = Math.min(...vs), hi = Math.max(...vs), H = 84, D = 7;
  const cells = pts.map((p, i) => {
    const top = Math.round((1 - (Number(p[1]) - lo) / (hi - lo || 1)) * (H - D));
    const col = i === pts.length - 1 ? C.gold : C.cobalt;
    return `<td valign="top" align="center" style="padding:0;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td height="${top}" style="font-size:0;line-height:0;">&nbsp;</td></tr><tr><td width="${D}" height="${D}" bgcolor="${col}" style="width:${D}px;height:${D}px;font-size:0;line-height:0;background:${col};border-radius:${D}px;">&nbsp;</td></tr><tr><td height="${H - D - top}" style="font-size:0;line-height:0;">&nbsp;</td></tr></table></td>`;
  }).join('');
  const first = pts[0], last = pts[pts.length - 1];
  return `<tr><td style="padding:14px 40px 0;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="table-layout:fixed;border-bottom:1px solid ${C.rule};"><tr>${cells}</tr></table>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
      <td style="padding-top:6px;font:400 11px ${SANS};color:${C.ink3};">${mon(first[0])} ${String(first[0]).slice(0, 4)} · $${Math.round(first[1])}/sq ft</td>
      <td align="right" style="padding-top:6px;font:400 11px ${SANS};color:${C.goldText};">${mon(last[0])} ${String(last[0]).slice(0, 4)} · $${Math.round(last[1])}/sq ft</td></tr></table></td></tr>`;
}

export function renderLetter(p, opts = {}) {
  const portal = opts.portalUrl || 'https://patrick.realestate/portal/';
  const weekOf = opts.weekOf || new Date().toISOString().slice(0, 10);
  const h = p.home, v = p.value || {}, band = p.band, asOf = p.as_of || {};
  const place = esc(h.village), basisPlace = v.basis === 'village' ? place : 'North Shore';
  const adjusted = has(v.adjusted_price);
  const headline = adjusted ? v.adjusted_price : h.projected_price;

  // subject: the number and its ninety-day move
  const subject = `${h.address}: ${short(headline)} this week${has(v.chg_90d) ? `, ${pct(v.chg_90d)} in ninety days` : ''}`;

  const rows = [];
  rows.push(`<tr><td style="padding:34px 40px 0;font:500 11px/1.3 ${SANS};letter-spacing:3px;text-transform:uppercase;color:${C.goldText};">Friday letter · ${esc(date(weekOf))}</td></tr>`);
  rows.push(`<tr><td style="padding:10px 40px 0;font:400 40px/1.1 ${SERIF};${LNUM}color:${C.ink};">${esc(h.address)}</td></tr>`);
  rows.push(`<tr><td style="padding:24px 40px 0;"><div style="height:1px;line-height:1px;font-size:0;background:${C.gold};width:56px;">&nbsp;</div></td></tr>`);
  rows.push(`<tr><td style="padding:20px 40px 0;font:500 10px/1.3 ${SANS};letter-spacing:2px;text-transform:uppercase;color:${C.ink3};">${adjusted ? 'Market-adjusted value' : 'Projected price'}</td></tr>`);
  rows.push(`<tr><td style="padding:4px 40px 0;font:400 54px/1.05 ${SERIF};${LNUM}color:${C.ink};">${money(headline)}</td></tr>`);
  rows.push(para(adjusted
    ? `Projected at ${money(h.projected_price)} on ${esc(date(h.price_set_on))}. Homes like yours have moved ${pct(v.chg_since_set)} per square foot since then.`
    : `Fewer than eight homes like yours sold in the last year, too few to move this figure honestly. It holds at your projected price.`));
  rows.push(`<tr><td style="padding:14px 26px 0;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
    ${stat('Ninety days', has(v.chg_90d) ? pct(v.chg_90d) : '—', 'per sq ft')}
    ${stat('Twelve months', has(v.chg_12m) ? pct(v.chg_12m) : '—', 'per sq ft')}
    ${stat('Sales behind it', v.basis === 'too_few' ? '—' : (v.n_now || 0).toLocaleString('en-US'), v.basis === 'too_few' ? 'too few to index' : `${basisPlace}, 12 months`)}
  </tr></table></td></tr>`);

  // the index
  if ((p.index || []).length >= 6) {
    rows.push(h2('Price per square foot, homes like yours'));
    rows.push(para(`Median of ${basisPlace} sales between ${short(band.index_lo)} and ${short(band.index_hi)}, twelve months trailing, the last two years month by month. Gold is this month; the scale starts at the lowest month.`));
    rows.push(dots(p.index));
  }

  // the band this week
  const comps = p.competition || [], cuts = comps.filter((c) => c.cut).length;
  const rec = Object.fromEntries((p.recent || []).map((r) => [r.window, r]));
  rows.push(h2('Your band this week'));
  rows.push(para(`${comps.length ? `${comps.length} ${comps.length === 1 ? 'home is' : 'homes are'} for sale in ${place} between ${short(band.lo)} and ${short(band.hi)}${cuts ? `; ${cuts} ${cuts === 1 ? 'has' : 'have'} cut ${cuts === 1 ? 'its' : 'their'} price` : ''}.` : `No home is for sale in ${place} between ${short(band.lo)} and ${short(band.hi)}.`} ${p.contracts ? `${p.contracts} more ${p.contracts === 1 ? 'is' : 'are'} under contract.` : ''}`));
  const now = rec.now || {}, ago = rec.year_ago || {};
  if (now.n) {
    rows.push(para(`In the last ninety days ${now.n} ${now.n === 1 ? 'home' : 'homes'} in the band closed at a median ${short(now.median_price)}${has(now.median_sp_lp) ? `, ${(now.median_sp_lp * 100).toFixed(1)}% of the last asking price` : ''}${has(now.median_dom) ? `, after a median ${Math.round(now.median_dom)} days` : ''}.${ago.n && ago.median_price ? ` A year earlier: ${ago.n} at ${short(ago.median_price)}.` : ''}`));
  }

  // the village
  const vk = p.village || {}, g = (k) => (vk['all.' + k] || [])[0];
  if (has(g('months_supply')) || has(g('homes_for_sale'))) {
    rows.push(h2(`${place} at a glance`));
    rows.push(`<tr><td style="padding:6px 26px 0;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr>
      ${stat('For sale', has(g('homes_for_sale')) ? Math.round(g('homes_for_sale')) : '—')}
      ${stat('Months of supply', has(g('months_supply')) ? Number(g('months_supply')).toFixed(1) : '—')}
      ${stat('New, 7 days', has(g('rolling7_new_unique')) ? Math.round(g('rolling7_new_unique')) : '—')}
      ${stat('Closed, 30 days', has(g('trailing30_closed_sales')) ? Math.round(g('trailing30_closed_sales')) : '—')}
    </tr></table></td></tr>`);
  }

  // Zillow, verbatim
  const z = p.zillow?.latest;
  if (z && has(z.zestimate)) {
    rows.push(h2('What buyers see on Zillow'));
    rows.push(para(`Zestimate ${money(z.zestimate)}${has(z.range_low) && has(z.range_high) ? ` (Zillow’s range ${short(z.range_low)} to ${short(z.range_high)})` : ''}, as of ${esc(date(z.as_of))}.`));
    if (z.note) rows.push(`<tr><td style="padding:0 40px 6px;font:400 11px/1.5 ${SANS};color:${C.ink3};">${esc(z.note)}</td></tr>`);
  }

  // after launch
  const L = p.launch;
  if (L && (L.mine || []).length) {
    const me = L.mine[L.mine.length - 1];
    const same = (L.field || []).filter((f) => f[0] === me[0]).map((f) => f[1]);
    const ahead = same.length && has(me[2]) ? Math.round((100 * same.filter((s) => s < me[2]).length) / same.length) : null;
    rows.push(h2('Your launch'));
    rows.push(para(`Day ${me[0]} on market: ${has(me[1]) ? `${me[1].toLocaleString('en-US')} Zillow views and ` : ''}${has(me[2]) ? me[2].toLocaleString('en-US') : '—'} saves${ahead != null ? `, ahead of ${ahead}% of the North Shore launches we track at the same day` : ''}.`));
  }

  rows.push(`<tr><td style="padding:34px 40px 8px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td bgcolor="${C.navy}" style="background:${C.navy};border-radius:3px;">
    <a href="${esc(portal)}" style="display:inline-block;padding:13px 26px;font:500 13px ${SANS};letter-spacing:2px;text-transform:uppercase;color:#F7F3EA;text-decoration:none;">Open your portal</a></td></tr></table></td></tr>`);
  rows.push(para(`Every chart behind these numbers, updated daily, is in your portal.`));

  const sources = `MLS closed sales through ${esc(date(asOf.sales))}${asOf.market ? `; MLS daily feed ${esc(date(asOf.market))}` : ''}${z ? `; Zillow ${esc(date(z.as_of))}` : ''}. Market figures are not an appraisal.`;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.paper};">
<div style="display:none;max-height:0;overflow:hidden;">${esc(adjusted ? `Your market-adjusted value: ${money(headline)}.` : `Your projected price: ${money(headline)}.`)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="${C.paper}" style="background:${C.paper};"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" cellpadding="0" cellspacing="0" width="640" style="width:100%;max-width:640px;background:${C.card};border-top:2px solid ${C.gold};">
<tr><td style="padding:26px 40px 0;font:400 22px ${SERIF};color:${C.ink};">Patrick Milhaupt<div style="font:500 10px ${SANS};letter-spacing:2px;text-transform:uppercase;color:${C.ink3};padding-top:4px;">Jameson Sotheby’s International Realty</div></td></tr>
${rows.join('\n')}
<tr><td style="padding:30px 40px 34px;border-top:1px solid ${C.rule};font:400 11px/1.6 ${SANS};color:${C.ink3};">
Patrick Milhaupt, Global Real Estate Advisor and Associate Broker, Jameson Sotheby’s International Realty, 1050 N Western Ave, Lake Forest, IL 60045. License 475.177332.<br>
Sources: ${sources}<br>You receive this letter each Friday while we prepare and market your home. Reply “stop” and it ends.</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    `Friday letter, ${date(weekOf)}`, h.address, '',
    `${adjusted ? 'Market-adjusted value' : 'Projected price'}: ${money(headline)}`,
    adjusted ? `Projected at ${money(h.projected_price)} on ${date(h.price_set_on)}; homes like yours have moved ${pct(v.chg_since_set)} per square foot since.` : 'Too few comparable sales in the last year to move this figure.',
    has(v.chg_90d) ? `Ninety days: ${pct(v.chg_90d)}. Twelve months: ${has(v.chg_12m) ? pct(v.chg_12m) : '—'}.` : '',
    `${comps.length} for sale in your band; ${p.contracts || 0} under contract.`,
    z && has(z.zestimate) ? `Zestimate: ${money(z.zestimate)} (as of ${date(z.as_of)}).` : '',
    '', `Open your portal: ${portal}`, '', `Sources: ${sources.replace(/<[^>]+>/g, '')}`,
  ].filter((l) => l !== null).join('\n');

  return { subject, html, text };
}

// Client portal: the live listing. Its links on the listing sites, the 24-hour listing check, and ShowingTime
// showings and feedback. The daily client-portal job writes these rows; Patrick edits links and hides feedback in
// /portal/admin. No client data in this file.

// The sites a link may point to. A link must be https on the site's own domain, so a page never links elsewhere.
export const SITES = [
  ['zillow', 'Zillow', 'zillow.com'],
  ['realtor', 'Realtor.com', 'realtor.com'],
  ['redfin', 'Redfin', 'redfin.com'],
  ['homes', 'Homes.com', 'homes.com'],
  ['sothebys', 'Sotheby’s International Realty', 'sothebysrealty.com'],
  ['jameson', 'Jameson Sotheby’s', 'jamesonsir.com'],
];
export const siteLabel = (k) => (SITES.find((s) => s[0] === k) || [k, k])[1];

// What the check compares, in the order it is shown.
export const FIELDS = [
  ['found', 'Listing found'], ['mls', 'MLS number'], ['price', 'Price'], ['status', 'Status'], ['beds', 'Bedrooms'],
  ['baths', 'Bathrooms'], ['sqft', 'Square feet'], ['photos', 'Photos'], ['description', 'Description'],
];

// Returns [url, error]. Empty input is [null, null].
export function cleanLink(site, raw) {
  const s = String(raw || '').trim();
  if (!s) return [null, null];
  const def = SITES.find((x) => x[0] === site);
  if (!def) return [null, 'Unknown site.'];
  let u;
  try { u = new URL(s); } catch { return [null, `The ${def[1]} link is not a web address.`]; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || !(host === def[2] || host.endsWith('.' + def[2]))) return [null, `The ${def[1]} link must start with https:// and be on ${def[2]}.`];
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (/^utm_|^fbclid$|^gclid$/i.test(k)) u.searchParams.delete(k);
  const out = u.toString();
  if (out.length > 400) return [null, `The ${def[1]} link is too long.`];
  return [out, null];
}

// '2026-12-08T14:30' typed on Chicago time -> UTC 'YYYY-MM-DD HH:MM:SS'. Null when blank or malformed.
export function ctToUtc(local) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(local || '').trim());
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  // the Chicago offset at that moment, from the zone's own clock (handles daylight time)
  const shown = new Date(guess).toLocaleString('en-US', { timeZone: 'America/Chicago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const p = /(\d{2})\/(\d{2})\/(\d{4}), (\d{2}):(\d{2})/.exec(shown);
  const asUtc = Date.UTC(+p[3], +p[1] - 1, +p[2], +p[4], +p[5]);
  const t = new Date(guess + (guess - asUtc));
  return t.toISOString().slice(0, 19).replace('T', ' ');
}
// UTC 'YYYY-MM-DD HH:MM:SS' -> '2026-12-08T14:30' on Chicago time, for the admin form.
export function utcToCtInput(utc) {
  if (!utc) return '';
  const d = new Date(String(utc).replace(' ', 'T') + 'Z');
  if (isNaN(d)) return '';
  const p = d.toLocaleString('en-US', { timeZone: 'America/Chicago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const m = /(\d{2})\/(\d{2})\/(\d{4}), (\d{2}):(\d{2})/.exec(p);
  return m ? `${m[3]}-${m[1]}-${m[2]}T${m[4]}:${m[5]}` : '';
}
// now on Chicago time, as 'YYYY-MM-DD HH:MM' (the form showings are stored in)
export function nowCT() {
  const p = new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
  const m = /(\d{2})\/(\d{2})\/(\d{4}), (\d{2}):(\d{2})/.exec(p);
  return `${m[3]}-${m[1]}-${m[2]} ${m[4]}:${m[5]}`;
}

// Everything about one home's listing, for its page (advisor: every row; client: what Patrick lets them see).
export async function listingData(db, slug, advisor) {
  const [listing, links, showings, feedback, checkAt] = await Promise.all([
    db.prepare('select mls_number, live_at, feedback_mode from portal_listing where slug = ?1').bind(slug).first(),
    db.prepare('select site, url, source, found_at from portal_link where slug = ?1 and hidden = 0 and url is not null').bind(slug).all(),
    db.prepare("select starts_at from portal_showing where slug = ?1 and status = 'confirmed' order by starts_at").bind(slug).all(),
    db.prepare(`select ref, shown_at, interest, experience, price_view, rating, comment, hidden, received_at from portal_feedback
      where slug = ?1 ${advisor ? '' : 'and hidden = 0'} order by coalesce(shown_at, received_at) desc limit 200`).bind(slug).all(),
    db.prepare('select max(checked_at) t from portal_check where slug = ?1').bind(slug).first(),
  ]);
  const check = checkAt && checkAt.t
    ? (await db.prepare('select reason, site, field, mls_value, site_value, result from portal_check where slug = ?1 and checked_at = ?2').bind(slug, checkAt.t).all()).results || []
    : [];
  const now = nowCT();
  const order = Object.fromEntries(SITES.map((s, i) => [s[0], i]));
  const out = {
    links: (links.results || []).sort((a, b) => order[a.site] - order[b.site]).map((l) => ({ site: l.site, label: siteLabel(l.site), url: l.url, ...(advisor ? { source: l.source } : {}) })),
    // confirmed appointments only: past ones were shown, later ones are booked
    showings: (showings.results || []).map((s) => ({ at: s.starts_at, status: s.starts_at <= now ? 'shown' : 'booked' })),
    feedback: (feedback.results || []).map((f) => ({ at: f.shown_at || String(f.received_at).slice(0, 16), interest: f.interest, experience: f.experience, price_view: f.price_view, rating: f.rating, comment: f.comment, ...(advisor ? { hidden: !!f.hidden } : {}) })),
    now,
  };
  if (check.length) {
    const by = {};
    for (const r of check) (by[r.site] ||= []).push(r);
    out.check = {
      at: checkAt.t, reason: check[0].reason,
      sites: Object.entries(by).map(([site, rows]) => {
        const issues = rows.filter((r) => r.result === 'issue').length;
        const seen = rows.filter((r) => r.result === 'ok').map((r) => r.field);
        const base = { site, label: siteLabel(site), issues, ok: seen };
        // the client sees what was confirmed; the detail of an issue is Patrick's to see first
        return advisor ? { ...base, rows: rows.map(({ field, mls_value, site_value, result }) => ({ field, mls: mls_value, shown: site_value, result })) } : base;
      }),
    };
  }
  if (advisor) out.listing = listing || null;
  return out;
}

// Admin: one summary line per home, and the detail for its edit panel.
export async function adminListing(db) {
  const [listings, links, shows, fb, checks, areas] = await Promise.all([
    db.prepare('select * from portal_listing').all(),
    db.prepare('select slug, site, url, source, hidden from portal_link').all(),
    db.prepare("select slug, sum(status = 'confirmed' and starts_at <= ?1) shown, sum(status = 'confirmed' and starts_at > ?1) booked from portal_showing group by slug").bind(nowCT()).all(),
    db.prepare('select * from portal_feedback order by coalesce(shown_at, received_at) desc').all(),
    db.prepare(`select c.* from portal_check c join (select slug, max(checked_at) t from portal_check group by slug) m on m.slug = c.slug and m.t = c.checked_at`).all(),
    db.prepare('select * from portal_area').all(),
  ]);
  const by = (rows) => { const o = {}; for (const r of rows.results || []) (o[r.slug] ||= []).push(r); return o; };
  return {
    listing: Object.fromEntries((listings.results || []).map((r) => [r.slug, r])),
    links: by(links), feedback: by(fb), checks: by(checks),
    shows: Object.fromEntries((shows.results || []).map((r) => [r.slug, r])),
    area: Object.fromEntries((areas.results || []).map((r) => [r.slug, r])),
  };
}

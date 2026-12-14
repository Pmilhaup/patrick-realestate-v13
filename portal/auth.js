// Client portal: passwords, page addresses and sign-in cookies. Web Crypto only, so it runs in Pages Functions.
// No secret lives in this file. The cookie key is made on first use and kept in D1 (portal_key); the admin password
// is the Pages secret PORTAL_ADMIN_PASSWORD, which Patrick types into Cloudflare himself.

const enc = new TextEncoder();
const B32 = 'abcdefghijklmnopqrstuvwxyz234567';
// No 0/O, 1/I/L: a password read aloud or copied by hand survives.
const PW = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const PW_ITER = 10000;          // modest on purpose (Workers CPU); a 79-bit random password needs no stretching
export const CLIENT_DAYS = 30;
export const ADMIN_HOURS = 12;

export const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const b64url = (buf) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

// 26 characters of base32, 130 random bits: a page address no one can guess or count through.
export function newSlug() {
  const bytes = crypto.getRandomValues(new Uint8Array(17));
  let out = '', acc = 0, bits = 0;
  for (const b of bytes) {
    acc = (acc << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(acc >> (bits - 5)) & 31]; bits -= 5; acc &= (1 << bits) - 1; }
  }
  return out.slice(0, 26);
}

// Sixteen characters from a 31-letter alphabet (79 bits), shown as four groups of four.
export function newPassword() {
  let out = '';
  while (out.length < 16) {
    for (const b of crypto.getRandomValues(new Uint8Array(32))) {
      if (b < 248 && out.length < 16) out += PW[b % 31];     // 248 = 8 x 31: no bias
    }
  }
  return out.match(/.{4}/g).join('-');
}
// What the client types: case, spaces and dashes don't matter.
export const normalize = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 64);

export async function hashPassword(pw, saltB64, iter = PW_ITER) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(normalize(pw)), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
  return { hash: b64(bits), salt: b64(salt), iter };
}

export function same(a, b) {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}

// Checks a typed password against a home. Unknown pages run the same work against a throwaway hash, so a wrong
// address and a wrong password take the same time and get the same answer.
const DUMMY = { pw_hash: b64(new Uint8Array(32)), pw_salt: b64(new Uint8Array(16)), pw_iter: PW_ITER };
export async function checkPassword(home, typed) {
  const h = home && home.active && home.pw_hash ? home : DUMMY;
  const got = await hashPassword(typed, h.pw_salt, h.pw_iter || PW_ITER);
  return same(got.hash, h.pw_hash) && h !== DUMMY;
}

// ---------------------------------------------------------------- cookie signing
let keyCache = null;
export async function signingKey(db) {
  if (keyCache) return keyCache;
  let row = await db.prepare('select k from portal_key where id = 1').first();
  if (!row) {
    await db.prepare('insert or ignore into portal_key (id, k) values (1, ?1)').bind(b64(crypto.getRandomValues(new Uint8Array(32)))).run();
    row = await db.prepare('select k from portal_key where id = 1').first();
  }
  keyCache = await crypto.subtle.importKey('raw', unb64(row.k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return keyCache;
}
export async function mac(key, msg) { return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(msg))); }

// Client cookie: slug.expiry.mac, tied to when the password was set, so a new password signs every browser out.
export async function clientCookie(key, home) {
  const exp = Math.floor(Date.now() / 1000) + CLIENT_DAYS * 86400;
  return `${home.slug}.${exp}.${await mac(key, `c|${home.slug}|${exp}|${home.pw_set_at}`)}`;
}
export async function clientOk(key, value, home) {
  const [slug, exp, m] = String(value || '').split('.');
  if (!home || !home.active || !home.pw_set_at || slug !== home.slug || !(+exp > Date.now() / 1000)) return false;
  return same(m, await mac(key, `c|${slug}|${exp}|${home.pw_set_at}`));
}

// Admin: the typed password against the Pages secret, compared as MACs so length and timing tell nothing. The cookie
// carries a tag of the secret, so changing the secret in Cloudflare signs every admin browser out.
export async function adminPasswordOk(key, secret, typed) {
  if (!secret) return false;
  return same(await mac(key, 'p|' + String(typed || '')), await mac(key, 'p|' + secret));
}
export async function adminCookie(key, secret) {
  const exp = Math.floor(Date.now() / 1000) + ADMIN_HOURS * 3600;
  return `${exp}.${await mac(key, `a|${exp}|${await mac(key, 't|' + secret)}`)}`;
}
export async function adminOk(key, secret, value) {
  if (!secret) return false;
  const [exp, m] = String(value || '').split('.');
  if (!(+exp > Date.now() / 1000)) return false;
  return same(m, await mac(key, `a|${exp}|${await mac(key, 't|' + secret)}`));
}

// One-time way in for a signed-in cockpit member (Patrick, or a co-list partner on a joint client's page): the
// cockpit's server asks the sync for a link, the link signs the browser in as the client for the usual 30 days.
// Tied to pw_set_at like the client cookie, so a new password voids every link made before it. Ten minutes to use.
export const OPEN_S = 600;
export async function openToken(key, home) {
  const exp = Math.floor(Date.now() / 1000) + OPEN_S;
  return `${exp}.${await mac(key, `o|${home.slug}|${exp}|${home.pw_set_at}`)}`;
}
export async function openOk(key, value, home) {
  const [exp, m] = String(value || '').split('.');
  if (!home || !home.active || !home.pw_set_at || !(+exp > Date.now() / 1000)) return false;
  return same(m, await mac(key, `o|${home.slug}|${exp}|${home.pw_set_at}`));
}

export function readCookie(req, name) {
  for (const part of (req.headers.get('Cookie') || '').split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}
// __Host-: Secure, Path=/ and no Domain, so no other site or subdomain can set or read it. Lax, not Strict: the
// link in Patrick's note or the Friday letter is a cross-site click, and Strict would ask for the password every time.
// Every POST also checks Origin (server.js).
export const setCookie = (name, value, maxAge) =>
  `${name}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;

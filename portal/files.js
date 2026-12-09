// Client portal: files (offer and contract PDFs, photographs, floor plans) kept in D1, because the account has no R2
// storage. A file is checked by its first bytes, hashed, and stored in parts of at most 1 MB (D1 caps a row at 2 MB).
// Reading streams one part at a time. Only Patrick uploads (admin); a client reads a file only while it belongs to
// something visible on their page. No client data in this file.
import { newSlug } from './auth.js';

export const PART = 1024 * 1024;
export const MAX_BYTES = 20 * 1024 * 1024;
export const HOME_CAP = 300 * 1024 * 1024;   // per home, so one listing can't fill the database
const ID = /^[a-z2-7]{26}$/;

// The type a file really is, from its first bytes; null when it is none of the four the portal takes.
export function sniff(u8) {
  const b = (i) => u8[i];
  if (u8.length > 4 && b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46 && b(4) === 0x2d) return 'application/pdf';   // %PDF-
  if (u8.length > 3 && b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return 'image/jpeg';
  if (u8.length > 8 && b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47 && b(4) === 0x0d && b(5) === 0x0a && b(6) === 0x1a && b(7) === 0x0a) return 'image/png';
  if (u8.length > 12 && b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) return 'image/webp';
  return null;
}

const hex = (buf) => [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('');
const cleanName = (s) => String(s || '').replace(/[^\w .,()'&-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || null;

// Stores one upload for a home. Returns [id, error].
export async function putFile(db, slug, data, name, allow = null) {
  const u8 = new Uint8Array(data);
  if (!u8.length) return [null, 'The file is empty.'];
  if (u8.length > MAX_BYTES) return [null, 'Files are at most 20 MB. Export a smaller copy and try again.'];
  const mime = sniff(u8);
  if (!mime) return [null, 'Only PDF, JPEG, PNG and WebP files can go on a page.'];
  if (allow && !allow.includes(mime)) return [null, allow.includes('application/pdf') ? 'That needs to be a PDF.' : 'That needs to be a JPEG, PNG or WebP image.'];
  const used = await db.prepare('select coalesce(sum(bytes), 0) n from portal_file where slug = ?1').bind(slug).first();
  if (used.n + u8.length > HOME_CAP) return [null, 'This page holds 300 MB of files already. Hide or remove some before adding more.'];
  const id = newSlug();
  const parts = Math.ceil(u8.length / PART);
  const sha = hex(await crypto.subtle.digest('SHA-256', u8));
  await db.prepare('insert into portal_file (id, slug, mime, name, bytes, parts, sha256) values (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
    .bind(id, slug, mime, cleanName(name), u8.length, parts, sha).run();
  try {
    // one part per statement: each is up to 1 MB, well inside D1's row limit
    for (let n = 0; n < parts; n++) await db.prepare('insert into portal_file_part (file_id, n, data) values (?1, ?2, ?3)').bind(id, n, u8.slice(n * PART, (n + 1) * PART)).run();
    await db.prepare('update portal_file set complete = 1 where id = ?1').bind(id).run();
  } catch (e) {
    await db.batch([db.prepare('delete from portal_file_part where file_id = ?1').bind(id), db.prepare('delete from portal_file where id = ?1').bind(id)]);
    throw e;
  }
  return [id, null];
}

export async function dropFile(db, slug, id) {
  if (!ID.test(String(id || ''))) return;
  await db.batch([
    db.prepare('delete from portal_file_part where file_id in (select id from portal_file where id = ?1 and slug = ?2)').bind(id, slug),
    db.prepare('delete from portal_file where id = ?1 and slug = ?2').bind(id, slug),
  ]);
}

// Is this file on something the client can see? Patrick (advisor) sees every file of the home.
export async function visibleTo(db, slug, id, advisor) {
  if (advisor) return true;
  const r = await db.prepare(`select
      exists (select 1 from portal_media where slug = ?1 and hidden = 0 and (file_id = ?2 or thumb_id = ?2))
   or exists (select 1 from portal_doc where slug = ?1 and hidden = 0 and file_id = ?2)
   or exists (select 1 from portal_offer where slug = ?1 and visible = 1 and file_id = ?2) ok`).bind(slug, id).first();
  return !!(r && r.ok);
}

// hex text to bytes: D1 hands a BLOB back as an array of numbers, so the parts are read as hex(data) instead
function unhex(s) {
  const out = new Uint8Array(s.length >> 1);
  for (let i = 0, j = 0; j < out.length; i += 2, j++) {
    const a = s.charCodeAt(i), b = s.charCodeAt(i + 1);
    out[j] = ((a > 64 ? a - 55 : a - 48) << 4) | (b > 64 ? b - 55 : b - 48);
  }
  return out;
}

// The response for one file: streamed part by part, cached privately (the id never changes what it points at).
export async function fileResponse(db, slug, id, req, base, download) {
  if (!ID.test(String(id || ''))) return null;
  const f = await db.prepare('select id, mime, name, bytes, parts, sha256 from portal_file where id = ?1 and slug = ?2 and complete = 1').bind(id, slug).first();
  if (!f) return null;
  const etag = `"${f.sha256.slice(0, 32)}"`;
  const pdf = f.mime === 'application/pdf';
  const name = (f.name || (pdf ? 'document.pdf' : 'photo')).replace(/["\\]/g, '');
  const headers = {
    ...base,
    'Content-Type': f.mime,
    'Content-Length': String(f.bytes),
    // photographs may sit in this browser's private cache; documents are never cached
    'Cache-Control': pdf ? 'no-store' : 'private, max-age=86400',
    ETag: etag,
    'Content-Security-Policy': "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'",
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${name}"`,
  };
  if (!pdf && req.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers });
  if (req.method === 'HEAD') return new Response(null, { headers });
  let n = 0;
  const body = new ReadableStream({
    async pull(ctl) {
      if (n >= f.parts) return ctl.close();
      const r = await db.prepare('select hex(data) h from portal_file_part where file_id = ?1 and n = ?2').bind(f.id, n++).first();
      if (!r) return ctl.error(new Error('missing part'));
      ctl.enqueue(unhex(r.h));
    },
  });
  return new Response(body, { headers });
}

// Client portal, the Media tab: the approved photographs, floor plans, brochure, film and 3D tour, as Patrick sends them
// from the cockpit's deal vault (or uploads them here). Photographs open in a viewer; films and tours open on their own
// sites. No client data in this file.
import { esc } from './charts.js';
import { fileUrl } from './net.js';

const HOST = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// The MLS disclosure: a photograph with a digital edit (a decluttered room, a new sky) says so wherever it is shown.
const ALT = (m) => (m.altered ? '<span class="alt">Digitally altered</span>' : '');
const SITE = (u) => { const h = HOST(u); return /vimeo/.test(h) ? 'Vimeo' : /youtu/.test(h) ? 'YouTube' : /matterport/.test(h) ? 'Matterport' : /iguide/.test(h) ? 'iGuide' : /kuula/.test(h) ? 'Kuula' : /cloudpano/.test(h) ? 'CloudPano' : /zillow/.test(h) ? 'Zillow' : h; };

export function mediaPanel(p) {
  const M = p.media || [];
  const photos = M.filter((m) => m.kind === 'photo' && m.file);
  const plans = M.filter((m) => m.kind === 'floorplan' && m.file);
  const docs = M.filter((m) => m.kind === 'brochure' && m.file);
  const links = M.filter((m) => (m.kind === 'video' || m.kind === 'tour') && m.url);
  const phase = (p.home && p.home.phase) || 'pre_listing';
  if (!M.length) {
    return `<section class="sec" id="media-none"><div class="wrap"><div class="head"><div>
      <h2>Your photographs appear here</h2>
      <p class="dek">Once the photography, film and floor plans are approved, they arrive here first, before the listing goes live: every photograph full size to look through and download, the floor plans, the brochure, and links to the film and the 3D tour.</p>
    </div></div></div></section>`;
  }
  const cover = photos.find((m) => m.cover) || photos[0];
  const rest = photos.filter((m) => m !== cover);
  return `${cover ? `<section class="plate-cover" style="--ph: var(--phase-${esc(phase)})"><button type="button" class="pc" data-open="${esc(cover.id)}" aria-label="Open the photographs, starting with the cover">
      <img src="${esc(fileUrl(cover.file))}" alt="${esc(cover.caption || 'The cover photograph')}"${cover.w ? ` width="${cover.w}" height="${cover.h}"` : ''}>${ALT(cover)}
      <span class="pc-t"><span class="eyebrow">${photos.length} photographs${plans.length ? ` · ${plans.length} floor plan${plans.length === 1 ? '' : 's'}` : ''}${links.length ? ` · ${links.map((l) => (l.kind === 'video' ? 'film' : '3D tour')).join(' · ')}` : ''}</span><span class="pc-h">${esc(cover.caption || p.home.address || '')}</span></span>
    </button></section>` : ''}
  ${links.length || docs.length ? `<section class="sec" id="media-links"><div class="wrap"><div class="mlinks">
    ${links.map((l) => `<a class="mlink" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer"><span class="eyebrow">${l.kind === 'video' ? 'The film' : 'The 3D tour'}</span><span>${esc(l.caption || 'Open it')}</span><small>On ${esc(SITE(l.url))}</small></a>`).join('')}
    ${docs.map((d) => `<a class="mlink" href="${esc(fileUrl(d.file))}" target="_blank" rel="noopener"><span class="eyebrow">Brochure</span><span>${esc(d.caption || 'Read it')}</span><small>PDF</small></a>`).join('')}
  </div></div></section>` : ''}
  ${rest.length ? `<section class="sec" id="media-photos"><div class="wrap">
    <div class="head"><div><h2>The photographs</h2><p class="dek">Tap any one to see it full size. Each can be downloaded at the size approved for the web.</p></div></div>
    <ul class="mgrid-c">${rest.map((m) => `<li><button type="button" data-open="${esc(m.id)}" aria-label="${esc(m.caption || 'Open this photograph')}${m.altered ? ', digitally altered' : ''}"><img src="${esc(fileUrl(m.thumb || m.file))}" alt="" loading="lazy">${ALT(m)}</button>${m.caption ? `<small>${esc(m.caption)}</small>` : ''}</li>`).join('')}</ul>
  </div></section>` : ''}
  ${plans.length ? `<section class="sec" id="media-plans"><div class="wrap">
    <div class="head"><div><h2>Floor plans</h2></div></div>
    <ul class="mgrid-c plans">${plans.map((m) => m.mime === 'application/pdf'
      ? `<li><a class="mlink" href="${esc(fileUrl(m.file))}" target="_blank" rel="noopener"><span class="eyebrow">Floor plan</span><span>${esc(m.caption || 'Open it')}</span><small>PDF</small></a></li>`
      : `<li><button type="button" data-open="${esc(m.id)}" aria-label="${esc(m.caption || 'Open this floor plan')}"><img src="${esc(fileUrl(m.thumb || m.file))}" alt="" loading="lazy"></button>${m.caption ? `<small>${esc(m.caption)}</small>` : ''}</li>`).join('')}</ul>
  </div></section>` : ''}`;
}

// The viewer: one photograph at a time, arrows and swipes to move, Escape to close, a download link.
export function mountMedia(el, p) {
  const views = (p.media || []).filter((m) => m.file && (m.kind === 'photo' || (m.kind === 'floorplan' && m.mime !== 'application/pdf')));
  const order = [...views.filter((m) => m.cover), ...views.filter((m) => !m.cover)];
  if (!order.length) return;
  let i = 0, opener = null;
  const box = document.createElement('div');
  box.className = 'lightbox'; box.hidden = true;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Photographs');
  box.innerHTML = `<figure><img alt=""><figcaption><span class="cap"></span><span class="alt" hidden>Digitally altered</span><span class="n"></span><a class="linkbtn dl">Download</a></figcaption></figure>
    <button type="button" class="lb-x" aria-label="Close">×</button><button type="button" class="lb-p" aria-label="Previous">‹</button><button type="button" class="lb-n" aria-label="Next">›</button>`;
  document.body.appendChild(box);
  const img = box.querySelector('img'), cap = box.querySelector('.cap'), n = box.querySelector('.n'), dl = box.querySelector('.dl'), alt = box.querySelector('.alt');
  const show = (k) => {
    i = (k + order.length) % order.length;
    const m = order[i];
    img.src = fileUrl(m.file); img.alt = m.caption || '';
    cap.textContent = m.caption || ''; alt.hidden = !m.altered; n.textContent = `${i + 1} of ${order.length}`; dl.href = fileUrl(m.file, true);
    const nx = order[(i + 1) % order.length]; if (nx) { const pre = new Image(); pre.src = fileUrl(nx.file); }
  };
  const open = (id) => { opener = document.activeElement; show(Math.max(0, order.findIndex((m) => m.id === id))); box.hidden = false; document.body.classList.add('lb-open'); box.querySelector('.lb-x').focus(); };
  const close = () => { box.hidden = true; document.body.classList.remove('lb-open'); img.removeAttribute('src'); if (opener) opener.focus(); };
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) open(b.dataset.open); });
  box.querySelector('.lb-x').onclick = close;
  box.querySelector('.lb-p').onclick = () => show(i - 1);
  box.querySelector('.lb-n').onclick = () => show(i + 1);
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  document.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') show(i - 1); else if (e.key === 'ArrowRight') show(i + 1);
    else if (e.key === 'Tab') { const f = [...box.querySelectorAll('button, a')]; const k = f.indexOf(document.activeElement); if (e.shiftKey && k <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && k === f.length - 1) { e.preventDefault(); f[0].focus(); } }
  });
  let sx = null;
  box.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', (e) => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) show(dx < 0 ? i + 1 : i - 1); sx = null; });
}

// Client portal admin, one home's tabs: photographs are resized in the browser before upload (a 2400 px copy for the
// page and a 640 px copy for the grid), several files go up one after another with progress, alert drafts get a copy
// button, and a delete asks once more on the button itself.
const MAX = 2400, THUMB = 640;

async function scaled(file, edge, q) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, edge / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
  return { blob, w, h };
}

for (const form of document.querySelectorAll('form[data-upload]')) {
  const hint = form.querySelector('[data-progress]');
  const say = (t) => { if (hint) hint.textContent = t; };
  form.addEventListener('submit', async (e) => {
    const kind = form.elements.kind.value;
    const files = [...(form.elements.file.files || [])];
    if (kind === 'video' || kind === 'tour' || !files.length) return;   // a link, or nothing chosen: the plain form does it
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    const slug = form.elements.slug.value;
    let done = 0;
    const errors = [];
    for (const [i, f] of files.entries()) {
      say(`Sending ${i + 1} of ${files.length}…`);
      const fd = new FormData();
      fd.set('op', 't_media_add'); fd.set('slug', slug); fd.set('kind', kind);
      fd.set('caption', files.length === 1 ? form.elements.caption.value : '');
      fd.set('hidden', form.elements.hidden.value);
      try {
        if (kind === 'photo' || (kind === 'floorplan' && f.type.startsWith('image/'))) {
          const big = await scaled(f, MAX, 0.86), small = await scaled(f, THUMB, 0.8);
          const base = f.name.replace(/\.[^.]+$/, '');
          fd.set('file', big.blob, base + '.jpg');
          fd.set('thumb', small.blob, base + '.t.jpg');
          fd.set('w', String(big.w)); fd.set('h', String(big.h));
        } else {
          fd.set('file', f, f.name);
        }
        const r = await fetch('/portal/admin', { method: 'POST', body: fd, headers: { Accept: 'application/json' }, credentials: 'same-origin' });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error(j.error || `the page answered ${r.status}`);
        done++;
      } catch (err) {
        errors.push(`${f.name}: ${err.message || err}`);
      }
    }
    if (!errors.length) { location.href = `/portal/admin/home/${slug}?done=media#media`; return; }
    btn.disabled = false;
    say(`${done} of ${files.length} saved. Not saved: ${errors.join(' · ')}`);
  });
}

// alert drafts: one button copies the wording
for (const ta of document.querySelectorAll('textarea[data-copy]')) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'linkbtn copy'; b.textContent = 'Copy';
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(ta.value); b.textContent = 'Copied'; } catch { ta.select(); b.textContent = 'Selected: press Copy'; }
    setTimeout(() => { b.textContent = 'Copy'; }, 2000);
  });
  ta.insertAdjacentElement('afterend', b);
}

// a delete asks once more on the button itself
for (const f of document.querySelectorAll('form.inl')) {
  if (!f.elements.to || f.elements.to.value !== 'delete') continue;
  const b = f.querySelector('button');
  let armed = false, t;
  f.addEventListener('submit', (e) => {
    if (armed) return;
    e.preventDefault();
    armed = true; b.textContent = 'Delete: sure?'; b.classList.add('arm');
    clearTimeout(t);
    t = setTimeout(() => { armed = false; b.textContent = 'Delete'; b.classList.remove('arm'); }, 4000);
  });
}

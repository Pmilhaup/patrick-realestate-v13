// Portal admin: the market-area map. A plain tile map (OpenStreetMap, Web Mercator) with the area drawn over it:
// click to move the centre, the slider sets the radius, and the price range line follows the inputs. No library and
// no data leaves the page except the tile requests themselves.
const TILE = 256, MI = 1609.344;
const lon2x = (lng, z) => ((lng + 180) / 360) * TILE * 2 ** z;
const lat2y = (lat, z) => { const r = (lat * Math.PI) / 180; return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * TILE * 2 ** z; };
const x2lon = (x, z) => (x / (TILE * 2 ** z)) * 360 - 180;
const y2lat = (y, z) => { const n = Math.PI - (2 * Math.PI * y) / (TILE * 2 ** z); return (180 / Math.PI) * Math.atan(Math.sinh(n)); };
const mPerPx = (lat, z) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
const short = (v) => (v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : '$' + Math.round(v / 1e3) + 'K');

for (const form of document.querySelectorAll('form[data-area]')) setup(form);

function setup(form) {
  const box = form.querySelector('[data-map]');
  const f = (n) => form.elements[n];
  let lat = +box.dataset.lat, lng = +box.dataset.lng;
  let z = null, drawn = false;
  const radius = () => +f('radius_mi').value;
  const village = () => form.querySelector('input[name=scope]:checked')?.value === 'village';
  const fit = () => {
    const w = box.clientWidth || 600, h = box.clientHeight || 380;
    const want = village() ? 3 * MI : radius() * MI;      // the circle's diameter fills about 70% of the box
    return Math.max(10, Math.min(17, Math.floor(Math.log2((156543.03392 * Math.cos((lat * Math.PI) / 180) * 0.7 * Math.min(w, h)) / (2 * want)))));
  };

  function draw() {
    if (z == null) z = fit();
    const w = box.clientWidth, h = box.clientHeight;
    const cx = lon2x(lng, z), cy = lat2y(lat, z);
    const x0 = cx - w / 2, y0 = cy - h / 2;
    const n = 2 ** z;
    let tiles = '';
    for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + w) / TILE); tx++)
      for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + h) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        const wx = ((tx % n) + n) % n;
        tiles += `<img alt="" draggable="false" src="https://tile.openstreetmap.org/${z}/${wx}/${ty}.png" style="left:${Math.round(tx * TILE - x0)}px;top:${Math.round(ty * TILE - y0)}px">`;
      }
    const rpx = village() ? 0 : (radius() * MI) / mPerPx(lat, z);
    box.innerHTML = `<div class="tiles">${tiles}</div><svg viewBox="0 0 ${w} ${h}" aria-hidden="true">
      ${rpx ? `<circle cx="${w / 2}" cy="${h / 2}" r="${rpx}" class="area"/>` : ''}
      <circle cx="${w / 2}" cy="${h / 2}" r="5" class="pin"/></svg>`;
    // a tile that fails to load is dropped, so the circle still reads on a plain ground; when none load, say so
    const imgs = [...box.querySelectorAll('.tiles img')];
    let failed = 0;
    imgs.forEach((im) => im.addEventListener('error', () => {
      im.remove();
      if (++failed === imgs.length && !box.querySelector('.nomap')) box.insertAdjacentHTML('beforeend', '<p class="nomap">The map tiles did not load. Clicking still moves the centre, and the circle still saves.</p>');
    }));
    drawn = true;
  }

  box.addEventListener('click', (e) => {
    const b = box.getBoundingClientRect();
    const cx = lon2x(lng, z) + (e.clientX - b.left - b.width / 2), cy = lat2y(lat, z) + (e.clientY - b.top - b.height / 2);
    lat = Math.round(y2lat(cy, z) * 1e4) / 1e4; lng = Math.round(x2lon(cx, z) * 1e4) / 1e4;
    f('lat').value = lat; f('lng').value = lng;
    draw();
  });
  form.querySelectorAll('[data-zoom]').forEach((b) => b.addEventListener('click', () => { z = Math.max(9, Math.min(18, z + +b.dataset.zoom)); draw(); }));
  f('radius_mi').addEventListener('input', () => { form.querySelector('[data-rlabel]').textContent = radius() + ' mi'; z = fit(); draw(); });
  form.querySelectorAll('input[name=scope]').forEach((r) => r.addEventListener('change', () => { f('radius_mi').disabled = village(); z = fit(); draw(); }));
  const line = form.querySelector('[data-range]');
  const range = () => {
    const anchor = parseInt(String(f('list_price').value).replace(/\D/g, ''), 10) || +line.dataset.anchor;
    const lo = anchor * (1 - (+f('lo_pct').value || 0) / 100), hi = anchor * (1 + (+f('hi_pct').value || 0) / 100);
    line.textContent = `Watching ${short(lo)} to ${short(hi)} around ${f('list_price').value ? 'the agreed list price' : 'the projected price, until you enter a list price'}.`;
  };
  ['list_price', 'lo_pct', 'hi_pct'].forEach((k) => f(k).addEventListener('input', range));
  // the map sits in a closed <details>: draw when it opens, and again if the window changes size
  const det = form.closest('details');
  if (det) det.addEventListener('toggle', () => { if (det.open && !drawn) draw(); });
  if (!det || det.open) draw();
  addEventListener('resize', () => { if (drawn) draw(); });
}

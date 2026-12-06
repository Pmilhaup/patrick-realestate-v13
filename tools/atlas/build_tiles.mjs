// Cuts the Atlas basemap layers (tools/atlas/extract_layers.py) into Mapbox vector tiles:
//   node tools/atlas/build_tiles.mjs <layers-dir>   ->  public/atlas/tiles/{z}/{x}/{y}.pbf
// Static files, one per tile, so any host serves them (no range requests, no tile server).
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import geojsonvt from 'geojson-vt';
import vtpbf from 'vt-pbf';

const SRC = process.argv[2];
const OUT = new URL('../../public/atlas/tiles/', import.meta.url).pathname;
const FRAME = [-87.95, 42.04, -87.65, 42.31];
const MINZ = 8, MAXZ = 14;   // MapLibre over-zooms the z14 tiles for closer views
const load = (n) => JSON.parse(readFileSync(`${SRC}/${n}.geojson`, 'utf8'));
const pick = (fc, f) => ({ type: 'FeatureCollection', features: fc.features.filter(f) });

// Each source is cut once and enters a layer only from its own minimum zoom, so small things never crowd a wide view.
const water = load('water'), green = load('green'), roads = load('roads');
const sources = [
  ['water', 8, pick(water, (f) => f.properties.k === 'lake')],
  ['water', 10, pick(water, (f) => f.properties.k === 'pond' || f.properties.k === 'river')],
  ['water', 12, pick(water, (f) => f.properties.k === 'stream')],
  ['water', 14, pick(water, (f) => f.properties.k === 'pool')],
  ['shore', 8, load('shore')],
  ['places', 8, load('places')],
  ['green', 10, pick(green, (f) => ['park', 'golf', 'reserve', 'cemetery', 'campus', 'wood', 'beach'].includes(f.properties.k))],
  ['green', 12, pick(green, (f) => ['wetland', 'grass', 'pitch', 'garden'].includes(f.properties.k))],
  ['green', 13, pick(green, (f) => ['fairway', 'bunker'].includes(f.properties.k))],
  ['roads', 8, pick(roads, (f) => f.properties.k <= 2)],
  ['roads', 9, pick(roads, (f) => f.properties.k === 3)],
  ['roads', 10, pick(roads, (f) => f.properties.k === 4)],
  ['roads', 11, pick(roads, (f) => f.properties.k === 5)],
  ['roads', 13, pick(roads, (f) => f.properties.k === 6)],
  ['roads', 14, pick(roads, (f) => f.properties.k === 7)],
  ['rail', 9, load('rail')],
].map(([layer, minz, fc]) => ({ layer, minz, extent: 4096, index: geojsonvt(fc, { maxZoom: MAXZ, indexMaxZoom: 6, indexMaxPoints: 0, tolerance: 2.5, extent: 4096, buffer: 48 }) }));
// Buildings are most of the weight. They start at z13 (a house is under a pixel before that), on a coarser grid
// than the other layers (still under a device pixel at the zoom each tier is drawn).
const bld = load('buildings');
const bIndex = (fc, extent) => geojsonvt(fc, { maxZoom: MAXZ, indexMaxZoom: 6, indexMaxPoints: 0, tolerance: 1.5, extent, buffer: 16 });
const B = [
  { z: [13, 13], extent: 1024, index: bIndex(bld, 1024) },
  { z: [14, 14], extent: 2048, index: bIndex(bld, 2048) },
];

const lon2x = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const lat2y = (lat, z) => { const r = (lat * Math.PI) / 180; return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z); };
rmSync(OUT, { recursive: true, force: true });
let files = 0, bytes = 0; const perZ = {};
for (let z = MINZ; z <= MAXZ; z++) {
  const [x0, x1, y0, y1] = [lon2x(FRAME[0], z), lon2x(FRAME[2], z), lat2y(FRAME[3], z), lat2y(FRAME[1], z)];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const layers = {};
    for (const s of sources) {
      if (z < s.minz) continue;
      const t = s.index.getTile(z, x, y);
      if (!t || !t.features.length) continue;
      if (layers[s.layer]) layers[s.layer].features.push(...t.features); else layers[s.layer] = { ...t, features: [...t.features] };
    }
    // A tile is a run of layer messages, so separately encoded layers (with their own grids) simply concatenate.
    const parts = [];
    if (Object.keys(layers).length) parts.push(vtpbf.fromGeojsonVt(layers, { version: 2, extent: 4096 }));
    for (const b of B) {
      if (z < b.z[0] || z > b.z[1]) continue;
      const t = b.index.getTile(z, x, y);
      if (t && t.features.length) parts.push(vtpbf.fromGeojsonVt({ buildings: t }, { version: 2, extent: b.extent }));
    }
    if (!parts.length) continue;
    const buf = Buffer.concat(parts.map((p) => Buffer.from(p)));
    mkdirSync(`${OUT}${z}/${x}`, { recursive: true });
    writeFileSync(`${OUT}${z}/${x}/${y}.pbf`, buf);
    files++; bytes += buf.length; perZ[z] = (perZ[z] || 0) + buf.length;
  }
}
console.log(files, 'tiles', (bytes / 1048576).toFixed(1), 'MB', Object.entries(perZ).map(([z, b]) => `z${z} ${(b / 1048576).toFixed(2)}MB`).join(' '));

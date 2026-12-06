#!/usr/bin/env python3
"""Turn the Overture Maps extract (tools/atlas/overture_extract.py) into the Atlas basemap layers.

  python3 tools/atlas/extract_layers.py <overture-dir> <out-dir>

Reads building, segment, water, land_use, land and division_area parquet files for the North Shore frame
and writes one slim GeoJSON per layer (clipped to the frame, properties cut to what the style uses).
Then tools/atlas/build_tiles.mjs cuts them into vector tiles under public/atlas/tiles.
Data: Overture Maps Foundation (ODbL; includes OpenStreetMap contributors' data). Attribution is on every map.
"""
import sys, json, os
import pyarrow.parquet as pq, shapely, shapely.wkb as wkb
from shapely.geometry import box, mapping
SRC, OUT = sys.argv[1], sys.argv[2]
FRAME = box(-87.95, 42.04, -87.65, 42.31)
VILLAGES = ['Lake Bluff', 'Lake Forest', 'Highland Park', 'Glencoe', 'Winnetka', 'Kenilworth', 'Wilmette']
def rows(name, cols): return pq.read_table(f'{SRC}/{name}.parquet', columns=cols).to_pylist()
def clip(g):
    if not g.intersects(FRAME): return None
    if not FRAME.contains(g): g = g.intersection(FRAME)
    return None if g.is_empty else g
def r5(g):   # 5 decimals is about a metre: plenty for tiles, half the size
    return shapely.set_precision(g, 1e-5, mode='pointwise')
out = {}
def add(layer, g, props):
    g = clip(g)
    if g is None: return
    g = r5(g)
    if g.is_empty: return
    if g.geom_type == 'GeometryCollection':
        for p in g.geoms: add(layer, p, props); return
    out.setdefault(layer, []).append({'type': 'Feature', 'geometry': mapping(g), 'properties': props})

# Water: Lake Michigan, ponds, lagoons, rivers and ravine streams; swimming pools as their own kind.
lake = None
for r in rows('water', ['subtype', 'class', 'names', 'geometry']):
    g = wkb.loads(r['geometry']); name = (r['names'] or {}).get('primary')
    if name == 'Lake Michigan': lake = clip(g); continue
    st, cl = r['subtype'], r['class']
    if cl in ('swimming_pool', 'reflecting_pool'): k = 'pool'
    elif st in ('lake', 'pond', 'reservoir', 'water', 'physical') or cl in ('lagoon', 'basin', 'fairway'): k = 'pond'
    elif st in ('river', 'canal'): k = 'river'
    elif st == 'stream': k = 'stream'
    else: continue
    add('water', g, {'k': k})
add('water', lake, {'k': 'lake'})
# The shoreline: the lake's edge inside the frame (its cut edges along the frame are not coast).
shore = lake.boundary.difference(FRAME.exterior.buffer(1e-4))
add('shore', shore, {})

# Green and open land.
LU = {'park': 'park', 'golf_course': 'golf', 'fairway': 'fairway', 'green': 'fairway', 'tee': 'fairway', 'rough': 'golf', 'bunker': 'bunker',
      'water_hazard': None, 'nature_reserve': 'reserve', 'cemetery': 'cemetery', 'grave_yard': 'cemetery', 'school': 'campus', 'university': 'campus',
      'college': 'campus', 'pitch': 'pitch', 'recreation_ground': 'park', 'garden': 'garden', 'grass': 'grass', 'meadow': 'grass', 'village_green': 'park',
      'beach': 'beach', 'military': 'campus'}
for r in rows('land_use', ['subtype', 'class', 'geometry']):
    k = LU.get(r['class']) or ({'golf': 'golf', 'park': 'park', 'protected': 'reserve', 'cemetery': 'cemetery'}.get(r['subtype']))
    if not k: continue
    g = wkb.loads(r['geometry'])
    if g.geom_type in ('Polygon', 'MultiPolygon'): add('green', g, {'k': k})
LD = {'forest': 'wood', 'tree': 'wood', 'wetland': 'wetland', 'sand': 'beach', 'grass': 'grass', 'shrub': 'wood'}
for r in rows('land', ['subtype', 'class', 'geometry']):
    k = LD.get(r['subtype'])
    if r['class'] == 'beach': k = 'beach'
    if not k: continue
    g = wkb.loads(r['geometry'])
    if g.geom_type in ('Polygon', 'MultiPolygon'): add('green', g, {'k': k})

# Roads by rank (1 expressway ... 7 path) and the railways.
RANK = {'motorway': 1, 'trunk': 2, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'residential': 5, 'unclassified': 5, 'living_street': 5,
        'unknown': 5, 'service': 6, 'footway': 7, 'path': 7, 'cycleway': 7, 'pedestrian': 7, 'track': 7, 'bridleway': 7, 'steps': None}
for r in rows('segment', ['subtype', 'class', 'names', 'geometry']):
    g = wkb.loads(r['geometry'])
    if r['subtype'] == 'rail':
        if r['class'] in ('standard_gauge', 'subway', 'unknown'): add('rail', g, {})
        continue
    k = RANK.get(r['class'])
    if not k: continue
    props = {'k': k}
    name = (r['names'] or {}).get('primary')
    if name and k <= 3: props['n'] = name
    add('roads', g, props)

# Every building footprint over 25 sq m (sheds and kiosks dropped); 'a' marks houses-and-larger (90 sq m+) for the wide views.
M2 = 82505.0 * 111050.0   # square metres per square degree here
for r in rows('building', ['geometry']):
    g = wkb.loads(r['geometry']); a = g.area * M2
    if a >= 25: add('buildings', g, {'a': 1 if a >= 90 else 0})

# Village boundaries: the seven, and their neighbours for context.
for r in rows('div', ['subtype', 'names', 'geometry']):
    if r['subtype'] != 'locality': continue
    name = (r['names'] or {}).get('primary')
    if name in ('New Trier', 'Maine', 'Northfield', 'Niles', 'Elk Grove'): continue   # townships Overture files as localities
    g = wkb.loads(r['geometry'])
    core = name in VILLAGES
    add('places', g, {'name': name, 'core': 1 if core else 0})

os.makedirs(OUT, exist_ok=True)
for layer, feats in out.items():
    with open(f'{OUT}/{layer}.geojson', 'w') as f: json.dump({'type': 'FeatureCollection', 'features': feats}, f, separators=(',', ':'))
    print(layer, len(feats), os.path.getsize(f'{OUT}/{layer}.geojson') // 1024, 'KB')

"""Label anchors for the Atlas map: one point per village, inside its boundary (pole of inaccessibility).
   python3 tools/atlas/labels.py /tmp/atlas  ->  public/data/atlas/labels.json
Village labels are HTML on the map (brand type, no glyph server), so the anchors ship as a small JSON file."""
import json, sys, os
from shapely.geometry import shape
from shapely.ops import polylabel

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'data', 'atlas', 'labels.json')
places = json.load(open(os.path.join(SRC, 'places.geojson')))['features']
out = []
for f in places:
    g = shape(f['geometry'])
    if g.geom_type == 'MultiPolygon': g = max(g.geoms, key=lambda p: p.area)
    c = polylabel(g, tolerance=0.0005)
    b = shape(f['geometry']).bounds
    out.append({'name': f['properties']['name'], 'core': f['properties']['core'], 'lon': round(c.x, 5), 'lat': round(c.y, 5),
                'bbox': [round(v, 4) for v in b]})
out.sort(key=lambda r: (-r['core'], -r['lat']))
json.dump(out, open(OUT, 'w'), separators=(',', ':'))
print(len(out), 'labels'); [print(r) for r in out if r['core']]

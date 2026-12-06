# Atlas: the detailed map and its data

The map on Intelligence, /market-map, the village guide and each village page (src/components/Atlas.astro,
src/scripts/atlas.js) and the dense charts (src/scripts/dense.js) read only aggregates. Nothing here maps a single sale.

## Basemap (rebuild when the basemap should be refreshed, about yearly)
1. `python3 tools/atlas/overture_extract.py <type> /tmp/ov/<type>.parquet` for building, segment, land_use, land,
   water, division_area (Overture Maps release in the script; reads the public S3 bucket anonymously).
2. `python3 tools/atlas/extract_layers.py /tmp/ov /tmp/atlas` writes slim GeoJSON layers.
3. `node --max-old-space-size=8000 tools/atlas/build_tiles.mjs /tmp/atlas` writes public/atlas/tiles/{z}/{x}/{y}.pbf (z8-14).
4. `python3 tools/atlas/labels.py /tmp/atlas` writes public/data/atlas/labels.json (village label anchors).

## Sale aggregates (rebuild with each data refresh)
Run tools/sql/atlas_field.sql, atlas_hexes.sql and atlas_calendar_schools.sql in Supabase, save the outputs to
tools/data/*_raw.*, put the md5 values into tools/build_atlas_data.py, then `python3 tools/build_atlas_data.py`.
The script refuses to write if a checksum or a total does not match.

Rules: a hexagon (300 m across) is published only with 5+ sales; its median price and $/sq ft need 5+ sales in
their window. School areas need 5+ sales in a year. Field dots are counts per village, quarter and price band.
Basemap credit: OpenStreetMap contributors (ODbL) and Overture Maps Foundation, shown on the map.

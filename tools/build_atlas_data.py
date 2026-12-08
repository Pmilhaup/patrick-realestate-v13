#!/usr/bin/env python3
"""Bake the aggregate files behind the Atlas map and the dense market charts.

  public/data/atlas/hexes.json     neighborhood hexagons (150 m), 5+ sales each      <- tools/sql/atlas_hexes.sql
  public/data/atlas/field.json     every sale since 2008, counted by village, quarter and price band  <- atlas_field.sql
  public/data/atlas/calendar.json  closings per day since 2008, all seven villages   <- atlas_calendar_schools.sql
  public/data/atlas/contracts.json the same homes per day by contract date            <- atlas_contracts.sql
  public/data/atlas/schools.json   median price by elementary-school area and year   <- atlas_calendar_schools.sql

Source: MLS closed sales in Supabase `raw_sales`, which is not public. Run the queries (Supabase SQL editor or MCP),
save the outputs into tools/data/ as named in each .sql file, paste the md5 values below, then run this script.
It refuses to write if a raw file does not match its checksum, so a mistyped figure cannot reach the site.
Only aggregates are published: counts and medians. No address, coordinate or individual sale is in any file.
"""
import json, os, sys, hashlib
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
out_dir = f'{root}/public/data/atlas'; os.makedirs(out_dir, exist_ok=True)
ORDER = ['Lake Bluff', 'Lake Forest', 'Highland Park', 'Glencoe', 'Winnetka', 'Kenilworth', 'Wilmette']   # north to south
A62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
MD5 = {   # from the database, 2026-12-06 (data through 2026-12-04)
  'field': {'Glencoe': '643eab4e85774c879efa265e216dde0f', 'Highland Park': '63492f8e0f684da1e2ef6147d73228b7', 'Kenilworth': '8c1d1d01f8b8779bd4727e8411107e92',
            'Lake Bluff': 'da2f373222a8399975e4c732da24686c', 'Lake Forest': 'fd58a7e0d67f263e49a5912781c7cea3', 'Wilmette': '785572853888bf7d10d5d1e87036c86f',
            'Winnetka': 'daa3c78a6d5e2d643a23c043d7b5b3e5'},
  'hex': '512af782c3439402454350a2ae3e8d4f', 'calendar': '8ac43a4ae2167e3f261fa5055be44218', 'schools': '5ba4448a6dc6156e36497b9f7e861142',
  'contracts': '6cfb7c7e95d5d1e1d844dc1787afe5a5',   # 2026-12-08 (data through 2026-12-04)
}
# The other columns of atlas_contracts.sql, from the same run: contracts counted, the median days from contract to
# closing, and the share of 2023-H1 2025 contracts that closed within 90 days (why the last 90 days read light).
CONTRACTS = {'asof': '2026-12-04', 'n': 28341, 'lag_median_days': 49, 'close_within_90': 0.906, 'left_out': 15}
md5 = lambda s: hashlib.md5(s.encode()).hexdigest()
def check(name, got, want):
    if got != want: sys.exit(f'{name}: checksum mismatch ({got} != {want}); re-copy the query output')
def write(name, obj):
    with open(f'{out_dir}/{name}.json', 'w') as f: json.dump(obj, f, separators=(',', ':'))
    print(name, os.path.getsize(f'{out_dir}/{name}.json'), 'bytes')

raw = json.load(open(f'{here}/data/field_raw.json'))
asof = raw['asof']
for v, s in raw['d'].items(): check('field ' + v, md5(s), MD5['field'][v])
total = sum(A62.index(c) for s in raw['d'].values() for c in s if c != '|')
if total != raw['n']: sys.exit(f'field: {total} sales counted, {raw["n"]} expected')
write('field', {'asof': asof, 'n': total, 'from': '2008-01-01', 'quarters': 76, 'band': {'base': 1000000, 'per_octave': 4, 'zero': 20, 'count': 41},
                'order': ORDER, 'd': {v: raw['d'][v] for v in ORDER}})

hx = open(f'{here}/data/hex_raw.txt').read().strip(); check('hex', md5(hx), MD5['hex'])
rows = []
for h in hx.split(';'):
    f = h.split(',')
    rows.append([int(f[0]), int(f[1]), int(f[2]), int(f[3])] + [int(x) if x != '' else None for x in f[4:7]])
write('hexes', {'asof': asof, 'radius_m': 150, 'origin': [-87.80, 42.17], 'm_per_deg': [82505.0, 111050.0], 'min_sales': 5,
                'windows': {'sales': '2016-12-01', 'price': '2021-12-01', 'change': ['2016-12-01', '2019-11-30', '2023-12-01']},
                'order': ORDER, 'cols': ['q', 'r', 'village', 'sales', 'price_k', 'ppsf', 'change_pct'], 'rows': rows})

cal = open(f'{here}/data/calendar_raw.txt').read().strip(); check('calendar', md5(cal), MD5['calendar'])
years = cal.split('|')
if len(years) != 19: sys.exit('calendar: expected 19 years')
if sum(A62.index(c) for c in cal if c != '|') != total: sys.exit('calendar total does not match field total')
write('calendar', {'asof': asof, 'from': 2008, 'd': years})

import datetime
ct = open(f'{here}/data/contracts_raw.txt').read().strip(); check('contracts', md5(ct), MD5['contracts'])
cyears = ct.split('|')
if len(cyears) != 19: sys.exit('contracts: expected 19 years')
if CONTRACTS['asof'] != asof: sys.exit(f'contracts: data date {CONTRACTS["asof"]} differs from {asof}; re-run every query together')
if sum(A62.index(c) for c in ct if c != '|') != CONTRACTS['n']: sys.exit('contracts: total does not match the query')
# Contracts struck in the last 90 days before the data date have mostly not closed yet: the chart shades them.
still_closing = (datetime.date.fromisoformat(asof) - datetime.timedelta(days=90)).isoformat()
write('contracts', {'asof': asof, 'from': 2008, 'basis': 'contract date of closed single-family sales', 'still_closing_from': still_closing,
                    'close_within_90': CONTRACTS['close_within_90'], 'lag_median_days': CONTRACTS['lag_median_days'], 'd': cyears})

sc = open(f'{here}/data/schools_raw.txt').read().strip(); check('schools', md5(sc), MD5['schools'])
areas = []
for row in sc.split(';'):
    v, school, n, yrs = row.split('|'); vals = [int(x) if x else None for x in yrs.split(',')]
    # Publish settled areas only: 300+ sales since 2008 and a figure in each of the last two years.
    if int(n) < 300 or vals[-1] is None or vals[-2] is None: continue
    name = school.replace(' Elementary School', '').replace('The ', '').replace('Mckenzie', 'McKenzie')
    areas.append({'village': v, 'school': name, 'n': int(n), 'k': vals})
write('schools', {'asof': asof, 'from': 2008, 'min_sales_per_year': 5, 'areas': areas})

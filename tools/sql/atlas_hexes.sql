-- Neighborhood hexagons for the Atlas map. Aggregates only: a hexagon is published only when 5 or more homes sold in it.
-- Grid: pointy-top hexagons, 150 m centre to corner, on a local plane around 42.17 N, 87.80 W
--   x = (lon + 87.80) * 82505 m, y = (lat - 42.17) * 111050 m; axial (q, r), cube-rounded.
-- Fields per hexagon: q, r, village index (most sales; 0 Lake Bluff ... 6 Wilmette), sales Dec 2016-today,
--   median price $K Dec 2021-today (5+ sales), median $/sq ft Dec 2021-today (5+), % change of the median
--   price Dec 2023-today against Dec 2016-Nov 2019 (5+ sales in each). Blank = not enough sales to publish.
-- Save column d as tools/data/hex_raw.txt and the md5 into tools/build_atlas_data.py.
with base as (select village, close_price, close_date, case when price_per_sqft between 100 and 2500 then price_per_sqft end ppsf,
  (longitude+87.80)*82505.0 x, (latitude-42.17)*111050.0 y
  from raw_sales where close_price>0 and property_type='Single Family' and close_date>='2016-12-01' and latitude is not null),
f as (select *, (sqrt(3)/3*x - y/3)/150.0 fq, (2.0/3*y)/150.0 fr from base),
c as (select *, round(fq) rx, round(-fq-fr) ry, round(fr) rz from f),
h as (select *, case when abs(rx-fq)>abs(ry+fq+fr) and abs(rx-fq)>abs(rz-fr) then -ry-rz else rx end hq,
  case when not (abs(rx-fq)>abs(ry+fq+fr) and abs(rx-fq)>abs(rz-fr)) and not (abs(ry+fq+fr)>abs(rz-fr)) then -rx-ry else rz end hr from c),
g as (select hq, hr, mode() within group (order by village) v, count(*) n,
  count(*) filter (where close_date>='2021-12-01') n5,
  percentile_cont(.5) within group (order by close_price) filter (where close_date>='2021-12-01') p5,
  count(ppsf) filter (where close_date>='2021-12-01') ns5,
  percentile_cont(.5) within group (order by ppsf) filter (where close_date>='2021-12-01') s5,
  count(*) filter (where close_date<'2019-12-01') ne, percentile_cont(.5) within group (order by close_price) filter (where close_date<'2019-12-01') pe,
  count(*) filter (where close_date>='2023-12-01') nl, percentile_cont(.5) within group (order by close_price) filter (where close_date>='2023-12-01') pl
  from h group by 1,2 having count(*)>=5),
o as (select hq, hr, array_position(array['Lake Bluff','Lake Forest','Highland Park','Glencoe','Winnetka','Kenilworth','Wilmette'], v::text)-1 vi, n,
  case when n5>=5 then round(p5/1000) end pk, case when ns5>=5 then round(s5) end s,
  case when ne>=5 and nl>=5 then round(100*(pl/pe-1)) end ch from g)
select count(*) hexes, sum(n) sales,
  md5(string_agg(concat_ws(',',hq,hr,vi,n,coalesce(pk::text,''),coalesce(s::text,''),coalesce(ch::text,'')),';' order by hr,hq)) md5,
  string_agg(concat_ws(',',hq,hr,vi,n,coalesce(pk::text,''),coalesce(s::text,''),coalesce(ch::text,'')),';' order by hr,hq) d from o;

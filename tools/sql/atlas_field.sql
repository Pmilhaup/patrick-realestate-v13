-- Every single-family sale since 2008, counted by village, quarter and price band. Aggregates only.
-- Price band b covers $1M x 2^((b-20)/4) to $1M x 2^((b-19)/4): quarter-octave steps, band 20 starts at $1,000,000.
-- Each quarter is a string of counts, one base-62 character per band (0-40), trailing zeros trimmed; quarters joined by '|', 2008 Q1 first.
-- Save the row as tools/data/field_raw.json ({"asof","n","d"}) and the md5 column per village into tools/build_atlas_data.py.
with s as (select village, (extract(year from close_date)::int-2008)*4 + extract(quarter from close_date)::int-1 qi,
  least(40,greatest(0,floor(4*log(2, close_price/1e6::numeric))::int+20)) b
  from raw_sales where close_price>0 and property_type='Single Family' and close_date>='2008-01-01'),
c as (select village, qi, b, count(*) n from s group by 1,2,3),
g as (select v.village, q.qi, rtrim(string_agg(substr('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', coalesce(c.n,0)::int+1,1), '' order by bb.b), '0') str
  from (select distinct village from s) v cross join generate_series(0,75) q(qi) cross join generate_series(0,40) bb(b)
  left join c on c.village=v.village and c.qi=q.qi and c.b=bb.b group by 1,2)
select (select max(close_date) from raw_sales where property_type='Single Family') asof, (select count(*) from s) n,
  json_object_agg(village, arr) d, json_object_agg(village, md5(arr)) md5
from (select village, string_agg(str, '|' order by qi) arr from g group by 1) x;

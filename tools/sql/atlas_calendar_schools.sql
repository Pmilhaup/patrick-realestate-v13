-- Two aggregates in one row.
-- c: closings per day, all seven villages, single-family. One string per year 2008..2026 (joined by '|'),
--    one base-62 character per day of the year (1-366), trailing zeros trimmed.  -> tools/data/calendar_raw.txt
-- t: median sale price ($K) by elementary-school area and year 2008..2026 (blank under 5 sales), for areas
--    with 150+ sales since 2008. Rows 'village|school|sales|y2008,...,y2026' joined by ';'.  -> tools/data/schools_raw.txt
with s as (select village, close_date, close_price, initcap(lower(trim(elementary_school))) sch from raw_sales
  where close_price>0 and property_type='Single Family' and close_date>='2008-01-01'),
cal as (select y, string_agg(substr('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', coalesce(c,0)::int+1,1), '' order by d) str
  from (select y, d, c from generate_series(2008,2026) y cross join generate_series(1,366) d left join
    (select extract(year from close_date)::int yy, extract(doy from close_date)::int dd, count(*) c from s group by 1,2) k on k.yy=y and k.dd=d) z group by y),
calj as (select string_agg(rtrim(str,'0'), '|' order by y) c from cal),
sc as (select village, sch, count(*) n from s where sch is not null group by 1,2 having count(*)>=150),
sy as (select s.village, s.sch, extract(year from close_date)::int y, count(*) n, percentile_cont(.5) within group (order by close_price) med
  from s join sc using (village, sch) group by 1,2,3),
scj as (select string_agg(village||'|'||sch||'|'||n||'|'||yrs, ';' order by village, sch) t from
  (select sc.village, sc.sch, sc.n, string_agg(coalesce(case when sy.n>=5 then round(sy.med/1000)::text end,''), ',' order by yy) yrs
   from sc cross join generate_series(2008,2026) yy left join sy on sy.village=sc.village and sy.sch=sc.sch and sy.y=yy group by 1,2,3) q)
select md5(c) mc, c, md5(t) mt, t from calj, scj;

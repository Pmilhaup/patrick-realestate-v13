-- Contracts per day: the date each home went under contract, for every single-family sale that went on to close.
-- All seven villages. One string per contract year 2008..2026 (joined by '|'), one base-62 character per day of the
-- year (1-366), trailing zeros trimmed.  -> tools/data/contracts_raw.txt
-- Basis: MLS closed sales (raw_sales status CLSD) placed on contract_date, not close_date. Contracts that fell through
-- before closing are not in the record, and recent contracts are still closing (about 9 in 10 close within 90 days),
-- so the last 90 days before the data date read light. The handful of rows whose contract date falls after their
-- closing date are data errors and are left out (column bad). Columns n, lag, close90 and bad go into CONTRACTS in
-- tools/build_atlas_data.py with the date of the run.
with s as (select contract_date cd, close_date from raw_sales
  where status='CLSD' and close_price>0 and property_type='Single Family' and contract_date>='2008-01-01'),
k as (select extract(year from cd)::int yy, extract(doy from cd)::int dd, count(*) c from s where cd<=close_date group by 1,2),
cal as (select y, string_agg(substr('0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ', coalesce(c,0)::int+1,1), '' order by d) str
  from (select y, d, c from generate_series(2008,2026) y cross join generate_series(1,366) d left join k on k.yy=y and k.dd=d) z group by y),
calj as (select string_agg(rtrim(str,'0'), '|' order by y) c from cal)
select md5(c) mc, (select sum(c) from k) n, (select max(c) from k) top, (select count(*) from s where cd>close_date) bad,
  (select percentile_cont(.5) within group (order by close_date-cd) from s where cd<=close_date) lag,
  (select round(avg(((close_date-cd)<=90)::int),3) from s where cd between '2023-01-01' and '2025-06-30' and cd<=close_date) close90,
  (select max(close_date) from raw_sales where status='CLSD') asof, c from calj;

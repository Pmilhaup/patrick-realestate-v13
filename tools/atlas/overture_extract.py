import sys, time, json
import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq
REL='2026-11-18.0'
W,S,E,N=-87.95,42.04,-87.65,42.31
theme_of={'building':'buildings','division_area':'divisions','division_boundary':'divisions','segment':'transportation','water':'base','land_use':'base','land':'base','land_cover':'base','infrastructure':'base','place':'places'}
t=sys.argv[1]; out=sys.argv[2]
f=fs.S3FileSystem(anonymous=True, region='us-west-2', proxy_options=__import__('os').environ['HTTPS_PROXY'], tls_ca_file_path='/root/.ccr/ca-bundle.crt', request_timeout=60, connect_timeout=20)
path=f'overturemaps-us-west-2/release/{REL}/theme={theme_of[t]}/type={t}/'
t0=time.time()
d=ds.dataset(path, filesystem=f, format='parquet')
flt=(pc.field('bbox','xmin')<E)&(pc.field('bbox','xmax')>W)&(pc.field('bbox','ymin')<N)&(pc.field('bbox','ymax')>S)
tbl=d.to_table(filter=flt)
pq.write_table(tbl,out)
print(t, tbl.num_rows, 'rows', round(time.time()-t0),'s', tbl.schema.names)

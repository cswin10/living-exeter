#!/usr/bin/env python3
"""Fetch OpenStreetMap-derived data for central Exeter from Overture Maps (public AWS bucket).

Why: the Overpass API is not reachable from the build sandbox. Overture's buildings, transportation and
base themes are derived from OpenStreetMap (ODbL); each feature carries its OSM source id.
Writes .cache/overture/{type}.json : list of {id, geom (GeoJSON), props...}.
Usage: python3 tools/fetch-overture.py [release]
"""
import io, json, os, sys, re, concurrent.futures as cf
import requests, pyarrow.parquet as pq, pyarrow as pa
from shapely import wkb
from shapely.geometry import mapping, box

BUCKET = 'https://overturemaps-us-west-2.s3.amazonaws.com'
RELEASE = sys.argv[1] if len(sys.argv) > 1 else '2026-12-16.0'
# lon/lat bbox of the build area + margin (matches tools/extract-solan BBOX: x -1280..1024, z -1024..1024 m)
W, S, E, N = -3.5492, 50.7126, -3.5146, 50.7324
OUT = '.cache/overture'
TYPES = [('buildings', 'building'), ('buildings', 'building_part'), ('transportation', 'segment'),
         ('base', 'land_use'), ('base', 'land'), ('base', 'water'), ('base', 'infrastructure'), ('places', 'place')]
S_ = requests.Session(); S_.headers['User-Agent'] = 'living-exeter-build/0.1'

class RangeFile(io.RawIOBase):
    """Minimal seekable HTTP range reader with a small tail cache (parquet footers)."""
    def __init__(self, url, size): self.url, self.size, self.pos = url, size, 0; self.cache = {}
    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.pos
    def seek(self, off, whence=0):
        self.pos = off if whence == 0 else self.pos + off if whence == 1 else self.size + off; return self.pos
    def read(self, n=-1):
        if n < 0: n = self.size - self.pos
        if n == 0: return b''
        a, b = self.pos, min(self.size, self.pos + n) - 1
        for (ca, cb), data in self.cache.items():
            if ca <= a and b <= cb: self.pos = b + 1; return data[a - ca:b - ca + 1]
        fa = a if n > 1 << 20 else max(0, min(a, b - (1 << 20) + 1)) if b == self.size - 1 else a
        fb = b if n > 1 << 20 else min(self.size - 1, max(b, fa + (256 << 10) - 1))
        for attempt in range(5):
            try:
                r = S_.get(self.url, headers={'Range': f'bytes={fa}-{fb}'}, timeout=120); r.raise_for_status(); data = r.content; break
            except Exception as e:
                if attempt == 4: raise
        if len(self.cache) > 24: self.cache.pop(next(iter(self.cache)))
        self.cache[(fa, fb)] = data; self.pos = b + 1
        return data[a - fa:b - fa + 1]
    def readinto(self, buf): d = self.read(len(buf)); buf[:len(d)] = d; return len(d)

def list_keys(theme, typ):
    keys, token = [], None
    while True:
        p = {'list-type': '2', 'prefix': f'release/{RELEASE}/theme={theme}/type={typ}/'}
        if token: p['continuation-token'] = token
        x = S_.get(BUCKET + '/', params=p, timeout=60).text
        keys += [(k, int(s)) for k, s in re.findall(r'<Key>([^<]+\.parquet)</Key>.*?<Size>(\d+)</Size>', x)]
        m = re.search(r'<NextContinuationToken>([^<]+)</NextContinuationToken>', x)
        if not m: return keys
        token = m.group(1)

def scan(key, size):
    f = pq.ParquetFile(RangeFile(f'{BUCKET}/{key}', size)); md = f.metadata
    names = [md.schema.column(i).path for i in range(md.num_columns)]
    ix = {n: names.index(n) for n in ('bbox.xmin', 'bbox.xmax', 'bbox.ymin', 'bbox.ymax')}
    groups = []
    for g in range(md.num_row_groups):
        rg = md.row_group(g); st = {n: rg.column(i).statistics for n, i in ix.items()}
        if any(s is None or not s.has_min_max for s in st.values()): groups.append(g); continue
        if st['bbox.xmin'].min <= E and st['bbox.xmax'].max >= W and st['bbox.ymin'].min <= N and st['bbox.ymax'].max >= S: groups.append(g)
    rows = []
    if groups:
        t = f.read_row_groups(groups)
        bb = t.column('bbox').combine_chunks()
        import pyarrow.compute as pc
        m = pc.and_(pc.and_(pc.less_equal(pc.struct_field(bb, 'xmin'), E), pc.greater_equal(pc.struct_field(bb, 'xmax'), W)),
                    pc.and_(pc.less_equal(pc.struct_field(bb, 'ymin'), N), pc.greater_equal(pc.struct_field(bb, 'ymax'), S)))
        rows = t.filter(m).to_pylist()
    return rows

def clean(v):
    if isinstance(v, (bytes, bytearray)): return None
    if isinstance(v, dict): return {k: clean(x) for k, x in v.items() if x is not None}
    if isinstance(v, list): return [clean(x) for x in v]
    if hasattr(v, 'isoformat'): return v.isoformat()
    return v

os.makedirs(OUT, exist_ok=True); area = box(W, S, E, N)
for theme, typ in TYPES:
    out = f'{OUT}/{typ}.json'
    if os.path.exists(out): print('cached', out); continue
    keys = list_keys(theme, typ); rows = []
    with cf.ThreadPoolExecutor(12) as ex:
        for i, r in enumerate(ex.map(lambda ks: scan(*ks), keys)): rows += r
    feats = []
    for r in rows:
        g = wkb.loads(r.pop('geometry'))
        if not g.intersects(area): continue
        r.pop('bbox', None); feats.append({'geom': mapping(g), **{k: clean(v) for k, v in r.items() if v is not None}})
    json.dump({'release': RELEASE, 'bbox': [W, S, E, N], 'features': feats}, open(out, 'w'))
    print(f'{typ}: {len(keys)} files scanned, {len(feats)} features', flush=True)

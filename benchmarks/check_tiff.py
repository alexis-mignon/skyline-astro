"""Contrôle du GeoTIFF de référence sans dépendance (une bande non comprimée)."""
from pathlib import Path
from struct import unpack_from
import sys

tif, bil = [Path(p).read_bytes() for p in sys.argv[1:]]
assert tif[:4] == b'II*\0'
offset, = unpack_from('<I', tif, 4)
count, = unpack_from('<H', tif, offset)
tags = dict()
for i in range(count):
    tag, kind, n, value = unpack_from('<HHII', tif, offset + 2 + i*12)
    tags[tag] = value
assert tags[256] == tags[257] == 1000
assert tags[258] == 32 and tags[339] == 3 and tags[259] == 1
assert unpack_from('<3d', tif, tags[33550])[:2] == (.5, .5)
assert unpack_from('<6d', tif, tags[33922])[3:5] == (842145, 6519479)
assert b'EPSG:2154' in tif[:tags[273]]
assert tif[tags[42113]:].split(b'\0',1)[0].strip() == b'-9999'
assert len(bil) == 4000000 and tif[tags[273]:tags[273]+len(bil)] == bil
print("GeoTIFF et BIL32 identiques, EPSG:2154, NoData -9999")

"""Bake lining weights in the model's rest frame. Each voxel is a pair of bytes."""
import gzip
from pathlib import Path
import sys
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter

sys.path.insert(0,str(Path(__file__).parent))
from field import points

root = Path(__file__).resolve().parents[3]
d = np.load(root/'assets-source/work/living.npz')
def samples(n):
    return points(d[n+'|v'],d[n+'|f'],.65)

pools = cKDTree(np.vstack([samples('cavity-'+k)[0] for k in ['lv','rv','ra','la']]))
# Voxel centres at -63.5 .. 63.5 mm. Use face direction to discriminate the
# two sides even on a thin wall. The septum has lining on both sides.
fields = np.zeros((128,128,128,2),dtype='f')
for n in ['left-atrium','right-atrium','left-ventricle','right-ventricle','interventricular-septum','interatrial-septum']:
    p,normal = samples(n)
    dist,j = pools.query(p,workers=-1)
    inside = ((pools.data[j]-p)*normal).sum(1)>-.4
    if 'septum' in n:
        inside[:] = True
    for channel in [0,1]:
        x = p[inside==channel]+63.5
        for idx in np.ndindex((2,2,2)):
            i = np.floor(x).astype(int)+idx
            alpha = np.prod(1-np.abs(i-x),axis=1)
            np.maximum.at(fields[...,channel],tuple(i.clip(0,127).T),alpha)
# Wide enough to even out the scattered samples, so the bands have smooth edges.
fields = np.clip(gaussian_filter(fields,(1.05,1.05,1.05,0))*3.1,0,1)
raw = (fields.transpose(2,1,0,3)*255).round().astype('B').tobytes()
target = root/'public/models/explorer/heart-layers-v2.bin'
target.write_bytes(gzip.compress(raw,compresslevel=6,mtime=0))
print(target.stat().st_size,'bytes')

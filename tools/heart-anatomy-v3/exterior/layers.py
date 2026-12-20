"""Bake how far each point of the heart wall lies from its outer and its inner surface, in the model's rest frame.
Each voxel is a pair of bytes: epicardial and endocardial distance, 255 = 4 mm or more."""
import gzip
from pathlib import Path
import sys
import numpy as np
import trimesh as tm
from scipy.ndimage import binary_dilation
from scipy.spatial import cKDTree

sys.path.insert(0,str(Path(__file__).parent))
from field import Grid,points,raster

root = Path(__file__).resolve().parents[3]
d = np.load(root/'assets-source/work/living.npz')
def samples(n):
    return points(d[n+'|v'],d[n+'|f'],.45)

WALLS = ['left-atrium','right-atrium','left-ventricle','right-ventricle','interventricular-septum','interatrial-septum']
solid = lambda names: raster(grid5,tm.util.concatenate([tm.Trimesh(d[n+'|v'],d[n+'|f'],process=False) for n in names]))
grid5 = Grid([-64.017]*3,[64]*3,.5)
wall = np.zeros(grid5.n,bool)
for n in ['left-atrium','right-atrium']:
    wall |= solid([n])
wall |= solid(['left-ventricle','right-ventricle','interventricular-septum'])
# The blood casts are coarser than the walls. Let each spread up to 8 mm through whatever is not wall: what that
# reaches is the inside, and a surface facing it is lining.
blood = np.zeros(grid5.n,bool)
for k in ['lv','rv','ra','la']:
    blood |= solid(['cavity-'+k])
blood = binary_dilation(blood,mask=~wall,iterations=16)|blood

side = [([],[]),([],[])]
for n in WALLS:
    p,normal = samples(n)
    at = np.rint((p+.9*normal-grid5.lo)/grid5.h).astype(int).clip(0,np.array(grid5.n)-1)
    inside = blood[tuple(at.T)]
    if 'septum' in n:
        inside[:] = True
    for channel in [0,1]:
        side[channel][0].append(p[inside==channel])
        side[channel][1].append(normal[inside==channel])
axis = np.arange(128)-63.5
grid = np.stack(np.meshgrid(axis,axis,axis,indexing='ij'),-1).reshape(-1,3)
fields = np.zeros((len(grid),2),dtype='f')
for channel,(p,normal) in enumerate(side):
    p,normal = np.vstack(p),np.vstack(normal)
    dist,j = cKDTree(p).query(grid,k=4,distance_upper_bound=5,workers=-1)
    near = np.isfinite(dist[:,0])
    j = np.where(np.isfinite(dist),j,j[:,:1]).clip(0,len(p)-1)
    # Distance to the tangent planes of the closest samples: smooth between them. Far from any plane, the plain distance.
    plane = np.abs(((p[j]-grid[:,None])*normal[j]).sum(-1)).mean(1)
    lateral = dist[:,0]-plane
    value = np.where(near,np.where(lateral<.6,plane,np.where(near,dist[:,0],4)),4)
    fields[:,channel] = np.clip(value/4,0,1)
fields = fields.reshape(128,128,128,2)
raw = (fields.transpose(2,1,0,3)*255).round().astype('B').tobytes()
target = root/'public/models/explorer/heart-layers-v3.bin'
target.write_bytes(gzip.compress(raw,compresslevel=6,mtime=0))
print(target.stat().st_size,'bytes')

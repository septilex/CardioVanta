"""Route through the living heart's cavity casts in Blender mm, then export in Three.js metres."""
from pathlib import Path
import json
import numpy as np
from scipy import ndimage as ndi
from skimage.graph import route_through_array
from field import Grid

root = Path(__file__).resolve().parents[3]
d = np.load(root/'assets-source/work/living.npz')
g = Grid([-65,-60,-65],[62,65,72],1.)
def v(n):
    return d[n+'|v']


def mask(name):
    # Signed intersections along the third axis, including overlapping muscle bundles.
    out = np.zeros(g.n,np.int16)
    for f in np.array_split(d[name+'|f'],1+len(d[name+'|f'])//3000):
        a,b,c = np.moveaxis(v(name)[f]-g.lo,1,0)
        lo = np.maximum(np.ceil(np.minimum(np.minimum(a,b),c)[:,:2]).astype(int),0)
        hi = np.minimum(np.floor(np.maximum(np.maximum(a,b),c)[:,:2]).astype(int)+1,g.n[:2])
        size = np.maximum(0,hi-lo)
        count = size.prod(1)
        k = np.repeat(np.arange(len(a)),count)
        off = np.arange(len(k))-(count.cumsum()-count)[k]
        x,y = lo[k,0]+off//size[k,1],lo[k,1]+off%size[k,1]
        u,w = b-a,c-a
        dx,dy = x-a[k,0],y-a[k,1]
        det = np.cross(u,w)[k,2]
        with np.errstate(divide='ignore',invalid='ignore'):
            r = (dx*w[k,1]-dy*w[k,0])/det
            s = (dy*u[k,0]-dx*u[k,1])/det
        ok = (r>=0)&(s>=0)&(r+s<=1)
        j = k[ok]
        z = np.ceil(a[j,2]+r[ok]*u[j,2]+s[ok]*w[j,2]).astype(int)
        np.add.at(out,(x[ok],y[ok],z.clip(0,g.n[2]-1)),-np.sign(det[ok]).astype(np.int16))
    return out.cumsum(2,dtype=np.int16)!=0


def cavity(n,exclude):
    a = mask('cavity-'+n)
    for part in exclude:
        a &= ~mask(part)
    field = ndi.distance_transform_edt(a)
    return field, np.argwhere(field>=3)+g.lo


def route(domain,anchors):
    field,inside = domain
    cost = 1+19/(field+.6)**2
    points = []
    for a in anchors:
        k = np.argmin(np.sum((inside-a)**2,axis=1))
        points.append((inside[k]-g.lo).astype(int))
    path = [anchors[0]]
    for a,b in zip(points,points[1:]):
        part,_ = route_through_array(cost,a,b)
        path.extend(np.array(part)+g.lo)
    return np.vstack([*path,anchors[-1]])


def steps(points):
    return np.r_[0,np.cumsum(np.linalg.norm(np.diff(points,axis=0),axis=1))]


def build(right):
    side = 'r' if right else 'l'
    name = 'tricuspid' if right else 'mitral'
    exit_name = 'pulmonary' if right else 'aortic'
    aa = cavity(side+'a',[side+'a-pectinate-muscles'])
    vv = cavity(side+'v',[k[:-2] for k in d if k.endswith('|v') and k.startswith(side+'v-')] +
                (['moderator-band','septal-band','supraventricular-crest'] if right else []))
    av = v(name+'-annulus').mean(0)
    tips = np.vstack([v(k[:-2]).reshape(2,24,81,3)[:,-1].reshape(-1,3)
                      for k in d if k.startswith(name+'-') and k.endswith('leaflet|v')]).mean(0)
    sl = v(exit_name+'-nodules').mean(0)
    # Vessel guides follow the caval mouths, pulmonary ostia and outflow bends.
    if right:
        inlets = {'svc':[[-40,3,66],[-39,-1,47],[-38,-3,30]],
                  'ivc':[[-33,11,-61],[-33,8,-46],[-31,6,-35]]}
        chamber = [-36,-4,1]
        turn = [[-10,-20,-20],[7,-28,-30],[4,-29,-10]]
        outlet = [[5,-23,31],[5,-17,40],[4,-10,46]]
    else:
        inlets = {'rspv':[[-49,21,7],[-39,21,7],[-30,23,7]],
                  'ripv':[[-38,31,-9],[-30,32,-10],[-22,33,-13]],
                  'lspv':[[32,28,21],[19,29,22],[11,35,26]],
                  'lipv':[[33,42,1],[19,40,1],[11,42,1]]}
        chamber = [0,26,10]
        turn = [[20,7,-18],[33,-11,-23],[19,-5,-8]]
        outlet = [[-10,-3,23],[-15,-6,38],[-14,-5,52]]
    pump = route(vv,[tips,*turn,sl])
    for n,inlet in inlets.items():
        feed = route(aa,[inlet[-1],chamber,av])
        p = np.vstack([inlet[:-1],feed,pump,outlet])
        arc = steps(p)
        a = arc[len(inlet)-2+len(feed)]
        b = arc[-len(outlet)-1]
        s = np.arange(0,arc[-1],.9)
        line = np.stack([np.interp(s,arc,col) for col in p.T],1)
        line = ndi.gaussian_filter1d(line,2.25,axis=0,mode='nearest')
        clearance = np.where(s<a,ndi.map_coordinates(aa[0],(line-g.lo).T,order=1),
                              ndi.map_coordinates(vv[0],(line-g.lo).T,order=1))
        radius = np.clip(clearance*.91,1.95,10)
        radius[s<steps(inlet)[-1]] = 5.8 if right else 3.4
        radius[s>b] = 7
        radius = np.minimum(radius,2.8+.23*np.abs(s-a-3))
        radius = np.minimum(radius,4.6+.29*np.abs(s-b))
        xyz = line[:,[0,2,1]]*[1,1,-1]/1000
        yield dict(id=n, group='chambers',colour='blue' if right else 'red',
                   weight=2 if right else 1,points=xyz.round(6).ravel().tolist(),
                   radii=(ndi.gaussian_filter1d(radius,2)/1000).round(6).tolist(),
                   kinds=np.where(s<a,0,np.where(s<b,1,2)).tolist())


data = dict(schemaVersion=3,routes=[*build(True),*build(False)])
(root/'public/models/explorer/heart-flow-v3.json').write_text(json.dumps(data,separators=(',',':'))+'\n')

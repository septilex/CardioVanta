"""Stage 7. Refine the D2 meshes in Blender millimetres. See docs/living-heart/STAGE-1.md."""
from pathlib import Path
import sys

import numpy as np
import trimesh as tm
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent))
import field as F

WORK = Path(__file__).resolve().parents[3] / "assets-source/work"
d = dict(np.load(WORK / 'living-source.npz'))
pi = np.pi


def V(n):
    return d[n+'|v']


def mesh(n):
    return tm.Trimesh(V(n), d[n+'|f'], process=False)


def unit(p):
    return p / np.maximum(np.linalg.norm(p, axis=-1, keepdims=True), 1e-10)


def replace(n, m):
    m.remove_unreferenced_vertices()
    if m.volume < 0:
        m.invert()
    assert m.is_volume, n
    d[n+'|v'], d[n+'|f'], d[n+'|rebuild'] = m.vertices.copy(), m.faces.copy(), True


def quads(a, b, c, e):
    return np.vstack([np.stack(t, -1).reshape(-1, 3) for t in [(a,b,c), (a,c,e)]])


def tube(p, r, sides=12, closed=False):
    p = np.array(p)
    t = unit(np.roll(p,-1,0)-np.roll(p,1,0) if closed else np.gradient(p,axis=0))
    # Parallel transport around each chord, constant binormal guide for annuli.
    guide = np.linalg.svd(p-p.mean(0), full_matrices=False)[2][-1] if closed else np.eye(3)[np.abs(t[0]).argmin()]
    x = unit(np.cross(t,guide))
    y = np.cross(t,x)
    a = np.arange(sides)*2*pi/sides
    ring = x[:,None]*np.cos(a)[:,None]+y[:,None]*np.sin(a)[:,None]
    v = p[:,None]+ring*np.broadcast_to(r,len(p))[:,None,None]
    i = np.arange(len(p)*sides).reshape(-1,sides)
    j = np.roll(i,-1,axis=1)
    g = quads(i, j, np.roll(j,-1,0), np.roll(i,-1,0))
    if not closed:
        g = quads(i[:-1],j[:-1],j[1:],i[1:])
        for end in (i[0,::-1],i[-1]):
            g = np.vstack([g,np.stack([np.repeat(end[0],sides-2),end[1:-1],end[2:]],1)])
    return tm.Trimesh(v.reshape(-1,3),g,process=False)


def membrane(grid,half):
    # Two continuous faces, with a thin return along the whole perimeter.
    normal = unit(np.cross(*np.gradient(grid,axis=(0,1))))
    sides = normal * half[...,None]
    v = np.vstack([(grid+sides).reshape(-1,3),(grid-sides).reshape(-1,3)])
    i = np.arange(len(v)//2).reshape(grid.shape[:2])
    f = quads(i[:-1,:-1], i[1:,:-1], i[1:,1:], i[:-1,1:])
    edge = np.r_[i[:-1,0],i[-1,:-1],i[:0:-1,-1],i[0,:0:-1]]
    j = np.roll(edge,-1)
    return tm.Trimesh(v,np.vstack([f,f[:,::-1]+i.size,quads(j,edge,edge+i.size,j+i.size)]),process=False)


def local(name):
    a = V(name+'-annulus')
    axes = np.linalg.svd(a-a.mean(0),full_matrices=False)[2]
    # Fix SVD sign ambiguity against D2 anatomical landmarks.
    signs = {'mitral':(2,1,0),'tricuspid':(2,1,0),'pulmonary':(0,1,2),'aortic':(0,1,2)}
    aim = [1,1,1] if name in ('mitral','tricuspid') else [1,-1,1]
    axes *= (np.sign(axes[np.arange(3), signs[name]])*aim)[:,None]
    return a.mean(0), axes


def av(name, muscles):
    mitral = name=='mitral'
    centre, axes = local(name)
    names = ['anterior','posterior'] if mitral else ['anterior','septal','posterior']
    keys = [name+'-'+s+'-leaflet' for s in names]
    # Use all leaflet bases, including the posterior arc omitted by the old tricuspid spline.
    cloud = (np.vstack([V(k) for k in keys])-centre)@axes.T
    shift = (cloud.max(0)+cloud.min(0))*.5
    shift[2]=0
    centre += shift@axes
    cloud -= shift
    angle = np.arctan2(cloud[:,1],cloud[:,0])
    theta = np.linspace(-pi,pi,240,endpoint=False)
    foot = []
    for t in theta:
        pts = cloud[np.cos(angle-t)>np.cos(.146)]
        r = np.linalg.norm(pts[:,:2],axis=1)
        foot.append([np.percentile(r,96)-.23,np.median(pts[r>=np.percentile(r,72),2])])
    radius,h = ndi.gaussian_filter1d(foot,6,axis=0,mode='wrap').T

    def hinge(t):
        r,z = [np.interp(t,theta,a,period=2*pi) for a in (radius,h)]
        return centre+np.stack([r*np.cos(t),r*np.sin(t),z],-1)@axes

    replace(name+'-annulus', tube(hinge(theta),.63,closed=True))
    chord = name+'-chordae-tendineae'
    old = cKDTree(V(chord))
    tips = []
    for n in muscles:
        p = V(n)
        # Retain individual points of insertion on the source papillary heads.
        q = p[old.query(p)[0]<.85]
        tips.append(q)
    arcs = [-pi,0,pi] if mitral else np.deg2rad([-211,-36,69,149])
    fans = []
    for idx,k in enumerate(keys):
        t = np.linspace(arcs[idx],arcs[idx+1],81)
        u = np.linspace(0,1,81)
        s = np.linspace(0,1,24)[:,None]
        base = hinge(t)
        bell = np.sin(pi*u)**.7
        rim = (base-centre)@axes.T
        if mitral:
            rim[:,0] *= .84
            rim[:,1] = (-1 if idx==0 else 1)*bell*(4.5+.55*np.cos(6*pi*u+idx))
        else:
            rim[:,:2] *= (.39+.20*(1-bell))[:,None]
        rim[:,2] = 3.1 + bell*(6.2 if idx==0 else 4.9) + .42*np.sin(6*pi*u)
        edge = centre+rim@axes
        grid = base+(edge-base)*s[...,None]+np.sin(pi*s)[...,None]*(1.35*bell[:,None])*unit(base-centre)
        replace(k,membrane(grid,.43-.25*s+.035*np.sin(4*pi*u)))
        # Each mitral head supplies both leaflets. The tricuspid heads straddle commissures.
        support = [(0,1),(1,0)] if mitral else [(1,0),(0,2),(2,1)]
        for j in range(8):
            q = tips[support[idx][j//4]]
            mid = edge[5+j*10]
            p = q[np.argmin(np.linalg.norm(q-mid,axis=1))]
            fork = p+(mid-p)*(.48+.07*np.sin(j*4+idx))
            def strand(a,b,r1,r2):
                f = np.linspace(0,1,13)
                path = a+(b-a)*f[:,None]+.38*np.sin(pi*f[:,None])*axes[1]
                fans.append(tube(path,r1+(r2-r1)*f,10))
            strand(p-.18*unit(fork-p),fork+.09*unit(fork-p),.47,.29)
            for offset in (-3,0,3):
                end = grid[-1,5+j*10+offset]
                strand(fork,end,.225,.13)
    replace(chord,tm.util.concatenate(fans))


def arterial(name):
    centre,axes = local(name)
    keys = [name+'-cusp-'+s for s in 'abc']
    # Fit the three commissures to the root's original cusp sectors.
    dirs = (np.array([V(k).mean(0) for k in keys])-centre)@axes.T
    a = np.arctan2(dirs[:,1],dirs[:,0])
    order = np.argsort(a)
    a = a[order]
    cuts = (a+np.r_[a[-1]-2*pi,a[:-1]])*.5
    cuts = np.r_[cuts,cuts[0]+2*pi]
    source = (V(name+'-annulus')-centre)@axes.T
    angles = np.arctan2(source[:,1],source[:,0])
    theta = np.linspace(-pi,pi,240,endpoint=False)
    radial = ndi.gaussian_filter1d([np.median(np.linalg.norm(source[np.cos(angles-t)>.98,:2],axis=1)) for t in theta],8,mode='wrap')
    def boundary(t):
        r = np.interp(t,theta,radial,period=2*pi)
        return np.stack([r*np.cos(t),r*np.sin(t),np.zeros_like(r)],-1)
    crowns,nodes = [],[]
    for i,index in enumerate(order):
        t = np.linspace(cuts[i],cuts[i+1],81)
        u = np.linspace(0,1,81)
        s = np.linspace(0,1,28)[:,None]
        base = boundary(t)
        base[:,2] = 6.4-11.2*np.sin(pi*u)**.82
        crowns.extend(base[:-1])
        # Each pair shares the same contact line from the central nodule to its commissure.
        line = np.where((u<.5)[:,None], base[0],base[-1])*np.abs(2*u-1)[:,None]
        line[:,2] = 5.35+1.05*np.abs(2*u-1)**2
        belly = np.sin(pi*u)**.8
        patch = base+(line-base)*s[...,None]
        patch[:,:,:2] += np.sin(pi*s)[...,None]*belly[:,None]*unit(base[:,:2])*2.95
        patch[:,:,2] -= 1.6*np.sin(pi*s)*belly
        for j,h in [(0,1),(-1,-2)]:
            patch[:,j]=.96*patch[:,j]+.04*patch[:,h]
        replace(keys[index],membrane(centre+patch@axes,.36-.20*s+.04*belly))
        node = tm.creation.icosphere(subdivisions=2)
        orient = unit(boundary(np.array([t[40]]))[0])
        node.vertices = centre + (node.vertices*[.69,.69,.87]+.47*orient+[0,0,5.08])@axes
        nodes.append(node)
    replace(name+'-annulus',tube(centre+np.array(crowns)@axes,.48,closed=True))
    replace(name+'-nodules',tm.util.concatenate(nodes))


av('mitral',['lv-papillary-muscle-a','lv-papillary-muscle-b'])
av('tricuspid',['rv-'+s+'-papillary-muscle' for s in ['anterior','posterior','septal']])
for valve in ('aortic','pulmonary'):
    arterial(valve)
np.savez(WORK/'living.npz',**d)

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

    replace(name+'-annulus', tube(hinge(theta),.42,closed=True))
    chord = name+'-chordae-tendineae'
    old = cKDTree(V(chord))
    tips = []
    for n in muscles:
        p = V(n)
        # Retain individual points of insertion on the source papillary heads.
        q = p[old.query(p)[0]<.85]
        tips.append(q)
    arcs = [-pi,0,pi] if mitral else np.deg2rad([-211,-36,69,149])
    # No two chords alike: spacing, forking, thickness and curve all vary (fixed seed, so the build repeats).
    rng = np.random.default_rng(11 if mitral else 23)
    fans,rows = [],[]
    f = np.linspace(0,1,13)

    def strand(a,b,r1,r2,bow,*row):
        length = np.linalg.norm(b-a)
        along = (b-a)/length
        side = unit(np.cross(along,rng.normal(size=3)))
        other = np.cross(along,side)
        path = a+(b-a)*f[:,None]+length*(bow*np.sin(pi*f)[:,None]*side+.45*bow*rng.uniform(-1,1)*np.sin(2*pi*f)[:,None]*other)
        radius = (r1+(r2-r1)*f)*(1+.14*np.sin(f*rng.uniform(5,11)+rng.uniform(0,6)))
        if row[1]<0:
            # A trunk rises from the muscle on a broader foot.
            radius = radius*(1+.7*np.exp(-f/.07))
        if row[-1]:
            # It widens a little where it divides.
            radius = radius*(1+.4*np.exp(-(1-f)/.07))
        fans.append(tube(path,radius,10))
        rows.append(row)
        return len(fans)-1,path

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
        # The free edge hangs into the ventricle, deepest at the middle, and is scalloped: the posterior mitral leaflet
        # into its three scallops, the others more gently.
        notches = [.335,.665] if mitral and idx else [.27,.58,.8] if not mitral else [.22,.8]
        notch = sum(np.exp(-((u-c)/.035)**2) for c in notches)*(.3 if mitral and idx else .13)
        rim[:,2] = 2.6 + bell*([11.2,7.6] if mitral else [10.8,7.4,8.2])[idx]*(1-notch) + .3*np.sin(6*pi*u)
        edge = centre+rim@axes
        # Seen from the side it leaves the annulus inward and turns down toward the apex. Soft pleats gather toward the edge.
        across,down = np.sin(pi*s/2)**1.15,s**1.4
        hang = (edge-base)@axes.T
        grid = base+(hang*np.stack([across,across,down],-1))@axes
        wave = rng.uniform(0,2*pi,3)
        pleat = .55*np.sin(2*pi*3.2*u+wave[0])+.42*np.sin(2*pi*5.3*u+wave[1])+.2*np.sin(2*pi*9.1*u+wave[2])
        flare = .9*np.clip((s-.72)/.28,0,1)**2
        grid = grid+((.85*s**1.6*pleat+flare)*bell)[...,None]*unit(base-centre)
        edge = grid[-1]
        # Thin: about 0.4 mm at the hinge, half that in the clear zone and a little more where the chords insert.
        replace(k,membrane(grid,.2-.1*np.sin(pi*s*.62)+.025*s*np.sin(14*pi*u)))
        # Each mitral head supplies both leaflets. The tricuspid heads straddle commissures.
        support = [(0,1),(1,0)] if mitral else [(1,0),(0,2),(2,1)]
        count = ([6,6] if mitral else [6,4,5])[idx]
        for u0 in (np.arange(count)+.5+rng.uniform(-.3,.3,count))/count:
            slot = int(round(5+70*u0))
            q = tips[support[idx][int(slot>=40)]]
            near = np.argsort(np.linalg.norm(q-edge[slot],axis=1))
            p = q[near[rng.integers(min(len(near),14))]]
            size = rng.uniform(.65,1.4)
            if rng.random()<.16:
                # A lone fine chord to the free edge.
                end = grid[-1,slot]
                strand(p-.24*unit(end-p),end,.24*size,.1,rng.uniform(.05,.09),idx,-1,0,23,slot,0)
                continue
            # One trunk, dividing close to the leaflet: some first into two limbs, each limb then into a fan of fine ends.
            k = rng.uniform(.5,.62) if rng.random()<.45 else rng.uniform(.66,.82)
            fork = p+(edge[slot]-p)*k
            trunk,path = strand(p-.24*unit(fork-p),fork,.44*size,.27*size,rng.uniform(.05,.1),idx,-1,0,23,slot,k)
            limbs = [(trunk,path,slot,9)]
            if k<.64:
                limbs = []
                for side in (-1,1):
                    col = int(np.clip(slot+side*rng.integers(4,8),2,78))
                    part = rng.uniform(.42,.62)
                    n,limb = strand(path[-1],path[-1]+(edge[col]-path[-1])*part,.25*size,.17*size,rng.uniform(.04,.09),idx,trunk,12,23,col,part)
                    limbs.append((n,limb,col,5))
            for parent,limb,at,reach in limbs:
                ends = np.sort(rng.choice(np.arange(-reach,reach+1),rng.integers(3,6) if reach>5 else rng.integers(2,5),replace=False))
                for offset in ends:
                    col = int(np.clip(at+offset,1,79))
                    n,twig = strand(limb[-1],grid[-1,col],rng.uniform(.13,.21)*size,rng.uniform(.07,.11),rng.uniform(.05,.12),idx,parent,12,23,col,0)
                    if rng.random()<.35:
                        # Splits once more just before the edge.
                        ring = rng.integers(5,9)
                        col = int(np.clip(col+rng.choice([-2,2]),1,79))
                        strand(twig[ring],grid[-1,col],.11*size,.07,.07,idx,n,ring,23,col,0)
            if rng.random()<.35:
                # A thicker strut chord to the underside of the leaflet, behind its edge.
                ring,row = rng.integers(6,10),rng.integers(15,20)
                strand(path[ring],grid[row,slot],.26*size,.15,.07,idx,trunk,ring,row,slot,0)
    # Leaflet, parent strand and ring, leaflet row and column, fork fraction (0: ends on the leaflet). For valve_poses.py.
    d[chord+'|strands'] = np.array(rows,float)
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
        # It bows sideways and sags toward the middle, the same way for both neighbours.
        out = np.abs(2*u-1)[:,None]
        ends = np.where((u<.5)[:,None], base[0],base[-1])
        aside = unit(np.cross([0,0,1],ends))
        line = ends*out+aside*1.1*np.sin(pi*out)
        line[:,2] = 4.5+1.9*out[:,0]**1.7
        belly = np.sin(pi*u)**.8
        patch = base+(line-base)*s[...,None]
        patch[:,:,:2] += np.sin(pi*s)[...,None]*belly[:,None]*unit(base[:,:2])*2.5
        patch[:,:,2] -= 3.*np.sin(pi*s)**.9*belly
        for j,h in [(0,1),(-1,-2)]:
            patch[:,j]=.96*patch[:,j]+.04*patch[:,h]
        thickness = .82 if name=='pulmonary' else 1.
        replace(keys[index],membrane(centre+patch@axes,thickness*(.27-.14*s+.03*belly)))
        node = tm.creation.icosphere(subdivisions=2)
        orient = unit(boundary(np.array([t[40]]))[0])
        node.vertices = centre + (node.vertices*[.69,.69,.87]*.8+.4*orient+[0,0,4.3])@axes
        nodes.append(node)
    replace(name+'-annulus',tube(centre+np.array(crowns)@axes,.36,closed=True))
    replace(name+'-nodules',tm.util.concatenate(nodes))


av('mitral',['lv-papillary-muscle-a','lv-papillary-muscle-b'])
av('tricuspid',['rv-'+s+'-papillary-muscle' for s in ['anterior','posterior','septal']])
for valve in ('aortic','pulmonary'):
    arterial(valve)


raster = F.raster


def contour(g,field,budget,largest=True):
    from skimage.measure import marching_cubes
    v,f,_,_ = marching_cubes(field.astype('f'),.5,allow_degenerate=False)
    m = tm.Trimesh(g.lo+v*g.h,f,process=False)
    if largest:
        m = max(m.split(only_watertight=False),key=lambda x:len(x.faces))
    if len(m.faces)>budget:
        original = m
        m = original.simplify_quadric_decimation(face_count=budget)
        if not m.is_watertight or not m.is_winding_consistent:
            import manifold3d as mf
            solid = mf.Manifold(mf.Mesh(np.array(original.vertices,dtype='f'),np.array(original.faces,dtype='uint32')))
            assert solid.status()==mf.Error.NoError
            lo,hi = 0.,1.
            for _ in range(9):
                tol = (lo+hi)/2
                reduced = solid.simplify(tol)
                if reduced.num_tri()>budget:
                    lo = tol
                else:
                    hi = tol
            out = solid.simplify(hi).to_mesh()
            m = tm.Trimesh(out.vert_properties[:,:3],out.tri_verts,process=False)
    if m.volume<0:
        m.invert()
    return m


def blur(field,sigma):
    return ndi.gaussian_filter(field.astype('f'),sigma)


def papillary():
    # D2 widened the foot against both sides of the septum. Limit its extent
    # by the LV cast plus an overlap into the LV wall. Keep the chord insertions.
    a,b = ['lv-papillary-muscle-'+s for s in 'ab']
    g = F.Grid([5.017,-51.019,-51.033],[65,24,1],.38)
    lv = raster(g,mesh('cavity-lv'))
    muscle = raster(g,mesh(a))
    limit = ndi.binary_dilation(lv,iterations=5)
    rv = ndi.binary_dilation(raster(g,mesh('cavity-rv')),iterations=4)
    keep = (muscle & limit & ~rv)
    # Blend the lower lateral attachment toward the free wall.
    def root(n,field,reach):
        x,y,z = np.ogrid[tuple(slice(i) for i in g.n)]
        envelope = ndi.maximum_filter1d(field,size=reach,axis=0,origin=(reach-1)//2)
        wide = envelope & limit & ~rv & (y*g.h+g.lo[1] < (6 if n==b else -18))
        muscle = np.maximum(blur(field,1),blur(wide,2.6))
        smoothed = contour(g,muscle,7000)
        replace(n,smoothed)
    root(a,keep,19)
    root(b,raster(g,mesh(b)),33)


def reshape():
    # Compress around the RA centre along the same LV long axis as ct/range.py.
    # Use the same map on every ID, including the caval mouths, sinus and branches.
    mv = V('mitral-annulus').mean(0)
    wall = np.vstack([V('left-ventricle'),V('interventricular-septum')])
    u = unit(wall[np.linalg.norm(wall-mv,axis=1).argmax()]-mv)
    for k,p in d.items():
        if not k.endswith('|v'):
            continue
        x,y,z = p.T.copy()
        pole = p@u+14
        weight = F.step(-x,4,27)*F.step(55-np.abs(z),0,21)
        p -= (.21*pole*weight)[:,None]*u
        p[:,2] -= .035*z*weight*F.step(-x,16,39)
        # Raise the front wall of the pouch and scallop only the mobile margin.
        a = F.step(x,-43,-28)*F.step(-x,4,12)*F.step(-y,15,34)*F.step(z,5,15)*F.step(43-z,0,9)
        mid = 25+.28*(x+28)
        lip = F.step(abs(z-mid),2,8)
        p[:,1] -= a*(2.9-1.35*lip+.48*np.cos(.87*x))
        p[:,2] += a*lip*np.sign(z-mid)*(1.35*np.sin(.88*x+.18*z)+.6)
        # Descend earlier under the arch, easing the ligament down with the branch.
        w = F.step(x,-6,12)*F.step(y,-5,29)*F.step(z,27,45)*F.step(69-z,0,11)
        p[:,1] -= w*F.step(y,15,46)*5.2
        p[:,2] -= w*4.3


def atrium(n,budget):
    # Reunite the hollow appendage and wall, suppressing isolated non-manifold
    # slivers at the venous entries. Majority vote avoids open-edge ray streaks.
    p = V(n)
    g = F.Grid(p.min(0)-2.137,p.max(0)+2.203,.36)
    a = mesh(n)
    occupied = sum(raster(g,a,i).astype('B') for i in range(3))>=2
    shell = contour(g,blur(occupied,1.18),budget)
    source = cKDTree(a.triangles_center).query(shell.triangles_center)[1]
    for flag in ('endocardial','septal'):
        d[n+'|'+flag] = d[n+'|'+flag][source]
    tm.smoothing.filter_taubin(shell,lamb=.5,nu=.49,iterations=8)
    replace(n,shell)


papillary()
reshape()
atrium('right-atrium',72000)
atrium('left-atrium',58000)


def close_seam():
    # One double-backed border around the chip removed at the outflow in D2.
    # Span the narrow strip with a minimum-cost polygon triangulation.
    names = ['left-ventricle','right-ventricle','interventricular-septum']
    wall = tm.util.concatenate([mesh(n) for n in names])
    wall.merge_vertices()
    border = wall.edges[tm.grouping.group_rows(wall.edges_sorted,require_count=1)]
    next_id = dict(border)
    ids = [border[0,0]]
    for _ in range(len(border)-1):
        ids.append(next_id[ids[-1]])
    assert len(set(ids))==len(border) and next_id[ids[-1]]==ids[0]
    p = wall.vertices[ids[::-1]]
    size = len(p)
    cost = np.zeros((size,size))
    split = {}
    existing = set(map(tuple,wall.edges_sorted))
    ring = ids[::-1]
    for length in range(2,size):
        for i in range(size-length):
            j = i+length
            k = np.arange(i+1,j)
            score = cost[i,k]+cost[k,j]+np.linalg.norm(p[k]-p[i],axis=1)+np.linalg.norm(p[k]-p[j],axis=1)
            split[i,j] = k[score.argmin()]
            diagonal = tuple(sorted((ring[i],ring[j])))
            cost[i,j] = score.min() + (1e6 if diagonal in existing else 0)
    faces = []
    def bridge(i,j):
        if j>i+1:
            k = split[i,j]
            faces.append([i,k,j])
            bridge(i,k)
            bridge(k,j)
    bridge(0,size-1)
    n = 'right-ventricle'
    d[n+'|f'] = np.vstack([d[n+'|f'],np.array(faces)+len(V(n))])
    d[n+'|v'] = np.vstack([V(n),p])
    d[n+'|rebuild'] = True
    for flag in ('endocardial','side'):
        d[n+'|'+flag] = np.r_[d[n+'|'+flag],np.zeros(len(faces),int)]
    wall = tm.util.concatenate([mesh(n) for n in names])
    wall.merge_vertices()
    print('Ventricular shell',wall.is_volume,wall.is_watertight,wall.is_winding_consistent)
    assert wall.is_volume


close_seam()
for name in ('ra','rv','la','lv'):
    pool = mesh('cavity-'+name)
    assert pool.is_volume and pool.euler_number==2
    print('Closed source blood cast',name,round(pool.volume/1000,1),'ml')


def coronaries():
    import vessel_paths as VP
    for specs in (VP.ARTERIES,VP.VEINS):
        names = sorted({s[1] for s in specs})
        tree = tm.util.concatenate([mesh(n) for n in names])
        tree.merge_vertices()
        p = tree.vertices.copy()
        # Each branch inherits the same displacement as its neighbour at a fork.
        norm = tree.vertex_normals.copy()
        smooth = tm.smoothing.laplacian_calculation(tree,equal_weight=True)
        centre = p.copy()
        for _ in range(30):
            centre = smooth @ centre
        x,y,z = p.T
        delta = p-centre
        amp = (.085*np.sin(.24*x+.14*y-.1*z)+.055*np.cos(.23*y+.21*z))
        p += amp[:,None]*delta
        if specs is VP.VEINS:
            bend = np.exp(-np.sum(((p-[-15,16,-26])/[9,11,9])**2,axis=1))
            # Extend the flare from the ostium into the bend and ease its outer shoulder.
            p += bend[:,None]*(.58*norm+[.45,.65,.9])
            s = p.copy()
            for _ in range(12):
                s = smooth@s
            p += (s-p)*bend[:,None]*.66
        nearest = cKDTree(tree.vertices)
        for n in names:
            d[n+'|v'] = p[nearest.query(V(n))[1]]
    # Local fat pads underneath the two entries and the crux. Preserve vein surfaces.
    n = 'epicardial-fat'
    g = F.Grid([-51.031,-63.019,-58.055],[58,52,43],.48)
    fat = raster(g,mesh(n))
    for a,b,r in [([-37,-34,-4],[-34,-36,-6],2.85),
                  ([-32,-35,4],[-29,-37,6],2.75),
                  ([-20,12,-26],[-11,23,-29],4.6)]:
        lo,hi = np.minimum(a,b)-r-1,np.maximum(a,b)+r+1
        box = tuple(slice(int((l-o)/g.h),int((h-o)/g.h)+1) for l,h,o in zip(lo,hi,g.lo))
        q = np.stack(np.meshgrid(*[x[s] for x,s in zip(g.axes,box)],indexing='ij'),-1)
        path = F.resample([a,b],.15)
        fat[box] |= cKDTree(path).query(q)[0]<r
    # Round the banks beneath crossings. Cap the lift so small vessels remain legible.
    tree = cKDTree(np.vstack([V(n) for n in ['great-cardiac-vein','circumflex-artery','coronary-sinus',
                                            'left-anterior-descending-artery','right-coronary-artery']]))
    field = blur(fat,1.13)
    # Smooth the filled banks into the old sheet before carving the lumens.
    field = np.maximum(field,blur(fat,2.6)*1.12)
    # Retain thin banks of the original sheet and keep the crossings exposed.
    field += .135
    # Keep the crux pad behind both atrial linings. Include a margin for the
    # difference between the coarser donor casts and the detailed walls.
    for side in ('ra','la'):
        pool = raster(g,mesh('cavity-'+side))
        field = np.minimum(field,1-blur(ndi.binary_dilation(pool,iterations=4),1.25))
    for specs in (VP.ARTERIES,VP.VEINS):
        tree_mesh = tm.util.concatenate([mesh(key) for key in sorted({s[1] for s in specs})])
        vessel = raster(g,tree_mesh)
        field -= .93*blur(vessel,.96)
    mask = (field>.16)&(field<.95)
    dist = tree.query(g.lo+np.argwhere(mask)*g.h)[0]
    field[mask] += .055*np.exp(-(dist/2.1)**2)
    out = contour(g,field,62000,False)
    pieces = [m for m in out.split(only_watertight=False) if abs(m.volume)>8]
    replace(n,tm.util.concatenate(pieces))


coronaries()


def great_tree(names):
    # Remove the overlapping sleeves and internal ledges. Cut the continuous surface
    # back into selectable patches with shared boundary coordinates and normals.
    old = [mesh(n) for n in names]
    union = tm.boolean.union(old,engine='manifold')
    sizes = [len(m.faces) for m in old]
    merged = max(union.split(only_watertight=False),key=lambda m:len(m.faces))
    assert merged.is_volume
    if len(merged.faces)>sum(sizes):
        merged = merged.simplify_quadric_decimation(face_count=sum(sizes))
    tm.smoothing.filter_taubin(merged,lamb=.47,nu=.49,iterations=8)
    assert merged.is_volume
    labels = np.repeat(np.arange(len(names)),sizes)
    near = cKDTree(np.vstack([m.triangles_center for m in old]))
    idx = near.query(merged.triangles_center)[1]
    owner = labels[idx]
    # Discard isolated triangles along a label boundary, never a piece of anatomy.
    for _ in range(5):
        a,b = merged.face_adjacency.T
        counts = np.zeros((len(owner),len(names)),int)
        np.add.at(counts,(a,owner[b]),1)
        np.add.at(counts,(b,owner[a]),1)
        owner = np.where(counts.max(1)>=2,counts.argmax(1),owner)
    # Reassign label islands to the contiguous adjacent sleeve before Blender's
    # loose-piece cleanup, which would otherwise remove triangles from the union.
    adj = merged.face_adjacency
    groups = tm.graph.connected_components(adj[owner[adj[:,0]]==owner[adj[:,1]]],nodes=np.arange(len(owner)))
    for region in groups:
        if len(region)<=100:
            owner[region] = -1
    while (owner<0).any():
        targets = adj[(owner[adj[:,0]]<0) != (owner[adj[:,1]]<0)]
        assert len(targets)
        a,b = targets.T
        keep = owner[a]<0
        owner[np.where(keep,a,b)] = owner[np.where(keep,b,a)]
    for i,n in enumerate(names):
        used,inv = np.unique(merged.faces[owner==i],return_inverse=True)
        d[n+'|v'] = merged.vertices[used]
        d[n+'|f'] = inv.reshape(-1,3)
        d[n+'|normal'] = merged.vertex_normals[used]
        d[n+'|rebuild'] = True


great_tree(['ascending-aorta','aortic-arch','descending-aorta','brachiocephalic-trunk',
            'left-common-carotid-artery','left-subclavian-artery'])
great_tree(['pulmonary-trunk','left-pulmonary-artery','right-pulmonary-artery'])


def conus():
    # The tendon ran straight from root to root and lay bare across the outflow cavity.
    # Carry it through the wall between the two, clear of both cavities.
    p = V('conus-tendon')
    axis = np.linalg.svd(p-p.mean(0),full_matrices=False)[2][0]
    t = (p-p.mean(0))@axis
    path = np.array([p[abs(t-s)<.6].mean(0) for s in np.linspace(t.min(),t.max(),25)])
    for _ in range(40):
        for pool in (mesh('cavity-rv'),mesh('cavity-lv')):
            near,_,face = tm.proximity.closest_point(pool,path)
            bare = tm.proximity.signed_distance(pool,path)>-2.2
            path[bare] = (near+pool.face_normals[face]*2.2)[bare]
        path = ndi.gaussian_filter1d(path,1.2,axis=0,mode='nearest')
    replace('conus-tendon',tube(path,.8))
    wall = tm.util.concatenate([mesh(n) for n in ['left-ventricle','right-ventricle','interventricular-septum']])
    wall.merge_vertices()
    assert wall.contains(V('conus-tendon')).all()


conus()
np.savez(WORK/'living.npz',**d)

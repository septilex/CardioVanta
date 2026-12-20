"""Build a relative pose for each Stage 1 leaflet, cusp, nodule and chord fan.
Run valve_order.mjs first. Attachment geometry follows living.py and
https://pmc.ncbi.nlm.nih.gov/articles/PMC7338271/
"""
from pathlib import Path
import json, gzip
import numpy as np
from scipy.spatial import cKDTree

root = Path(__file__).resolve().parents[3]
work = root / 'assets-source/work'
order = json.loads((work/'valve-order.json').read_text())
source = np.load(work/'living.npz')
motion = {}


def vertices(key):
    return source[key+'|v']


def leaves(key, rows):
    return vertices(key).reshape(2,rows,81,3).mean(0)


def close(name, parts):
    keys = [name+'-'+s+'-leaflet' for s in parts]
    grids = [leaves(k,24) for k in keys]
    bottom = np.array([g[-1] for g in grids])
    top = np.array([g[0] for g in grids])
    # Both sides follow one contact line. Three leaflets share a central Y.
    centre = top[:,:-1].mean((0,1))
    down = bottom.mean((0,1))-centre
    t = np.linspace(0,1,81)[:,None]
    if len(parts)==2:
        seam = (bottom[0]+bottom[1,::-1])*.5 - down*.69
        edges = [seam,seam[::-1]]
    else:
        edges = []
        for g in grids:
            corner = np.where(t < .5,g[-1,0],g[-1,-1])
            hub = centre + down*.28
            edges.append(hub + np.abs(2*t-1)*(corner-hub))
    # Preserve thickness across the paired membrane. The hinge row stays fixed.
    for i,key in enumerate(keys):
        s = np.linspace(0,1,24)[:,None,None]
        target = top[i] + s*(edges[i]-top[i]) - np.sin(s*np.pi)*down*.16*np.sin(t*np.pi)
        motion[key] = np.tile((target-grids[i]).reshape(-1,3),(2,1))

    chord = name+'-chordae-tendineae'
    fans = vertices(chord).reshape(len(parts),8,4,13,10,3)
    delta = np.zeros_like(fans)
    f = np.linspace(0,1,13)[:,None]
    for i,edge in enumerate(edges):
        for j in range(8):
            slot = 5+j*10+int(2*np.sin(j*1.75+i))
            lines = fans[i,j].mean(2)
            foot = lines[0,0]
            fork = foot + (.48+.07*np.sin(j*4+i))*(edge[slot]-foot)
            for k,end in enumerate([fork,*edge[[slot-3,slot,slot+3]]]):
                start = foot if k==0 else fork
                delta[i,j,k] = (start+f*(end-start)-lines[k])[:,None]
    motion[chord] = delta.reshape(-1,3)


def open_outflow(name):
    nodes = name+'-nodules'
    lobes = vertices(nodes).reshape(3,-1,3)
    tips = lobes.mean(1)
    for i,letter in enumerate('abc'):
        key = name+'-cusp-'+letter
        g = leaves(key,28)
        # Fan the free margin back toward its own sinus. Keep the commissures fixed.
        s = np.linspace(0,1,28)[:,None,None]
        t = np.sin(np.linspace(0,np.pi,81))[:,None]
        rim = g[0]
        # The root normal comes from the full crown, shared by all three cusps.
        crown = vertices(name+'-annulus')
        axis = np.linalg.svd(crown-crown.mean(0),full_matrices=False)[2][-1]
        radial = rim-tips.mean(0)
        radial -= (radial@axis)[:,None]*axis
        edge = tips.mean(0)+radial*(1-.19*t)
        edge += ((g[-1]-edge)@axis)[:,None]*axis
        goal = rim + (edge-rim)*s + .08*np.sin(s*np.pi)*t*radial
        shift = goal-g
        motion[key] = np.tile(shift.reshape(-1,3),(2,1))
        if nodes not in motion:
            motion[nodes] = np.zeros_like(lobes)
        sector = (rim[40]-tips.mean(0)) @ (tips-tips.mean(0)).T
        motion[nodes][np.argmax(sector)] = shift[-1,40]
    motion[nodes] = motion[nodes].reshape(-1,3)


close('mitral',['anterior','posterior'])
close('tricuspid',['anterior','septal','posterior'])
open_outflow('pulmonary')
open_outflow('aortic')
# Three.js axes. Each displacement unit is one micrometre.
header, arrays = {}, []
for key,points in order.items():
    idx = cKDTree(vertices(key)).query(points)[1]
    vec = motion[key][idx][:,[0,2,1]]*[1,1,-1]
    header[key] = len(idx)
    arrays.append(np.rint(vec*1000).astype('<i2').tobytes())
data = json.dumps(header).encode()+b'\n'+b''.join(arrays)
(root/'public/models/explorer/valve-motion-v3.bin').write_bytes(gzip.compress(data,mtime=0))

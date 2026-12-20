"""Run in Blender after build_exterior.py. First -- extract, then -- apply."""
import os
import sys
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from common import WORK, open_blend, save, args

open_blend('06_exterior.blend')
objects = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}
if args()[0] == 'extract':
    data = {}
    for n, o in objects.items():
        m = o.data
        m.calc_loop_triangles()
        v = np.array([list(o.matrix_world @ x.co) for x in m.vertices])
        data[n+'|v'] = v * 1000
        data[n+'|f'] = np.array([list(t.vertices) for t in m.loop_triangles])
        for flag in ('endocardial','side','septal'):
            if flag in m.attributes:
                a = m.attributes[flag].data
                data[n+'|'+flag] = np.array([a[t.polygon_index].value for t in m.loop_triangles])
    np.savez(os.path.join(WORK,'living-source.npz'), **data)
else:
    d = np.load(os.path.join(WORK,'living.npz'))
    assert {x[:-2] for x in d.files if x.endswith('|v')} == set(objects)
    for n, o in objects.items():
        v = d[n+'|v'] / 1000
        m = o.data
        if n+'|rebuild' in d:
            old = m
            m = bpy.data.meshes.new(n)
            m.from_pydata(v.tolist(), [], d[n+'|f'].tolist())
            for flag in ('endocardial','side','septal'):
                if n+'|'+flag in d:
                    m.attributes.new(flag, 'INT', 'FACE').data.foreach_set('value', d[n+'|'+flag].astype(np.int32))
            o.data = m
            bpy.data.meshes.remove(old)
            m.name = n
        else:
            m.vertices.foreach_set('co', v.astype(np.float32).ravel())
        o.matrix_world.identity()
        m.update()
        if n+'|normal' in d:
            m.normals_split_custom_set_from_vertices(d[n+'|normal'].tolist())
    save('07_living.blend')

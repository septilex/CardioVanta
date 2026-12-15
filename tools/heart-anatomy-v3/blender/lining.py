"""
Which wall faces line a chamber and which are epicardium (shared by the refinement stage).

The stage-1 endocardial flag misses lining that the BodyParts3D blood pools do not reach. A face also counts as lining if
its outward normal (or a ray tilted 35 degrees from it) crosses a gap to a wall face seen from its front and the middle
of that gap is enclosed by wall in all 14 directions. Same rule as stage 3 (build_constructed.py).
"""
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import construct as C

WALL_NAMES = ("left-ventricle", "right-ventricle", "interventricular-septum", "right-atrium", "left-atrium", "interatrial-septum")
DIRS = [Vector(d).normalized() for d in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1),
                                         (1, 1, 1), (1, 1, -1), (1, -1, 1), (1, -1, -1), (-1, 1, 1), (-1, 1, -1), (-1, -1, 1), (-1, -1, -1))]


class Lining:
    def __init__(self, objects):
        walls = bmesh.new()
        for n in WALL_NAMES:
            walls.from_mesh(objects[n].data)
        self.tree = BVHTree.FromBMesh(walls)
        walls.free()
        self.flags = {}
        for n in WALL_NAMES:
            b = bmesh.new()
            b.from_mesh(objects[n].data)
            lay = b.faces.layers.int.get("endocardial")
            self.flags[n] = [bool(lay is not None and f[lay] == 1) or self._faces_cavity(f.calc_center_median(), f.normal) for f in b.faces]
            b.free()
        self.all = [x for n in WALL_NAMES for x in self.flags[n]]
        chambers = ("left-ventricle", "right-ventricle", "right-atrium", "left-atrium")
        self.epicardium = C.mixed_surface([(objects[n], self.keep(n, False)) for n in chambers + ("interventricular-septum",)])
        self.endocardium = C.mixed_surface([(objects[n], self.keep(n, True)) for n in chambers] + [(objects[n], None) for n in ("interventricular-septum", "interatrial-septum")])

    def keep(self, name, lining):
        """keep() for C.surface: faces of wall `name` that are (or are not) chamber lining."""
        return lambda b, f: self.flags[name][f.index] == lining

    def _enclosed(self, p):
        return all(self.tree.ray_cast(p, d, 0.15)[0] is not None for d in DIRS)

    def _faces_cavity(self, c, n):
        u = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized()
        w = n.cross(u)
        for d in (n, (n + u * 0.7).normalized(), (n - u * 0.7).normalized(), (n + w * 0.7).normalized(), (n - w * 0.7).normalized()):
            h = self.tree.ray_cast(c + n * 0.0003, d, 0.12)
            if h[0] is not None and h[1].dot(d) < 0 and self._enclosed((c + h[0]) / 2):
                return True
        return False

    def in_chamber(self, p):
        """Inside a blood space: in all six axis directions the first wall face met is lining, seen from its front."""
        for d in DIRS[:6]:
            h = self.tree.ray_cast(p, d, 0.15)
            if h[0] is None or h[1].dot(d) >= 0 or not self.all[h[2]]:
                return False
        return True

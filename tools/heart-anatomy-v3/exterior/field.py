"""Distance fields on a regular grid (millimetres, Blender axes), for exterior_shape.py. numpy, scipy, scikit-image."""
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree


def points(v, f, step=0.4):
    """Points spread over a triangle mesh about `step` apart, with the face normals."""
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    n = np.cross(b - a, c - a)
    area = np.linalg.norm(n, axis=1)
    n = n / np.maximum(area, 1e-12)[:, None]
    edge = np.maximum.reduce([np.linalg.norm(b - a, axis=1), np.linalg.norm(c - b, axis=1), np.linalg.norm(a - c, axis=1)])
    k = np.clip(np.ceil(edge / step).astype(int), 1, 60)
    P, N = [], []
    for m in np.unique(k):
        s = k == m
        i, j = np.meshgrid(np.arange(m + 1), np.arange(m + 1))
        ok = i + j <= m
        x, y = i[ok] / m, j[ok] / m
        P.append((a[s][:, None] * (1 - x - y)[None, :, None] + b[s][:, None] * x[None, :, None] + c[s][:, None] * y[None, :, None]).reshape(-1, 3))
        N.append(np.repeat(n[s], len(x), 0))
    return np.vstack(P), np.vstack(N)


class Grid:
    def __init__(self, lo, hi, h):
        self.lo, self.h = np.array(lo, float), h
        self.n = tuple(np.ceil((np.array(hi) - self.lo) / h).astype(int) + 1)
        self.axes = [self.lo[i] + h * np.arange(self.n[i]) for i in range(3)]

    def nodes(self):
        return np.stack(np.meshgrid(*self.axes, indexing="ij"), -1)

    def solid(self, *meshes):
        """Signed distance (negative inside) to the filled union of closed or nearly closed meshes."""
        P, N = [], []
        mark = np.zeros(self.n, bool)
        for v, f in meshes:
            p, n = points(v, f, 0.5 * self.h)
            P.append(p)
            N.append(n)
            i = np.round((p - self.lo) / self.h).astype(int)
            i = i[((i >= 0) & (i < self.n)).all(1)]
            one = np.zeros(self.n, bool)
            one[tuple(i.T)] = True
            mark |= ndi.binary_fill_holes(one)
        inside = ndi.binary_fill_holes(mark)
        surf = inside & ~ndi.binary_erosion(inside)
        d = np.where(inside, -ndi.distance_transform_edt(inside), ndi.distance_transform_edt(~inside)) * self.h
        P, N = np.vstack(P), np.vstack(N)
        band = ndi.binary_dilation(surf, iterations=3)
        X = self.lo + np.argwhere(band) * self.h
        dist, j = cKDTree(P).query(X, workers=-1)
        sgn = np.sign(((X - P[j]) * N[j]).sum(1))
        dd = d[band]
        # a mesh node lies within half a cell of the surface where the fill cannot tell the side: ask the normal there
        d[band] = np.where(dist < 1.0 * self.h, sgn * dist, np.sign(dd) * dist)
        return d

    def tube(self, path, radius):
        """Signed distance to a round tube of varying radius along a path."""
        P, R = resample(path, 0.5 * self.h, radius)
        lo = np.clip(((P.min(0) - R.max() - 14 - self.lo) / self.h).astype(int), 0, None)
        hi = np.minimum(((P.max(0) + R.max() + 14 - self.lo) / self.h).astype(int) + 2, self.n)
        out = np.full(self.n, 99.0)
        s = tuple(slice(a, b) for a, b in zip(lo, hi))
        X = np.stack(np.meshgrid(*[self.axes[i][s[i]] for i in range(3)], indexing="ij"), -1)
        d, j = cKDTree(P).query(X.reshape(-1, 3), workers=-1)
        out[s] = (d - R[j]).reshape(X.shape[:3])
        return out

    def blur(self, d, mm):
        return ndi.gaussian_filter(np.clip(d, -12, 12), mm / self.h)

    def at(self, d, p):
        return ndi.map_coordinates(d, ((p - self.lo) / self.h).T, order=1, mode="nearest")

    def gradient(self, d, p):
        e = self.h
        g = np.stack([self.at(d, p + e * np.eye(3)[i]) - self.at(d, p - e * np.eye(3)[i]) for i in range(3)], 1) / (2 * e)
        return g

    def project(self, d, p, level=0.0, rounds=12, most=1.2):
        """Moves points onto the surface d = level along the field's gradient."""
        p = p.copy()
        for _ in range(rounds):
            g = self.gradient(d, p)
            q = np.maximum((g * g).sum(1), 0.15)
            s = -((self.at(d, p) - level) / q)[:, None] * g
            L = np.linalg.norm(s, axis=1)
            p += s * np.minimum(1, most / np.maximum(L, 1e-9))[:, None]
        return p


def smin(a, b, k):
    """Union of two fields with a rounded fillet about k wide."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    """Intersection of two fields with a rounded edge about k wide."""
    return -smin(-a, -b, k)


def step(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def resample(path, d, radius=None):
    P = np.asarray(path, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.linspace(0, s[-1], max(2, int(np.ceil(s[-1] / d)) + 1))
    Q = np.stack([np.interp(t, s, P[:, i]) for i in range(P.shape[1])], 1)
    if radius is None:
        return Q
    return Q, np.interp(t, s, np.broadcast_to(radius, len(P)))


def smooth(P, sigma):
    """Gaussian smoothing of a path (or radii) with the ends held."""
    P = np.asarray(P, float)
    flat = P.ndim == 1
    X = P[:, None] if flat else P
    n = int(4 * sigma) + 1
    Y = np.vstack([2 * X[0] - X[1 : n + 1][::-1], X, 2 * X[-1] - X[-n - 1 : -1][::-1]]) if len(X) > n + 1 else X
    Z = ndi.gaussian_filter1d(Y, sigma, axis=0, mode="nearest")
    Z = Z[n:-n] if len(X) > n + 1 else Z
    return Z[:, 0] if flat else Z


def centreline(v, f, start, end, h=0.8):
    """Path down the middle of a closed vessel cast from near `start` to near `end`, and the radius along it."""
    from skimage.graph import route_through_array

    g = Grid(v.min(0) - 3, v.max(0) + 3, h)
    d = -g.solid((v, f))
    cost = np.where(d > 0.2, 1 / np.clip(d / d.max(), 0.02, 1) ** 2.5, 1e6)
    ins = np.argwhere(d > 0.5 * h)
    X = g.lo + ins * h
    near = lambda p: tuple(ins[np.argmin(((X - np.array(p)) ** 2).sum(1))])
    path, _ = route_through_array(cost, near(start), near(end), fully_connected=True, geometric=True)
    P = g.lo + np.array(path) * h
    P = smooth(resample(P, 1.0), 4)
    return P, g.at(d, P)


def raster(g, m, axis=2):
    """Triangle crossings of parallel grid lines. Sum signed crossings for overlapping walls."""
    order = np.roll(np.arange(3),2-axis)
    shape = np.array(g.n)[order]
    out = np.zeros(shape,np.int16)
    for faces in np.array_split(m.faces,1+len(m.faces)//3000):
        a,b,c = np.moveaxis(((m.vertices[faces]-g.lo)/g.h)[:,:,order],1,0)
        lo = np.maximum(np.ceil(np.minimum(np.minimum(a,b),c)[:,:2]).astype(int),0)
        hi = np.minimum(np.floor(np.maximum(np.maximum(a,b),c)[:,:2]).astype(int)+1,shape[:2])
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
        np.add.at(out,(x[ok],y[ok],z.clip(0,shape[2]-1)),-np.sign(det[ok]).astype(np.int16))
    return (out.cumsum(2,dtype=np.int16)>0).transpose(np.argsort(order))

"""Geometry helpers: periodic value noise, SDF primitives, and a mesh 'Part' builder
that carries UVs, vertex colours and skin weights through to Blender."""
import numpy as np
from skimage.measure import marching_cubes

V = lambda *a: np.array(a, dtype=np.float64)


def norm(v):
    v = np.asarray(v, dtype=np.float64)
    n = np.linalg.norm(v, axis=-1, keepdims=True)
    return v / np.maximum(n, 1e-12)


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-12), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- noise
_rng = np.random.default_rng(7)
_PERM = _rng.permutation(512).astype(np.int64)
_VALS = _rng.random(512).astype(np.float32)


def vnoise(p, period=None):
    """Value noise in [0,1] for (...,3) points; optional integer period for tiling."""
    p = np.asarray(p, dtype=np.float32)
    i = np.floor(p).astype(np.int64)
    f = p - i
    f = f * f * (3 - 2 * f)

    def h(dx, dy, dz):
        x, y, z = i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz
        if period is not None:
            x, y, z = x % period, y % period, z % period
        return _VALS[_PERM[(_PERM[(_PERM[x & 511] + y) & 511] + z) & 511]]

    fx, fy, fz = f[..., 0], f[..., 1], f[..., 2]
    a = h(0, 0, 0) * (1 - fx) + h(1, 0, 0) * fx
    b = h(0, 1, 0) * (1 - fx) + h(1, 1, 0) * fx
    c = h(0, 0, 1) * (1 - fx) + h(1, 0, 1) * fx
    d = h(0, 1, 1) * (1 - fx) + h(1, 1, 1) * fx
    return (a * (1 - fy) + b * fy) * (1 - fz) + (c * (1 - fy) + d * fy) * fz


def fbm(p, octaves=4, period=None):
    s, a, tot = 0, 0.5, 0
    for o in range(octaves):
        k = 2 ** o
        s = s + a * vnoise(p * k + o * 17.3, None if period is None else period * k)
        tot += a
        a *= 0.5
    return s / tot


# ---------------------------------------------------------------- SDF
def sd_sphere(P, c, r):
    return np.linalg.norm(P - np.float32(c), axis=-1) - r


def sd_ellipsoid(P, c, r):
    q = P - np.float32(c)
    r = np.float32(r)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-9)


def sd_capsule(P, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a, b = np.float32(a), np.float32(b)
    pa, ba = P - a, b - a
    h = np.clip((pa @ ba) / float(ba @ ba + 1e-12), 0, 1)
    return np.linalg.norm(pa - h[..., None] * ba, axis=-1) - (ra + (rb - ra) * h)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def polygonize(fn, lo, hi, voxel):
    lo, hi = np.array(lo, np.float32), np.array(hi, np.float32)
    n = np.ceil((hi - lo) / voxel).astype(int) + 1
    axes = [lo[i] + np.arange(n[i], dtype=np.float32) * voxel for i in range(3)]
    vol = np.empty(n, np.float32)
    for k in range(0, n[0], 32):  # slabs keep memory low
        X, Y, Z = np.meshgrid(axes[0][k:k + 32], axes[1], axes[2], indexing="ij")
        vol[k:k + 32] = fn(np.stack([X, Y, Z], -1))
    v, f, _, _ = marching_cubes(vol, 0.0, spacing=(voxel,) * 3)
    v = v + lo
    f = f[:, ::-1]
    # make sure faces point outwards (positive signed volume)
    a, b, c = v[f[:, 0]] - lo, v[f[:, 1]] - lo, v[f[:, 2]] - lo
    if np.einsum("ij,ij->i", a, np.cross(b, c)).sum() < 0:
        f = f[:, ::-1]
    return v.astype(np.float64), f.astype(np.int64)


# ---------------------------------------------------------------- Part builder
class Part:
    def __init__(self, name):
        self.name = name
        self.v, self.f, self.uv, self.col, self.w, self.mat = [], [], [], [], [], []
        self.n = 0

    def add(self, verts, faces, uvs=None, color=None, weights=None, mat=0):
        """verts (n,3); faces list of index tuples; uvs per vertex (n,2);
        weights dict bone->(n,) array or scalar."""
        verts = np.asarray(verts, np.float64)
        n = len(verts)
        base = self.n
        self.v.append(verts)
        if uvs is None:
            uvs = np.zeros((n, 2))
        c = np.ones((n, 3)) if color is None else np.broadcast_to(np.asarray(color, float), (n, 3))
        self.col.append(np.array(c))
        for face in faces:
            self.f.append(tuple(int(i) + base for i in face))
            self.uv.extend([uvs[int(i)] for i in face])
            self.mat.append(mat)
        wl = [dict() for _ in range(n)]
        for b, val in (weights or {}).items():
            val = np.broadcast_to(np.asarray(val, float), (n,))
            for i in np.nonzero(val > 0.001)[0]:
                wl[i][b] = float(val[i])
        self.w.extend(wl)
        self.n += n
        return base, n

    def verts(self):
        return np.concatenate(self.v) if self.v else np.zeros((0, 3))


def catmull(points, n):
    """Catmull-Rom resample of control points to n samples."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    m = len(p) - 3
    out = []
    for t in np.linspace(0, m - 1e-6, n):
        i = int(t)
        u = t - i
        p0, p1, p2, p3 = p[i:i + 4]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u +
                          (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    return np.array(out)


def frames(path, ref):
    """Parallel-transported frames (tangent, u, v) along a path."""
    T = norm(np.gradient(path, axis=0))
    u = np.asarray(ref, float)
    U = []
    for t in T:
        u = u - t * np.dot(u, t)
        if np.linalg.norm(u) < 1e-6:
            u = np.cross(t, [0.3, 0.7, 0.2])
        u = u / np.linalg.norm(u)
        U.append(u)
    U = np.array(U)
    return T, U, np.cross(T, U)


def tube(path, ra, rb=None, seg=12, ref=(1, 0, 0), caps=True, disp=None, uvscale=(4, 4)):
    """Loft an elliptical tube. ra along the frame's u axis, rb along v.
    disp(t, theta)->radius multiplier. Returns verts, faces, uvs, t(per vert)."""
    path = np.asarray(path, float)
    n = len(path)
    ra = np.broadcast_to(np.asarray(ra, float), (n,))
    rb = ra if rb is None else np.broadcast_to(np.asarray(rb, float), (n,))
    T, U, W = frames(path, ref)
    length = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    th = np.linspace(0, 2 * np.pi, seg + 1)
    verts, uvs, tt = [], [], []
    for i in range(n):
        t = i / (n - 1)
        m = np.ones(seg + 1) if disp is None else disp(t, th)
        ring = path[i] + (np.cos(th) * ra[i] * m)[:, None] * U[i] + (np.sin(th) * rb[i] * m)[:, None] * W[i]
        ring[-1] = ring[0]
        verts.append(ring)
        uvs.append(np.stack([th / (2 * np.pi) * uvscale[0], np.full(seg + 1, length[i] * uvscale[1])], 1))
        tt.append(np.full(seg + 1, t))
    verts, uvs, tt = np.concatenate(verts), np.concatenate(uvs), np.concatenate(tt)
    faces = []
    r = seg + 1
    for i in range(n - 1):
        for j in range(seg):
            a = i * r + j
            faces.append((a, a + 1, a + r + 1, a + r))
    if caps:
        for end, i in ((0, 0), (1, n - 1)):
            c = len(verts)
            verts = np.vstack([verts, path[i]])
            uvs = np.vstack([uvs, uvs[i * r]])
            tt = np.append(tt, tt[i * r])
            for j in range(seg):
                a = i * r + j
                faces.append((c, a + 1, a) if end == 0 else (c, a, a + 1))
    return verts, faces, uvs, tt


def leaf(root, down, out, length, width, cup=0.35, thick=0.0025, lift=0.12):
    """A thick pointed leaf-scale: root point, 'down' direction, 'out' surface normal."""
    d = norm(down)
    o = norm(out - d * np.dot(out, d))
    s = np.cross(d, o)
    prof = [(0.0, 0.62), (0.22, 0.98), (0.5, 0.92), (0.76, 0.6), (1.0, 0.0)]
    top, uvs, shade = [], [], []
    for t, w in prof:
        base = root + d * (t * length) + o * (lift * t * t * length)
        if w == 0:
            top.append(base)
            uvs.append((0.5, t))
            shade.append(1.35)
            continue
        for k in (-1, 0, 1):
            top.append(base + s * (k * w * width * 0.5) + o * ((1 - abs(k)) * cup * width * 0.35))
            uvs.append((0.5 + 0.5 * k * w, t))
            shade.append((0.62 + 0.55 * t) * (1.12 if k else 0.92))
    top = np.array(top)
    nt = len(top)
    bot = top - o * thick
    verts = np.vstack([top, bot])
    uvs = np.array(uvs + uvs)
    shade = np.array(shade + [x * 0.5 for x in shade])
    faces = []
    for r in range(3):
        a = r * 3
        for j in (0, 1):
            faces.append((a + j, a + j + 3, a + j + 4, a + j + 1))
    faces += [(9, 12, 10), (10, 12, 11)]
    faces += [tuple(i + nt for i in f[::-1]) for f in faces]
    rim = [0, 3, 6, 9, 12, 11, 8, 5, 2, 1]
    for i in range(len(rim)):
        a, b = rim[i], rim[(i + 1) % len(rim)]
        faces.append((b, a, a + nt, b + nt))
    # fix winding so the top faces outward
    f0 = faces[0]
    nrm = np.cross(verts[f0[1]] - verts[f0[0]], verts[f0[2]] - verts[f0[0]])
    if np.dot(nrm, o) < 0:
        faces = [f[::-1] for f in faces]
    return verts, faces, uvs * 0.25, shade

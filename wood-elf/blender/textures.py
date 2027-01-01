"""4K PBR texture synthesis (albedo, normal, ORM)."""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from geo import vnoise, fbm, smooth
from skeleton import WRIST, ARM_DIR, PALM_N, FINGER_JOINTS

RES = 4096
BAND = 512
OUT = "/tmp/elf_tex"
os.makedirs(OUT, exist_ok=True)


def save(name, arr):
    path = f"{OUT}/{name}.jpg"
    Image.fromarray(arr).save(path, quality=90)
    return path


def normal_from_height(h, strength, wrap=True):
    if wrap:
        dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength
        dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength
    else:
        dy, dx = np.gradient(h)
        dx *= 2 * strength
        dy *= 2 * strength
    out = np.empty(h.shape + (3,), np.uint8)
    inv = 1.0 / np.sqrt(dx * dx + dy * dy + 1)
    # image rows run downwards, so +V is -row
    out[..., 0] = np.clip((-dx * inv * 0.5 + 0.5) * 255, 0, 255)
    out[..., 1] = np.clip((dy * inv * 0.5 + 0.5) * 255, 0, 255)
    out[..., 2] = np.clip((inv * 0.5 + 0.5) * 255, 0, 255)
    return out


def u8(a):
    return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)


def tileable(name, fn, strength):
    cached = {k: f"{OUT}/{name}_{k}.jpg" for k in ("albedo", "normal", "orm")}
    if all(os.path.exists(p) for p in cached.values()):
        return cached
    alb = np.empty((RES, RES, 3), np.uint8)
    orm = np.empty((RES, RES, 3), np.uint8)
    hgt = np.empty((RES, RES), np.float32)
    for y0 in range(0, RES, BAND):
        v, u = np.meshgrid((np.arange(y0, y0 + BAND, dtype=np.float32) + 0.5) / RES,
                           (np.arange(RES, dtype=np.float32) + 0.5) / RES, indexing="ij")
        c, h, rough, metal = fn(u, v)
        alb[y0:y0 + BAND] = u8(c)
        hgt[y0:y0 + BAND] = h
        orm[y0:y0 + BAND, :, 0] = 255
        orm[y0:y0 + BAND, :, 1] = u8(rough)
        orm[y0:y0 + BAND, :, 2] = int(metal * 255)
    return {"albedo": save(f"{name}_albedo", alb), "normal": save(f"{name}_normal", normal_from_height(hgt, strength)),
            "orm": save(f"{name}_orm", orm)}


_GRIDS = {}


def vn2(x, y, per_x, per_y, seed):
    """Periodic 2-D value noise (fast path for tileable maps)."""
    key = (per_x, per_y, seed)
    if key not in _GRIDS:
        _GRIDS[key] = np.random.default_rng(seed * 977 + per_x).random((per_y, per_x)).astype(np.float32)
    g = _GRIDS[key]
    ix, iy = x.astype(np.int32), y.astype(np.int32)
    fx, fy = x - ix, y - iy
    fx *= fx * (3 - 2 * fx)
    fy *= fy * (3 - 2 * fy)
    x0, y0 = ix % per_x, iy % per_y
    x1, y1 = (ix + 1) % per_x, (iy + 1) % per_y
    a = g[y0, x0]
    a += (g[y0, x1] - a) * fx
    b = g[y1, x0]
    b += (g[y1, x1] - b) * fx
    a += (b - a) * fy
    return a


def N(u, v, freq, z=0, octaves=3):
    s, amp, tot = 0, 0.5, 0
    for o in range(octaves):
        f = int(freq) << o
        s = s + amp * vn2((u % 1.0) * f, (v % 1.0) * f, f, f, int(z) * 8 + o)
        tot += amp
        amp *= 0.5
    return s / tot


def col(c, k):
    return np.asarray(c, np.float32) / 255 * k[..., None]


def fabric(u, v):
    t = 2 * np.pi * 190
    weave = np.where((np.floor(u * 190) + np.floor(v * 190)) % 2 > 0, np.abs(np.sin(u * t / 2)), np.abs(np.sin(v * t / 2)))
    n = N(u, v, 16, 1, 4)
    fine = N(u, v, 512, 2, 2)
    k = 0.72 + 0.56 * n + 0.22 * (weave - 0.5) + 0.3 * (fine - 0.5)
    return col((43, 68, 46), k), weave * 0.6 + fine + n * 1.5, 0.82 + 0.15 * (n - 0.5), 0


def scale(u, v):
    n = N(u, v, 12, 3, 4)
    speck = N(u, v, 256, 4, 2)
    pit = N(u, v, 96, 5, 2)
    c = col((104, 112, 72), 0.62 + 0.75 * n + 0.6 * (speck - 0.5))
    dry = smooth(0.66, 0.8, speck)[..., None]
    c = c * (1 - dry) + np.array([168, 166, 122], np.float32) / 255 * dry
    ridge = np.abs(np.sin((u * 16 + (N(u, v, 8, 6) - 0.5) * 2) * np.pi))
    return c, pit * 3 + speck + ridge * 0.35, 0.62 + 0.28 * (1 - n), 0


def bark(u, v):
    w = N(u, v, 6, 7) - 0.5
    cr = np.abs(N(u + w * 0.12, v, 24, 8, 4) - 0.5) * 2
    n = N(u, v, 10, 9, 4)
    grain = N(u, v, 320, 10, 2)
    c = col((66, 70, 43), 0.55 + 0.9 * n + 0.45 * (grain - 0.5))
    c *= (0.6 + 0.4 * smooth(0.0, 0.16, cr))[..., None]
    return c, smooth(0, 0.22, cr) * 3 + grain * 1.6 + n * 2, 0.74 + 0.2 * (1 - n), 0


def leather(u, v):
    n = N(u, v, 8, 11, 4)
    pebble = N(u, v, 128, 12, 2)
    scratch = smooth(0.74, 0.8, N(u * 1.0, v, 48, 13, 3))
    c = col((84, 52, 34), 0.55 + 0.85 * n + 0.35 * (pebble - 0.5))
    c = c + (scratch * 0.09)[..., None]
    return c, smooth(0.3, 0.7, pebble) * 2.5 + n, 0.55 + 0.3 * (1 - n) + 0.1 * scratch, 0


def hair(u, v):
    wob = (N(u, v, 5, 14) - 0.5) * 0.08
    s = N((u + wob) * 1.0, v * 0.0625, 128, 15, 2)
    streak = vn2(((u + wob) % 1.0) * 96, v * 3, 96, 3, 201)
    n = N(u, v, 6, 16)
    k = 0.6 + 0.7 * streak + 0.3 * (s - 0.5) + 0.35 * (n - 0.5)
    c = col((126, 138, 74), k)
    return c, streak * 3 + s, 0.48 + 0.2 * (1 - streak), 0


def gold(u, v):
    n = N(u, v, 16, 17, 4)
    tarn = smooth(0.52, 0.72, N(u, v, 8, 18, 4))[..., None]
    c = col((226, 180, 88), 0.82 + 0.36 * n)
    c = c * (1 - tarn * 0.45) + np.array([86, 82, 40], np.float32) / 255 * tarn * 0.45
    return c, N(u, v, 64, 19) * 2 + n, 0.24 + 0.3 * n, 1


def steel(u, v):
    brush = vn2(u * 256, v * 4, 256, 4, 202)
    n = N(u, v, 8, 20, 4)
    return col((176, 180, 184), 0.8 + 0.25 * n + 0.15 * (brush - 0.5)), brush * 0.6 + n, 0.22 + 0.25 * n, 1


def rasterize(tri_uv, tri_pos, res):
    pos = np.zeros((res, res, 3), np.float32)
    mask = np.zeros((res, res), bool)
    P = tri_uv.copy() * res
    P[..., 1] = res - P[..., 1]
    for t in range(len(P)):
        a, b, c = P[t]
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int)
        x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, res), min(y1, res)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9 or x1 <= x0 or y1 <= y0:
            continue
        xs = np.arange(x0, x1) + 0.5
        ys = (np.arange(y0, y1) + 0.5)[:, None]
        l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
        l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
        l3 = 1 - l1 - l2
        inside = (l1 >= -0.02) & (l2 >= -0.02) & (l3 >= -0.02)
        if not inside.any():
            continue
        q = l1[..., None] * tri_pos[t, 0] + l2[..., None] * tri_pos[t, 1] + l3[..., None] * tri_pos[t, 2]
        pos[y0:y1, x0:x1][inside] = q[inside]
        mask[y0:y1, x0:x1][inside] = True
    return pos, mask


def blob(p, c, r, mirror=True):
    q = p.copy()
    if mirror:
        q[:, 0] = np.abs(q[:, 0])
    d = np.linalg.norm((q - np.float32(c)) / np.float32(r), axis=1)
    return 1 - smooth(0.45, 1.25, d)


def paint_skin(p):
    m = p.copy()
    m[:, 0] = np.abs(m[:, 0])
    base = np.array([206, 160, 134], np.float32) / 255
    c = np.tile(base, (len(p), 1))

    def mix(color, a):
        nonlocal c
        a = np.clip(a, 0, 1)[:, None]
        c = c * (1 - a) + np.array(color, np.float32) / 255 * a

    n1, n2, n3 = fbm(p * 45, 3), fbm(p * 190 + 9, 3), vnoise(p * 620 + 3)
    mix((188, 118, 104), smooth(0.45, 0.75, n1) * 0.35)
    mix((226, 186, 158), smooth(0.45, 0.75, fbm(p * 70 + 31, 3)) * 0.3)
    mix((184, 108, 94), blob(p, (0.043, -0.062, 1.635), (0.026, 0.03, 0.022)) * 0.38)  # cheeks
    mix((184, 110, 96), blob(p, (0.0, -0.107, 1.637), (0.014, 0.018, 0.013)) * 0.4)    # nose
    ear = smooth(0.078, 0.11, m[:, 0]) * smooth(1.6, 1.65, p[:, 2])
    mix((200, 122, 104), ear * 0.5)
    mix((140, 96, 82), blob(p, (0.031, -0.079, 1.671), (0.022, 0.014, 0.0145)) * 0.5)   # socket shading
    mix((84, 52, 40), blob(p, (0.0305, -0.0785, 1.6745), (0.0145, 0.008, 0.0028)) * 0.65)  # lash line
    mix((120, 96, 64), blob(p, (0.030, -0.085, 1.689), (0.024, 0.015, 0.0050)) * 0.45)    # under-brow tint
    # lips
    lx = np.clip(1 - (p[:, 0] / 0.0235) ** 2, 0, 1)
    up = 1.665 - 0.0575 + 0.0085 * lx ** 0.7 - 0.0018 * np.exp(-(p[:, 0] / 0.004) ** 2)
    lo = 1.665 - 0.0575 - 0.0115 * lx ** 0.8
    lips = smooth(-0.0012, 0.0012, up - p[:, 2]) * smooth(-0.0012, 0.0012, p[:, 2] - lo) * (p[:, 1] < -0.07) * smooth(0.0, 0.12, lx)
    mix((170, 94, 86), lips * 0.85)
    mix((92, 46, 42), lips * (1 - smooth(0.0004, 0.0022, np.abs(p[:, 2] - 1.6074))) * 0.8)
    # fingertips, knuckles, toes, nails
    nail = np.zeros(len(p))
    for (S, f), pts in FINGER_JOINTS.items():
        tip, mid = np.float32(pts[3]), np.float32(pts[2])
        d = (tip - mid) / np.linalg.norm(tip - mid)
        near = np.linalg.norm(p - tip, axis=1) < 0.04
        if not near.any():
            continue
        q = p[near]
        mixw = 1 - smooth(0.006, 0.02, np.linalg.norm(q - tip, axis=1))
        back = -np.float32(PALM_N) * np.float32([1 if S == "L" else -1, 1, 1])
        nc = mid + (tip - mid) * 0.66 + back * 0.0072
        nn = 1 - smooth(0.0055, 0.0075, np.linalg.norm((q - nc) - 0.45 * ((q - nc) @ d)[:, None] * d, axis=1))
        tmp = np.zeros(len(p))
        tmp[near] = mixw
        mix((196, 112, 98), tmp * 0.45)
        nail[near] = np.maximum(nail[near], nn * ((q - mid) @ back > 0.001))
        for j in pts[:3]:
            mix((182, 114, 96), (1 - smooth(0.004, 0.013, np.linalg.norm(p - np.float32(j), axis=1))) * 0.25)
    for tx, ty, tz, r in ((0.080, -0.184, 0.030, 0.0095), (0.108, -0.173, 0.024, 0.0065), (0.129, -0.161, 0.022, 0.006),
                          (0.147, -0.145, 0.021, 0.0055), (0.163, -0.126, 0.019, 0.005)):
        nail = np.maximum(nail, 1 - smooth(r * 0.75, r, np.linalg.norm(m - np.float32([tx, ty, tz]), axis=1)))
        mix((188, 112, 96), (1 - smooth(0.012, 0.026, np.linalg.norm(m - np.float32([tx, ty, tz - 0.012]), axis=1))) * 0.3)
    mix((214, 158, 146), nail * 0.75)
    mix((140, 106, 84), (1 - smooth(0.0, 0.035, p[:, 2])) * 0.45)   # grimy soles
    # pores, freckles
    pore = smooth(0.62, 0.86, n3)
    c *= (1 - pore * 0.065 + (n2 - 0.5) * 0.11)[:, None]
    mix((146, 94, 70), smooth(0.86, 0.93, vnoise(p * 330 + 77)) * 0.12)
    h = -pore * 1.0 + n2 * 1.4 - smooth(0.6, 0.9, fbm(p * np.float32([60, 60, 340]), 2)) * lips * 2
    rough = 0.50 + (n1 - 0.5) * 0.2 - lips * 0.18 - nail * 0.22 + pore * 0.1
    rough -= blob(p, (0.0, -0.09, 1.67), (0.03, 0.03, 0.06)) * 0.07
    return c, h.astype(np.float32), rough


def skin_textures(tri_uv, tri_pos, res=RES):
    pos, mask = rasterize(tri_uv.astype(np.float32), tri_pos.astype(np.float32), res)
    alb = np.zeros((res, res, 3), np.uint8)
    orm = np.zeros((res, res, 3), np.uint8)
    hgt = np.zeros((res, res), np.float32)
    ys, xs = np.nonzero(mask)
    for i in range(0, len(ys), 700_000):
        y, x = ys[i:i + 700_000], xs[i:i + 700_000]
        c, h, r = paint_skin(pos[y, x])
        alb[y, x] = u8(c)
        hgt[y, x] = h
        orm[y, x] = np.stack([np.full(len(y), 255, np.uint8), u8(r), np.zeros(len(y), np.uint8)], 1)
    del pos
    iy, ix = distance_transform_edt(~mask, return_distances=False, return_indices=True)
    for y0 in range(0, res, BAND):
        sl = slice(y0, y0 + BAND)
        hole = ~mask[sl]
        for arr in (alb, orm, hgt):
            arr[sl][hole] = arr[iy[sl][hole], ix[sl][hole]]
    del iy, ix
    return {"albedo": save("skin_albedo", alb), "normal": save("skin_normal", normal_from_height(hgt, 0.55, False)),
            "orm": save("skin_orm", orm)}


def eye_texture(res=1024):
    g = (np.arange(res) + 0.5) / res - 0.5
    x, y = np.meshgrid(g, -g)
    r = np.sqrt(x * x + y * y).astype(np.float32)
    a = np.arctan2(y, x)
    p = np.stack([np.cos(a) * 14, np.sin(a) * 14, r * 18], -1)
    f = fbm(p, 4)
    c = np.ones((res, res, 3), np.float32) * np.array([214, 204, 196], np.float32) / 255
    vein = smooth(0.62, 0.75, fbm(np.stack([x * 40, y * 40, x * 0], -1), 4)) * smooth(0.2, 0.45, r)
    c = c * (1 - vein[..., None] * 0.3) + np.array([170, 80, 70]) / 255 * vein[..., None] * 0.3
    iris_r, pupil_r = 0.150, 0.058
    iris = np.array([96, 138, 112], np.float32) / 255 * (0.55 + 0.95 * f)[..., None]
    amber = (1 - smooth(pupil_r, pupil_r + 0.045, r))[..., None]
    iris = iris * (1 - amber) + np.array([172, 140, 70]) / 255 * amber * (0.6 + 0.8 * f)[..., None]
    iris *= (1 - 0.65 * smooth(iris_r - 0.028, iris_r, r))[..., None]
    k = (1 - smooth(iris_r - 0.004, iris_r + 0.006, r))[..., None]
    c = c * (1 - k) + iris * k
    k = (1 - smooth(pupil_r - 0.005, pupil_r + 0.005, r))[..., None]
    c = c * (1 - k) + 0.015 * k
    glint = (1 - smooth(0.012, 0.024, np.hypot(x - 0.045, y - 0.05)))[..., None]
    c = c * (1 - glint) + glint
    return {"albedo": save("eye_albedo", u8(c))}


TILEABLE = {"fabric": (fabric, 1.3), "scale": (scale, 1.1), "bark": (bark, 2.0), "leather": (leather, 1.6),
            "hair": (hair, 1.5), "gold": (gold, 0.8), "steel": (steel, 0.6)}


def all_tileables():
    return {k: tileable(k, fn, s) for k, (fn, s) in TILEABLE.items()}

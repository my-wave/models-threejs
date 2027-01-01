"""Procedural geometry for the wood-elf warrior-mage (rest / A-pose)."""
import numpy as np
from geo import *
from skeleton import *

R = np.random.default_rng(11)
PARTS = {}


def part(name, material):
    if name not in PARTS:
        p = Part(name)
        p.material = material
        PARTS[name] = p
    return PARTS[name]


def seg_dist(P, a, b):
    ba = b - a
    h = np.clip((P - a) @ ba / (ba @ ba), 0, 1)
    return np.linalg.norm(P - a - h[:, None] * ba, axis=1)


def add_tube(p, path, ra, rb=None, weights=None, color=None, **kw):
    v, f, uv, t = tube(path, ra, rb, **kw)
    w = weights(v, t) if callable(weights) else weights
    p.add(v, f, uv, color, w)
    return v


def ball(p, c, r, weights, color=None, seg=10, squash=(1, 1, 1)):
    n = 8
    th = np.linspace(-np.pi / 2, np.pi / 2, n)
    path = np.array([c + V(0, 0, np.sin(a) * r * squash[2]) for a in th])
    rad = np.maximum(np.cos(th) * r, r * 0.04)
    add_tube(p, path, rad * squash[0], rad * squash[1], weights=weights, color=color, seg=seg, uvscale=(1, 4))


# ====================================================================== HEAD
H = V(0, 0, 1.665)
EYE = {"L": H + V(0.0305, -0.0665, 0.004), "R": H + V(-0.0305, -0.0665, 0.004)}
EYE_R = 0.0126
MOUTH_Z = H[2] - 0.0575


def head_sdf(P):
    Q = P - np.float32(H)
    d = sd_ellipsoid(Q, (0, 0.012, 0.022), (0.073, 0.092, 0.089))
    d = smin(d, sd_ellipsoid(Q, (0, -0.022, -0.016), (0.0615, 0.066, 0.083)), 0.02)
    m = Q.copy()
    m[..., 0] = np.abs(m[..., 0])
    d = smin(d, sd_capsule(m, (0, -0.069, -0.089), (0.052, -0.006, -0.055), 0.0145, 0.016), 0.022)
    d = smin(d, sd_ellipsoid(m, (0, -0.072, -0.088), (0.019, 0.015, 0.014)), 0.012)
    d = smin(d, sd_ellipsoid(m, (0.043, -0.056, -0.016), (0.021, 0.018, 0.012)), 0.018)
    d = smax(d, -sd_ellipsoid(m, (0.054, -0.078, -0.047), (0.012, 0.011, 0.022)), 0.018)  # hollow cheeks
    d = smin(d, sd_capsule(m, (0.010, -0.0795, 0.0215), (0.047, -0.066, 0.031), 0.0085, 0.0065), 0.013)
    # eye sockets
    d = smax(d, -sd_ellipsoid(m, (0.0305, -0.0905, 0.0035), (0.0168, 0.0155, 0.0098)), 0.006)
    # nose
    d = smin(d, sd_capsule(Q, (0, -0.0815, 0.016), (0, -0.1012, -0.0255), 0.0042, 0.0056), 0.008)
    d = smin(d, sd_sphere(m, (0.0074, -0.0910, -0.0305), 0.0047), 0.005)
    d = smax(d, -sd_sphere(m, (0.0048, -0.0952, -0.0366), 0.0026), 0.002)
    # lips
    d = smin(d, sd_capsule(m, (0.022, -0.0785, -0.0572), (0.0035, -0.0872, -0.0528), 0.0026, 0.0043), 0.006)
    d = smin(d, sd_capsule(m, (0.018, -0.0775, -0.0615), (0.000, -0.0845, -0.0648), 0.0030, 0.0050), 0.006)
    d = smax(d, -sd_capsule(m, (0.0, -0.0918, -0.0580), (0.022, -0.0802, -0.0590), 0.0013, 0.0008), 0.0015)
    # neck
    d = smin(d, sd_capsule(Q, (0, 0.010, -0.050), (0, 0.016, -0.165), 0.040, 0.045), 0.022)
    return d


def build_skin():
    skin = part("Skin", "skin")
    v, f = polygonize(head_sdf, H + V(-0.095, -0.125, -0.175), H + V(0.095, 0.125, 0.125), 0.00165)
    neck = smooth(1.50, 1.575, v[:, 2])
    w_low = 1 - smooth(1.485, 1.52, v[:, 2])
    skin.add(v, f, None, None, {"Head": neck, "Neck": (1 - neck) * (1 - w_low), "UpperChest": (1 - neck) * w_low})
    skin.head_range = (0, skin.n)
    skin.head_faces = len(skin.f)

    # eyelids: spherical strips hugging the eyeballs (targets for blink)
    skin.lids = []
    for S, sx in (("L", 1), ("R", -1)):
        c = EYE[S]
        for upper in (True, False):
            nu, nv = 17, 6
            verts, faces = [], []
            for i in range(nu):
                u = i / (nu - 1)
                x = (u - 0.5) * 2  # -1..1 across the eye
                yaw = x * 1.18
                outer = x * sx
                arch = max(0, 1 - x * x) ** 0.6
                if upper:
                    edge = 0.245 * arch + 0.11 * outer
                    far = 1.02
                else:
                    edge = -0.255 * arch + 0.11 * outer
                    far = -0.95
                for j in range(nv):
                    t = j / (nv - 1)
                    el = edge + (far - edge) * t
                    r = EYE_R * (1.10 + 0.14 * np.sin(np.pi * min(t * 1.6, 1)) - 0.12 * t * t)
                    verts.append(c + r * V(np.sin(yaw) * np.cos(el), -np.cos(yaw) * np.cos(el), np.sin(el)))
            for i in range(nu - 1):
                for j in range(nv - 1):
                    a = i * nv + j
                    q = (a, a + nv, a + nv + 1, a + 1)
                    faces.append(q if upper else q[::-1])
            start, n = skin.add(np.array(verts), faces, None, None, {"Head": 1})
            skin.lids.append((S, upper, start, n, nv))

    # long pointed ears with a cupped outer face
    for S, sx in (("L", 1), ("R", -1)):
        ctrl = [(0.060, -0.004, 1.652), (0.082, 0.018, 1.662), (0.114, 0.052, 1.685), (0.142, 0.085, 1.705), (0.178, 0.123, 1.730)]
        path = catmull([(sx * x, y, z) for x, y, z in ctrl], 24)
        t = np.linspace(0, 1, 24)
        half = np.interp(t, [0, .12, .3, .55, .8, 1], [.020, .031, .027, .018, .0085, .0006])
        thick = np.interp(t, [0, .2, .6, 1], [.0085, .0068, .0044, .0007])
        T = norm(np.gradient(path, axis=0))
        seg = 20
        th = np.linspace(0, 2 * np.pi, seg, endpoint=False)
        verts = []
        for i in range(24):
            n = norm(np.cross(T[i], V(0, 0, 1)) * sx)
            if n[0] * sx < 0:
                n = -n
            up = norm(np.cross(n, T[i]))
            if up[2] < 0:
                up = -up
            c, s = np.cos(th), np.sin(th)
            cup = np.where(s > 0, s ** 2, 0) * thick[i] * 1.25 * np.clip(1 - np.abs(c) * 1.1, 0, 1)
            off = s * thick[i] - cup * 1.6
            verts.append(path[i] + up[None] * (c * half[i])[:, None] + n[None] * off[:, None])
        verts = np.concatenate(verts)
        faces = []
        for i in range(23):
            for j in range(seg):
                a, b = i * seg + j, i * seg + (j + 1) % seg
                faces.append((a, b, b + seg, a + seg))
        faces.append(tuple(range(seg))[::-1])
        faces.append(tuple(range(23 * seg, 24 * seg)))
        a0, a1, a2 = verts[faces[0][0]], verts[faces[0][1]], verts[faces[0][2]]
        cen = verts[:seg * 2].mean(0)
        if np.dot(np.cross(a1 - a0, a2 - a0), a0 - cen) < 0:
            faces = [fc[::-1] for fc in faces]
        tt = np.repeat(t, seg)
        head_w = 1 - smooth(0.05, 0.3, tt)
        tip = smooth(0.4, 0.75, tt)
        skin.add(verts, faces, None, None, {"Head": head_w, f"ear_{S}_1": (1 - head_w) * (1 - tip), f"ear_{S}_2": (1 - head_w) * tip})

    build_hands(skin)
    build_feet(skin)


def chain_weights(v, chains, base_bones, sharp=0.0035):
    """Weights for hands/feet: nearest bones by distance, without bleeding between digits."""
    names = list(base_bones)
    dist = {n: seg_dist(v, *BONES[n][:2]) for n in names}
    cd = []
    for ch in chains:
        for n in ch:
            dist[n] = seg_dist(v, *BONES[n][:2])
        cd.append(np.min([dist[n] for n in ch], axis=0))
    nearest = np.argmin(np.stack(cd), axis=0)
    allowed = {n: np.ones(len(v), bool) for n in names}
    for i, ch in enumerate(chains):
        for n in ch:
            allowed[n] = nearest == i
    D = np.stack([np.where(allowed[n], dist[n], 1e3) for n in dist])
    W = np.exp(-(D - D.min(0)) / sharp)
    W[W < 0.04] = 0
    W /= W.sum(0)
    return {n: W[i] for i, n in enumerate(dist)}


def build_hands(skin):
    for S, side, sx in (("L", "Left", 1), ("R", "Right", -1)):
        m = V(sx, 1, 1)
        d, n = ARM_DIR * m, PALM_N * m
        W = WRIST * m
        fj = {f[0]: FINGER_JOINTS[(S, f[0])] for f in FINGERS}

        def sdf(P, W=W, d=d, fj=fj, n=n):
            out = sd_capsule(P, W - d * 0.052, W + d * 0.008, 0.0230, 0.0222)
            for fname, along, across, pal, lens, rad in FINGERS:
                pts = fj[fname]
                if fname != "Thumb":
                    out = smin(out, sd_capsule(P, W + d * 0.012 + V(0, across * 0.55, 0), pts[0], 0.0150, rad * 1.22), 0.012)
            dg = None
            for fname, along, across, pal, lens, rad in FINGERS:
                pts = fj[fname]
                for i in range(3):
                    s = sd_capsule(P, pts[i], pts[i + 1], rad * (1.06 - 0.12 * i), rad * (0.94 - 0.12 * i))
                    if i == 0:
                        cur = s
                    else:
                        cur = smin(cur, s, 0.0025)
                if fname == "Thumb":
                    cur = smin(cur, sd_capsule(P, W + d * 0.012 + V(0, -0.012, 0), pts[1], 0.017, rad * 0.95), 0.009)
                dg = cur if dg is None else np.minimum(dg, cur)
            return smin(out, dg, 0.0048)

        allp = np.array([W - d * 0.06] + [q for f in fj.values() for q in f])
        v, f = polygonize(sdf, allp.min(0) - 0.035, allp.max(0) + 0.035, 0.0017)
        chains = [[f"{side}{fn}{s}" for s in ("Proximal", "Intermediate", "Distal")] for fn, *_ in FINGERS]
        chains.append([f"{side}Hand", f"{side}LowerArm"])
        skin.add(v, f, None, None, chain_weights(v, chains, []))


def build_feet(skin):
    for S, side, sx in (("L", "Left", 1), ("R", "Right", -1)):
        m = V(sx, 1, 1)

        def X(*a):
            return V(*a) * m

        toes = [((0.083, -0.118, 0.022), (0.080, -0.182, 0.0175), 0.0170),
                ((0.108, -0.122, 0.019), (0.108, -0.172, 0.0130), 0.0118),
                ((0.127, -0.115, 0.018), (0.129, -0.160, 0.0122), 0.0110),
                ((0.143, -0.106, 0.017), (0.147, -0.144, 0.0115), 0.0102),
                ((0.156, -0.092, 0.016), (0.163, -0.125, 0.0108), 0.0095)]

        def sdf(P):
            d = sd_capsule(P, X(0.104, 0.012, 0.20), X(0.108, 0.014, 0.075), 0.035, 0.032)
            d = smin(d, sd_ellipsoid(P, X(0.108, 0.038, 0.040), (0.033, 0.035, 0.040)), 0.022)
            d = smin(d, sd_capsule(P, X(0.108, 0.025, 0.046), X(0.096, -0.095, 0.030), 0.035, 0.026), 0.022)
            d = smin(d, sd_capsule(P, X(0.112, 0.020, 0.036), X(0.141, -0.082, 0.022), 0.028, 0.020), 0.020)
            d = smin(d, sd_capsule(P, X(0.085, -0.104, 0.026), X(0.150, -0.085, 0.020), 0.0235, 0.017), 0.016)
            t = None
            for a, b, r in toes:
                s = sd_capsule(P, X(*a), X(*b), r, r * 0.92)
                t = s if t is None else np.minimum(t, s)
            d = smin(d, t, 0.006)
            return smax(d, 0.002 - P[..., 2], 0.006)  # flat sole

        lo, hi = X(0.05, -0.215, -0.01), X(0.20, 0.09, 0.22)
        v, f = polygonize(sdf, np.minimum(lo, hi), np.maximum(lo, hi), 0.0022)
        toe = 1 - smooth(-0.125, -0.095, v[:, 1])
        leg = smooth(0.075, 0.14, v[:, 2])
        skin.add(v, f, None, None, {f"{side}Toes": toe * (1 - leg), f"{side}Foot": (1 - toe) * (1 - leg), f"{side}LowerLeg": leg})


def build_eyes():
    p = part("Eyes", "eye")
    for S in "LR":
        c = EYE[S]
        nlat, nlon = 18, 24
        verts, uvs, faces = [], [], []
        for i in range(nlat):
            a = np.pi * i / (nlat - 1)
            for j in range(nlon + 1):
                b = 2 * np.pi * j / nlon
                # pole faces forward (-Y)
                q = V(np.sin(a) * np.cos(b), -np.cos(a), np.sin(a) * np.sin(b))
                verts.append(c + q * EYE_R)
                rr = a / np.pi
                uvs.append((0.5 + rr * np.cos(b), 0.5 + rr * np.sin(b)))
        r = nlon + 1
        for i in range(nlat - 1):
            for j in range(nlon):
                a = i * r + j
                faces.append((a, a + 1, a + r + 1, a + r))
        p.add(np.array(verts), faces, np.array(uvs), None, {"Head": 1})


# ====================================================================== CLOTHING
TZ = [0.905, 0.955, 1.01, 1.07, 1.16, 1.26, 1.34, 1.405, 1.45, 1.485, 1.525]
TA = [0.118, 0.140, 0.137, 0.116, 0.123, 0.148, 0.162, 0.166, 0.132, 0.070, 0.047]
TB = [0.082, 0.100, 0.097, 0.085, 0.092, 0.110, 0.114, 0.099, 0.081, 0.061, 0.049]


def torso_pt(z, ang, off=0.0):
    """ang: 0 = front, +pi/2 = character left."""
    a, b = np.interp(z, TZ, TA) + off, np.interp(z, TZ, TB) + off
    return V(a * np.sin(ang), 0.008 - b * np.cos(ang), z)


def torso_weights(v, t=None):
    z = v[:, 2]
    s1, s2, s3 = smooth(1.02, 1.10, z), smooth(1.15, 1.23, z), smooth(1.29, 1.36, z)
    w = {"Hips": 1 - s1, "Spine": s1 * (1 - s2), "Chest": s2 * (1 - s3), "UpperChest": s3}
    sh = smooth(0.09, 0.17, np.abs(v[:, 0])) * smooth(1.34, 1.43, z) * 0.55
    for k in w:
        w[k] = w[k] * (1 - sh)
    w["LeftShoulder"] = sh * (v[:, 0] > 0)
    w["RightShoulder"] = sh * (v[:, 0] < 0)
    return w


def wrinkle(freq, amp, seed):
    def f(t, th):
        p = np.stack([np.cos(th) * 3 + seed, np.sin(th) * 3, np.full_like(th, t * freq)], -1)
        return 1 + amp * (fbm(p, 3) - 0.5) * 2
    return f


def build_clothes():
    tunic = part("Tunic", "fabric")
    zs = np.linspace(TZ[0], TZ[-1], 46)
    path = np.array([(0, 0.008, z) for z in zs])

    def disp(t, th):
        base = wrinkle(14, 0.045, 1)(t, th)
        front = np.clip(-np.sin(th), 0, 1)
        return base * (1 + 0.018 * front * np.sin(th * 26) * (1 - smooth(0.75, 0.9, t)))

    add_tube(tunic, path, np.interp(zs, TZ, TA), np.interp(zs, TZ, TB), seg=72, disp=disp,
             weights=torso_weights, uvscale=(9, 9))

    legs = part("Leggings", "fabric")
    for S, side, sx in (("L", "Left", 1), ("R", "Right", -1)):
        m = V(sx, 1, 1)
        # sleeves
        ctrl = np.array([SHOULDER - ARM_DIR * 0.03 + V(-0.012, 0, -0.008), SHOULDER + ARM_DIR * 0.07,
                         SHOULDER + ARM_DIR * 0.17, ELBOW, ELBOW + ARM_DIR * 0.08, ELBOW + ARM_DIR * 0.18, WRIST - ARM_DIR * 0.028]) * m
        path = catmull(ctrl, 44)
        t = np.linspace(0, 1, 44)
        rad = np.interp(t, [0, .12, .35, .52, .66, .9, .95, 1], [.052, .052, .040, .037, .040, .030, .0355, .0325])

        def aw(v, tt, side=side):
            s = (v - SHOULDER * V(np.sign(v[0, 0]) or 1, 1, 1))
            s = s @ (ARM_DIR * V(1 if side == "Left" else -1, 1, 1))
            el = smooth(UPPER_LEN - 0.045, UPPER_LEN + 0.045, s)
            sh = 1 - smooth(-0.01, 0.06, s)
            return {f"{side}Shoulder": sh * 0.6, f"{side}UpperArm": (1 - el) * (1 - sh * 0.6), f"{side}LowerArm": el * (1 - sh * 0.6)}

        def sdisp(t, th, s=sx):
            elbow = np.exp(-((t - 0.52) / 0.09) ** 2)
            return wrinkle(22, 0.07, 3 + s)(t, th) * (1 + 0.09 * elbow * np.sin(t * 190 + np.sin(th * 2) * 2))

        add_tube(tunic, path, rad, seg=22, ref=(0, 1, 0), disp=sdisp, weights=aw, uvscale=(3, 9))

        # leather cord wraps on forearm
        lea = part("Leather_Wraps", "leather")
        d = ARM_DIR * m
        u, w = V(0, 1, 0), norm(np.cross(d, V(0, 1, 0)))
        for phase, turns, off in ((0.0, 3.2, 0.0), (2.6, -2.3, 0.01)):
            ss = np.linspace(0.07 + off, 0.215, 90)
            a = phase + (ss - ss[0]) / (ss[-1] - ss[0]) * turns * 2 * np.pi
            rr = np.interp(ss, [0, .12, .24], [.0415, .0395, .0325])
            pts = ELBOW * m + d * ss[:, None] + rr[:, None] * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * w)
            add_tube(lea, pts, 0.0032, seg=6, weights={f"{side}LowerArm": 1}, uvscale=(1, 20))

        # leggings
        ctrl = [HIPJ + V(-0.012, 0, 0.035), HIPJ + V(0.0, -0.002, -0.08), (HIPJ + KNEE) / 2, KNEE,
                (KNEE + ANKLE) / 2 + V(0, 0.012, 0.04), ANKLE + V(0, 0.002, 0.07)]
        path = catmull(np.array(ctrl) * m, 46)
        t = np.linspace(0, 1, 46)
        rad = np.interp(t, [0, .14, .35, .53, .66, .86, 1], [.072, .074, .058, .045, .047, .035, .037])

        def lw(v, tt, side=side):
            z = v[:, 2]
            hip = smooth(0.87, 0.985, z)
            kn = 1 - smooth(KNEE[2] - 0.05, KNEE[2] + 0.05, z)
            return {"Hips": hip * 0.85, f"{side}UpperLeg": (1 - hip * 0.85) * (1 - kn), f"{side}LowerLeg": kn * (1 - hip * 0.85)}

        def ldisp(t, th, s=sx):
            knee = np.exp(-((t - 0.53) / 0.07) ** 2)
            return wrinkle(18, 0.045, 9 + s)(t, th) * (1 + 0.05 * knee * np.sin(t * 210 + th))

        add_tube(legs, path, rad, seg=28, disp=ldisp, weights=lw, color=(0.78, 0.82, 0.78), uvscale=(4, 9))


def build_greaves():
    g = part("Greaves", "bark")
    lea = part("Leather_Wraps", "leather")
    for S, side, sx in (("L", "Left", 1), ("R", "Right", -1)):
        m = V(sx, 1, 1)
        seg, rows = 48, 30
        th = np.linspace(0, 2 * np.pi, seg + 1)
        front = np.clip(-np.sin(th), 0, 1)  # -Y
        side_ = np.abs(np.cos(th))
        jag = fbm(np.stack([np.cos(th) * 7, np.sin(th) * 7, np.full_like(th, sx)], -1), 3) - 0.5
        jag -= jag[0] * (th == th[-1])
        jag[-1] = jag[0]

        def axis(z):
            x = np.interp(z, [0.08, 0.3, 0.52], [0.107, 0.106, 0.102])
            y = np.interp(z, [0.08, 0.2, 0.36, 0.52], [0.014, 0.017, 0.016, -0.004])
            return x, y

        def shell(zlo, zhi, rfun, shade, rows=rows, name=g):
            verts, uvs, col = [], [], []
            for i in range(rows):
                t = i / (rows - 1)
                z = zlo + (zhi - zlo) * t
                x, y = axis(z)
                r = rfun(t, z)
                ring = np.stack([sx * x + np.cos(th) * r, y + np.sin(th) * r, z], 1)
                verts.append(ring)
                uvs.append(np.stack([th / (2 * np.pi) * 4, z * 8], 1))
                col.append(np.full((seg + 1, 3), shade) * (0.8 + 0.4 * smooth(0.82, 1, np.abs(t - 0.5) * 2))[..., None])
            verts = np.concatenate(verts)
            faces = []
            r_ = seg + 1
            for i in range(rows - 1):
                for j in range(seg):
                    a = i * r_ + j
                    faces.append((a, a + 1, a + r_ + 1, a + r_))
            name.add(verts, faces, np.concatenate(uvs), np.concatenate(col), {f"{side}LowerLeg": 1})

        legr = lambda z: np.interp(z, [0.1, 0.16, 0.28, 0.40, 0.50, 0.55], [.045, .041, .050, .053, .056, .060])
        ztop = 0.415 + 0.125 * front ** 3 + 0.035 * side_ ** 6 + jag * 0.012
        zbot = 0.122 + jag * 0.055
        shell(zbot, ztop, lambda t, z: legr(z) * (1 + 0.05 * (fbm(np.stack([np.cos(th) * 3, np.sin(th) * 3, z * 30], -1), 3) - 0.5) * 2), 1.0)
        # folded-over pointed cuff
        shell(ztop - 0.085 - 0.03 * front ** 4, ztop + 0.006, lambda t, z: legr(z) + 0.011 - 0.003 * t + 0.008 * t ** 4, 1.12, rows=10)
        # ragged ankle cuff
        shell(0.112 + jag * 0.05, 0.168 + jag * 0.02, lambda t, z: 0.049 - 0.004 * t, 0.9, rows=6)
        # crossing laces
        for phase, turns in ((-np.pi / 2, 2.0), (-np.pi / 2, -2.0)):
            z = np.linspace(0.165, 0.385, 90)
            a = phase + (z - z[0]) / (z[-1] - z[0]) * turns * 2 * np.pi
            x, y = axis(z)
            r = legr(z) * 1.04 + 0.004
            pts = np.stack([sx * x + np.cos(a) * r, y + np.sin(a) * r, z], 1)
            add_tube(lea, pts, 0.0033, seg=6, weights={f"{side}LowerLeg": 1}, uvscale=(1, 20))
        for zz in (0.385, 0.165):
            a = np.linspace(0, 2 * np.pi, 40)
            x, y = axis(zz)
            r = legr(zz) * 1.04 + 0.006
            pts = np.stack([sx * x + np.cos(a) * r, y + np.sin(a) * r, zz + 0.004 * np.sin(a * 2)], 1)
            add_tube(lea, pts, 0.0038, seg=6, weights={f"{side}LowerLeg": 1}, uvscale=(1, 20))


# ====================================================================== ARMOUR
def add_leaf(p, root, down, out, length, width, weights, tint, **kw):
    v, f, uv, shade = leaf(root, down, out, length, width, **kw)
    off = R.random(2)
    p.add(v, f, uv + off, np.outer(shade, tint), weights)  # uniform weight per scale = rigid plate


def tint():
    k = 0.82 + R.random() * 0.36
    return np.array([k * (0.96 + R.random() * 0.1), k, k * (0.9 + R.random() * 0.12)])


def build_tassets():
    p = part("Armor_Tassets", "scale")
    names = ["tasset_F_L", "tasset_S_L", "tasset_B_L", "tasset_B_R", "tasset_S_R", "tasset_F_R"]
    angs = np.radians([38, 92, 146, 214, 268, 322])
    for row in range(7):
        z = 1.025 - row * 0.040
        a = 0.146 + row * 0.0085
        b = 0.108 + row * 0.0095
        count = 30
        for c in range(count):
            phi = 2 * np.pi * (c + 0.5 * (row % 2)) / count
            # front split: lower rows open slightly between the legs
            fr = np.cos(phi)
            if row >= 6 and (fr > 0.9 or fr < -0.95):
                continue
            root = V(a * np.sin(phi), 0.01 - b * np.cos(phi), z + R.random() * 0.006)
            out = norm(V(np.sin(phi) / a, -np.cos(phi) / b, 0))
            d = (phi - angs + np.pi) % (2 * np.pi) - np.pi
            w = np.clip(1 - np.abs(d) / np.radians(56), 0, 1)
            w /= w.sum()
            swing = float(smooth(-0.2, 3.8, row))
            weights = {"Hips": 1 - swing}
            for n, ww in zip(names, w):
                weights[n] = swing * ww
            add_leaf(p, root, V(0, 0, -1) + out * 0.1, out, 0.068 + 0.012 * (row == 6), 0.041, weights,
                     tint() * (1.02 - row * 0.025), lift=0.04 + 0.02 * R.random(), cup=0.3)


def build_pauldrons():
    p = part("Armor_Pauldrons", "scale")
    base = part("Armor_Trim", "bark")
    for S, side, sx in (("L", "Left", 1), ("R", "Right", -1)):
        m = V(sx, 1, 1)
        a = ARM_DIR * m
        u = V(0.707 * sx, 0, 0.707)
        f = V(0, -1, 0)
        C = SHOULDER * m

        def surf(s, phi):
            R_ = np.interp(s, [-0.055, -0.03, 0.01, 0.06, 0.12], [.032, .074, .088, .079, .060])
            n = u * np.cos(phi) + f * np.sin(phi)
            return C + a * s + n * R_ + u * 0.004, norm(n - a * np.interp(s, [-0.055, -0.01, 0.05, 0.12], [1.3, 0.35, 0, -0.1]))

        def weights(s):
            k = smooth(-0.05, 0.04, s)
            return {f"{side}Shoulder": float(1 - k), f"{side}UpperArm": float(k)}

        # under-plate
        ss, ph = np.linspace(-0.055, 0.105, 12), np.linspace(-2.2, 2.2, 25)
        verts = np.array([surf(s, q)[0] - surf(s, q)[1] * 0.004 for s in ss for q in ph])
        faces = [(i * 25 + j, i * 25 + j + 1, i * 25 + j + 26, i * 25 + j + 25) for i in range(11) for j in range(24)]
        if sx > 0:
            faces = [fc[::-1] for fc in faces]
        w = np.repeat(smooth(-0.05, 0.04, ss), 25)
        base.add(verts, faces, np.stack([verts[:, 1] * 9, verts[:, 2] * 9], 1), (0.95, 0.95, 0.95),
                 {f"{side}Shoulder": 1 - w, f"{side}UpperArm": w})
        for row in range(7):
            s = -0.042 + row * 0.0205
            count = 14
            for c in range(count):
                phi = -1.95 + 3.9 * (c + 0.5 * (row % 2)) / count
                pt, n = surf(s, phi)
                add_leaf(p, pt + n * 0.001 * row, a + V(0, 0, -0.1), n, 0.035, 0.029, weights(s), tint() * 1.12,
                         lift=0.05, cup=0.4, thick=0.0022)
        # raised leaf-shaped rim
        for s, rad in ((0.112, 0.0065), (-0.05, 0.005)):
            phis = np.linspace(-2.1, 2.1, 40)
            pts = np.array([surf(s - 0.012 * np.cos(q * 3) * (s > 0), q)[0] + surf(s, q)[1] * 0.006 for q in phis])
            add_tube(base, pts, rad, seg=8, weights=weights(s), color=(1.25, 1.22, 1.05), uvscale=(1, 12))
        # outer crest leaves flaring over the shoulder
        for k, (phi, ln) in enumerate(((0.0, 0.085), (-0.55, 0.07), (0.55, 0.07))):
            pt, n = surf(-0.02, phi)
            add_leaf(base, pt + n * 0.012, a + n * 0.35, n, ln, 0.045, weights(-0.02), np.array([1.15, 1.18, 1.0]),
                     lift=0.3, cup=0.5, thick=0.004)


def build_torso_armor():
    tr = part("Armor_Trim", "bark")
    lea = part("Leather_Wraps", "leather")
    sc = part("Armor_Pauldrons", "scale")
    # high swept collar / back mantle
    na, nz = 41, 10
    angs = np.linspace(np.radians(62), np.radians(298), na)
    for layer, off, shade in ((0, 0.012, 1.0), (1, 0.019, 1.15)):
        verts = []
        for i, ang in enumerate(angs):
            u = i / (na - 1)
            side = np.sin(ang) ** 2
            top = 1.515 + 0.055 * np.exp(-((abs(u - 0.5) - 0.27) / 0.09) ** 2) + 0.012 * np.sin(u * 37) - layer * 0.03
            bot = 1.40 - 0.09 * np.exp(-((u - 0.5) / 0.16) ** 2) - layer * 0.012
            for j in range(nz):
                t = j / (nz - 1)
                z = bot + (top - bot) * t
                q = torso_pt(min(z, 1.46), ang, off + 0.022 * t ** 2)
                q[2] = z
                if z > 1.46:
                    k = (z - 1.46) / 0.11
                    q[0] = q[0] * (1 - k) + 0.135 * np.sin(ang) * k
                    q[1] = q[1] * (1 - k) + (0.008 - 0.105 * np.cos(ang)) * k
                verts.append(q)
        verts = np.array(verts)
        faces = [(i * nz + j, (i + 1) * nz + j, (i + 1) * nz + j + 1, i * nz + j + 1) for i in range(na - 1) for j in range(nz - 1)]
        tr.add(verts, faces, np.stack([verts[:, 0] * 9, verts[:, 2] * 9], 1), (shade,) * 3, torso_weights(verts))
        if layer == 0:
            edge = verts[np.arange(na) * nz + nz - 1]
            add_tube(tr, edge, 0.0058, seg=8, weights=lambda v, t: torso_weights(v), color=(1.45, 1.4, 1.15), uvscale=(1, 12))
    # crossed lapels
    for sx in (1, -1):
        zz = np.linspace(1.475, 1.085, 30)
        aa = np.interp(zz, [1.085, 1.2, 1.34, 1.475], [-0.28, 0.02, 0.34, 0.62]) * sx
        pts = np.array([torso_pt(z, q, 0.004 + (sx > 0) * 0.002) for z, q in zip(zz, aa)])
        add_tube(tr, pts, 0.014, 0.0045, seg=10, weights=lambda v, t: torso_weights(v), color=(1.2, 1.2, 1.0), uvscale=(1, 10), ref=(1, 0, 0))
    # leaf-scale side cuirass
    for row in range(5):
        z = 1.30 - row * 0.043
        for sx in (1, -1):
            for c in range(5):
                ang = sx * (0.95 + c * 0.22 + 0.11 * (row % 2))
                root = torso_pt(z, ang, 0.004)
                out = norm(V(np.sin(ang), -np.cos(ang), 0))
                w = {k: float(v[0]) for k, v in torso_weights(root[None]).items()}
                add_leaf(sc, root, V(0, 0, -1), out, 0.055, 0.034, w, tint() * 0.95, lift=0.03)
    # leaves down the upper back
    for row in range(4):
        z = 1.385 - row * 0.05
        for c in range(5 - row):
            ang = np.pi + (c - (4 - row) / 2) * 0.33
            root = torso_pt(z, ang, 0.014)
            out = norm(V(np.sin(ang), -np.cos(ang), 0))
            w = {k: float(v[0]) for k, v in torso_weights(root[None]).items()}
            add_leaf(sc, root, V(0, 0, -1), out, 0.075, 0.05, w, tint(), lift=0.08, cup=0.45)
    # layered waist sash
    wrap = part("Leather_Sash", "leather")
    for i, (z, h, off, tilt, shade) in enumerate(((1.035, 0.016, 0.022, 0.008, 1.0), (1.058, 0.011, 0.017, -0.012, 0.75),
                                                  (1.078, 0.013, 0.013, 0.01, 1.15), (1.097, 0.008, 0.011, -0.006, 0.85))):
        a = np.linspace(0, 2 * np.pi, 73)
        pts = np.array([torso_pt(z + tilt * np.sin(q), q, off) for q in a])
        add_tube(wrap, pts, h, 0.006, seg=8, ref=(0, 0, 1), caps=False, weights=lambda v, t: torso_weights(v), color=(shade,) * 3, uvscale=(1, 9))
    knot = torso_pt(1.05, 0.55, 0.034)
    ball(wrap, knot, 0.019, {"Hips": 1}, squash=(1.2, 0.8, 1))
    for dx, ln in ((-0.012, 0.20), (0.016, 0.15)):
        pts = catmull([knot, knot + V(dx, -0.016, -0.05), knot + V(dx * 1.8, -0.028, -ln * 0.65), knot + V(dx * 2, -0.035, -ln)], 16)
        add_tube(wrap, pts, np.linspace(0.008, 0.006, 16), np.full(16, 0.0025), seg=8, weights={"Hips": 0.5, "tasset_F_L": 0.5}, uvscale=(1, 9))
    # amulet: chain, gold bezel and gem
    gold = part("Gold", "gold")
    for sx in (1, -1):
        zz = np.linspace(1.487, 1.345, 24)
        aa = sx * np.interp(zz, [1.345, 1.38, 1.44, 1.487], [0.02, 0.2, 0.55, 0.9])
        pts = np.array([torso_pt(z, q, 0.0115) for z, q in zip(zz, aa)])
        add_tube(gold, pts, 0.0026, seg=6, weights=lambda v, t: torso_weights(v), uvscale=(1, 30))
    c = torso_pt(1.33, 0, 0.016)
    a = np.linspace(0, 2 * np.pi, 33)
    ring = c + np.stack([np.cos(a) * 0.018, np.zeros_like(a), np.sin(a) * 0.025], 1)
    add_tube(gold, ring, 0.0042, seg=8, caps=False, ref=(0, 1, 0), weights={"UpperChest": 1})
    gem = part("Gem", "gem")
    pts = [c + V(0.014, 0, 0), c + V(0, 0, 0.021), c + V(-0.014, 0, 0), c + V(0, 0, -0.021), c + V(0, -0.010, 0), c + V(0, 0.004, 0)]
    faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (1, 0, 5), (2, 1, 5), (3, 2, 5), (0, 3, 5)]
    gem.add(np.array(pts), faces, None, None, {"UpperChest": 1})


# ====================================================================== HAIR
def hair_w(chain, n_bones, start=0.2):
    def f(v, t):
        w = {"Head": 1 - smooth(start, start + 0.22, t)}
        pos = np.clip((t - start) / (1 - start), 0, 0.999) * n_bones
        for i in range(n_bones):
            k = np.clip(1 - np.abs(pos - (i + 0.5)), 0, 1)
            if i == 0:
                k = np.where(pos < 0.5, 1, k)
            if i == n_bones - 1:
                k = np.where(pos > n_bones - 0.5, 1, k)
            w[f"{chain}_{i + 1}"] = k * (1 - w["Head"])
        return w
    return f


def strand(p, ctrl, r0, weights, shade, n=16, seg=5, r1=0.0006):
    path = catmull(ctrl, n)
    t = np.linspace(0, 1, n)
    rad = np.interp(t, [0, 0.12, 0.6, 1], [r0 * 0.22, r0, r0 * 0.72, r1])

    def groove(tt, th):
        return 1 + 0.16 * np.sin(th * 3 + tt * 14)

    col = np.array([shade * 0.98, shade, shade * 0.9])
    add_tube(p, path, rad, rad * 0.72, seg=seg, disp=groove, weights=weights, color=col, uvscale=(1, 7))


CR = V(0, 0.012, 1.687)
RAD = V(0.073, 0.092, 0.089)


def scalp(theta, phi, off=0.004):
    """theta: azimuth (0 front, pi/2 left); phi: elevation."""
    d = V(np.sin(theta) * np.cos(phi), -np.cos(theta) * np.cos(phi), np.sin(phi))
    return CR + d * (RAD + off), d


def hairline(y):
    return np.interp(y, [-0.09, -0.066, -0.035, -0.005, 0.03, 0.07, 0.11], [1.747, 1.737, 1.716, 1.695, 1.668, 1.625, 1.615])


def build_hair():
    p = part("Hair", "hair")
    # scalp cap
    nt, np_ = 64, 34
    verts = []
    for i in range(nt + 1):
        th = 2 * np.pi * i / nt
        lo = -0.75
        for ph in np.linspace(1.55, lo, 60):
            q, _ = scalp(th, ph, 0.0045)
            if q[2] < hairline(q[1]):
                break
            lo = ph
        for ph in np.linspace(np.pi / 2, lo, np_):
            q, d = scalp(th, ph, 0.0045 + 0.0035 * vnoise(V(th * 14, ph * 5, 0)))
            verts.append(q)
    verts = np.array(verts)
    faces = [(i * np_ + j, i * np_ + j + 1, (i + 1) * np_ + j + 1, (i + 1) * np_ + j) for i in range(nt) for j in range(np_ - 1)]
    p.add(verts, faces, np.stack([verts[:, 0] * 14, verts[:, 2] * 5 + verts[:, 1] * 8], 1), (0.75, 0.78, 0.68), {"Head": 1})

    # swept-back locks
    for k in range(230):
        if k < 70:   # from the hairline: a swept-up quiff
            th = R.uniform(-1.05, 1.05)
            ph = 0.66 + R.random() * 0.12
        else:
            th = R.uniform(-np.pi, np.pi)
            ph = R.uniform(0.35, 1.45)
            if abs(th) < 1.0 and ph < 0.75:
                ph += 0.4
        q0, d = scalp(th, ph, 0.002)
        sx = np.sign(q0[0]) if abs(q0[0]) > 0.012 else 0
        lift = 0.011 + R.random() * 0.022 + (0.006 if k < 70 else 0)
        back = 0.09 + R.random() * 0.085
        q1 = q0 + d * lift + V(0.014 if k < 70 else 0, 0.046 if k < 70 else 0.038, 0.008 if k < 70 else 0.004)
        q2 = V(q0[0] * 0.92 + sx * 0.012, max(q0[1], -0.02) + back * 0.75, q0[2] + R.uniform(-0.012, 0.024))
        for q in (q1, q2):  # keep outside the skull
            e = (q - CR) / (RAD + 0.01)
            le = np.linalg.norm(e)
            if le < 1:
                q[:] = CR + (q - CR) / le
        q3 = q2 + V(q0[0] * 0.25 + R.uniform(-0.018, 0.018), 0.045 + R.random() * 0.045, R.uniform(-0.045, 0.03))
        if abs(q0[0]) > 0.045 and q0[2] < 1.73:
            q2[2] -= 0.03
            q3[2] -= 0.07
            q3[0] = sx * max(abs(q3[0]), 0.085)
            q2[0] = sx * max(abs(q2[0]), 0.092)
        chain = "hair_back" if abs(q3[0]) < 0.06 or q3[2] > 1.66 else ("hair_L" if q3[0] > 0 else "hair_R")
        curl = q3 + V(R.uniform(-0.015, 0.015), 0.022, R.uniform(0.0, 0.028))
        strand(p, [q0, q1, q2, q3, curl], 0.0052 + R.random() * 0.0035, hair_w(chain, 3, 0.45), 0.8 + R.random() * 0.42, n=17)

    # long wind-swept vine tips flicking out behind the head
    for k in range(22):
        sx = -1 if k % 2 else 1
        th = sx * R.uniform(0.5, 2.6)
        q0, d = scalp(th, R.uniform(0.55, 1.25), 0.006)
        e = V(sx * R.uniform(0.02, 0.09), 0.17 + R.random() * 0.10, 1.69 + R.uniform(-0.04, 0.09))
        mid = (q0 + e) / 2 + V(sx * 0.02, 0, 0.03)
        curl = e + V(R.uniform(-.02, .02), 0.035, R.uniform(-0.01, 0.04))
        strand(p, [q0, q0 + d * 0.028 + V(0, 0.03, 0), mid, e, curl], 0.0045, hair_w("hair_back" if abs(e[0]) < 0.05 else ("hair_L" if sx > 0 else "hair_R"), 3, 0.4),
               0.9 + R.random() * 0.35, n=20)

    # vine cheek guards: thick locks framing the face down to the jaw
    for sx in (1, -1):
        base = [[(0.054, -0.060, 1.743), (0.078, -0.052, 1.705), (0.069, -0.057, 1.652), (0.069, -0.050, 1.607), (0.052, -0.074, 1.573), (0.026, -0.090, 1.560)],
                [(0.066, -0.034, 1.735), (0.083, -0.030, 1.690), (0.074, -0.035, 1.640), (0.073, -0.026, 1.592), (0.062, -0.045, 1.557), (0.036, -0.075, 1.541)],
                [(0.050, -0.066, 1.745), (0.070, -0.066, 1.715), (0.068, -0.068, 1.668), (0.060, -0.066, 1.630), (0.064, -0.058, 1.605)],
                [(0.070, -0.012, 1.722), (0.083, -0.014, 1.662), (0.080, -0.010, 1.600), (0.085, -0.020, 1.545), (0.076, -0.045, 1.510), (0.085, -0.066, 1.502)]]
        for i, ctrl in enumerate(base):
            for j in range(4):
                jit = R.normal(0, 0.0042, (len(ctrl), 3))
                jit[0] *= 0.3
                pts = np.array(ctrl) + jit
                pts[:, 0] *= sx
                strand(p, pts, 0.0050 - 0.0004 * j, {"Head": 1}, 0.85 + R.random() * 0.35, n=22)
        # loose side tresses falling behind the ears
        ch = "hair_L" if sx > 0 else "hair_R"
        for j in range(10):
            jit = R.normal(0, 0.007, 3)
            ctrl = np.array([(0.060, 0.045, 1.700), (0.085, 0.078, 1.645), (0.098, 0.090, 1.585), (0.110, 0.10, 1.535), (0.098, 0.12, 1.49)]) + jit
            ctrl[0] -= jit
            ctrl[:, 0] *= sx
            strand(p, ctrl, 0.0055, hair_w(ch, 3, 0.2), 0.75 + R.random() * 0.35, n=18)

    # braid down the back
    base = catmull([(0, 0.085, 1.665), (0, 0.130, 1.60), (0, 0.158, 1.50), (0, 0.166, 1.40), (0, 0.170, 1.30), (0, 0.180, 1.24)], 70)
    t = np.linspace(0, 1, 70)
    amp = np.interp(t, [0, .1, .8, 1], [.012, .019, .012, .002])
    for k in range(3):
        a = t * np.pi * 2 * 5.5 + k * 2 * np.pi / 3
        pts = base + np.stack([np.sin(a) * amp, np.sin(2 * a) * amp * 0.45, np.zeros_like(a)], 1)
        add_tube(p, pts, np.interp(t, [0, .8, 1], [.0125, .0085, .002]), seg=8, weights=hair_w("braid", 4, 0.08),
                 color=np.array([0.95, 1.0, 0.88]) * (0.9 + 0.1 * k), uvscale=(1, 7))
    lea = part("Leather_Wraps", "leather")
    a = np.linspace(0, 4 * np.pi, 40)
    ring = base[60] + np.stack([np.cos(a) * 0.015, np.sin(a) * 0.015, a * 0.0012], 1)
    add_tube(lea, ring, 0.0035, seg=6, ref=(0, 0, 1), weights={"braid_4": 1})
    for k in range(9):
        q0 = base[66]
        strand(p, [q0, q0 + V(R.uniform(-.02, .02), .02, -.04), q0 + V(R.uniform(-.045, .045), R.uniform(.02, .06), -R.uniform(.07, .12))],
               0.004, {"braid_4": 1}, 0.9 + R.random() * 0.2, n=12)

    # eyebrows
    brows = part("Brows", "hair")
    for sx in (1, -1):
        for k in range(22):
            u = k / 21
            x = 0.010 + u * 0.040
            z = 1.6825 + 0.0062 * np.sin(u * 2.0) + 0.0075 * u + 0.0015 * R.random()
            y = -0.0905 + 0.022 * u ** 2
            strand(brows, [(sx * x, y + 0.002, z - 0.0022), (sx * (x + 0.007), y + 0.0003, z), (sx * (x + 0.015), y + 0.006, z + 0.0022 + 0.001 * u)],
                   0.00170, {"Head": 1}, 0.52, n=6, seg=4, r1=0.0002)

    # gold brow circlet with leaf points
    gold = part("Gold", "gold")
    a = np.linspace(-np.pi, np.pi, 121)
    for dz, rr in ((0.0, 0.0024), (0.0065, 0.0016)):
        z = 1.7175 - 0.0135 * np.exp(-(a / 0.22) ** 2) + dz + 0.0025 * np.sin(a * 9) * (dz > 0) - 0.02 * smooth(1.5, 3.1, np.abs(a))
        k = np.sqrt(np.clip(1 - ((z - CR[2]) / RAD[2]) ** 2, 0.3, 1))
        pts = np.stack([np.sin(a) * (RAD[0] * k + 0.0065), CR[1] - np.cos(a) * (RAD[1] * k + 0.0062), z], 1)
        add_tube(gold, pts, rr, seg=8, weights={"Head": 1}, ref=(0, 0, 1), uvscale=(1, 30))
    c = V(0, -0.0855, 1.708)
    for dx, dz, ln in ((0, -1, 0.017), (0, 1, 0.022), (0.8, 0.45, 0.022), (-0.8, 0.45, 0.022)):
        add_leaf(gold, c + V(0, -0.001, 0), V(dx, 0.15, dz), V(0, -1, 0), ln, 0.009, {"Head": 1}, np.ones(3), thick=0.002, lift=-0.02)
    ball(part("Gem", "gem"), c + V(0, -0.004, 0), 0.0042, {"Head": 1})


# ====================================================================== GEAR
def blade_mesh(p, a, b, width, thick, normal, weights, color=None):
    d = norm(b - a)
    n = norm(normal - d * np.dot(normal, d))
    s = np.cross(d, n)
    L = np.linalg.norm(b - a)
    rings = [(0, 1.0), (0.1, 1.04), (0.6, 0.86), (0.86, 0.66), (1.0, 0.02)]
    verts = []
    for t, w in rings:
        c = a + d * (t * L)
        hw = width * w / 2
        verts += [c + s * hw, c + n * thick * w / 2, c - s * hw, c - n * thick * w / 2]
    faces = []
    for i in range(len(rings) - 1):
        for j in range(4):
            x, y = i * 4 + j, i * 4 + (j + 1) % 4
            faces.append((x, y, y + 4, x + 4))
    faces.append((3, 2, 1, 0))
    verts = np.array(verts)
    p.add(verts, faces, np.stack([verts @ s * 8, verts @ d * 3], 1), color, weights)


def hilt(prefix, a, d, weights, glen=0.13):
    """a = guard centre, d = direction from guard to pommel."""
    lea, gold = part(prefix + "_Grip", "leather"), part(prefix + "_Fittings", "gold")
    d = norm(d)
    s = norm(np.cross(d, V(1, 0, 0)))
    add_tube(lea, np.array([a + d * t for t in np.linspace(0, glen, 8)]), 0.0125, 0.0105, seg=10, weights=weights, uvscale=(1, 12))
    hel = np.array([a + d * (t * glen) + (np.cos(t * 50) * s + np.sin(t * 50) * np.cross(d, s)) * 0.0128 for t in np.linspace(0.05, 0.95, 90)])
    add_tube(lea, hel, 0.0022, seg=5, weights=weights, color=(0.6, 0.6, 0.6))
    g = catmull([a + s * 0.065 - d * 0.02, a + s * 0.03, a, a - s * 0.03, a - s * 0.065 - d * 0.02], 20)
    add_tube(gold, g, np.interp(np.linspace(0, 1, 20), [0, .5, 1], [.004, .011, .004]), seg=10, weights=weights, color=(0.75, 0.7, 0.55))
    ball(gold, a + d * (glen + 0.012), 0.017, weights, color=(0.75, 0.7, 0.55))


def build_gear():
    hipw = {"scabbard": 1}
    m = V(0.178, -0.055, 1.052)
    d = norm(V(0.07, 0.62, -0.775))
    end = m + d * 0.66
    sh = part("Scabbard", "leather")
    path = np.array([m + d * t + V(0, 0, -0.014 * np.sin(t / 0.66 * np.pi)) for t in np.linspace(0, 0.66, 24)])
    add_tube(sh, path, np.interp(np.linspace(0, 1, 24), [0, .9, 1], [.026, .019, .008]), np.full(24, 0.0125), seg=14, ref=(1, 0, 0),
             weights=hipw, color=(0.62, 0.55, 0.5), uvscale=(1, 5))
    gold = part("Scabbard_Fittings", "gold")
    for t, r in ((0.012, 0.029), (0.18, 0.027), (0.62, 0.021)):
        add_tube(gold, np.array([m + d * (t + k) for k in (0, 0.012, 0.024)]), r, 0.0148, seg=14, weights=hipw, color=(0.55, 0.52, 0.36))
    lea = part("Leather_Sash", "leather")
    for t in (0.04, 0.2):
        add_tube(lea, catmull([m + d * t + V(-0.004, 0, 0.02), V(0.168, -0.02 + t * 0.25, 1.05), V(0.140, 0.0 + t * 0.2, 1.07)], 12), 0.0065, 0.0035,
                 seg=8, weights={"Hips": 1})
    vine = part("Scabbard_Vines", "hair")
    for k in range(7):
        q = end - d * 0.02
        strand(vine, [q, q + d * 0.045 + V(*R.normal(0, .012, 3)), q + d * R.uniform(.06, .1) + V(R.uniform(-.03, .03), R.uniform(-.03, .02), -R.uniform(.0, .06))],
               0.0048, hipw, 0.85 + R.random() * 0.3, n=10)
    for off in (0.1, 0.34):  # binding vines
        tt = np.linspace(0, 1, 60)
        s = norm(np.cross(d, V(1, 0, 0)))
        pts = np.array([m + d * (off + t * 0.11) + V(1, 0, 0) * np.cos(t * 22) * 0.016 + s * np.sin(t * 22) * 0.028 for t in tt])
        add_tube(vine, pts, 0.0028, seg=5, weights=hipw)
    hilt("Scabbard", m, -d, hipw, 0.125)

    # back-mounted blade: hilt at lower back, bare point rising over the right shoulder
    bw = {"UpperChest": 0.7, "Chest": 0.3}
    a, b = V(0.075, 0.185, 1.155), V(-0.265, 0.075, 1.755)
    dd = norm(b - a)
    blade_mesh(part("BackBlade", "steel"), a, b, 0.038, 0.008, V(0, 1, 0), bw)
    sheath = part("BackBlade_Sheath", "leather")
    add_tube(sheath, np.array([a + dd * t for t in np.linspace(0, 0.36, 10)]), 0.024, 0.010, seg=12, ref=(1, 0, 0), weights=bw, color=(0.7, 0.62, 0.55))
    hilt("BackBlade", a, -dd, bw, 0.12)


def build_fx():
    p = part("FX_Tendrils", "fx")
    for side, sx in (("Left", 1), ("Right", -1)):
        m = V(sx, 1, 1)
        d, n = ARM_DIR * m, PALM_N * m
        s = V(0, 1, 0)
        c = WRIST * m + d * 0.065 + n * 0.028
        for k in range(9):
            a0 = k / 9 * 2 * np.pi
            tt = np.linspace(0, 1, 34)
            rad = 0.022 + 0.035 * R.random()
            h = 0.075 + R.random() * 0.075
            tw = R.uniform(1.6, 3.4) * (1 if k % 2 else -1)
            pts = np.array([c + (np.cos(a0 + t * tw) * d + np.sin(a0 + t * tw) * s) * (rad * (0.45 + 0.8 * np.sin(t * 2.6)) + 0.008 * np.sin(t * 17 + k))
                            + n * (-0.012 + h * t ** 1.3 + 0.01 * np.sin(t * 13 + k)) for t in tt])
            add_tube(p, pts, np.interp(tt, [0, .2, 1], [.001, .0033, .0004]), seg=6, weights={f"{side}Hand": 1}, uvscale=(1, 1))
        # binding rings around wrist and fingers
        for off, r, ph in ((-0.012, 0.040, 0), (0.055, 0.056, 2.2)):
            a = np.linspace(0, 2 * np.pi * 1.7, 60)
            pts = np.array([WRIST * m + d * (off + 0.012 * q / 6 + 0.006 * np.sin(q * 5)) + (np.cos(q + ph) * s + np.sin(q + ph) * n) * r for q in a])
            add_tube(p, pts, np.interp(np.linspace(0, 1, 60), [0, .3, 1], [.0004, .0024, .0004]), seg=5, weights={f"{side}Hand": 1}, uvscale=(1, 1))


def build_all():
    build_skin()
    build_eyes()
    build_clothes()
    build_greaves()
    build_tassets()
    build_pauldrons()
    build_torso_armor()
    build_hair()
    build_gear()
    build_fx()
    return PARTS


# ====================================================================== MODULAR PROPS
def build_props():
    """Weapons positioned at the rest-pose sockets; attach them to the matching socket bone."""
    out = {}

    def grp(name, socket):
        out[name] = {"socket": socket, "parts": {}}

        def get(mat):
            d = out[name]["parts"]
            if mat not in d:
                d[mat] = Part(f"{name}_{mat}")
                d[mat].material = mat
            return d[mat]
        return get

    sock = {k: BONES[k][0] for k in ("hand_L", "hand_R")}
    F = V(0, -1, 0)  # grip axis (thumb side)
    N = {"L": PALM_N, "R": PALM_N * V(-1, 1, 1)}
    D = {"L": ARM_DIR, "R": ARM_DIR * V(-1, 1, 1)}

    def rod(p, a, b, r, seg=10, color=None, rb=None):
        add_tube(p, np.array([a + (b - a) * t for t in np.linspace(0, 1, 6)]), r, rb, seg=seg, color=color, ref=(1, 0, 0.3))

    for S in "LR":
        g = grp(f"sword_{S}", f"hand_{S}")
        c = sock[f"hand_{S}"]
        rod(g("leather"), c - F * 0.075, c + F * 0.05, 0.0125)
        rod(g("gold"), c + F * 0.055 - N[S] * 0.06, c + F * 0.055 + N[S] * 0.06, 0.008)
        ball(g("gold"), c - F * 0.085, 0.016, None)
        blade_mesh(g("steel"), c + F * 0.06, c + F * 0.70, 0.045, 0.009, np.cross(F, N[S]), None)

    g = grp("shield", "hand_L")
    c = sock["hand_L"]
    out_n = -N["L"]
    u, w = F, norm(np.cross(out_n, F))
    ce = c + out_n * 0.055

    def disc(p, r, dome, off, col, leaves=1.0):
        nr, na = 8, 40
        verts = [ce + out_n * (off + dome * (1 - (i / (nr - 1)) ** 2)) + (np.cos(a) * u + np.sin(a) * w * 0.86) * r * max(i / (nr - 1), 0.001)
                 for i in range(nr) for a in np.linspace(0, 2 * np.pi, na)]
        faces = [(i * na + j, (i + 1) * na + j, (i + 1) * na + j + 1, i * na + j + 1) for i in range(nr - 1) for j in range(na - 1)]
        verts = np.array(verts)
        p.add(verts, faces, np.stack([verts @ u * 4, verts @ w * 4], 1), col)

    disc(g("bark"), 0.21, 0.035, 0, (1.1, 1.1, 0.95))
    a = np.linspace(0, 2 * np.pi, 60)
    add_tube(g("gold"), np.array([ce + (np.cos(q) * u + np.sin(q) * w * 0.86) * 0.21 for q in a]), 0.010, seg=8, color=(0.6, 0.55, 0.4), ref=tuple(out_n))
    for k in range(8):
        q = k / 8 * 2 * np.pi
        dr = np.cos(q) * u + np.sin(q) * w * 0.86
        add_leaf(g("scale"), ce + out_n * 0.04 + dr * 0.035, dr, out_n, 0.13, 0.065, None, np.array([1.1, 1.15, 0.95]), lift=-0.08)
    ball(g("gold"), ce + out_n * 0.045, 0.028, None)
    rod(g("leather"), c - F * 0.07, c + F * 0.07, 0.011)

    g = grp("bow", "hand_L")
    c = sock["hand_L"]
    bend = -D["L"]
    bend = V(0, 0, 0) + D["L"]
    limb = catmull([c - F * 0.68 - bend * 0.06, c - F * 0.55 - bend * 0.11, c - F * 0.27 - bend * 0.02, c, c + F * 0.27 - bend * 0.02,
                    c + F * 0.55 - bend * 0.11, c + F * 0.68 - bend * 0.06], 60)
    add_tube(g("bark"), limb, np.interp(np.linspace(0, 1, 60), [0, .5, 1], [.005, .017, .005]), seg=8, color=(0.9, 0.7, 0.45), ref=(1, 0, 0))
    rod(g("leather"), c - F * 0.06, c + F * 0.06, 0.019)
    # string nocks (pulled toward the archer, i.e. away from the bow arm's direction)
    rod(g("hair"), limb[0], limb[-1], 0.0015, seg=4, color=(1.6, 1.6, 1.4))

    g = grp("arrow", "hand_R")
    c = sock["hand_R"]
    d = D["R"]
    rod(g("bark"), c - d * 0.08, c + d * 0.66, 0.004, color=(1.2, 0.9, 0.6))
    blade_mesh(g("steel"), c + d * 0.66, c + d * 0.73, 0.022, 0.005, N["R"], None)
    for k in (-1, 1):
        add_leaf(g("scale"), c + d * 0.01, -d, N["R"] * k, 0.08, 0.02, None, np.ones(3) * 1.3, lift=0.12, thick=0.001)

    g = grp("crossbow", "hand_R")
    c = sock["hand_R"]
    up = -N["R"]
    up = V(0, -1, 0) * 0 + norm(np.cross(np.cross(d, F), d))
    up = F
    rod(g("bark"), c - d * 0.12 + up * 0.035, c + d * 0.40 + up * 0.035, 0.022, color=(0.8, 0.6, 0.4), rb=0.016)
    rod(g("leather"), c - up * 0.05, c + up * 0.04, 0.014)
    side = norm(np.cross(d, up))
    tip = c + d * 0.36 + up * 0.05
    limb = catmull([tip - side * 0.27 - d * 0.09, tip - side * 0.14 - d * 0.02, tip, tip + side * 0.14 - d * 0.02, tip + side * 0.27 - d * 0.09], 30)
    add_tube(g("steel"), limb, np.interp(np.linspace(0, 1, 30), [0, .5, 1], [.004, .012, .004]), seg=8, ref=tuple(up))
    for k in (0, -1):
        rod(g("hair"), limb[k], c + d * 0.14 + up * 0.055, 0.0014, seg=4, color=(1.6, 1.6, 1.4))
    rod(g("steel"), c + d * 0.14 + up * 0.062, c + d * 0.43 + up * 0.062, 0.0045)

    g = grp("axe", "hand_R")
    c = sock["hand_R"]
    rod(g("bark"), c - F * 0.09, c + F * 0.30, 0.014, color=(0.9, 0.7, 0.5))
    head = c + F * 0.27
    s = norm(D["R"])
    pts = [head + F * a_ + s * b_ for a_, b_ in ((-0.025, 0.0), (0.025, 0.0), (0.065, 0.09), (0.0, 0.11), (-0.065, 0.09))]
    nn = norm(np.cross(F, s)) * 0.008
    verts = np.array([q + nn for q in pts] + [q - nn * 0.3 for q in pts])
    faces = [(0, 1, 2, 3, 4), (9, 8, 7, 6, 5)] + [(i, i + 5, (i + 1) % 5 + 5, (i + 1) % 5) for i in range(5)]
    g("steel").add(verts, faces, np.stack([verts @ F * 6, verts @ s * 6], 1))
    rod(g("leather"), c - F * 0.085, c + F * 0.05, 0.0165)

    g = grp("javelin", "hand_R")
    c = sock["hand_R"]
    rod(g("bark"), c - F * 0.62, c + F * 0.62, 0.0095, color=(1.1, 0.85, 0.55))
    blade_mesh(g("steel"), c + F * 0.62, c + F * 0.83, 0.038, 0.009, D["R"], None)
    rod(g("leather"), c - F * 0.07, c + F * 0.07, 0.012)

    g = grp("sand", "hand_R")
    c = sock["hand_R"]
    for k in range(70):
        q = c + N["R"] * 0.02 + R.normal(0, 0.018, 3)
        ball(g("bark"), q, 0.0028 + R.random() * 0.003, None, color=(3.2, 2.4, 1.3), seg=5)
    return out

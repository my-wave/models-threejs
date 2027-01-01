"""Procedural animator: pose keys -> analytic IK solve -> FK bake -> one Action + NLA track per clip.
World space: character faces -Y, +X is the character's left, Z up."""
import numpy as np
import bpy
from mathutils import Matrix
from skeleton import *

FPS = 30
Z = V(0, 0, 0)


def rx(a):
    c, s = np.cos(np.radians(a)), np.sin(np.radians(a))
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def ry(a):
    c, s = np.cos(np.radians(a)), np.sin(np.radians(a))
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


def rz(a):
    c, s = np.cos(np.radians(a)), np.sin(np.radians(a))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def E(pyr):
    """pitch (+ lean forward), yaw (+ turn to own left), roll (+ lean left)."""
    return rz(pyr[1]) @ ry(pyr[2]) @ rx(pyr[0])


def nz(v):
    return v / (np.linalg.norm(v) + 1e-12)


def frame(d, n):
    d = nz(d)
    n = nz(n - d * np.dot(n, d))
    return np.stack([d, n, np.cross(d, n)], 1)


def axis_rot(a, deg):
    a = nz(a)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    t = np.radians(deg)
    return np.eye(3) + np.sin(t) * K + (1 - np.cos(t)) * K @ K


def between(a, b, maxdeg=180):
    a, b = nz(a), nz(b)
    c = np.cross(a, b)
    s = np.linalg.norm(c)
    if s < 1e-8:
        return np.eye(3)
    return axis_rot(c, min(np.degrees(np.arctan2(s, a @ b)), maxdeg))


HEAD = {n: b[0] for n, b in BONES.items()}
PARENT = {n: b[2] for n, b in BONES.items()}

# ---------------------------------------------------------------- pose description
STAND = dict(
    root=V(0, 0, 0), ryaw=0.0, off=V(0, 0, -0.012), hips=V(0, 0, 0), spine=V(1, 0, 0), head=V(0, 0, 0),
    hL=V(0.285, -0.02, 0.935), hR=V(-0.285, -0.02, 0.935), eL=V(0.35, 1, 0), eR=V(-0.35, 1, 0),
    dL=V(0.05, -0.18, -1), dR=V(-0.05, -0.18, -1), pL=V(-1, 0, 0), pR=V(1, 0, 0), cL=0.28, cR=0.28,
    fL=V(0.125, -0.015, 0), fR=V(-0.125, 0.035, 0), tL=9.0, tR=-9.0, kL=0.0, kR=0.0,
    kpL=V(0.1, -1, 0), kpR=V(-0.1, -1, 0), local=0.0,
)


def with_(base, **kw):
    p = dict(base)
    wL, wR = kw.pop("wL", None), kw.pop("wR", None)
    for k, v in kw.items():
        p[k] = np.array(v, float) if isinstance(v, (tuple, list, np.ndarray)) else float(v)
    # weapon direction -> palm normal (blade leaves the thumb side of the fist)
    if wR is not None:
        d = nz(p["dR"])
        b = nz(V(*wR) - d * np.dot(V(*wR), d))
        p["pR"] = np.cross(b, d)
    if wL is not None:
        d = nz(p["dL"])
        b = nz(V(*wL) - d * np.dot(V(*wL), d))
        p["pL"] = np.cross(d, b)
    return p


READY = with_(STAND, off=(0, 0, -0.065), hips=(0, -8, 0), spine=(6, -4, 0), head=(-3, 10, 0),
              fL=(0.135, -0.17, 0), tL=2, fR=(-0.155, 0.13, 0), tR=-42,
              hR=(-0.25, -0.23, 1.13), eR=(-0.7, 0.6, -0.4), dR=(0.2, -1, 0), wR=(0.15, -0.35, 1), cR=0.95,
              hL=(0.19, -0.29, 1.18), eL=(0.7, 0.4, -0.6), dL=(-0.3, -0.85, 0.35), pL=(-1, 0, -0.2), cL=0.45)

MIRROR_SWAP = {k: k[:-1] + ("R" if k[-1] == "L" else "L") for k in STAND if k[-1] in "LR" and k != "local"}


def mirror(p):
    q = {}
    for k, v in p.items():
        nk = MIRROR_SWAP.get(k, k)
        if k in ("root", "off", "fL", "fR", "hL", "hR", "eL", "eR", "dL", "dR", "pL", "pR", "kpL", "kpR"):
            v = v * V(-1, 1, 1)
        elif k in ("hips", "spine", "head"):
            v = v * V(1, -1, -1)
        elif k in ("tL", "tR", "ryaw"):
            v = -v
        q[nk] = v
    return q


def ease(t, kind):
    if kind == "in":
        return t ** 2.2
    if kind == "out":
        return 1 - (1 - t) ** 2.4
    if kind == "lin":
        return t
    return t * t * (3 - 2 * t)


def keyed(keys):
    """keys: list of (time, pose[, ease]) -> function(time)->pose, with automatic foot lift."""
    def f(t):
        if t <= keys[0][0]:
            return dict(keys[0][1])
        for i in range(len(keys) - 1):
            a, b = keys[i], keys[i + 1]
            if a[0] <= t <= b[0]:
                u = (t - a[0]) / (b[0] - a[0])
                k = ease(u, b[2] if len(b) > 2 else "io")
                p = {n: a[1][n] * (1 - k) + b[1][n] * k for n in a[1]}
                for s in "LR":
                    move = np.linalg.norm((b[1]["f" + s] - a[1]["f" + s])[:2])
                    if move > 0.03 and abs(a[1]["f" + s][2]) < 0.03 and abs(b[1]["f" + s][2]) < 0.03 and a[1]["off"][2] > -0.45:
                        p["f" + s] = p["f" + s] + V(0, 0, np.sin(np.pi * u) * min(0.09, move * 0.4))
                return p
        return dict(keys[-1][1])
    return f


# ---------------------------------------------------------------- solver
def two_bone(S, T, pole, l1, l2):
    d = T - S
    dist = np.clip(np.linalg.norm(d), abs(l1 - l2) + 0.03, l1 + l2 - 0.0015)
    u = nz(d)
    a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = np.sqrt(max(l1 * l1 - a * a, 0))
    pp = nz(pole - u * np.dot(pole, u))
    return S + u * a + pp * h, S + u * dist, pp


FLOOR_BONES = ["scabbard", "tasset_F_L", "tasset_F_R", "tasset_B_L", "tasset_B_R", "tasset_S_L", "tasset_S_R"]


def floor_clamp(n, D, P, margin):
    """Rotate a dangling bone about its head so its tip never passes through the ground."""
    d = D[n] @ (BONES[n][1] - HEAD[n])
    L = np.linalg.norm(d)
    lowest = margin - P[n][2]
    if d[2] >= lowest or L < 1e-6:
        return
    z = min(lowest, L * 0.95)
    h = nz(V(d[0], d[1], 0)) * np.sqrt(max(L * L - z * z, 0))
    D[n] = between(d, V(h[0], h[1], z)) @ D[n]


def solve(p):
    D, P = {}, {}

    def put(name, R=None, pos=None):
        par = PARENT[name]
        P[name] = pos if pos is not None else (P[par] + D[par] @ (HEAD[name] - HEAD[par]))
        D[name] = R if R is not None else D[par]

    Ry = rz(p["ryaw"])
    D["Root"], P["Root"] = Ry, p["root"].copy()
    hips_pos = p["root"] + Ry @ (HEAD["Hips"] + p["off"])
    Dh = Ry @ E(p["hips"])

    # foot targets (pivot about the ball when the heel lifts)
    feet = {}
    for S, side in (("L", "Left"), ("R", "Right")):
        A0, B0 = HEAD[f"{side}Foot"], HEAD[f"{side}Toes"]
        yaw, pitch = p["t" + S], p["k" + S]
        ground = p["f" + S] + V(0, 0, A0[2])
        ball = ground + rz(yaw) @ (B0 - A0)
        Rf = rz(yaw) @ rx(pitch)
        ankle = ball + Rf @ (A0 - B0) if pitch > 0 else ground + rz(yaw) @ (rx(pitch) @ (A0 - B0) - (A0 - B0)) * 0.3
        ankle[2] = max(ankle[2], 0.05)
        feet[S] = (ankle, Rf)
    # keep planted feet reachable: lower the pelvis instead of sliding
    for _ in range(40):
        over = 0
        for S, side in (("L", "Left"), ("R", "Right")):
            hj = hips_pos + Dh @ (HEAD[f"{side}UpperLeg"] - HEAD["Hips"])
            l = np.linalg.norm(HEAD[f"{side}LowerLeg"] - HEAD[f"{side}UpperLeg"]) + np.linalg.norm(HEAD[f"{side}Foot"] - HEAD[f"{side}LowerLeg"])
            if feet[S][0][2] < 0.16:
                over = max(over, np.linalg.norm(feet[S][0] - hj) - (l - 0.003))
        if over <= 0:
            break
        hips_pos = hips_pos - V(0, 0, min(over, 0.01) + 0.001)
    put("Hips", Dh, hips_pos)

    sp = p["spine"]
    put("Spine", D["Hips"] @ E(sp * 0.3))
    put("Chest", D["Spine"] @ E(sp * 0.35))
    put("UpperChest", D["Chest"] @ E(sp * 0.35))
    put("Neck", D["UpperChest"] @ E(p["head"] * 0.4))
    put("Head", D["Neck"] @ E(p["head"] * 0.6))

    Du = D["UpperChest"]
    local = p["local"]
    frame_R = Du if local > 0.5 else Ry
    hands = {}
    for S, side in (("L", "Left"), ("R", "Right")):
        sx = 1 if S == "L" else -1
        pivot = HEAD["UpperChest"]
        put(f"{side}Shoulder", D["UpperChest"])
        sj0 = P[f"{side}Shoulder"] + D[f"{side}Shoulder"] @ (HEAD[f"{side}UpperArm"] - HEAD[f"{side}Shoulder"])
        tl = Du @ (p["h" + S] - pivot)
        tw = Ry @ (p["h" + S] - pivot)
        T = P["UpperChest"] + tl * local + tw * (1 - local)
        # clavicle follows raised / forward hands
        lift = np.clip((T[2] - sj0[2] + 0.12) * 40, 0, 22)
        Dsh = axis_rot(np.cross(D["UpperChest"] @ V(sx, 0, 0), V(0, 0, 1)), lift) @ D["UpperChest"]
        D[f"{side}Shoulder"] = Dsh
        sj = P[f"{side}Shoulder"] + Dsh @ (HEAD[f"{side}UpperArm"] - HEAD[f"{side}Shoulder"])
        u0 = HEAD[f"{side}LowerArm"] - HEAD[f"{side}UpperArm"]
        v0 = HEAD[f"{side}Hand"] - HEAD[f"{side}LowerArm"]
        pole = frame_R @ p["e" + S]
        elbow, wrist, pp = two_bone(sj, T, pole, np.linalg.norm(u0), np.linalg.norm(v0))
        rest_pole = V(0, 1, 0)
        put(f"{side}UpperArm", frame(elbow - sj, pp) @ frame(u0, rest_pole).T, sj)
        Dfa = frame(wrist - elbow, pp) @ frame(v0, rest_pole).T
        d0, n0 = ARM_DIR * V(sx, 1, 1), PALM_N * V(sx, 1, 1)
        d1, n1 = frame_R @ p["d" + S], frame_R @ p["p" + S]
        Dha = frame(d1, n1) @ frame(d0, n0).T
        # limit wrist bend, then spread the twist into the forearm
        fdir = nz(wrist - elbow)
        hd = nz(Dha @ d0)
        ang = np.degrees(np.arccos(np.clip(hd @ fdir, -1, 1)))
        if ang > 72:
            Dha = between(hd, fdir, ang - 72) @ Dha
        na = Dha @ n0
        nb = Dfa @ n0
        na, nb = na - fdir * (na @ fdir), nb - fdir * (nb @ fdir)
        twist = np.degrees(np.arctan2(np.cross(nb, na) @ fdir, nb @ na))
        Dfa = axis_rot(fdir, twist * 0.65) @ Dfa
        put(f"{side}LowerArm", Dfa, elbow)
        put(f"{side}Hand", Dha, wrist)
        hands[S] = (wrist, Dha)
        for f in ("Index", "Middle", "Ring", "Little", "Thumb"):
            pts = FINGER_JOINTS[(S, f)]
            d = nz(pts[1] - pts[0])
            tgt = n0 if f != "Thumb" else nz(n0 * 0.6 + V(0, 0.8, 0))
            ax = np.cross(d, tgt)
            angles = (62, 78, 55) if f != "Thumb" else (18, 32, 40)
            spread = {"Index": 1.0, "Middle": 1.0, "Ring": 1.08, "Little": 1.16, "Thumb": 1.0}[f]
            prev = f"{side}Hand"
            for seg, a in zip(("Proximal", "Intermediate", "Distal"), angles):
                nm = f"{side}{f}{seg}"
                put(nm, D[prev] @ axis_rot(ax, a * p["c" + S] * spread))
                prev = nm

        # legs
        hj = P["Hips"] + D["Hips"] @ (HEAD[f"{side}UpperLeg"] - HEAD["Hips"])
        ankle, Rf = feet[S]
        t0 = HEAD[f"{side}LowerLeg"] - HEAD[f"{side}UpperLeg"]
        s0 = HEAD[f"{side}Foot"] - HEAD[f"{side}LowerLeg"]
        kp = rz(p["t" + S]) @ p["kp" + S]
        knee, ank, pp = two_bone(hj, ankle, kp, np.linalg.norm(t0), np.linalg.norm(s0))
        put(f"{side}UpperLeg", frame(knee - hj, pp) @ frame(t0, V(0, -1, 0)).T, hj)
        put(f"{side}LowerLeg", frame(ank - knee, pp) @ frame(s0, V(0, -1, 0)).T, knee)
        planted = p["f" + S][2] < 0.03 and p["off"][2] > -0.5
        airborne_R = D[f"{side}LowerLeg"] @ rz(sx * 6)
        lying = np.clip((-p["off"][2] - 0.5) * 4, 0, 1)
        Rfoot = Rf if lying < 0.5 else airborne_R @ rx(15)
        put(f"{side}Foot", Rfoot, ank)
        put(f"{side}Toes", rz(p["t" + S]) if (planted and p["k" + S] > 0) else Rfoot)
        put(f"IK_Foot_{S}", Rfoot, ank)
        put(f"Pole_Knee_{S}", Ry, knee + pp * 0.45)
        put(f"IK_Hand_{S}", Dha, wrist)
        put(f"Pole_Elbow_{S}", Ry, elbow + nz(elbow - (sj + wrist) / 2) * 0.45)
        put(f"hand_{S}")

    # tasset plates swing with the thighs
    phi = {}
    for S, side in (("L", "Left"), ("R", "Right")):
        t = D["Hips"].T @ (P[f"{side}LowerLeg"] - P[f"{side}UpperLeg"])
        phi[S] = (np.degrees(np.arctan2(-t[1], -t[2])), np.degrees(np.arctan2(abs(t[0]), abs(t[2]) + 1e-6)))
    for S in "LR":
        sx = 1 if S == "L" else -1
        a, ab = phi[S]
        put(f"tasset_F_{S}", D["Hips"] @ rx(-np.clip(a * 0.92, -5, 100)))
        put(f"tasset_B_{S}", D["Hips"] @ rx(-np.clip(a * 0.9, -70, 8)))
        put(f"tasset_S_{S}", D["Hips"] @ rx(-np.clip(a * 0.6, -50, 70)) @ ry(-sx * min(ab, 30) * 0.7))
    put("scabbard")
    put("back_socket")
    put("hip_L")
    for n in FLOOR_BONES:
        floor_clamp(n, D, P, 0.035)
    return D, P


PHYS = [n for n in BONES if n.startswith(("ear_", "hair_", "braid"))]


def secondary(frames_, loop):
    """Damped-spring follow-through for ears and hair chains."""
    state = {}
    passes = 2 if loop else 1
    for it in range(passes):
        for D, P in frames_:
            for n in PHYS:
                par = PARENT[n]
                head = P[par] + D[par] @ (HEAD[n] - HEAD[par])
                rest = BONES[n][1] - HEAD[n]
                rigid = D[par] @ rest
                ear = n.startswith("ear")
                grav = (V(0, 0, -1) - D["Head"] @ V(0, 0, -1)) * (0.0 if ear else 0.55) * np.linalg.norm(rest)
                goal = head + rigid + grav
                if n not in state:
                    state[n] = [goal.copy(), V(0, 0, 0)]
                x, v = state[n]
                k, damp = (0.34, 0.42) if ear else (0.16, 0.30)
                v = v * (1 - damp) + (goal - x) * k
                x = x + v
                state[n] = [x, v]
                tgt = goal + (x - goal)
                D[n] = between(rigid, tgt - head, 14 if ear else 38) @ D[par]
                if n.startswith("braid") or n.startswith("hair_"):
                    # keep hair from passing through the back
                    d = D[n] @ rest
                    back = D["UpperChest"] @ V(0, 1, 0)
                    f0 = (D["Head"] @ rest) @ back
                    if d @ back < f0 - 0.012:
                        D[n] = between(d, d + back * (f0 - 0.012 - d @ back), 40) @ D[n]
                P[n] = head
                floor_clamp(n, D, P, 0.03)


# ---------------------------------------------------------------- clip library
def gait(T, speed, stance, lift, crouch, lean, arm_amp, bounce, width=0.095, run=False, sneak=False):
    def f(t):
        ph = (t / T) % 1.0
        cyc = np.floor(t / T + 1e-9)
        y = -speed * t
        p = with_(STAND, root=(0, y, 0))
        for S, off, sx in (("L", 0.0, 1), ("R", 0.5, -1)):
            u = t / T - off
            c = np.floor(u)
            u -= c
            plant = -speed * T * (c + off + stance / 2)
            if u < stance:
                fy, fz = plant, 0.0
                pitch = 34 * np.clip((u / stance - 0.62) / 0.38, 0, 1) - 10 * np.clip(1 - u / stance / 0.18, 0, 1)
            else:
                s = (u - stance) / (1 - stance)
                fy = plant - speed * T * (s * s * (3 - 2 * s))
                fz = lift * np.sin(np.pi * s) ** 1.2
                pitch = 34 * (1 - s) - 10 * s + (30 * np.sin(np.pi * s) if run else 0)
            p["f" + S] = V(sx * width, fy, fz)
            p["t" + S] = sx * 4.0
            p["k" + S] = float(pitch)
        w = 2 * np.pi * ph
        cs = np.cos(w - 2 * np.pi * stance / 2)
        bz = np.cos(2 * (w - 2 * np.pi * stance / 2))
        p["off"] = V(0.018 * np.sin(w) * (0.4 if run else 1), 0, -crouch + bounce * (-bz if run else bz))
        p["hips"] = V(lean * 0.35, -6 * np.cos(w), 3 * np.sin(w))
        p["spine"] = V(lean * 0.65, 10 * np.cos(w), -2 * np.sin(w))
        p["head"] = V(-lean * 0.8, -4 * np.cos(w), 0)
        for S, sx in (("L", 1), ("R", -1)):
            sw = -np.cos(w) * sx  # arm opposes same-side leg
            if sneak:
                p["h" + S] = V(sx * 0.24, -0.26 - sw * 0.06, 1.02 - crouch * 0.1)
                p["e" + S] = V(sx, 0.6, -0.2)
                p["d" + S] = V(-sx * 0.2, -1, -0.15)
                p["p" + S] = V(0, 0, -1)
                p["c" + S] = 0.45
            elif run:
                p["h" + S] = V(sx * 0.23, -0.14 - sw * arm_amp, 1.12 + sw * 0.08)
                p["e" + S] = V(sx * 0.5, 1, -0.3)
                p["d" + S] = V(-sx * 0.1, -1, 0.3 + sw * 0.3)
                p["c" + S] = 0.7
            else:
                p["h" + S] = V(sx * 0.27, -0.03 - sw * arm_amp, 0.945 + abs(sw) * 0.035)
                p["d" + S] = V(sx * 0.04, -0.2 - sw * 0.4, -1)
        return p
    return f


def turn(angle):
    n = 2 if abs(angle) <= 90 else 4
    dur = 0.9 + abs(angle) / 180 * 0.9
    lead = "L" if angle >= 0 else "R"
    trail = "R" if lead == "L" else "L"
    order = [lead, trail] * (n // 2)
    targets = [angle, angle] if n == 2 else [angle * 0.55, angle * 0.55, angle, angle]
    base = {"L": (V(0.125, -0.015, 0), 9.0), "R": (V(-0.125, 0.035, 0), -9.0)}
    t0, t1 = 0.08 * dur, 0.9 * dur
    span = (t1 - t0) / n
    steps, cur = [], {"L": 0.0, "R": 0.0}
    for i, (s, a) in enumerate(zip(order, targets)):
        steps.append((t0 + i * span, t0 + (i + 1) * span, s, cur[s], a))
        cur[s] = a

    def f(t):
        ang = {"L": 0.0, "R": 0.0}
        lift = {"L": 0.0, "R": 0.0}
        for a, b, s, frm, to in steps:
            if t >= a:
                u = min((t - a) / (b - a), 1)
                e = u * u * (3 - 2 * u)
                ang[s] = frm + (to - frm) * e
                lift[s] = np.sin(np.pi * u) * 0.07 if u < 1 else 0
        body = (ang["L"] + ang["R"]) / 2
        u = np.clip((t - t0) / (t1 - t0), 0, 1)
        look = np.clip((angle * ease(min(u * 1.8, 1), "io") - body) * 0.5, -55, 55)
        p = with_(STAND, ryaw=body, head=(0, look * 0.7, 0), spine=(2, look * 0.45, 0))
        active = [s for a, b, s, *_ in steps if a <= t < b]
        p["off"] = V(0, 0, -0.03 - 0.015 * np.sin(np.pi * u))
        if active:
            p["off"] = p["off"] + rz(body).T @ (rz(body) @ V(-0.035 if active[0] == "L" else 0.035, 0, 0)) * np.sin(np.pi * ((t - t0) % span) / span)
        for s in "LR":
            pos, yaw = base[s]
            p["f" + s] = rz(ang[s]) @ pos + V(0, 0, lift[s])
            p["t" + s] = yaw + ang[s]
            p["k" + s] = float(lift[s] * 180)
        return p
    return f, dur


def K(base, *rows):
    """rows: (time, overrides[, ease]); overrides are applied on top of `base`."""
    out = []
    for r in rows:
        out.append((r[0], with_(base, **r[1])) + tuple(r[2:]))
    return keyed(out), rows[-1][0]


def strike(wind, hit, follow, dur=1.25, base=READY):
    return K(base, (0, {}), (dur * 0.30, wind), (dur * 0.34, wind), (dur * 0.48, hit, "in"), (dur * 0.62, follow, "out"), (dur, {}))


def clips():
    C = {}

    def add(name, fd, loop=False):
        C[name] = (fd[0], fd[1], loop)

    ref = with_(STAND, off=(0, 0, -0.008), spine=(-2, -3, 0), head=(3, 2, 0),
                fL=(0.118, -0.10, 0), tL=6, fR=(-0.125, 0.085, 0), tR=-28,
                hL=(0.085, -0.405, 1.255), eL=(0.6, 0.35, -1), dL=(-0.12, -0.9, 0.42), pL=(-0.35, 0.3, 0.88), cL=0.26,
                hR=(-0.035, -0.50, 1.375), eR=(-0.7, 0.3, -1), dR=(0.08, -0.85, 0.52), pR=(0.45, 0.4, 0.8), cR=0.22)

    def breathe(base, amp=1.0, T=3.0):
        def f(t):
            w = 2 * np.pi * t / T
            p = dict(base)
            p["off"] = base["off"] + V(0.006 * np.sin(w), 0, 0.004 * np.cos(2 * w)) * amp
            p["spine"] = base["spine"] + V(1.1 * np.sin(2 * w), 1.2 * np.sin(w), 0) * amp
            p["head"] = base["head"] + V(-0.8 * np.sin(2 * w), 3.0 * np.sin(w + 0.7), 0.8 * np.sin(w)) * amp
            p["hL"] = base["hL"] + V(0, 0, 0.008 * np.sin(2 * w - 0.5)) * amp
            p["hR"] = base["hR"] + V(0, 0, 0.008 * np.sin(2 * w - 1.3)) * amp
            p["cL"] = base["cL"] + 0.06 * np.sin(w * 2) * amp
            p["cR"] = base["cR"] + 0.06 * np.sin(w * 2 + 1.5) * amp
            return p
        return f, T

    add("reference_pose", breathe(ref, 0.45, 4.0), True)
    add("idle", breathe(STAND, 1.0, 3.2), True)
    add("walk", (gait(1.1, 1.15, 0.62, 0.085, 0.035, 4, 0.17, 0.016), 1.1), True)
    add("run", (gait(0.72, 3.2, 0.34, 0.26, 0.085, 17, 0.27, 0.035, 0.07, run=True), 0.72), True)
    add("crouch_sneak", (gait(1.6, 0.6, 0.68, 0.13, 0.30, 30, 0, 0.012, 0.13, sneak=True), 1.6), True)

    add("taunt", K(STAND, (0, {}),
                   (0.45, dict(hips=(0, 12, -3), spine=(-6, 8, -3), head=(-6, -14, 8), hR=(-0.17, -0.43, 1.33), eR=(-0.7, 0.3, -0.8),
                               dR=(0.15, -1, 0.1), pR=(0, 0, 1), cR=0.1, hL=(0.23, 0.02, 1.07), eL=(1, 0.4, 0), dL=(-0.6, -0.3, -0.6), cL=0.6)),
                   (0.75, dict(hips=(0, 12, -3), spine=(-7, 8, -3), head=(-9, -14, 9), hR=(-0.13, -0.34, 1.40), eR=(-0.7, 0.3, -0.8),
                               dR=(0.1, -0.2, 1), pR=(0, 0.8, 0.4), cR=0.95, hL=(0.23, 0.02, 1.07), eL=(1, 0.4, 0), dL=(-0.6, -0.3, -0.6), cL=0.6)),
                   (1.05, dict(hips=(0, 12, -3), spine=(-6, 8, -3), head=(-6, -12, 8), hR=(-0.17, -0.43, 1.33), eR=(-0.7, 0.3, -0.8),
                               dR=(0.15, -1, 0.1), pR=(0, 0, 1), cR=0.1, hL=(0.23, 0.02, 1.07), eL=(1, 0.4, 0), dL=(-0.6, -0.3, -0.6), cL=0.6)),
                   (1.4, dict(hips=(0, 8, 0), spine=(-9, 0, 0), head=(-14, 0, -6), hR=(-0.55, -0.06, 1.28), eR=(0, 1, -0.3), dR=(-1, -0.2, 0.2),
                              pR=(0, -0.3, 1), cR=0.05, hL=(0.55, -0.06, 1.28), eL=(0, 1, -0.3), dL=(1, -0.2, 0.2), pL=(0, -0.3, 1), cL=0.05)),
                   (1.9, dict(hips=(0, 8, 0), spine=(-9, 0, 0), head=(-14, 0, -6), hR=(-0.55, -0.06, 1.3), eR=(0, 1, -0.3), dR=(-1, -0.2, 0.2),
                              pR=(0, -0.3, 1), cR=0.05, hL=(0.55, -0.06, 1.3), eL=(0, 1, -0.3), dL=(1, -0.2, 0.2), pL=(0, -0.3, 1), cL=0.05)),
                   (2.5, {})))

    for nm, ang in (("N", 0), ("NE", -45), ("E", -90), ("SE", -135), ("S", 180), ("SW", 135), ("W", 90), ("NW", 45)):
        add(f"turn_{nm}", turn(ang))

    # ---------------- attacks
    rh = strike(dict(hR=(-0.40, 0.06, 1.62), eR=(-1, 0.3, -0.2), dR=(0, 0.1, 1), wR=(-0.2, 0.9, 0.4), spine=(-4, -34, 0), hips=(0, -18, 0),
                     head=(0, 40, 0), hL=(0.10, -0.40, 1.28)),
                dict(hR=(-0.04, -0.52, 1.25), eR=(-1, 0.2, -0.3), dR=(0.5, -0.8, -0.2), wR=(0.2, -0.95, 0.1), spine=(12, 16, 0), hips=(0, 6, 0),
                     head=(-6, -14, 0), hL=(0.30, -0.08, 1.12), fL=(0.14, -0.29, 0), off=(0, -0.08, -0.09)),
                dict(hR=(0.24, -0.27, 0.90), eR=(-0.6, -0.4, -0.8), dR=(0.8, -0.3, -0.5), wR=(0.6, -0.1, -0.8), spine=(20, 36, 0), hips=(0, 14, 0),
                     head=(-10, -32, 0), hL=(0.30, 0.02, 1.08), fL=(0.14, -0.29, 0), off=(0, -0.08, -0.10)))
    add("hit_right_weapon", rh)
    mready = mirror(READY)

    def mirrored(clip):
        f, d = clip
        return (lambda t: mirror(f(t))), d

    add("hit_left_weapon", mirrored(rh))
    two = dict(dR=(0.1, -0.2, 1), dL=(-0.1, -0.2, 1), cL=0.95, cR=0.95, eL=(1, -0.2, -0.3), eR=(-1, -0.2, -0.3))
    add("hit_two_handed", strike(
        dict(two, hR=(-0.035, -0.03, 1.82), hL=(0.05, 0.0, 1.76), dR=(0.1, 0.3, 1), dL=(-0.1, 0.3, 1), wR=(0, 0.9, 0.3), wL=(0, 0.9, 0.3),
             spine=(-18, 0, 0), head=(12, 0, 0), off=(0, 0.02, -0.02)),
        dict(two, hR=(-0.035, -0.50, 1.20), hL=(0.035, -0.45, 1.17), dR=(0.1, -1, 0), dL=(-0.1, -1, 0), wR=(0, -0.6, 0.6), wL=(0, -0.6, 0.6),
             spine=(20, 0, 0), head=(-14, 0, 0), fL=(0.14, -0.32, 0), off=(0, -0.09, -0.13)),
        dict(two, hR=(-0.035, -0.40, 0.82), hL=(0.035, -0.36, 0.82), dR=(0.1, -0.7, -0.7), dL=(-0.1, -0.7, -0.7), wR=(0, -0.8, -0.4), wL=(0, -0.8, -0.4),
             spine=(36, 0, 0), head=(-26, 0, 0), fL=(0.14, -0.32, 0), off=(0, -0.09, -0.18)), 1.55))
    shield = dict(dL=(-1, -0.15, 0), pL=(0, 0.95, 0.1), eL=(1, -0.1, -0.4), cL=0.95)
    add("hit_shield", strike(
        dict(shield, hL=(0.38, -0.05, 1.35), spine=(0, 26, 0), hips=(0, 10, 0), head=(0, -28, 0), hR=(-0.3, 0.0, 1.1)),
        dict(shield, hL=(0.0, -0.50, 1.38), dL=(-0.85, -0.5, 0), spine=(10, -26, 0), hips=(0, -14, 0), head=(-4, 30, 0), hR=(-0.32, 0.05, 1.08),
             fL=(0.13, -0.28, 0), off=(0, -0.07, -0.08)),
        dict(shield, hL=(-0.14, -0.36, 1.30), dL=(-0.6, -0.8, 0), spine=(10, -34, 0), hips=(0, -16, 0), head=(-4, 40, 0), hR=(-0.32, 0.05, 1.08),
             fL=(0.13, -0.28, 0), off=(0, -0.07, -0.08)), 1.15))
    front = dict(shield, hL=(0.01, -0.36, 1.30), hR=(-0.31, 0.02, 1.05), head=(2, 14, 0))
    add("shield_bash", K(READY, (0, {}),
                         (0.3, dict(front, hL=(0.06, -0.22, 1.28), off=(0, 0.04, -0.13), spine=(12, -18, 0))),
                         (0.5, dict(front, hL=(0.01, -0.55, 1.34), off=(0, -0.20, -0.11), spine=(18, -30, 0), fL=(0.12, -0.48, 0), root=(0, -0.12, 0)), "in"),
                         (0.72, dict(front, hL=(0.01, -0.57, 1.35), off=(0, -0.20, -0.11), spine=(20, -30, 0), fL=(0.12, -0.48, 0), root=(0, -0.12, 0)), "out"),
                         (1.3, {})))

    bow = dict(hips=(0, -38, 0), spine=(0, -34, 0), head=(0, 68, 0), off=(0, 0, -0.045), fL=(0.07, -0.24, 0), tL=-22, fR=(-0.09, 0.22, 0), tR=-78,
               hL=(0.07, -0.66, 1.45), eL=(0.8, 0, -0.6), dL=(0, -1, 0), wL=(0, 0, 1), cL=0.92,
               eR=(-1, 0.5, 0.1), dR=(0, -1, 0), wR=(0, 0, 1), cR=0.62)
    add("shoot_bow", K(READY, (0, {}), (0.45, dict(bow, hR=(0.03, -0.55, 1.45))), (1.05, dict(bow, hR=(-0.045, -0.085, 1.535))),
                       (1.45, dict(bow, hR=(-0.047, -0.07, 1.537))), (1.55, dict(bow, hR=(-0.14, 0.07, 1.54), cR=0.05, dL=(0, -0.9, -0.4)), "out"),
                       (1.9, dict(bow, hR=(-0.15, 0.08, 1.52), cR=0.2, dL=(0, -0.9, -0.4))), (2.5, {})))
    low = dict(bow, hL=(0.14, -0.46, 1.12), head=(10, 55, 0))
    add("reload_bow", K(READY, (0, {}), (0.4, low),
                        (0.85, dict(low, hR=(-0.14, 0.16, 1.66), eR=(-0.8, -0.6, 0.5), dR=(0.2, 0.6, 0.3), cR=0.25, head=(4, 40, 0))),
                        (1.05, dict(low, hR=(-0.13, 0.17, 1.70), eR=(-0.8, -0.6, 0.5), dR=(0.2, 0.6, 0.3), cR=0.85, head=(4, 40, 0))),
                        (1.6, dict(low, hR=(0.12, -0.42, 1.18), cR=0.65)), (2.0, dict(bow, hR=(0.03, -0.50, 1.44))), (2.6, {})))
    xb = dict(hips=(0, -16, 0), spine=(3, -14, 0), head=(4, 26, 0), hR=(-0.085, -0.22, 1.34), eR=(-1, 0.4, -0.7), dR=(0.05, -1, 0), pR=(1, 0, 0), cR=0.8,
              hL=(0.04, -0.45, 1.33), eL=(0.8, 0.1, -1), dL=(-0.7, -0.7, 0.1), pL=(0, 0, 1), cL=0.6)
    add("shoot_crossbow", K(READY, (0, {}), (0.45, xb), (1.1, xb), (1.17, dict(xb, hR=(-0.09, -0.17, 1.39), hL=(0.035, -0.40, 1.40), spine=(-7, -14, 0)), "out"),
                            (1.45, xb), (2.0, {})))
    stir = dict(off=(0, 0, -0.20), spine=(42, 0, 0), head=(-14, 0, 0), fL=(0.10, -0.24, 0), hR=(-0.06, -0.36, 0.70), eR=(-1, 0.3, 0), dR=(0.1, -0.3, -1),
                pR=(1, 0, 0), cR=0.8, hL=(0.06, -0.36, 0.68), eL=(1, 0.3, 0), dL=(-0.3, -0.2, -1), cL=0.8)
    add("reload_crossbow", K(READY, (0, {}), (0.55, stir), (1.0, dict(stir, hL=(0.05, -0.34, 0.62))),
                             (1.45, dict(stir, hL=(0.07, -0.22, 0.95), spine=(14, 0, 0), off=(0, 0, -0.08), head=(2, 0, 0))),
                             (1.9, dict(xb, hL=(0.0, -0.30, 1.30))), (2.2, xb), (2.7, {})))
    add("throw_axe", strike(
        dict(hR=(-0.22, 0.14, 1.74), eR=(-1, -0.6, 0), dR=(0, 0.4, 1), wR=(0, 1, -0.1), spine=(-14, -20, 0), hL=(0.14, -0.50, 1.36), cL=0.2, head=(6, 22, 0)),
        dict(hR=(-0.13, -0.50, 1.50), eR=(-1, 0, -0.2), dR=(0, -0.8, 0.6), wR=(0, -0.3, 1), spine=(14, 14, 0), cR=0.15, hL=(0.30, -0.05, 1.1),
             fL=(0.13, -0.36, 0), off=(0, -0.11, -0.09), head=(-8, -10, 0)),
        dict(hR=(0.05, -0.34, 0.88), eR=(-1, 0, 0), dR=(0.3, -0.5, -0.8), wR=(0.1, -1, 0.2), spine=(30, 28, 0), cR=0.15, hL=(0.30, 0.05, 1.08),
             fL=(0.13, -0.36, 0), off=(0, -0.11, -0.13), head=(-22, -24, 0)), 1.35))
    jav = dict(dR=(-0.2, -0.9, 0.2), wR=(0, -0.25, 1), eR=(-1, 0.4, -0.3), cR=0.85)
    jwind = dict(dR=(0.3, -0.2, 0.9), wR=(0.0, -1, -0.15), eR=(-1, 0.3, -0.4), cR=0.9)
    add("throw_javelin", strike(
        dict(jwind, hR=(-0.33, 0.22, 1.66), spine=(-12, -40, 0), hips=(0, -24, 0), head=(4, 58, 0), hL=(0.12, -0.53, 1.45), dL=(0, -1, 0.1), cL=0.05,
             fL=(0.10, -0.34, 0), off=(0, 0.02, -0.07)),
        dict(hR=(-0.14, -0.50, 1.62), dR=(0, -0.8, 0.6), wR=(0, -1, -0.2), spine=(14, 14, 0), hips=(0, 4, 0), head=(-8, -10, 0), hL=(0.3, 0.0, 1.14),
             fL=(0.12, -0.48, 0), off=(0, -0.17, -0.12), kR=30, cR=0.1),
        dict(hR=(0.08, -0.36, 0.92), dR=(0.3, -0.4, -0.85), spine=(30, 28, 0), head=(-22, -24, 0), hL=(0.3, 0.12, 1.1),
             fL=(0.12, -0.48, 0), off=(0, -0.17, -0.15), kR=38, cR=0.15), 1.5))
    add("blind_sand", K(READY, (0, {}),
                        (0.35, dict(hR=(-0.19, -0.07, 0.95), eR=(-1, 0.6, 0), dR=(0, -0.3, -1), pR=(1, 0, 0), cR=0.4, spine=(14, -16, 0), head=(2, 20, 0))),
                        (0.55, dict(hR=(-0.27, -0.10, 0.95), dR=(-0.2, -0.5, -0.8), pR=(0.3, -0.5, 0.8), cR=0.85, spine=(14, -26, 0), head=(2, 28, 0))),
                        (0.78, dict(hR=(-0.02, -0.52, 1.55), eR=(-0.7, 0, -0.8), dR=(0.2, -0.8, 0.6), pR=(0, -0.4, 0.9), cR=0.0, spine=(4, 18, 0),
                                    head=(-4, -12, 0), fL=(0.14, -0.26, 0), off=(0, -0.05, -0.08)), "in"),
                        (1.0, dict(hR=(0.14, -0.40, 1.66), dR=(0.5, -0.5, 0.7), pR=(0, -0.2, 0.9), cR=0.0, spine=(-4, 28, 0), head=(-4, -20, 0),
                                   fL=(0.14, -0.26, 0), off=(0, -0.05, -0.08)), "out"),
                        (1.5, {})))
    add("disarm", K(READY, (0, {}),
                    (0.3, dict(hL=(0.02, -0.52, 1.30), dL=(-0.3, -1, 0), pL=(0, 0, -1), cL=0.05, spine=(8, -18, 0), head=(-2, 18, 0), fL=(0.13, -0.30, 0), off=(0, -0.08, -0.09))),
                    (0.45, dict(hL=(-0.04, -0.52, 1.28), dL=(-0.6, -0.8, 0), pL=(0, 0, -1), cL=1.0, spine=(10, -22, 0), head=(-2, 22, 0), fL=(0.13, -0.30, 0), off=(0, -0.08, -0.09))),
                    (0.68, dict(hL=(0.10, -0.42, 1.46), dL=(0, -1, 0.2), pL=(0, 0, 1), cL=1.0, spine=(0, 8, 0), head=(0, -8, 0), fL=(0.13, -0.30, 0), off=(0, -0.05, -0.08))),
                    (0.88, dict(hL=(0.40, -0.05, 0.95), dL=(0.6, -0.3, -0.7), pL=(0, 0, 1), cL=1.0, spine=(12, 36, 0), hips=(0, 14, 0), head=(-4, -36, 0),
                                hR=(-0.12, -0.42, 1.25)), "in"),
                    (1.5, {})))
    imp = dict(dR=(0.25, -1, 0), dL=(-0.25, -1, 0), wR=(0, -1, 0.15), cL=0.95, cR=0.95, eL=(1, 0.5, -0.2), eR=(-1, 0.8, 0))
    add("impale", K(READY, (0, {}),
                    (0.5, dict(imp, hR=(-0.24, 0.11, 1.10), hL=(0.0, -0.20, 1.14), dL=(-0.8, -0.5, 0), spine=(2, -36, 0), hips=(0, -20, 0), head=(0, 52, 0), off=(0, 0.06, -0.14))),
                    (0.72, dict(imp, hR=(-0.07, -0.45, 1.10), hL=(0.04, -0.58, 1.12), spine=(20, 4, 0), head=(-10, -2, 0), fL=(0.13, -0.56, 0),
                                off=(0, -0.25, -0.22), kR=34, root=(0, -0.08, 0)), "in"),
                    (1.1, dict(imp, hR=(-0.08, -0.47, 1.08), hL=(0.03, -0.60, 1.10), spine=(23, 4, 0), head=(-12, -2, 0), fL=(0.13, -0.56, 0),
                               off=(0, -0.26, -0.23), kR=36, root=(0, -0.08, 0))),
                    (1.45, dict(imp, hR=(-0.22, 0.0, 1.12), hL=(-0.02, -0.28, 1.14), spine=(8, -20, 0), head=(-2, 28, 0), off=(0, 0, -0.12))),
                    (1.9, {})))
    add("trip", K(READY, (0, {}),
                  (0.35, dict(off=(0.07, -0.05, -0.34), spine=(28, -22, 0), head=(-16, 24, 0), fR=(-0.46, 0.20, 0.02), tR=-60, hL=(0.27, -0.33, 0.95),
                              hR=(-0.42, -0.05, 0.95))),
                  (0.62, dict(off=(0.08, -0.07, -0.40), spine=(32, 24, 0), hips=(0, 20, 0), head=(-18, -26, 0), fR=(-0.10, -0.62, 0.05), tR=28,
                              hL=(0.40, 0.08, 0.90), hR=(-0.30, -0.28, 0.90)), "in"),
                  (0.85, dict(off=(0.08, -0.07, -0.40), spine=(30, 34, 0), hips=(0, 24, 0), head=(-18, -36, 0), fR=(0.30, -0.45, 0.06), tR=55,
                              hL=(0.40, 0.10, 0.90), hR=(-0.20, -0.36, 0.92)), "out"),
                  (1.25, dict(off=(0.04, -0.02, -0.22), spine=(18, 0, 0))), (1.6, {})))
    opened = dict(hL=(0.46, -0.20, 1.00), eL=(0.4, 1, 0), dL=(0.5, -0.8, -0.3), pL=(0, 0, -1), cL=0.0, spine=(6, 14, -6), head=(14, 28, 0))
    dl = K(READY, (0, {}), (0.3, dict(hL=(0.36, -0.30, 1.08), dL=(0.3, -1, 0), pL=(0, 0, -1), cL=0.95, head=(6, 20, 0))), (0.55, opened, "out"),
           (0.85, dict(opened, hL=(0.48, -0.19, 0.95))), (1.4, {}))
    add("drop_left", dl)
    add("drop_right", mirrored(K(mready, (0, {}), (0.3, dict(hL=(0.36, -0.30, 1.08), dL=(0.3, -1, 0), pL=(0, 0, -1), cL=0.95, head=(6, 20, 0))),
                                 (0.55, opened, "out"), (0.85, dict(opened, hL=(0.48, -0.19, 0.95))), (1.4, {}))))

    # ---------------- targeted attacks
    def slash(end_x, end_z, backhand, crouch=0.0, pitch=8):
        side = -1 if not backhand else 1
        wind_h = (-0.42, 0.05, min(1.70, end_z + 0.28)) if not backhand else (0.17, -0.17, min(1.62, end_z + 0.2))
        wyaw = -30 if not backhand else 30
        low = end_z < 0.9
        wind = dict(hR=wind_h, eR=(-1, 0.3 if not backhand else -0.4, -0.2), dR=(-0.3 * side, 0, 1) if not backhand else (0.7, -0.5, 0.5),
                    wR=(-0.3, 0.9, 0.4) if not backhand else (0.7, 0.6, 0.4), spine=(-2, wyaw, 0), head=(0, -wyaw, 0), off=(0, 0, -0.07 - crouch * 0.3))
        hit = dict(hR=(end_x, -0.48, end_z), eR=(-1, 0.3, -0.3), dR=(-end_x, -1, -0.5 if low else 0), wR=(side * -0.4, -0.8, -0.5 if low else 0.1),
                   spine=(pitch, -wyaw * 0.35, 0), head=(-pitch * 0.6, wyaw * 0.3, 0), fL=(0.14, -0.31, 0), off=(0, -0.09, -0.09 - crouch))
        fol = dict(hit, hR=(end_x - side * 0.26, -0.30, end_z - 0.15), dR=(-side * 0.8, -0.5, -0.4), wR=(-side * 0.9, -0.2, -0.3),
                   spine=(pitch + 4, -wyaw, 0), head=(-pitch * 0.7, wyaw * 0.8, 0))
        return strike(wind, hit, fol, 1.15)

    def thrust(h, pitch, crouch):
        d = dict(eR=(-1, 0.8, -0.2), dR=(0.15, -1, 0), wR=(0, -1, 0.25), cR=0.95)
        return strike(dict(d, hR=(-0.27, 0.10, h + 0.02), spine=(0, -30, 0), head=(0, 36, 0), off=(0, 0.04, -0.09 - crouch * 0.5)),
                      dict(d, hR=(-0.04, -0.54, h), spine=(pitch, 16, 0), head=(-pitch * 0.6, -12, 0), fL=(0.13, -0.42, 0), off=(0, -0.17, -0.11 - crouch)),
                      dict(d, hR=(-0.03, -0.55, h - 0.01), spine=(pitch + 2, 18, 0), head=(-pitch * 0.6, -14, 0), fL=(0.13, -0.42, 0), off=(0, -0.17, -0.12 - crouch)), 1.1)

    add("attack_head", slash(-0.02, 1.62, False, 0, 2))
    add("attack_left_arm", slash(-0.24, 1.32, False))
    add("attack_right_arm", slash(0.16, 1.32, True))
    add("attack_chest", thrust(1.34, 10, 0))
    add("attack_abdomen", thrust(1.07, 17, 0.07))
    add("attack_left_leg", slash(-0.17, 0.78, False, 0.20, 30))
    add("attack_right_leg", slash(0.12, 0.78, True, 0.20, 30))

    # ---------------- parries
    def parry(pose, dur=1.0):
        pushed = dict(pose)
        pushed["off"] = V(*pose.get("off", (0, 0, -0.09))) + V(0, 0.05, -0.025)
        for k in ("hL", "hR"):
            if k in pose:
                pushed[k] = V(*pose[k]) + V(0, 0.05, -0.02)
        return K(READY, (0, {}), (dur * 0.22, pose, "out"), (dur * 0.34, pushed, "out"), (dur * 0.62, pose), (dur, {}))

    add("parry_left", parry(dict(hR=(0.11, -0.36, 1.27), eR=(-0.6, 0, -1), dR=(1, -0.3, 0), wR=(0.15, -0.1, 1), spine=(4, 22, 0), head=(0, -12, 0), off=(0, 0, -0.09))))
    add("parry_right", parry(dict(hR=(-0.42, -0.25, 1.28), eR=(-0.7, 0.3, -0.8), dR=(-0.3, -1, 0), wR=(-0.1, -0.1, 1), spine=(4, -24, 0), head=(0, 14, 0), off=(0, 0, -0.09))))
    add("parry_shield", parry(dict(shield, hL=(-0.02, -0.34, 1.50), spine=(8, -12, 0), head=(6, 12, 0), off=(0, 0, -0.14), hR=(-0.31, 0.03, 1.10)), 1.2))
    add("parry_bow", parry(dict(hL=(0.27, -0.28, 1.68), eL=(1, 0.2, -0.4), dL=(0, -0.4, 1), wL=(-1, 0, 0), cL=0.92,
                                hR=(-0.27, -0.28, 1.68), eR=(-1, 0.2, -0.4), dR=(0, -0.4, 1), wR=(1, 0, 0), cR=0.92,
                                spine=(-4, 0, 0), head=(2, 0, 0), off=(0, 0, -0.13)), 1.2))

    PRONE = with_(READY, off=(0, 0.06, -0.80), hips=(-72, 0, 0), spine=(14, 0, 0), head=(34, 0, 0), local=1,
                  fL=(0.20, -0.55, 0), tL=14, fR=(-0.21, -0.36, 0), tR=-20, kpL=(0.2, -0.2, 1), kpR=(-0.2, -0.2, 1),
                  hL=(0.34, -0.20, 1.10), eL=(1, 0.3, -0.3), dL=(0, -0.7, -0.6), pL=(-0.6, -0.5, -0.5), cL=0.2,
                  hR=(-0.22, -0.33, 1.20), eR=(-1, 0.3, -0.6), dR=(0.3, -1, 0), wR=(0.2, -0.2, 1), cR=0.95)

    def prone_parry(pose):
        hit = dict(pose)
        for k in ("hL", "hR"):
            if k in pose:
                hit[k] = V(*pose[k]) + V(0, 0.07, -0.02)
        return K(PRONE, (0, {}), (0.3, pose, "out"), (0.45, dict(hit, head=(40, 0, 0)), "out"), (0.8, pose), (1.3, {}))

    add("parry_prone_left", prone_parry(dict(hR=(0.10, -0.40, 1.38), eR=(-0.6, 0, -1), dR=(1, -0.2, 0), wR=(0.3, -0.1, 1), spine=(18, 18, 0))))
    add("parry_prone_right", prone_parry(dict(hR=(-0.40, -0.34, 1.34), eR=(-0.7, 0, -1), dR=(-0.4, -1, 0), wR=(-0.3, -0.1, 1), spine=(18, -18, 0))))
    add("parry_prone_twohanded", prone_parry(dict(hL=(0.21, -0.42, 1.48), eL=(1, 0, -0.5), dL=(0, -0.3, 1), wL=(-1, 0, 0), cL=0.95,
                                                  hR=(-0.21, -0.42, 1.48), eR=(-1, 0, -0.5), dR=(0, -0.3, 1), wR=(-1, 0, 0), spine=(22, 0, 0))))

    # ---------------- reactions
    def react(pose, dur=0.95):
        settle = {k: (V(*v) * 0.5 + READY[k] * 0.5 if isinstance(v, tuple) else v) for k, v in pose.items()}
        return K(READY, (0, {}), (0.13, pose, "out"), (0.34, pose), (0.6, settle), (dur, {}))

    add("hit_react_head", react(dict(head=(-34, -22, -10), spine=(-13, -8, 0), off=(0, 0.07, -0.06), hR=(-0.32, -0.12, 1.20), hL=(0.33, -0.14, 1.25), cL=0.1)))
    add("hit_react_left_arm", react(dict(spine=(0, 34, -5), hips=(0, 10, 0), head=(6, -8, 0), hL=(0.35, 0.22, 1.14), eL=(0.5, 1, 0), dL=(0.3, 0.3, -1), cL=0.05, off=(-0.04, 0.04, -0.07))))
    add("hit_react_right_arm", react(dict(spine=(0, -36, 5), hips=(0, -14, 0), head=(6, 22, 0), hR=(-0.38, 0.22, 1.10), eR=(-0.5, 1, 0), dR=(-0.3, 0.3, -1), cR=0.3, off=(0.04, 0.04, -0.07))))
    add("hit_react_chest", react(dict(spine=(-25, 0, 0), head=(16, 0, 0), off=(0, 0.13, -0.07), hL=(0.42, -0.18, 1.30), hR=(-0.42, -0.15, 1.25), cL=0.0,
                                      fR=(-0.16, 0.32, 0), root=(0, 0.05, 0))))
    add("hit_react_abdomen", react(dict(spine=(40, 0, 0), head=(6, 0, 0), off=(0, 0.11, -0.16), hL=(0.06, -0.22, 1.02), hR=(-0.07, -0.20, 1.0),
                                        eL=(1, 0.2, 0), eR=(-1, 0.2, 0), dL=(-1, -0.3, -0.2), dR=(1, -0.3, -0.2), pL=(0, 1, 0), pR=(0, 1, 0), cL=0.5, cR=0.5), 1.15))
    add("hit_react_left_leg", react(dict(off=(0.07, 0.02, -0.26), hips=(8, 8, 10), spine=(16, 6, -16), head=(-8, -6, 8), hL=(0.45, -0.20, 1.02), hR=(-0.33, -0.22, 1.18),
                                         fL=(0.17, -0.06, 0.04), tL=28), 1.1))
    add("hit_react_right_leg", react(dict(off=(-0.07, 0.02, -0.26), hips=(8, -14, -10), spine=(16, -6, 16), head=(-8, 10, -8), hL=(0.33, -0.22, 1.18), hR=(-0.45, -0.16, 1.02),
                                          fR=(-0.19, 0.06, 0.04), tR=-52), 1.1))

    FLAT = with_(PRONE, hips=(-86, 0, 0), spine=(0, 0, 0), head=(10, 14, 0), off=(0, 0.06, -0.835),
                 hL=(0.56, 0.0, 1.22), eL=(0.3, 0.2, -1), dL=(1, 0, -0.2), pL=(0, -1, 0), cL=0.25,
                 hR=(-0.54, 0.0, 1.05), eR=(-0.3, 0.2, -1), dR=(-1, 0, -0.4), pR=(0, -1, 0), cR=0.35,
                 fL=(0.20, -0.74, 0), fR=(-0.24, -0.58, 0))

    def shift(p, dy):
        q = dict(p)
        for k in ("root", "fL", "fR"):
            q[k] = p[k] + V(0, dy, 0)
        return q

    air = with_(READY, off=(0, 0.16, -0.14), spine=(-30, 0, 0), head=(22, 0, 0), hips=(-18, 0, 0), hL=(0.45, -0.32, 1.45), hR=(-0.47, -0.30, 1.40),
                cL=0.0, cR=0.3, fL=(0.15, -0.14, 0.1), fR=(-0.15, 0.30, 0.0), local=1)
    sit = with_(PRONE, off=(0, 0.14, -0.74), hips=(-42, 0, 0), spine=(16, 0, 0), head=(16, 0, 0), hL=(0.33, 0.05, 0.98), dL=(0, 0.3, -1), pL=(0, 1, 0),
                hR=(-0.33, 0.05, 0.98), dR=(0, 0.3, -1), pR=(0, 1, 0), cR=0.3, fL=(0.18, -0.42, 0), fR=(-0.2, -0.3, 0))
    kf = [(0, READY), (0.12, with_(READY, spine=(-22, 0, 0), head=(-20, 0, 0), off=(0, 0.10, -0.08)), "out"),
          (0.42, shift(air, 0.35), "lin"), (0.78, shift(with_(sit, hips=(-60, 0, 0)), 0.75), "in"),
          (1.05, shift(FLAT, 0.90), "in"), (1.22, shift(with_(FLAT, off=(0, 0.06, -0.79), head=(30, 10, 0)), 0.93), "out"),
          (1.45, shift(FLAT, 0.95)), (1.9, shift(FLAT, 0.95))]
    C["knockback_fall"] = (keyed(kf), 1.9, False)

    crouch = with_(READY, off=(0, 0.02, -0.44), spine=(32, 0, 0), head=(-18, 0, 0), fL=(0.14, -0.22, 0), fR=(-0.16, 0.20, 0), kR=40,
                   hL=(0.20, -0.36, 0.80), dL=(0, -0.5, -1), pL=(0, 0, -1), cL=0.2, hR=(-0.30, -0.22, 0.85), local=0)
    lean = with_(sit, hips=(-8, -18, 0), spine=(36, 0, 0), head=(-8, 0, 0), off=(0.02, 0.0, -0.66), fL=(0.15, -0.30, 0), fR=(-0.20, -0.04, 0),
                 hL=(0.36, -0.22, 0.90), dL=(0, -0.4, -1), pL=(0, 0, -1), local=0)
    C["arise"] = (keyed([(0, FLAT), (0.5, with_(FLAT, head=(36, 0, 0), spine=(14, 0, 0))), (1.0, sit), (1.5, lean), (2.0, crouch), (2.7, READY), (3.0, READY)]), 3.0, False)
    return C


# ---------------------------------------------------------------- bake
def bake(arm):
    bones = arm.data.bones
    rest = {n: np.array(bones[n].matrix_local.to_3x3()) for n in BONES}
    ad = arm.animation_data_create()
    order = list(BONES)
    names = []
    for name, (fn, dur, loop) in clips().items():
        n = max(2, int(round(dur * FPS)) + 1)
        frames_ = [solve(fn(min(i / FPS, dur))) for i in range(n)]
        secondary(frames_, loop)
        quats = {b: np.zeros((n, 4)) for b in order}
        locs = {b: np.zeros((n, 3)) for b in order}
        for i, (D, P) in enumerate(frames_):
            for b in order:
                par = PARENT[b]
                Dp = D[par] if par else np.eye(3)
                Rb = rest[b]
                q = np.array(Matrix((Rb.T @ Dp.T @ D[b] @ Rb).tolist()).to_quaternion())
                if i and q @ quats[b][i - 1] < 0:
                    q = -q
                elif not i and q[0] < 0:
                    q = -q
                quats[b][i] = q
                base = (P[par] + Dp @ (HEAD[b] - HEAD[par])) if par else HEAD[b]
                locs[b][i] = Rb.T @ Dp.T @ (P[b] - base)
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        act["loop"] = bool(loop)
        act.use_frame_range = True
        act.frame_start, act.frame_end = 1, n
        slot = act.slots.new("OBJECT", "ElfRig")
        strip = act.layers.new("Layer").strips.new(type="KEYFRAME")
        bag = strip.channelbag(slot, ensure=True)
        fr = np.arange(1, n + 1, dtype=np.float32)
        for b in order:
            for path, data in (("rotation_quaternion", quats[b]), ("location", locs[b])):
                if path == "location" and np.abs(data).max() < 1e-4 and b not in ("Root", "Hips"):
                    continue
                for k in range(data.shape[1]):
                    y = data[:, k]
                    idx = np.array([0, n - 1]) if np.ptp(y) < 1e-5 else np.arange(n)
                    fc = bag.fcurves.new(f'pose.bones["{b}"].{path}', index=k)
                    fc.keyframe_points.add(len(idx))
                    co = np.stack([fr[idx], y[idx].astype(np.float32)], 1)
                    fc.keyframe_points.foreach_set("co", co.ravel())
                    for kp in fc.keyframe_points:
                        kp.interpolation = "LINEAR"
                    fc.update()
        tr = ad.nla_tracks.new()
        tr.name = name
        st = tr.strips.new(name, 1, act)
        st.name = name
        if hasattr(st, "action_slot"):
            st.action_slot = slot
        names.append(name)
    ad.action = None
    return names


def show(arm, name, frame_no=1):
    """Preview one clip in the viewport (mutes the NLA stack)."""
    ad = arm.animation_data
    for t in ad.nla_tracks:
        t.mute = True
    act = bpy.data.actions[name]
    ad.action = act
    ad.action_slot = act.slots[0]
    bpy.context.scene.frame_start, bpy.context.scene.frame_end = 1, int(act.frame_end)
    bpy.context.scene.frame_set(frame_no)

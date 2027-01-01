"""Joint layout. Character faces -Y, Z up, character-left = +X. Metres.
Bone names follow Unity Humanoid conventions for automatic avatar mapping."""
import numpy as np

V = lambda *a: np.array(a, dtype=np.float64)
BONES = {}  # name -> (head, tail, parent, deform)


def bone(name, head, tail, parent, deform=True):
    BONES[name] = (V(*head), V(*tail), parent, deform)


def mir(p):
    return V(-p[0], p[1], p[2])


bone("Root", (0, 0, 0), (0, 0.18, 0), None, False)
bone("Hips", (0, 0.005, 0.965), (0, 0.005, 1.06), "Root")
bone("Spine", (0, 0.005, 1.06), (0, 0.008, 1.19), "Hips")
bone("Chest", (0, 0.008, 1.19), (0, 0.012, 1.32), "Spine")
bone("UpperChest", (0, 0.012, 1.32), (0, 0.012, 1.475), "Chest")
bone("Neck", (0, 0.012, 1.485), (0, 0.006, 1.575), "UpperChest")
bone("Head", (0, 0.006, 1.575), (0, 0.006, 1.77), "Neck")

ARM_DIR = V(0.707, 0, -0.707)   # A-pose
PALM_N = V(-0.707, 0, -0.707)   # palm faces down/in (left hand)
SHOULDER = V(0.165, 0.012, 1.432)
UPPER_LEN, FORE_LEN = 0.275, 0.255
ELBOW = SHOULDER + ARM_DIR * UPPER_LEN + V(0, 0.012, 0)
WRIST = SHOULDER + ARM_DIR * (UPPER_LEN + FORE_LEN)

# fingers: (name, base offset along arm, offset across (-Y = thumb side), palm offset, lengths, radius)
FINGERS = [
    ("Index", 0.082, -0.0235, 0.0, (0.033, 0.024, 0.022), 0.0086),
    ("Middle", 0.085, -0.0050, 0.0, (0.037, 0.027, 0.023), 0.0088),
    ("Ring", 0.081, 0.0132, 0.0, (0.034, 0.025, 0.022), 0.0084),
    ("Little", 0.072, 0.0300, 0.0, (0.027, 0.020, 0.020), 0.0075),
    ("Thumb", 0.022, -0.028, 0.006, (0.034, 0.027, 0.023), 0.0112),
]
FINGER_JOINTS = {}  # (side, finger) -> [4 points]
for fname, along, across, pal, lens, rad in FINGERS:
    p = WRIST + ARM_DIR * along + V(0, across, 0) + PALM_N * pal
    d = ARM_DIR + V(0, across * 2.0, 0)
    if fname == "Thumb":
        d = ARM_DIR * 0.75 + V(0, -0.62, 0) + PALM_N * 0.22
    d = d / np.linalg.norm(d)
    pts = [p]
    for L in lens:
        pts.append(pts[-1] + d * L)
    FINGER_JOINTS[("L", fname)] = pts
    FINGER_JOINTS[("R", fname)] = [mir(q) for q in pts]

HIPJ, KNEE, ANKLE = V(0.092, 0.005, 0.945), V(0.102, -0.006, 0.505), V(0.108, 0.012, 0.085)
BALL, TOE = V(0.114, -0.108, 0.022), V(0.117, -0.168, 0.018)

for side, S in (("Left", "L"), ("Right", "R")):
    m = (lambda p: p) if S == "L" else mir
    bone(f"{side}Shoulder", m(V(0.028, 0.012, 1.43)), m(SHOULDER), "UpperChest")
    bone(f"{side}UpperArm", m(SHOULDER), m(ELBOW), f"{side}Shoulder")
    bone(f"{side}LowerArm", m(ELBOW), m(WRIST), f"{side}UpperArm")
    bone(f"{side}Hand", m(WRIST), m(WRIST + ARM_DIR * 0.08), f"{side}LowerArm")
    for fname, *_ in FINGERS:
        pts = FINGER_JOINTS[(S, fname)]
        parent = f"{side}Hand"
        for i, seg in enumerate(("Proximal", "Intermediate", "Distal")):
            nm = f"{side}{fname}{seg}"
            bone(nm, pts[i], pts[i + 1], parent)
            parent = nm
    bone(f"{side}UpperLeg", m(HIPJ), m(KNEE), "Hips")
    bone(f"{side}LowerLeg", m(KNEE), m(ANKLE), f"{side}UpperLeg")
    bone(f"{side}Foot", m(ANKLE), m(BALL), f"{side}LowerLeg")
    bone(f"{side}Toes", m(BALL), m(TOE), f"{side}Foot")
    # ears (2-bone physics chain)
    bone(f"ear_{S}_1", m(V(0.070, 0.008, 1.662)), m(V(0.112, 0.052, 1.688)), "Head")
    bone(f"ear_{S}_2", m(V(0.112, 0.052, 1.688)), m(V(0.165, 0.110, 1.722)), f"ear_{S}_1")

# hair physics chains
HAIR_CHAINS = {
    "hair_back": [(0, 0.085, 1.735), (0, 0.155, 1.715), (0, 0.215, 1.70), (0, 0.265, 1.70)],
    "hair_L": [(0.072, 0.03, 1.665), (0.096, 0.072, 1.60), (0.105, 0.098, 1.535), (0.10, 0.11, 1.47)],
    "hair_R": [(-0.072, 0.03, 1.665), (-0.096, 0.072, 1.60), (-0.105, 0.098, 1.535), (-0.10, 0.11, 1.47)],
    "braid": [(0, 0.10, 1.65), (0, 0.142, 1.56), (0, 0.158, 1.46), (0, 0.165, 1.36), (0, 0.168, 1.27)],
}
for chain, pts in HAIR_CHAINS.items():
    parent = "Head"
    for i in range(len(pts) - 1):
        nm = f"{chain}_{i + 1}"
        bone(nm, pts[i], pts[i + 1], parent)
        parent = nm

# tasset (waist armour) secondary bones
TASSETS = {"tasset_F_L": (0.07, -0.11), "tasset_F_R": (-0.07, -0.11), "tasset_B_L": (0.07, 0.11),
           "tasset_B_R": (-0.07, 0.11), "tasset_S_L": (0.16, 0.0), "tasset_S_R": (-0.16, 0.0)}
for nm, (x, y) in TASSETS.items():
    bone(nm, (x, y, 1.02), (x * 1.18, y * 1.18, 0.80), "Hips")

bone("scabbard", (0.178, -0.055, 1.052), (0.224, 0.355, 0.54), "Hips")

# modular attachment sockets (empty bones)
for S, side, m in (("L", "Left", lambda p: p), ("R", "Right", mir)):
    c = m(WRIST + ARM_DIR * 0.055 + PALM_N * 0.022)
    bone(f"hand_{S}", c, c + V(0, -0.06, 0), f"{side}Hand", False)
bone("back_socket", (0, 0.165, 1.36), (0, 0.165, 1.44), "UpperChest", False)
bone("hip_L", (0.165, 0.01, 1.035), (0.165, 0.01, 0.95), "Hips", False)

# IK controls (FK is default; influence driven by ik_fk_* custom properties)
for S, side, m in (("L", "Left", lambda p: p), ("R", "Right", mir)):
    bone(f"IK_Foot_{S}", m(ANKLE), m(BALL), "Root", False)
    bone(f"Pole_Knee_{S}", m(KNEE + V(0, -0.5, 0)), m(KNEE + V(0, -0.58, 0)), "Root", False)
    bone(f"IK_Hand_{S}", m(WRIST), m(WRIST + ARM_DIR * 0.08), "Root", False)
    bone(f"Pole_Elbow_{S}", m(ELBOW + V(0, 0.45, 0)), m(ELBOW + V(0, 0.53, 0)), "Root", False)

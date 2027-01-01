"""Build the Wood Elf: geometry, PBR materials, rig, blendshapes, NLA clips, .blend + .glb.
Run:  python3 blender/build.py  (needs the `bpy` 4.5 module, numpy<2, scikit-image, pillow, scipy)."""
import os, sys, time, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy, bmesh
from mathutils import Vector
from PIL import Image

import geo, character, textures
from skeleton import *
import anims

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUB = f"{ROOT}/public/models"
WEB = f"{ROOT}/src/assets"
os.makedirs(PUB, exist_ok=True)
os.makedirs(WEB, exist_ok=True)
T0 = time.time()


def log(*a):
    print(f"[{time.time() - T0:6.1f}s]", *a, flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30


# ------------------------------------------------------------ decimated SDF meshing
def decimated_polygonize(fn, lo, hi, voxel):
    v, f = geo.polygonize(fn, lo, hi, voxel)
    ratio = 0.36 if voxel < 0.00168 else (0.30 if voxel < 0.002 else 0.28)
    me = bpy.data.meshes.new("tmp")
    me.from_pydata(v.tolist(), [], f.tolist())
    ob = bpy.data.objects.new("tmp", me)
    scene.collection.objects.link(ob)
    mod = ob.modifiers.new("d", "DECIMATE")
    mod.ratio = ratio
    dg = bpy.context.evaluated_depsgraph_get()
    res = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    nv = np.array([p.co[:] for p in res.vertices])
    nf = [tuple(p.vertices) for p in res.polygons]
    bpy.data.objects.remove(ob)
    return nv, nf


character.polygonize = decimated_polygonize

log("geometry")
PARTS = character.build_all()
PROPS = character.build_props()

# ------------------------------------------------------------ materials
MAT_DEFS = {  # key: (texture set, roughness, metallic)
    "skin": ("skin", 0.5, 0), "eye": ("eye", 0.08, 0), "fabric": ("fabric", 0.85, 0), "scale": ("scale", 0.7, 0),
    "bark": ("bark", 0.8, 0), "leather": ("leather", 0.6, 0), "hair": ("hair", 0.55, 0), "gold": ("gold", 0.3, 1),
    "steel": ("steel", 0.3, 1), "gem": (None, 0.08, 0.6), "fx": (None, 0.3, 0),
}
MATS, IMAGES = {}, {}


def make_material(key):
    texset, rough, metal = MAT_DEFS[key]
    mat = bpy.data.materials.new(f"M_{key}")
    mat.use_nodes = True
    mat.use_backface_culling = False
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if key == "gem":
        bsdf.inputs["Base Color"].default_value = (0.012, 0.035, 0.13, 1)
        bsdf.inputs["Coat Weight"].default_value = 1.0
    if key == "fx":
        bsdf.inputs["Base Color"].default_value = (0.9, 0.55, 0.12, 1)
        bsdf.inputs["Emission Color"].default_value = (1.0, 0.48, 0.07, 1)
        bsdf.inputs["Emission Strength"].default_value = 0.9
        bsdf.inputs["Alpha"].default_value = 0.55
        mat.blend_method = "BLEND"
    if key == "skin":
        bsdf.inputs["Subsurface Weight"].default_value = 1.0
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.45, 0.22)
        bsdf.inputs["Subsurface Scale"].default_value = 0.004
    MATS[key] = mat
    return mat


for k in MAT_DEFS:
    make_material(k)


def wire_textures(key, maps):
    mat = MATS[key]
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]

    def img_node(path, data):
        img = bpy.data.images.load(path)
        img.name = os.path.basename(path)[:-4]
        if data:
            img.colorspace_settings.name = "Non-Color"
        IMAGES[img.name] = img
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        return n

    a = img_node(maps["albedo"], False)
    if key in ("eye", "skin"):
        nt.links.new(a.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        vc = nt.nodes.new("ShaderNodeVertexColor")
        vc.layer_name = "Col"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        nt.links.new(a.outputs["Color"], mix.inputs[6])
        nt.links.new(vc.outputs["Color"], mix.inputs[7])
        nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    if "normal" in maps:
        n = img_node(maps["normal"], True)
        nm = nt.nodes.new("ShaderNodeNormalMap")
        nm.inputs["Strength"].default_value = 0.8
        nt.links.new(n.outputs["Color"], nm.inputs["Color"])
        nt.links.new(nm.outputs["Normal"], bsdf.inputs["Normal"])
    if "orm" in maps:
        o = img_node(maps["orm"], True)
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(o.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])


# ------------------------------------------------------------ objects
def make_object(part, coll, armature=None):
    me = bpy.data.meshes.new(part.name)
    me.from_pydata(part.verts().tolist(), [], part.f)
    assert len(me.polygons) == len(part.f)
    uv = me.uv_layers.new(name="UVMap")
    uv.data.foreach_set("uv", np.array(part.uv, np.float32).ravel())
    col = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
    c = np.concatenate(part.col)
    col.data.foreach_set("color", np.c_[c, np.ones(len(c))].astype(np.float32).ravel())
    me.materials.append(MATS[part.material])
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    ob = bpy.data.objects.new(part.name, me)
    coll.objects.link(ob)
    if armature:
        groups = {}
        for i, w in enumerate(part.w):
            top = sorted(w.items(), key=lambda kv: -kv[1])[:4]
            tot = sum(v for _, v in top) or 1
            if not top:
                raise RuntimeError(f"unweighted vertex in {part.name}")
            for b, v in top:
                if b not in groups:
                    assert b in BONES, b
                    groups[b] = ob.vertex_groups.new(name=b)
                groups[b].add([i], v / tot, "REPLACE")
        ob.parent = armature
        mod = ob.modifiers.new("Armature", "ARMATURE")
        mod.object = armature
    return ob


def collection(name):
    c = bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c


char_coll = collection("WoodElf")
prop_coll = collection("Modular_Props")

# ------------------------------------------------------------ armature
log("rig")
arm_data = bpy.data.armatures.new("ElfRig")
arm = bpy.data.objects.new("ElfRig", arm_data)
char_coll.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
for name, (head, tail, parent, deform) in BONES.items():
    b = arm_data.edit_bones.new(name)
    b.head, b.tail, b.use_deform = Vector(head), Vector(tail), deform
    if parent:
        b.parent = arm_data.edit_bones[parent]
    hand = any(k in name for k in ("Hand", "Thumb", "Index", "Middle", "Ring", "Little"))
    if hand:
        b.align_roll(Vector((0.707 if ("Right" in name or name.endswith("_R")) else -0.707, 0, -0.707)) * -1)
    elif abs(b.vector.normalized().y) > 0.8:
        b.align_roll(Vector((0, 0, 1)))
    else:
        b.align_roll(Vector((0, -1, 0)))


def signed_angle(u, v, normal):
    a = u.angle(v)
    return -a if u.cross(v).angle(normal) < 1 else a


poles = {}
for S, side in (("L", "Left"), ("R", "Right")):
    for lo, hi, tgt, pole in ((f"{side}LowerLeg", f"{side}UpperLeg", f"IK_Foot_{S}", f"Pole_Knee_{S}"),
                              (f"{side}LowerArm", f"{side}UpperArm", f"IK_Hand_{S}", f"Pole_Elbow_{S}")):
        base, t, p, l = (arm_data.edit_bones[n] for n in (hi, tgt, pole, lo))
        pn = (t.head - base.head).cross(p.head - base.head)
        axis = pn.cross(base.tail - base.head)
        poles[lo] = signed_angle(base.x_axis, axis, base.tail - base.head)
bpy.ops.object.mode_set(mode="OBJECT")

groups = {"Deform": [], "Sockets": [], "IK_Controls": [], "Physics": []}
for name, (_, _, _, deform) in BONES.items():
    if name.startswith(("IK_", "Pole_")):
        groups["IK_Controls"].append(name)
    elif name.startswith(("hand_", "back_", "hip_")):
        groups["Sockets"].append(name)
    elif name.startswith(("ear_", "hair_", "braid", "tasset")):
        groups["Physics"].append(name)
    else:
        groups["Deform"].append(name)
for gname, names in groups.items():
    bc = arm_data.collections.new(gname)
    for n in names:
        bc.assign(arm_data.bones[n])


def ik_driver(con, prop):
    d = con.driver_add("influence").driver
    d.type = "AVERAGE"
    var = d.variables.new()
    var.targets[0].id = arm
    var.targets[0].data_path = f'["{prop}"]'


for S, side in (("L", "Left"), ("R", "Right")):
    for limb, lo, end, tgt, pole in (("leg", f"{side}LowerLeg", f"{side}Foot", f"IK_Foot_{S}", f"Pole_Knee_{S}"),
                                     ("arm", f"{side}LowerArm", f"{side}Hand", f"IK_Hand_{S}", f"Pole_Elbow_{S}")):
        prop = f"ik_fk_{limb}_{S}"
        arm[prop] = 0.0
        arm.id_properties_ui(prop).update(min=0.0, max=1.0, description="0 = FK (baked clips), 1 = IK")
        c = arm.pose.bones[lo].constraints.new("IK")
        c.name = "IK"
        c.target, c.subtarget = arm, tgt
        c.pole_target, c.pole_subtarget = arm, pole
        c.pole_angle = poles[lo]
        c.chain_count = 2
        ik_driver(c, prop)
        r = arm.pose.bones[end].constraints.new("COPY_ROTATION")
        r.name = "IK_Rotation"
        r.target, r.subtarget = arm, tgt
        ik_driver(r, prop)
for pb in arm.pose.bones:
    pb.rotation_mode = "QUATERNION"

# sockets as empties for DCC users
for s in ("hand_L", "hand_R", "back_socket", "hip_L"):
    e = bpy.data.objects.new(f"SOCKET_{s}", None)
    e.empty_display_size = 0.04
    e.empty_display_type = "ARROWS"
    char_coll.objects.link(e)
    e.parent, e.parent_type, e.parent_bone = arm, "BONE", s
    e.location = (0, -arm.data.bones[s].length, 0)

# ------------------------------------------------------------ meshes
log("meshes")
OBJS = {name: make_object(p, char_coll, arm) for name, p in PARTS.items()}

skin = OBJS["Skin"]
bpy.context.view_layer.objects.active = skin
skin.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.0015)
bpy.ops.object.mode_set(mode="OBJECT")
log("skin UVs")


def add_keys(ob):
    """ARKit-style facial blendshapes computed as displacement fields."""
    co = np.array([v.co[:] for v in ob.data.vertices])
    ob.shape_key_add(name="Basis")
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    face = (z > 1.50) & (np.abs(x) < 0.075) & (y < -0.035)

    def fall(cx, cz, rx, rz):
        d = np.sqrt(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2)
        return (1 - geo.smooth(0.3, 1.0, d)) * face

    def key(name, delta):
        k = ob.shape_key_add(name=name, from_mix=False)
        k.data.foreach_set("co", (co + delta).astype(np.float32).ravel())

    def vec(w, dx=0, dy=0, dz=0):
        return np.stack([w * dx, w * dy, w * dz], 1)

    MZ = character.MOUTH_Z
    if ob.name == "Skin":
        for S, nm in (("L", "Left"), ("R", "Right")):
            delta = np.zeros_like(co)
            c = character.EYE[S]
            sx = 1 if S == "L" else -1
            for s, upper, start, n, nv in PARTS["Skin"].lids:
                if s != S:
                    continue
                for i in range(n):
                    t = (i % nv) / (nv - 1)
                    xx = ((i // nv) / (n // nv - 1) - 0.5) * 2
                    arch = max(0, 1 - xx * xx) ** 0.6
                    up, lo = 0.245 * arch + 0.11 * xx * sx, -0.255 * arch + 0.11 * xx * sx
                    meet = up + (lo - up) * 0.82
                    shift = (meet - (up if upper else lo)) * (1 - t) - (0.04 * arch * (1 - t) if upper else -0.02 * arch * (1 - t))
                    q = co[start + i] - c
                    r = np.linalg.norm(q)
                    el = np.arcsin(q[2] / r) + shift
                    yaw = np.arctan2(q[0], -q[1])
                    r += 0.0006 * (1 - t)
                    delta[start + i] = c + r * np.array([np.sin(yaw) * np.cos(el), -np.cos(yaw) * np.cos(el), np.sin(el)]) - co[start + i]
            key(f"eyeBlink{nm}", delta)
    lower = face * (1 - geo.smooth(MZ - 0.0012, MZ + 0.0008, z)) * geo.smooth(1.515, 1.57, z) * (1 - geo.smooth(0.025, 0.065, np.abs(x)))
    key("jawOpen", vec(lower, dy=0.003, dz=-0.012))
    brow = fall(0.024, 1.692, 0.04, 0.024) + fall(-0.024, 1.692, 0.04, 0.024)
    key("browInnerUp", vec(np.clip(brow * (1 - geo.smooth(0.015, 0.05, np.abs(x))), 0, 1), dz=0.008))
    for sx, nm in ((1, "Left"), (-1, "Right")):
        w = fall(sx * 0.016, 1.689, 0.035, 0.02)
        key(f"browDown{nm}", vec(w, dx=-sx * 0.0025, dy=-0.0015, dz=-0.0055))
        w = fall(sx * 0.022, MZ - 0.001, 0.02, 0.018)
        key(f"mouthSmile{nm}", vec(w, dx=sx * 0.004, dy=0.0025, dz=0.0055))
    w = fall(0, MZ - 0.002, 0.038, 0.02)
    key("mouthPucker", np.stack([-x * w * 0.35, -w * 0.006, w * 0.0], 1))


for n in ("Skin", "Brows"):
    add_keys(OBJS[n])

# ------------------------------------------------------------ props
PROP_OBJS = []
for name, info in PROPS.items():
    holder = bpy.data.objects.new(f"PROP_{name}", None)
    holder["socket"] = info["socket"]
    prop_coll.objects.link(holder)
    PROP_OBJS.append(holder)
    for part in info["parts"].values():
        o = make_object(part, prop_coll)
        o.parent = holder
        PROP_OBJS.append(o)

# ------------------------------------------------------------ textures
log("textures (4K)")
maps = textures.all_tileables()
log("tileables done")
me = skin.data
me.calc_loop_triangles()
uvs = np.zeros(len(me.loops) * 2, np.float32)
me.uv_layers[0].data.foreach_get("uv", uvs)
uvs = uvs.reshape(-1, 2)
tl = np.array([t.loops[:] for t in me.loop_triangles])
tv = np.array([t.vertices[:] for t in me.loop_triangles])
co = np.array([v.co[:] for v in me.vertices])
maps["skin"] = textures.skin_textures(uvs[tl], co[tv])
maps["eye"] = textures.eye_texture()
for k, m in maps.items():
    wire_textures(k, m)
log("skin painted")

# ------------------------------------------------------------ animation
log("animation")
clips = anims.bake(arm)
log(len(clips), "clips baked")


def select(objs):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_set(False)
        o.select_set(True)


def export_glb(path, objs, animations=True):
    select(objs)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format="GLB", use_selection=True, export_extras=True,
        export_animations=animations, export_animation_mode="NLA_TRACKS", export_force_sampling=True,
        export_optimize_animation_size=True, export_anim_slide_to_zero=True,
        export_morph=True, export_morph_animation=False, export_morph_normal=False, export_try_sparse_sk=True,
        export_def_bones=False, export_image_format="AUTO", export_vertex_color="MATERIAL")


CHAR_OBJS = [arm] + list(OBJS.values())


def retexture(size_for):
    for name, img in IMAGES.items():
        src = f"{textures.OUT}/{name}.jpg"
        size = size_for(name)
        if size:
            d = f"{textures.OUT}/{size}"
            os.makedirs(d, exist_ok=True)
            im = Image.open(src)
            if im.width > size:
                im = im.resize((size, size), Image.LANCZOS)
            src = f"{d}/{name}.jpg"
            im.save(src, quality=80)
        img.filepath = src
        img.reload()


# web build: compact textures, embedded in the page
log("export web glb")
retexture(lambda n: 2048 if n in ("skin_albedo", "skin_normal") else 512 if n.startswith(("gold", "steel", "eye", "skin_orm")) or n.endswith("_orm") else 1024)
export_glb("/tmp/elf_web.glb", CHAR_OBJS)
export_glb("/tmp/props_web.glb", PROP_OBJS, False)
import gzip
for src, dst in (("/tmp/elf_web.glb", f"{WEB}/elf.glb.gz.bin"), ("/tmp/props_web.glb", f"{WEB}/props.glb.gz.bin")):
    with open(src, "rb") as f, open(dst, "wb") as g:
        g.write(gzip.compress(f.read(), 9))
    log(dst, os.path.getsize(src) // 1024, "KB ->", os.path.getsize(dst) // 1024, "KB")

# downloadable game GLB at 2K
log("export download glb")
retexture(lambda n: 2048)
export_glb(f"{PUB}/wood_elf.glb", CHAR_OBJS)
export_glb(f"{PUB}/modular_props.glb", PROP_OBJS, False)

# .blend with the 4K masters packed
log("save blend")
retexture(lambda n: None)
for img in IMAGES.values():
    img.pack()

# preview lighting + camera (transparent film, studio lights)
world = bpy.data.worlds.new("Studio")
scene.world = world
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.20, 0.19, 0.18, 1)
scene.render.film_transparent = True
studio = collection("Preview_Studio")
for name, loc, energy, size, colr in (("Key", (1.6, -1.8, 2.7), 55, 0.9, (1, 0.93, 0.84)), ("Fill", (-2.0, -1.0, 1.5), 18, 1.6, (0.82, 0.88, 1)),
                                       ("Rim", (-0.6, 1.8, 2.4), 60, 0.7, (1, 0.82, 0.62)), ("Front", (2.2, 0.3, 1.4), 16, 1.2, (1, 0.96, 0.92))):
    l = bpy.data.lights.new(name, "AREA")
    l.energy, l.size, l.color = energy, size, colr
    o = bpy.data.objects.new(name, l)
    studio.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector((0, 0, 1.1)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
cam = bpy.data.cameras.new("Cam")
cam.lens = 85
co_ = bpy.data.objects.new("Cam", cam)
studio.objects.link(co_)
co_.location = (4.3, -1.7, 1.30)
co_.rotation_euler = (Vector((0, -0.1, 0.94)) - co_.location).to_track_quat("-Z", "Y").to_euler()
scene.camera = co_
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
prop_coll.hide_viewport = True
prop_coll.hide_render = True
arm.animation_data.action = None
anims.show(arm, "reference_pose")
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=f"{PUB}/wood_elf.blend", compress=True)

stats = {"tris": int(sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in OBJS.values())),
         "bones": len(BONES), "clips": clips, "files": {f: os.path.getsize(f"{PUB}/{f}") for f in os.listdir(PUB)}}
json.dump(stats, open(f"{WEB}/stats.json", "w"))
log("done", stats["tris"], "tris", stats["files"])

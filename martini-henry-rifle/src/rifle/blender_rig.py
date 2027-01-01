"""Armature for martini_henry_mk4.glb.

1. File > Import > glTF 2.0 (.glb)
2. Open this file in the Text Editor and press Run Script.
Pose Bone_Lever (rotate about local X, 0 to -35 deg) to work the action.
"""
import bpy
from math import radians
from mathutils import Vector

scene = bpy.context.scene

# The GLB carries a baked Cycle_Action clip; remove it so the rig has control.
for ob in scene.objects:
    if ob.name.startswith(("GEO_", "Root_")) and ob.animation_data:
        ob.animation_data_clear()
        ob.rotation_mode = "XYZ"
        ob.rotation_euler = (0, 0, 0)
bpy.context.view_layer.update()

def world(name):
    return bpy.data.objects[name].matrix_world.translation.copy()

arm = bpy.data.armatures.new("MartiniHenry_Armature")
rig = bpy.data.objects.new("MartiniHenry_Rig", arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")

# glTF import maps the viewer's +X (muzzle) to Blender +X and +Y (up) to +Z.
# A hinge bone must point along the rifle (bone Y = length axis) with its roll
# set so that local X is the lateral hinge axis. Bones whose free end is to the
# rear point toward the butt, which gives the signs quoted in the brief.
FORE = Vector((1, 0, 0))
AFT = Vector((-1, 0, 0))
UP = Vector((0, 0, 1))

def bone(name, head, direction, parent=None, length=0.03):
    b = arm.edit_bones.new(name)
    b.head = head
    b.tail = head + direction * length
    b.align_roll(UP if abs(direction.z) < 0.5 else FORE)
    if parent:
        b.parent = arm.edit_bones[parent]
    return b

bone("Bone_Master", Vector((0, 0, 0)), UP, length=0.1)
PARTS = {
    "Bone_Lever": ("GEO_Lever_Action", AFT),
    "Bone_BreechBlock": ("GEO_Breech_Block", FORE),
    "Bone_Extractor": ("GEO_Extractor", FORE),
    "Bone_CockingIndicator": ("GEO_Cocking_Indicator", FORE),
    "Bone_Trigger": ("GEO_Trigger", FORE),
    "Bone_SightLadder": ("GEO_Sight_Ladder", FORE),
}
for bname, (oname, direction) in PARTS.items():
    bone(bname, world(oname), direction, "Bone_Master")
bone("Bone_SightSlider", world("GEO_Sight_Slider"), FORE, "Bone_SightLadder")
bpy.ops.object.mode_set(mode="OBJECT")
PARTS = {b: o for b, (o, _) in PARTS.items()}

# Rigid bone parenting, keeping every mesh where it is.
PARTS["Bone_SightSlider"] = "GEO_Sight_Slider"
PARTS["Bone_Master"] = "Root_Martini_Henry"
bpy.context.view_layer.update()
matrices = {o: bpy.data.objects[o].matrix_world.copy() for o in PARTS.values()}
# parents first, so that a re-parented ancestor does not displace a child
order = ["Bone_Master"] + [b for b in PARTS if b != "Bone_Master"]
for bname in order:
    ob = bpy.data.objects[PARTS[bname]]
    ob.parent = rig
    ob.parent_type = "BONE"
    ob.parent_bone = bname
    bpy.context.view_layer.update()
    ob.matrix_world = matrices[ob.name]

pb = rig.pose.bones
for b in pb:
    b.rotation_mode = "XYZ"

def limit_rot(name, lo, hi):
    c = pb[name].constraints.new("LIMIT_ROTATION")
    c.use_limit_x = c.use_limit_y = c.use_limit_z = True
    c.min_x, c.max_x = radians(lo), radians(hi)
    c.owner_space = "LOCAL"
    c.use_transform_limit = True

def follow_lever(name, from_lo, from_hi, to_lo, to_hi):
    """Transformation constraint: lever local X rotation -> bone local X."""
    c = pb[name].constraints.new("TRANSFORM")
    c.target, c.subtarget = rig, "Bone_Lever"
    c.target_space = c.owner_space = "LOCAL"
    c.map_from, c.map_to = "ROTATION", "ROTATION"
    c.from_min_x_rot, c.from_max_x_rot = radians(from_lo), radians(from_hi)
    c.map_to_x_from = "X"
    c.to_min_x_rot, c.to_max_x_rot = radians(to_lo), radians(to_hi)
    c.use_motion_extrapolate = False

limit_rot("Bone_Lever", -35, 0)
follow_lever("Bone_BreechBlock", -35, 0, -15, 0)
follow_lever("Bone_Extractor", -35, -30, 10, 0)
limit_rot("Bone_CockingIndicator", 0, 45)   # 0 = cocked, 45 = fired
limit_rot("Bone_Trigger", -13, 0)
limit_rot("Bone_SightLadder", -90, 0)

s = pb["Bone_SightSlider"].constraints.new("LIMIT_LOCATION")
s.owner_space = "LOCAL"
s.use_transform_limit = True
for axis in "xyz":
    setattr(s, "use_min_" + axis, True)
    setattr(s, "use_max_" + axis, True)
# Bone local Y lies along the barrel: 100 yd = 0, 1000 yd = 3.3 cm toward the leaf tip.
s.min_y, s.max_y = -0.033, 0.0

print("Martini-Henry rig ready.")

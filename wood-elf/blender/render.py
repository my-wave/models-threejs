"""Cycles preview renders from the saved .blend.
python3 blender/render.py out_dir  clip:frame:view [...]   view = ref|front|back|face|hand|side"""
import sys, os
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, f"{ROOT}/blender")
import anims

bpy.ops.wm.open_mainfile(filepath=f"{ROOT}/public/models/wood_elf.blend")
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = int(os.environ.get("SPP", 24))
scene.cycles.use_denoising = True
scene.render.film_transparent = False
arm = bpy.data.objects["ElfRig"]
cam = scene.camera
for img in bpy.data.images:  # preview only: keep memory small, never saved back
    if img.size[0] > 1024:
        img.scale(1024, 1024)
VIEWS = {  # location, target, lens, size
    "ref": ((4.3, -1.7, 1.30), (0, -0.1, 0.94), 85, (600, 820)),
    "front": ((0.6, -4.6, 1.25), (0, 0, 0.92), 85, (600, 820)),
    "back": ((1.4, 4.4, 1.4), (0, 0, 0.92), 85, (600, 820)),
    "wide": ((3.6, -3.6, 1.6), (0, 0, 0.82), 62, (480, 560)),
    "facef": ((0.12, -1.2, 1.67), (0, -0.02, 1.645), 110, (560, 640)),
    "face": ((0.75, -0.95, 1.70), (0, -0.02, 1.645), 100, (640, 640)),
    "hand": ((1.5, -1.3, 1.6), (0, -0.4, 1.33), 100, (600, 500)),
    "feet": ((1.5, -1.3, 0.7), (0, -0.02, 0.2), 80, (600, 450)),
}
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for spec in sys.argv[2:]:
    clip, frame, view = spec.split(":")
    anims.show(arm, clip, int(frame))
    loc, tgt, lens, size = VIEWS[view]
    cam.location = loc
    cam.data.lens = lens
    cam.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = f"{out}/{clip}_{frame}_{view}.png"
    bpy.ops.render.render(write_still=True)

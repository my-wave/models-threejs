"""Sanity checks on the saved .blend: IK mode must reproduce the baked FK poses."""
import os, sys, bpy
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, f"{ROOT}/blender")
import anims
bpy.ops.wm.open_mainfile(filepath=f"{ROOT}/public/models/wood_elf.blend")
arm = bpy.data.objects["ElfRig"]
names = [f"{s}{b}" for s in ("Left", "Right") for b in ("LowerLeg", "Foot", "LowerArm", "Hand")]
worst = {n: 0.0 for n in names}
for clip, frame in (("idle", 1), ("walk", 9), ("run", 14), ("hit_right_weapon", 20), ("knockback_fall", 50), ("trip", 20), ("shoot_bow", 30)):
    anims.show(arm, clip, frame)
    res = []
    for v in (0.0, 1.0):
        for p in ("ik_fk_leg_L", "ik_fk_leg_R", "ik_fk_arm_L", "ik_fk_arm_R"):
            arm[p] = v
        arm.update_tag()
        bpy.context.view_layer.update()
        res.append({n: (arm.pose.bones[n].head.copy(), arm.pose.bones[n].tail.copy()) for n in names})
    for n in names:
        e = max((res[0][n][0] - res[1][n][0]).length, (res[0][n][1] - res[1][n][1]).length)
        worst[n] = max(worst[n], e)
    for p in ("ik_fk_leg_L", "ik_fk_leg_R", "ik_fk_arm_L", "ik_fk_arm_R"):
        arm[p] = 0.0
print("IK vs FK max error (mm):", {n: round(v * 1000, 1) for n, v in worst.items()})
print("actions:", len(bpy.data.actions), "nla tracks:", len(arm.animation_data.nla_tracks))
print("shape keys:", [k.name for k in bpy.data.objects["Skin"].data.shape_keys.key_blocks])

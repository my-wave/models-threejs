# Sylvan Warrior-Mage: wood elf character and viewer

## Files
| File | Contents |
|---|---|
| `public/models/wood_elf.blend` | Master file. 4096px PBR maps packed (eyes 1024), rig, IK/FK switches, 54 actions on NLA tracks, `Modular_Props` collection (hidden), preview lights with transparent film |
| `public/models/wood_elf.glb` | Game export, 2K textures, skins, blendshapes, 54 animations |
| `public/models/modular_props.glb` | Sword L/R, shield, bow, arrow, crossbow, axe, javelin, sand |

## Rig
- Bone names follow Unity Humanoid conventions. Not a Rigify rig.
- IK/FK: armature custom properties `ik_fk_leg_L/R`, `ik_fk_arm_L/R` (0 = FK, the baked clips; 1 = IK using `IK_*` and `Pole_*` bones).
- Sockets (empty bones): `hand_L`, `hand_R`, `back_socket`, `hip_L`. The default scabbard and back blade are separate objects, not parented to the sockets.
- Secondary bones: `ear_*`, `hair_*`, `braid_*`, `tasset_*`, `scabbard`. Their motion is baked into the clips; there is no runtime physics.
- Root motion is on the `Root` bone (walk, run, crouch, turns, some attacks).
- FX is its own mesh, `FX_Tendrils`: hide or delete it freely.

## Using the props
Each `PROP_*` group is positioned for the bind pose. With the skeleton in bind pose, parent it to its socket keeping the world transform (see `src/viewer/engine.ts`).

## Rebuilding
Needs `bpy==4.5.*`, `numpy<2`, `scikit-image`, `scipy`, `pillow` (Python 3.11).
```
python3 blender/build.py       # models, textures, clips, exports
python3 blender/test_rig.py    # IK vs FK check
python3 blender/render.py out reference_pose:1:ref
npm run build                  # web viewer
```

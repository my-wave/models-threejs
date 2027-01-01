# Martini-Henry Range

First-person Martini-Henry mechanics in TypeScript, three.js, GLSL and Rapier.

## Run
```bash
npm install
npm run dev                 # development server
npm run build               # single self-contained file: dist/index.html
npx tsx tests/sim.ts        # headless: state machine, sight maths, casing physics

# browser checks + screenshots (build first)
npm i --no-save playwright && npx playwright install chromium
node tests/browser.cjs
```

## Controls
Mouse look · WASD move · Shift sprint · **Left click** fire · **Right click (hold)** aim ·
**R** reload / resume · **X** interrupt · **T** refill · **B** slow motion · **C** colliders ·
**H** state panel · Esc pause.

## Stages
| Stage | Code | Screenshots (`docs/stages/`) |
|---|---|---|
| 0 Examine | `docs/PHASE1_REPORT.md` | |
| 1 Rig | `weapon/viewModel.ts`, `hands.ts`, `merge.ts` | `1-rig-hip` |
| 2 States, animation | `weapon/stateMachine.ts` | `2-lever-down`, `2-insert-round`, `2-seat-round` |
| 3 Aiming | `weapon/pose.ts` | `3-aim-sights` |
| 4 Effects | `effects/`, `render.ts` | `4-muzzle-flash`, `4-smoke-aimed`, `4-smoke-world-space` |
| 5 Physics | `physics/`, `debug.ts` | `5-case-ejecting`, `5-colliders` |
| 6 Sound | `audio.ts` | |

All paths are under `src/game/`. **Tunable values: `src/game/config.ts`.** The range layout is in
`world/layout.ts` and the collider boxes in `physics/colliders.ts`.
`src/vendor/martini/` is an unchanged copy of the model code.

## Weapon rules
`ready → firing → spent → opening (case ejects) → inserting → closing → ready`

Fire works only in `ready`. A click in `spent` or `open` gives a dry click.
R pressed during recoil is queued.

Interrupting a reload (X or sprinting):
| When | Result |
|---|---|
| before extraction | lever shuts, the fired case stays in the chamber |
| after extraction, nothing seated | breech stays open; R resumes |
| round in hand, not seated | round goes back to the pouch |
| round already seated | stays seated; R closes the lever |

The invariant `pouch + hand + chambered + fired = total` is tested every frame.

## Casing physics
Fixed 240 Hz step with CCD, in two stages. The case starts in a simulation in **rifle space**, so turning
fast cannot drive the receiver through it. Once clear of the action it moves to the **world** simulation,
where a swept test against the rifle boxes stops the moving weapon passing through it.

There is **no separate view-model pass**, so cases cannot jump as they leave the gun. To stop the barrel
entering walls, the player is kept 1.3 m away from them.

## Reference video, real rifle and this demo
**The video was not viewed** (YouTube blocked the download). Only a few public stills were available.
The canted reload pose and hand layout follow them. **All timings, recoil, smoke and flash are my own
choices and have not been compared with the video.**

* The real action starts cocking on the opening stroke and completes it on closing. The game does both.
* The real indicator tilts back when cocked. The model's demo rig showed the reverse.
* The stills show a silvery round; the game keeps the model's brass .577/450.
* The bullet follows the sight line with no drop or travel time, so the sights are exact at every range.
  A real rifle would need the backsight set for the distance.

## Sound sources
| Cue | Source | Licence |
|---|---|---|
| shot1–3 | ["Gunshots"](https://opengameart.org/content/gunshots), *Black Powder.wav*, uploader kurt | CC0 as tagged, **see warning** |
| insert | ["Gun Reload Sound Effects"](https://opengameart.org/content/gun-reload-sound-effects), BMacZero | CC0 |
| lever, block, extract, dry, brass, thud, steel | ["100 CC0 metal and wood SFX"](https://opengameart.org/content/100-cc0-metal-and-wood-sfx), rubberduck | CC0 |
| low thump, echo tail | synthesised in `audio.ts` | own |

Nothing was taken from the video.

* **Warning:** the gunshot uploader wrote that he found the files on his computer and that the guns were
  not his. The CC0 tag is therefore doubtful. Replace these three before any release.
* **Placeholders:** lever, extraction and lever-close are generic metal sounds, not a Martini. Casing
  impacts are pitched-up metal hits, not recorded brass.

## Other placeholders and limits
* Hands and sleeves are simple procedural shapes.
* The hand colliders are fixed boxes and do not follow the hand animation. Block and lever colliders do move.
* When aiming, the stock wrist fills much of the lower view. `sight.eyeX` moves the eye.
* The model repository has no licence file. Check your right to use it.

## Verified
Headless Chromium with software rendering, plus the Node tests:
* 60 shoot/reload cycles in the game loop while moving, turning fast and aiming: none stuck, no round lost.
* No casing sample below the floor, outside the walls or inside the rifle boxes (about 250,000 samples).
* At 10, 25 and 50 m, shots registered 0.0 cm from the aim point and the front blade tip sat on the screen centre row.
* Nearest visible rifle/hand vertex was 7 cm (near plane 1 cm) at aspect ratios 0.5, 1.33, 1.78 and 3.56.
* Real mouse and keyboard input: pointer lock, look, aim, fire, reload, walk; all 13 sounds decode.

## Not verified
* **60 FPS**: there was no GPU. Measured only about 1.7 ms CPU per frame without drawing and about 410 draw
  calls. The fps figure in the screenshots is meaningless. Dense smoke is the likeliest cost (overdraw).
* **How it sounds**: I could not listen. Levels and timing by ear are untested.
* **How it feels**: recoil, animation timing and mouse sensitivity have not been played by a person.
* **Match with the reference video.**
* The collision tests check boxes, not the visible mesh, so small visual overlaps may occur.
* Firefox and Safari.

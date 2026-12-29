# The Cheerful Pessimist – Mechanics Specification

Version: 0.74 | Base commit `ef4b5b6`; review rounds 2–42, 2026-11-12; v0.43–0.50 2026-11-18/28; v0.62–0.74 2026-12-12

---

## 0. How to use this document

Every rule has a stable ID (`CMB-012`, `INV-004`, `SKL-FIREBALL-03`) that is never reused or renumbered — edit the text next to an ID, never the ID itself. Every rule carries a status tag: `[IMPL]` = implemented and reachable in play, `[PARTIAL]` = implemented but incomplete/only some branches reachable, `[UNUSED]` = data/code exists but nothing calls it, `[UNKNOWN]` = behaviour cannot be determined from the code. All numbers live in tables with the **code constant name** so you can change either the table or the constant and the other must follow. Anything marked `[UNKNOWN]` also appears in §10 Open Questions rather than being guessed at.

---

## 0.1 Table of contents & quick reference

### Document map

| Section | Covers |
|---|---|
| **§1 Overview** | Core concept, game loop, tech stack & persistence |
| **§2 Global Conventions** | Clock & actions (`GLB-001`..), coordinates, RNG, rounding, dice, keybindings (`CTL-001`..`CTL-023`), screen layout, Event Log & start-menu options (`GLB-030`..`GLB-038`) |
| **§3 World Map & Traversal** | Layers & 139 tiles (§3.1–§3.3), walking (§3.4), **Jumping** (§3.4.1), **Swimming, water depth, breath & drowning** (§3.4.2), **Doors, containers, keys & lockpicking** (§3.4.3), lighting & FOV (§3.5), NPC routines, wake-up placement & vision (§3.6), level transitions (§3.7) |
| **§4 Character Sheet** | Creation (§4.1), characteristics (§4.2), derived stats incl. carry capacity (§4.3), XP (§4.4), resources (§4.5), status effects (§4.6), **Fatigue ladder, Combat Stamina Pool (`MaxSP` / `AWF` / `WWF`), sources & recovery** (§4.7) |
| **§5 Inventory & Equipment** | 15 equipment slots (§5.1), **Carry capacity, weight thresholds & stacking** (§5.2), item categories (§5.3), inventory actions (§5.4), loot sources (§5.5) |
| **§6 Combat** | Initiation (§6.1), AP cycles (§6.2), player actions (§6.3), 10-step hit/damage/ward/armour pipeline (§6.4), wounds & death (§6.5), **Combat special effects — levels of success, wheel/AI & all 19 effects incl. `Bash` and `Withdraw`** (§6.6), **weapon reach & Engagement** (§6.6.1), ranged (§6.7), prone/evade/ward (§6.8), AI (§6.9), object smashing (§6.12), **Shapeshifting Artifact** (§6.13) |
| **§7 Skills** | System rules (§7.0), active vs unused skill index (§7.1), 23 standard cards (§7.2: `SKL-ATHLETICS`, `SKL-ENDURANCE`, `SKL-EVADE`, `SKL-PERCEPTION`, `SKL-SWIM`), 38 professional cards (§7.3: `SKL-ACROBATICS`, `SKL-LOCKPICKING`), combat styles (§7.4) |
| **§8 Balance Tables** | Consolidated constants for time (§8.1), combat (§8.2), movement/jump/swim (§8.3), fatigue/wounds (§8.4), inventory (§8.5), sight (§8.6), creatures/gear/chargen (§8.7–§8.12) |
| **§9–§11** | Code map (§9), Discrepancies `DSC-001`..`DSC-058` & Open Questions `OQ-01`..`OQ-18` (§10), Changelog & self-check (§11) |

### Quick reference — "how does X work?"

| Mechanic / question | One-line rule | Full rules | Skill card & constants |
|---|---|---|---|
| **Carry capacity (max load)** | `Weight_kg × 0.5 × (STR + CON) / 24` **kg**; carried load sums storage + equipped in grams (`Σ weight × max(1, qty)`) | **§5.2** (`INV-021`–`INV-024`, `INV-048`–`INV-049`), §4.3 `CHR-032` | `GetCarryCapacityKg`, `GetCurrentCarriedWeightGrams` |
| **How weight affects Jump & Swim** | Pickup hard-caps at carry capacity; Jump subtracts `Carried_kg` from `Athletics`; Swim sinks at `floor((STR + CON) / 2)` **kg** | **§5.2** (3-threshold comparison table) | §3.4.1, §3.4.2 |
| **Jumping (distance, roll, failure, fumble)** | Max tiles from `Athletics − Weight_kg` (`30/40/55/75/100` → `1..5` tiles; 5+ needs `Athletics ≥ 115`; Heavy armour `−1`; 1 bad leg caps at `1`, 2 at `0`); roll `d100` vs `Athletics + (+50/+20/+10/−10/−20)`; `+1` desperate tile lands prone; fumble rolls `Endurance` or deals `1` / `1d4` leg damage | **§3.4.1** (`WLD-047`–`WLD-055`) | §7.2 `SKL-ATHLETICS`, `SKL-ENDURANCE`; §8.2 `CombatJumpApCost = 2`, §8.3 |
| **Swimming, load fatigue & sinking** | Shallow (`1`) = free walk; Deep (`2`) / Very Deep (`3`) = roll `Swim` on entry (`2→3` rolls again); load `<30%` of swim limit = 0 fatigue, `30–99%` = +1 Fatigue every `200/100/45/30/20/15/10` actions; `≥100%` sinks & restricts exits | **§3.4.2** (`WLD-056`–`WLD-066`) | §7.2 `SKL-SWIM`; §8.3 `SwimFatigueIntervalActions` |
| **Underwater breath, asphyxia & drowning** | Underwater when too heavy, floundering, or `Fatigue ≥ 4` (`Exhausted`); extinguishes held torches/lanterns; `BreathLimit = max(1, Endurance)`; at limit and every `20` actions roll `Endurance` (`Crit 0 / Succ +1 / Fail +1d2 / Fumble +1d3` Fatigue); **drowns at `Fatigue ≥ 6` (`Incapacitated`)** | **§3.4.2** (`WLD-061`–`WLD-065`) | §7.2 `SKL-ENDURANCE`; §8.3 `AsphyxiaRepeatActions = 20`, `SuffocationRecoverActions = 40` |
| **Combat Stamina Pool & Fatigue (`0–9`)** | `MaxSP = raw Athletics × 3` (`(STR + DEX) × 3` fallback); combat actions spend SP (`move/regain 1×AWF`, `jump 2×AWF`, `floor take 1`, `evade 2`, `parry 1×WWF`, `hit 2×WWF`, `bow 1/1.5/2`, `Bash` wall-slam / failed `object_immovable` check `0.14×MaxSP`); SP% maps to `Fresh` (`89–100%`) … `Semi-Conscious` (`0–4%`) and bottoms out at `Semi-Conscious` (`0%`; the spent end reads `Debilitated` → `Incapacitated` → `Semi-Conscious`, and `Comatose` stays bleed/drowning/asphyxia-only), scaling skills (`×1`, `×2/3`, `×1/2`, `×1/5`, `0`), AP (`0/0/0/0/−1/−1/−2/none`), initiative (`0..−8`) and movement (`0/−1/halved/0`); Blood Loss tracks `BloodLossFatigue` & sets SP to `zone_lowest + 10%` (`85/70/55/35/22/11/4/0%`); non-blood-loss Fatigue & SP recover `1 / 40 actions` (and on bed sleep), `−1` level on earning combat EXP (Player & `playerAlly` NPCs), or `1d3+1` via `potion_vigor`; food restores `1` level per `12 H` of food value (at most `2` levels per `12` in-game hours), only when eaten outside Combat mode; Blood Loss recovers `1 / day` after stopping; a player at `Semi-Conscious` has no AP and is put in forced Auto mode so the fight resolves itself | **§4.7** (`FAT-001`–`FAT-022`) | §8.4 constants; `GameConsole.Fatigue.cs`, `GameConsole.Wounds.cs`, `GameConsole.Experience.cs` |
| **Shapeshifting Artifact** | During combat, each newly crossed Fatigue level from Winded through Semi-Conscious rolls d100 against `1–3/1–5/1–7/1–8/1–9/1–10/1–12`. The most recent NPC that earned the player's combat XP is remembered (default `goose_albert`). A shift gives the form full HP, Fresh Fatigue and 100% Stamina; any embedded weapons drop on the Player's current tile as the same items and are not restored on reversion. Nonhuman forms use natural weapon/armour, move gear into Storage, block Player Inventory and store pickups. Container Take/Put menus remain usable from Storage. Reversion restores original body/damage, carries final form Fatigue, keeps gear unequipped and sets Stamina to the top of that band (`100/88/74/59/44/24/11/4/0%`). QuickSave queues the whole snapshot until normal reversion; death acknowledgement discards it. | **§6.13** (`CMB-138`–`CMB-143`) | `DATA/shapeshifting_artifact.json5`; `GameConsole.Artifact.cs` |
| **Combat Special Effects (19 effects)** | Melee compares `AttackDegree` vs `DefenceDegree` (`Skipped = Fail`) for `1–3` levels of success (`Fumble` vs `Fail` also grants `1` level); non-evaded ranged hits compare vs `Fail` (`Success = 1`, `Critical = 2`, offering `Choose Location` close range for an opening/rear shot, or on `Crit` and `Bypass Armor` on `Crit`). Winner spends levels of success worth of picks (Prepare Counter may repeat) via the combat-bar wheel (`Left/Right/Enter/Esc`) or AI priority (`ChooseEffectsAI`) **before** `ResolveStrike` across **19 effects**: `Accidental Injury`, `Arise`, `Bash` (knockback `1` tile/`3` raw dmg w/ shield or `1`/`5` w/ `"bash"` weapon vs `SIZ ≤ 2×`; a real shield slam adds `1d6` to Chest against a wall, other Bash tools add `1d4` to Chest; `−14%` SP vs wall; Hard `Acrobatics`/`Athletics` or `prone` & `−14%` SP vs `object_immovable`), `Bleed`, `Blind Opponent`, `Bypass Armor`, `Choose Location`, `Circumvent Parry`, `Damage Weapon`, `Disarm Opponent`, `Enhance Parry`, `Force Failure`, `Impale`, `Marksman`, `Prepare Counter`, `Stun Location`, `Sunder`, `Trip Opponent`, `Withdraw` (defender exits one opponent’s engagement zone; choose Walk/Run without closing) | **§6.6** (`CMB-052`–`CMB-064`, `CMB-109`–`CMB-121`) | §7.2 `SKL-ATHLETICS`, `SKL-ENDURANCE`, `SKL-EVADE`, §7.3 `SKL-ACROBATICS`; §8.2; `GameConsole.CombatEffects.cs`, `GameConsole.CombatLocation.cs` |
| **Brawn (forcing doors)** | `s` → `Brawn` → cardinal direction on an adjacent `door`. A **closed but unlocked** door opens with no roll; a `locked`/`jammed` door is forced with a Brawn (`STR + SIZ`) check whose **difficulty comes from the door's `objectAP`**: `≤ 5` Standard, then **one grade per extra 5 AP** (`10` Hard, `15` Formidable, `20` Herculean, `25+` Hopeless). Success **destroys the lock and swings the door open** (the door itself survives, permanently lockless); Fail costs `1d2 × AWF` Stamina; Fumble also deals `1d3` to the Chest. Every attempt plays the shoulder-bash SFX first, with the door's open sound queued after it on success | **§3.4.3** (`WLD-084`–`WLD-086`) | `DATA/tiles.json5` `objectAP`; `GameConsole.Skills.cs` |
| **Lockpicking & keys (doors & chests)** | Keys (`LockId` / `ObjLockId`) unlock for 1 action and never break; `s` → Lockpicking works on cardinal adjacent locked doors (`closed` on success) & chests (`open` on success) for **any** character (untrained = `0`); modifiers `trivial +40` (no pick; also default for blank/unknown), `easy +20`, `hard 0`, `veryHard −20`, `nearlyImpossible −50` | **§3.4.3** (`WLD-067`–`WLD-074`) | §7.3 `SKL-LOCKPICKING`; `DSC-03`–`05`, `DSC-45`, `DSC-57`–`58`, `OQ-07` |

---

## 1. Overview

### 1.1 Core concept

A single-character, first-person-viewpoint ASCII roguelike CRPG rendered through SadConsole on MonoGame. The mechanics are a house adaptation of the **Mythras / RuneQuest d100** family: percentile skills, hit locations with separate HP pools, action points per combat round, weapon sizes and reach, special effects won by levels of success, fatigue grades, and a wound-severity ladder (Minor → Serious → Major). The world is a hand-authored town map (`1town_map.json`) with named sub-levels, scheduled NPCs, day/night lighting, water with depth, and lock/key/container interaction. There is **no procedural map generation** — the map is authored in `RoguelikeMapEditor` and loaded read-only.

### 1.2 Game loop (as implemented)

1. **Title screen** — `NEW GAME`, `CREATE NEW CHARACTER`, `OPTIONS`, `LOAD GAME`, `QUIT`; music is OFF until enabled in Options (`GameConsole.cs`, `SoundManager.cs`).
2. **Character creation** (optional path) — gender, race, culture, class, 80-point characteristic buy, height/weight, 100-point skill pool, name (`CHR-001..CHR-014`).
3. **Exploration** — free movement on the tile grid; each step costs one game action (`GLB-002`). Doors, containers, keys, stairs, look/examine/loot, inventory, wait.
4. **Encounter** — attacking an NPC (`Shift+A`) or an NPC detecting the player starts a **combat encounter**: initiative is rolled once per round, then the game runs **action-point cycles** where every combatant acts once per AP spent (`CMB-006`).
5. **Resolution** — hit location, damage minus armour, wound severity, special effects, death/corpse creation, XP award (`CMB-029`–`CMB-051`).
6. **Aftermath** — surviving NPCs walk step-by-step back to the exact position where their routine was interrupted and resume it (`WLD-037`); corpses grey at 120 min, become bones at 7 days and are removed at 14 (`§8.4`).
7. **Save** — `F2` quicksave writes `player_save.json`, `world_save.json` and `npcSaveState.json` (best effort: write failures are caught and logged, not rolled back).
8. **Death** — a pool at `≤ −base` on Head/Chest/Abdomen (a Major torso wound is lethal unconditionally — `CMB-047`), a lost opposed Endurance roll on a Serious torso or Major limb wound (`CMB-046`), or suffocation (`RES-004`) → `YOU DIED`; `Enter`/`Esc` returns to the title screen (`CMB-049`).

### 1.3 Tech stack & architecture

| Item | Value | Code Ref |
|---|---|---|
| Language / runtime | C# / .NET 10 | `MyRoguelike.csproj` |
| Rendering | SadConsole (console `110×60`, font `18x18font.font`) | `Program.cs` |
| Platform | MonoGame (SadConsole host) | `Program.cs` |
| Main class | `GameConsole : SadConsole.Console` (partial, split over ~30 files) | `GameConsole.cs` |
| Game states | Title / Character creation / Exploration / Combat / modal windows (inventory, loot, char sheet, trade, dialogue, esc menu, key bindings, event log, examine, look, jump aim, ward, skills) | `GameConsole.Combat.cs:CombatMenuState`, `GameConsole.cs:_isTitleScreenOpen` |
| Data format | JSON + JSON5-with-comments (custom lenient parser for tile defs) | `Json5Lenient.cs`, `Json5TileParser.cs` |
| Save format | `System.Text.Json`, `IncludeFields = true` | `WorldSerializer.cs`, `PlayerSerializer.cs` |
| RNG | `RandomNumberGenerator.GetInt32` for all dice; plain `System.Random` for cosmetic/cosmetic-ish things | `Dice.cs`, `RandomStartLoopPlayer.cs`, `FireplaceFlicker.cs` |
| Map editor | separate project `RoguelikeMapEditor` (authoring only, duplicates `ItemInstance`/`WorldModel`/`TileDefinition`) | `RoguelikeMapEditor/TileViewerConsole.cs` |

**Main classes**

| Class | Role | File |
|---|---|---|
| `GameConsole` | the whole game: input, render, world, combat, UI | `GameConsole*.cs` (partial) |
| `PlayerState` | persistent player (attributes, HP, skills, equipment, storage, water) | `PlayerState.cs` |
| `WorldMap` / `Level` / `Cell` | chunked world storage, 5 object layers per cell | `WorldModel.cs` |
| `TileDefinition` / `TileState` | one tiles.json5 entry (glyph, flags, weapon/armour stats, sounds) | `TileDefinition.cs` |
| `NpcStateDto` | per-instance NPC (identity, stats, gear, routine, effects) | `NpcState.cs` |
| `ItemInstance` | item stack instance (TileId, Quantity, mirror, lock id, instance id) | `ItemInstance.cs` |
| `CombatCombatant` | transient per-encounter wrapper (AP, stun, disarmed, initiative) | `GameConsole.Combat.cs` |
| `GameClock` | tick-based master clock | `GameClock.cs` |
| `SolarLighting` | time-of-day brightness + FOV radius | `SolarLighting.cs` |
| `FieldOfView` | cone + per-cell radius + Bresenham LOS | `FieldOfView.cs` |
| `NpcActionRunner` | schedules, idle behaviour, path steps, portals | `NpcActionRunner.cs` |
| `LocalPathfinder` | A*/BFS walking for NPCs and the combat move cursor | `NpcPathfinding.cs` |
| `TradeCurrency` / `VendorData` | Hoofling/SSC coin maths, vendor price/qty formulas in H | `TradeCurrency.cs`, `VendorData.cs` |

**Glossary**

| Term | Meaning |
|---|---|
| AP | Action Point. One combatant acts once per AP per round; AP also gates item actions. |
| Cycle | One pass through the initiative order at the current AP threshold (`CycleActionPoint`). |
| Pool / location | One body location's HP (Head, Chest, Abdomen, Right/Left Arm, Right/Left Leg). |
| Base HP | The location's maximum, from `HitPoints` string; damage can go negative down to −base. |
| Degree | Result of a d100 check: Fumble / Fail / Success / Critical (`GLB-011`). |
| Levels won | Difference in degree ranks between attacker and defender (`CMB-014`). |
| Gait | Player movement choice in combat: Hold Ground / Walk / Run / Sprint. |
| Ward | Shield (or one-handed weapon/torch) guarding a hit location, a free action. |
| Zone | Lighting zone of a cell: `exterior`, `interior`, `enclosed`. |

---

## 2. Global Conventions

### 2.1 Turn model & time

| ID | Rule | Status | Value / Formula | Code Ref |
|---|---|---|---|---|
| GLB-001 | Master clock is a **tick counter**, never wall-clock time | `[IMPL]` | `TotalTicks` since Day 1 | `GameClock.cs:TotalTicks` |
| GLB-002 | One ordinary action (step, open door, wait, pick lock, drink) advances the clock | `[IMPL]` | `TicksPerAction = 20` | `GameClock.cs` |
| GLB-003 | Minutes per action | `[IMPL]` | `ActionsPerMinute = 8` → `TicksPerMinute = 8 × 20 = 160` | `GameClock.cs` |
| GLB-004 | One combat round | `[IMPL]` | `RoundTicks = 100` (= 0.625 min) | `GameClock.cs:EndCombatRound` |
| GLB-005 | Starting time | `[IMPL]` | Day 1, **11:00** (`TotalTicks = 660 × TicksPerMinute`) | `GameClock()` |
| GLB-006 | Day length | `[IMPL]` | 1440 minutes; day names cycle Plowsday…Restday | `GameClock.cs:DayNames` |
| GLB-007 | Stairs, trading, inventory moves are **free** (no clock advance) | `[IMPL]` | no `PerformAction()` call | `GameConsole.cs:TryUseStair` |
| GLB-008 | Sleeping jumps the clock to the chosen half-hour, fast-forwards NPC schedules (snap-to-schedule, see `WLD-041`/`WLD-078`-`WLD-083`: sleepers stay put, walkers land on a random point of their round, animals re-seeded into their current behaviour), and advances post-bleeding daily recovery plus `40`-action Stamina / non-blood-loss Fatigue recovery | `[IMPL]` | `SetTimeOfDayForward`, `AdvanceSleepFatigueAndStaminaRecovery`, full-screen 2 s fade out + 2 s fade in | `GameConsole.cs:UpdateSleepFade`, `GameConsole.Fatigue.cs` |
| GLB-008b | **Rain after sleep:** sleep and noncombat coma stop current rain and reset the 8% per game-hour rain baseline to wake time, without rolling skipped hours. The 13:00 demo trigger fires during normal play, but a sleep ending at or after it consumes that day’s trigger rather than forcing rain on waking. Demo and natural rain have independent 96-second timers: demo rain neither suppresses nor accumulates the natural hourly rolls, and overlaps are presented as one continuous rain effect. Naturally rainy hours do not accumulate future rolls | `[IMPL]` | `ChancePerHour = 0.08`, `RainTriggerMinutes = 13 * 60` | `GameConsole.Rain.cs:ResetRainAfterSleep`, `UpdateRain` |
| GLB-009 | Per-action upkeep runs after every action | `[IMPL]` | clock, solar, corpses, NPC runner, FOV, NPC vision, ambient, positional sound, awareness, daily healing, bleeding, water, NPC return | `GameConsole.cs:PerformAction` |

### 2.2 Coordinates, map, tile size

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| GLB-010 | World is an integer grid; +X = east, **+Y = south**, −Y = north | `[IMPL]` | facing `(0,-1)` = north | `GameConsole.cs:GetFacingLabel` |
| GLB-011 | Storage is chunked | `[IMPL]` | `Chunk.Size = 64` tiles; `WorldMap.Chunks` (Dictionary by chunk coord) + `WorldMap.Levels` (named sub-maps) | `WorldModel.cs` |
| GLB-012 | Each cell has 5 independent layers | `[IMPL]` | Main (floor/wall/door/stair), Obj (objects/bodies/containers), Scenery, Item (ground item or `pile_generic`), Npc | `WorldModel.cs:Cell` |
| GLB-013 | Console / view | `[IMPL]` | 110×60 cells; map view with camera centred on the player | `Program.cs`, `GameConsole.cs:MapViewWidth` |
| GLB-014 | Diagonal movement costs 1.5 "cardinal units" in all movement budgets; a plain step always costs 1 action regardless | `[IMPL]` | `cost = (dx!=0 && dy!=0) ? 1.5 : 1.0` | `GameConsole.Combat.cs:ComputePathCost` |
| GLB-015 | Levels are entered by id; `null` level name = the main world | `[IMPL]` | `_currentLevelName`, `CurrentLevelName` | `GameConsole.cs:GetCell` |
| GLB-030 | Screen layout, top to bottom: row 0 = info bar (**place name** - `WorldMap.DisplayName`, e.g. `Thorneholt`, falling back to `MapId` when blank - followed by `[Level: <name>]` only inside a named level, player coords, facing, time, day, sun %); then the map; then a 4-row message panel; the combat bar replaces the panel divider while a fight runs | `[IMPL]` | `InfoRow = 0`, `MessagePanelRows = 4`, `MapEndRowExclusive = Height − 4` | `GameConsole.cs:DrawInfoBar` |
| GLB-031 | In combat, row 1 becomes a **black combat status bar** and the map starts at row 2. `MapStartRow` is the single switch: cursors, floating numbers, NPC indicators and projectile trails all measure from it, so nothing else needed changing | `[IMPL]` (new v0.3) | `CombatStatusRow = 1`; `MapStartRow => IsCombatStatusBarVisible ? 2 : 1` | `GameConsole.CombatStatusBar.cs`, `GameConsole.cs:772` |
| GLB-032 | The bar shows the Character Sheet's **State** line — health condition, fatigue word **with Stamina Pool percentage in parentheses** (`{Fatigue} (SP {spPct}%)`, e.g. `Tired (SP 60%)` — shown **only** on this upper combat bar, not on the Character Sheet or Examine), then the active state tags — and in front of it one entry per hit location that has taken damage, in `CombatMath.HitLocations` order, under a short name: `H C A RA LA RL LL` | `[IMPL]` (new v0.3, SP% v0.12) | e.g. `H:4 LA:3 State: serious wound | Tired (SP 60%)` | `GameConsole.CombatStatusBar.cs:BuildCombatHpSegments`, `BuildCombatStateSegments` |
| GLB-033 | A location appears on the bar once its current HP is **below its starting value**; the number shown is the current HP, which may be 0 or negative exactly as the Character Sheet prints it | `[IMPL]` (new v0.3) | compare against `BaseHitPoints` | same |
| GLB-034 | Bar colours are the Character Sheet's, used the same way: short name in `CharSheetNumberColor`, number in `GetHpNumberColor` (healthy / wounded ≤2 / crippled ≤0), condition in `GetHealthConditionColor`, fatigue in `GetFatigueColor` | `[IMPL]` (new v0.3) | — | `GameConsole.CharSheet.cs:27-41`, `GameConsole.Fatigue.cs:49` |
| GLB-035 | The bar is indented by one column, so its first glyph aligns with the place name in the info bar above it. `DrawInfoBar` prints a leading space, putting the name in column 1 | `[IMPL]` (new v0.6) | `CombatStatusIndent = 1`; `int col = CombatStatusIndent` | `GameConsole.CombatStatusBar.cs:CombatStatusIndent`, `GameConsole.cs:DrawInfoBar` |
| GLB-036 | The `~` Event Log wraps messages at word boundaries to 80 columns (or the available log width if narrower); each continuation row is indented by 3 columns. Words are never split or hyphenated; scrolling counts wrapped display rows, and wrapped combat-log rows retain their source color | `[IMPL]` | `EventLogMaxLineWidth = 80`, `EventLogContinuationIndent = 3`, `BuildEventLogDisplayLines` | `GameConsole.cs` |
| GLB-037 | The start menu contains `OPTIONS` immediately above `LOAD GAME`. Options opens a submenu with a `FULL SCREEN` on/off toggle, a `MUSIC` on/off toggle (OFF by default), a `MUSIC VOLUME` slider and `BACK`; Up/Down selects a row, Enter toggles/selects, and Left/Right adjusts music volume by the configured step from 0–100% (default 50%). Music enabled state and volume persist in `options.json` beside the executable; an existing working-directory file is also read for compatibility. Missing or invalid settings use defaults from `musicOptions` in `DATA/sound_fx.json5`. Selecting the fullscreen toggle calls the active game host's fullscreen switch | `[IMPL]` | `musicOptions.enabledByDefault = false`, `defaultVolume = 0.5`, `volumeStep = 0.05`, `_optionsMenuIndex`, `GameHost.Instance.ToggleFullScreen` | `GameConsole.cs`, `SoundManager.cs`, `SoundDefinition.cs` |
| GLB-038 | Choosing `NEW GAME` calls the non-looping `intro` music definition once, but only if Music is ON. `DATA/sound_fx.json5` points to the relative path `DATA/Music/Intro.wav`; when enabled, playback uses the selected Music volume multiplied by the definition volume. Sound configuration and WAV asset paths resolve relative to `AppContext.BaseDirectory` first, with the working directory as fallback, so copied output assets work regardless of launch directory. Failed playback appears in the New Game message panel with the relative asset path and does not consume the one-shot guard; music events are not written to the debug log | `[IMPL]` | `music.intro.loop = false`, `music.intro.volume = 1.0`, `_hasPlayedStartMusic`, `SoundManager.LastMusicError`, `EffectLoader.ResolvePath`, `SoundFxSerializer.ResolvePath` | `GameConsole.Sound.cs`, `SoundManager.cs`, `EffectLoader.cs`, `SoundFxSerializer.cs`, `DATA/sound_fx.json5`, `MyGame.csproj` |

### 2.3 RNG

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| GLB-016 | All game dice use a cryptographic RNG, uniform in `[1, sides]` | `[IMPL]` | `RandomNumberGenerator.GetInt32(1, sides+1)` | `Dice.cs:Roll` |
| GLB-017 | Dice expressions | `[IMPL]` | `NdM`, `+X`, `-X`, `+1d8+1d6`; each NdM sums N dice; spaces stripped; unparsable → 0 | `Dice.cs:RollExpression` |
| GLB-018 | No seed is exposed; there is no save-scum protection or per-encounter seed | `[IMPL]` | — | `Dice.cs` |
| GLB-019 | Cosmetic randomness (ambient loop start offset, water hash, fireplace flicker, battle-talk chance) uses `System.Random` / positional hash | `[IMPL]` | `new Random()` per call | `RandomStartLoopPlayer.cs`, `GameConsole.Water.cs:Hash3` |
| GLB-020 | NPC idle pathing uses a per-NPC `System.Random` | `[IMPL]` | `NpcRuntimeState.Rng` | `NpcActionRunner.cs` |

### 2.4 Rounding

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| GLB-021 | Skill/AP table lookups use **capped-step** rounding | `[IMPL]` | `steps = (extra + step − 1) / step` (integer division, i.e. ceil) | `charCreation.cs:ResolveBreakpointInt` |
| GLB-022 | Initiative is rounded to 1 decimal | `[IMPL]` | `Math.Round((DEX+INT)/2.0, 1)` | `charCreation.cs` |
| GLB-023 | Damage from object attacks rounds half away from zero | `[IMPL]` | `(int)Math.Round(raw − AP)` | `GameConsole.cs:ResolveObjectAttackAt` |
| GLB-024 | Vendor prices round to nearest integer, minimum 1 | `[IMPL]` | `Math.Max(1, (int)Math.Round(...))` | `VendorData.cs:EvalPrice` |
| GLB-025 | `MovementRate/2` in combat cycle 1 rounds **down** but is floored at 1 | `[IMPL]` | `Math.Max(1, movementRate / 2)` | `GameConsole.Combat.cs:GetPlayerGaitMoveDistanceLimit` |

### 2.5 Dice notation used in this document

`NdM` = N dice of M sides, summed. `1d3` = 1..3. A leading `+`/`-` applies to the whole term (`-1d8` = −(1..8)). Percentile checks are `d100` (1..100) compared per `GLB-026`.

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| GLB-026 | **Degree of success** (single source of truth for all checks) | `[IMPL]` | `crit = ceil(skill/10)`; fumble if `skill > 100 ? roll == 100 : roll >= 99`; then `96..98` always Fail; then `roll <= crit` → Critical; then `roll <= 5` → Success; else `roll <= skill` → Success else Fail | `CombatMath.cs:GetDegree` |
| GLB-027 | Degree ranks | `[IMPL]` | Fumble 0, Fail 1, Success 2, Critical 3 | `CombatMath.cs:DegreeRank` |
| GLB-028 | **Opposed check** | `[IMPL]` | Higher degree wins; on equal degree ≥ Success the **higher raw roll** wins; on equal degree < Success (both fail/fumble) → 0, and every caller treats 0 as "the resisting side wins" | `CombatMath.cs:CompareOpposed` |
| GLB-029 | A check at skill ≤ 0 still has a 5 % floor (`roll <= 5` = Success); skill is clamped at 0 before the check | `[IMPL]` | `Math.Max(0, skill)` at call sites | `CombatMath.cs:GetDegree` |

### 2.6 Controls (key bindings as actually handled)

`DATA/keyboard.json5` is only used to **display** a key-bindings list; the real bindings are hard-coded in `GameConsole.ProcessKeyboard`.

| ID | Key | Action | Status | Code Ref |
|---|---|---|---|---|
| CTL-001 | Arrows / Home / End / PgUp / PgDn | move (8 directions) | `[IMPL]` | `GameConsole.cs:ProcessKeyboard` |
| CTL-002 | `,` | pick up item at your feet | `[IMPL]` | `PerformPickup` |
| CTL-003 | `g` | Get (direction prompt; `Enter` = at your feet) | `[IMPL]` | `InteractionMode.AwaitingTakeDirection` |
| CTL-004 | `Shift+L` | Loot (direction prompt) | `[IMPL]` | `TryLootInDirection` |
| CTL-005 | `o` / `c` | open / close (and re-lock) door in a chosen direction | `[IMPL]` | `TryToggleDoor` |
| CTL-006 | `x` | Examine (own tile); in Look mode, describe the cursor tile | `[IMPL]` | `EnterExamineMode`, `ExamineLookedAtTile` |
| CTL-007 | `l` | Look mode (cursor on visible cells only) | `[IMPL]` | `EnterLookMode` |
| CTL-008 | `i` | Inventory | `[IMPL]` | `OpenInventoryMenu` |
| CTL-009 | `Shift+C` | Character sheet (3 tabs) | `[IMPL]` | `OpenCharSheet` |
| CTL-010 | `j` | Jump | `[IMPL]` | `EnterJumpAim` |
| CTL-011 | `Shift+J` | Journal (always "No entries yet") | `[PARTIAL]` | `DrawJournal` |
| CTL-012 | `w` | Wait one action | `[IMPL]` | `PerformWait` |
| CTL-013 | `<` / `>` | use stairs up / down on own tile (free, both out of combat and in combat during `ChoosingAction` when not engaged); a destination tile and all eight neighbours occupied leaves the player in place with **"The way is occupied."** (`WLD-075`) | `[IMPL]` | `TryUseStair`, `HandleCombatModeInput` |
| CTL-014 | `t` | Talk (direction; adjacent or 2 tiles with LOS) | `[IMPL]` | `TryTalkInDirection` |
| CTL-015 | `s` | Skills menu (only Lockpicking works; Mechanisms = "nothing to use it on") | `[PARTIAL]` | `GameConsole.Skills.cs` |
| CTL-016 | `h` | Toggle stealth overlay (draws NPC vision cones; does **not** change detection) | `[PARTIAL]` | `GameConsole.cs:_isStealthMode` |
| CTL-017 | `~` | Event log (Tab toggles debug log) | `[IMPL]` | `OpenEventLog` |
| CTL-018 | `F2` | Quicksave | `[IMPL]` | `QuickSave` |
| CTL-019 | `Esc` | Main menu: SAVE GAME / LOAD GAME / KEY BINDINGS / QUIT | `[IMPL]` | `GameConsole.PauseMenu.cs` |
| CTL-020 | `Shift+A` | Attack in a direction — NPC (starts combat) or breakable object/door | `[IMPL]` | `TryAttackInDirection` |
| CTL-021 | Combat: `Tab` | cycle action / menu entry; Arrows = face; `Enter` = confirm | `[IMPL]` | `GameConsole.Combat.cs` |
| CTL-022 | Combat: `g`, `Shift+L`, `,`, `j`, `i`, `x`, `l`, `Shift+C` all work during your action phase | `[IMPL]` | `HandleCombatModeInput` |
| CTL-023 | `Tab` in a window | cycle tab (character sheet) | `[IMPL]` | `HandleCharSheetInput` |

**Bindings advertised but not implemented:** `d` (Drink — drinking is done from the inventory), `k` (Kick), `T` (Throw), `S` (Swim — you swim by stepping into water), `Shift+A` listed as "Attack (objects, for now)" though it also starts combat. See `OQ-03`.

---

## 3. World Map

### 3.1 Structure

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| WLD-001 | Everything sits on one integer grid shared by the main world and all named levels; named levels are **local** to the id, not nested maps | `[IMPL]` | `Level.Name` + its own chunk set | `WorldModel.cs:Level` |
| WLD-002 | The shipped world has **12 chunks** = 21,367 authored cells; extents ≈ x ∈ [−128, 128], y ∈ [−128, 96] | `[IMPL]` | chunk coords `(0,0) (−1,0) (0,−1) (−1,−1) (1,−1) (1,0) (−2,0) (−2,−1) (−1,−2) (1,1) (0,1) (−1,1)` | `DATA/1town_map.json` |
| WLD-003 | Two named levels ship: `1town_tavern_cpes_lv2` (200 cells) and `1town_tavern_cpes_lv3` (128 cells) | `[IMPL]` | entered by stairs only | `DATA/1town_map.json:Levels` |
| WLD-004 | Nothing is procedurally generated; the map is authored externally and loaded **read-only** from `1town_map.json` | `[IMPL]` | `WorldMapPath` | `GameConsole.cs` |
| WLD-004b | **Two name fields on the shipped world**: `MapId` (`"1town_map"`) stays the internal id/file identity - it is what `WorldSerializer` round-trips and what the map editor keys off - while the optional `DisplayName` (`"Thorneholt"`) is the player-facing place name the info bar prints. Missing/blank `DisplayName` falls back to `MapId`, so older maps and saves display exactly as before; `world_save.json` carries `DisplayName` through `WorldMapDto`. `1town_map.json` is still the file name and `WorldMapPath` is unchanged | `[IMPL]` (new v0.54) | `DATA/1town_map.json:"DisplayName"`, `WorldMap.DisplayName`, `WorldMapDto.DisplayName` (game + editor) | `GameConsole.cs:DrawInfoBar`, `WorldSerializer.cs` |
| WLD-005 | Loaded cells with no `MainTile` behave as **impassable void** unless the cell is a `IsBrokenGap` (smashed door) | `[IMPL]` | `cell.MainTile == null → return cell.IsBrokenGap` | `GameConsole.cs:IsWalkable` |
| WLD-006 | A world save overlays the pristine map: `world_save.json` replaces whole chunks/levels by key | `[IMPL]` | `foreach (kv in saveData.Chunks) _world.Chunks[kv.Key] = kv.Value;` | `GameConsole.cs:LoadSavedGame` |

### 3.2 Cell layers & tiles

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| WLD-007 | `Main` = terrain (floor / wall / door / stairs / water); controls walking and LOS together with the object layer | `[IMPL]` | `Cell.MainTile`, `MainState`, `MainMirror`, `MainCurrentHP` | `WorldModel.cs` |
| WLD-008 | `Obj` = the one interactable object standing there (body, chest, shelf, barrel, table, fireplace) | `[IMPL]` | `ObjTile`, `ObjState`, `ObjMirror`, `ObjCurrentHP`, `ObjLockId`, `ObjLockDC` | `WorldModel.cs` |
| WLD-009 | `Scenery` = purely decorative, drawn over the floor, no walk/LOS effect | `[IMPL]` | `SceneryTile` | `WorldModel.cs` |
| WLD-010 | `Item` = one scalar ground item or a `pile_generic` marker for 2+ items; scalar item identity lives in `Cell.ItemInstanceId`, while pile contents and identities live in `Cell.Items` | `[IMPL]` | `ItemTile`, `ItemInstanceId`, `ItemQty`, `ItemLockId`, `ItemWeaponHp`, `GetOrCreateItems()` | `WorldModel.cs`, `GameConsole.cs:PlaceItemInCell` |
| WLD-011 | `Npc` = exactly one NPC per tile, referenced by instance id | `[IMPL]` | `NpcTile`, `NpcInstanceId` | `WorldModel.cs` |
| WLD-012 | A cell can also carry a corpse overlay (name, glyph, colour, death day/minute, decay stage, previous object) plus a list of additional bodies | `[IMPL]` | `CorpseName…CorpseDecayStage`, `OtherCorpses` | `WorldModel.cs`, `WorldSerializer.cs:CorpseDto` |
| WLD-013 | Stairs carry their own destination | `[IMPL]` | `StairId`, `StairDestLevel` (null = main world), `StairDestX/Y` | `WorldModel.cs`, `GameConsole.cs:TryUseStair` |
| WLD-014 | Locks carry a **lock id** (which key fits) and a **difficulty label** | `[IMPL]` | `LockId` / `LockDC` (doors), `ObjLockId` / `ObjLockDC` (containers) | `WorldModel.cs` |
| WLD-015 | `TransferSymbol` (`<`/`>`) is drawn as a glyph but **has no transfer behaviour** | `[UNUSED]` | `TransferSymbol`, `TransferDestMapId` — only read in rendering | `GameConsole.cs:5240` |
| WLD-016 | `SignSays` is displayed by Examine; `SignFastTravelId` is never read | `[PARTIAL]` | `SignSays` read at `ComputeLookText` | `GameConsole.cs:1921` |
| WLD-017 | `LightZone` per cell overrides the zone default; default is `exterior` in the main world and `enclosed` inside a named level | `[IMPL]` | `ResolveZone` | `GameConsole.cs` |

### 3.3 Tile legend (all 139 shipped `tiles.json5` entries)

Glyph = raw ASCII code in the data; a state can override it (`TLD-002`). `·` = code is non-printable ASCII (a box-drawing / decorative glyph). All 139 entries are listed because the set of placeable tiles *is* the content vocabulary of the game.

| Type | Tile id | Glyph | Code | Name | Flags / gameplay fields |
|---|---|---|---|---|---|
| `floor` | `floor_flagstone` | `.` | 46 | Flagstone floor | lightReflection=0.35, flags=[walkable] |
| `floor` | `floor_grass` | `.` | 46 | grass | lightReflection=0.20, flags=[walkable,canDig] |
| `floor` | `floor_grass_tuft` | `"` | 34 | grass (tuft) | lightReflection=0.20, flags=[walkable,canDig] |
| `floor` | `floor_hardwood` | `·` | 186 | hardwood floor | lightReflection=0.55, flags=[walkable] |
| `floor` | `floor_metal_plate` | `·` | 219 | metal plate floor | lightReflection=0.50, flags=[walkable] |
| `floor` | `floor_mud` | `.` | 46 | mud | lightReflection=0.10, flags=[walkable,canDig] |
| `floor` | `floor_polished_metal_plate` | `·` | 219 | polished metal plate floor | lightReflection=0.75, flags=[walkable] |
| `floor` | `floor_puddle` | `·` | 220 | puddle | lightReflection=0.50, flags=[walkable,canDig] |
| `floor` | `floor_road_cobblestone` | `%` | 37 | cobblestone floor | lightReflection=0.25, flags=[walkable] |
| `floor` | `floor_road_dirt` | `.` | 46 | dirty road | lightReflection=0.15, flags=[walkable,canDig] |
| `floor` | `floor_road_gravel` | `,` | 44 | gravel road | lightReflection=0.18, flags=[walkable,canDig] |
| `floor` | `floor_road_sett` | `·` | 246 | Sett floor | lightReflection=0.25, flags=[walkable] |
| `floor` | `barley` | `·` | 19 | barley field | flags=[walkable,canDig] |
| `floor` | `floor_sand` | `,` | 44 | sand | lightReflection=0.30, flags=[walkable,canDig] |
| `floor` | `floor_stone_wet` | `·` | 186 | wet stone floor | lightReflection=0.25, flags=[walkable] |
| `floor` | `privy` | `·` | 8 | privy | lightReflection=0.38, flags=[walkable] |
| `floor` | `stair_down_wooden` | `>` | 62 | stairs [Down] (wooden) | lightReflection=0.35, flags=[walkable,canGoDown,isIndestructible] |
| `floor` | `stair_up_wooden` | `<` | 60 | Stairs [Up] (wooden) | lightReflection=0.35, flags=[walkable,canGoUp,isIndestructible] |
| `floor` | `stair_wooden` | `·` | 205 | wooden stairs | lightReflection=0.35, flags=[walkable,IsIndestructible] |
| `floor` | `stair_wooden_flat` | `·` | 219 | wooden stairs | lightReflection=0.35, flags=[IsIndestructible] |
| `floor` | `water1` | `~` | 126 | water | lightReflection=0.60 |
| `floor` | `water_deep` | `~` | 126 | water | lightReflection=0.60 |
| `floor` | `water_shallow` | `~` | 126 | water | lightReflection=0.60 |
| `floor` | `water_verydeep` | `~` | 126 | water | lightReflection=0.60 |
| `floor` | `well_on_grass_E` | `·` | 221 | well | lightReflection=0.25, flags=[walkable,IsIndestructible] |
| `floor` | `well_on_grass_N` | `·` | 220 | well | lightReflection=0.25, flags=[walkable,IsIndestructible] |
| `floor` | `well_on_grass_S` | `·` | 223 | well | lightReflection=0.25, flags=[walkable,IsIndestructible] |
| `floor` | `well_on_grass_W` | `·` | 222 | well | lightReflection=0.25, flags=[walkable,IsIndestructible] |
| `wall` | `plank_wall_wooden` | `·` | 179 | wooden plank wall | lightReflection=0.38, flags=[flammable] |
| `wall` | `plank_wall_wooden2` | `·` | 196 | wooden plank wall | lightReflection=0.38, flags=[flammable] |
| `wall` | `plank_wall_wooden3` | `·` | 218 | wooden plank wall | lightReflection=0.38, flags=[flammable] |
| `wall` | `plank_wall_wooden4` | `·` | 192 | wooden plank wall | lightReflection=0.38, flags=[flammable] |
| `wall` | `plank_wall_wooden5` | `·` | 191 | wooden plank wall | lightReflection=0.38, flags=[flammable] |
| `wall` | `plank_wall_wooden6` | `·` | 217 | wooden plank wall | lightReflection=0.38, flags=[flammable] |
| `wall` | `plant_tree_trunk` | `·` | 254 | tree |  |
| `wall` | `stair_wooden_unWalkable` | `·` | 205 | wooden stairs | lightReflection=0.35, flags=[IsIndestructible] |
| `wall` | `stair_wooden_wall` | `·` | 219 | wooden stairs | lightReflection=0.35, flags=[IsIndestructible] |
| `wall` | `wall_fieldstone` | `·` | 219 | fieldstone wall | lightReflection=0.50 |
| `wall` | `wall_timber_plaster` | `·` | 219 | timber-framed plaster wall | lightReflection=0.50 |
| `wall` | `wall_window_glass` | `·` | 176 | glass window | lightReflection=0.25, flags=[transparent] |
| `wall` | `wall_wood_natural` | `·` | 219 | wooden wall | lightReflection=0.50 |
| `door` | `door_wooden` | `·` | 196 | wooden door | lightReflection=0.35, objectHP=35, objectAP=5, flags=[walkable] |
| `door` | `door_wooden_90` | `·` | 179 | wooden door | lightReflection=0.35, objectHP=35, objectAP=5, flags=[walkable] |
| `object_immovable` | `dummy` | `·` | 234 | Wooden training dummy | objectAP=3, flags=[IsIndestructible, trainingTarget] |
| `object_immovable` | `carpet_red` | `·` | 219 | red carpet | lightReflection=0.38, flags=[walkable] |
| `object_immovable` | `fence_stone` | `·` | 19 | stone fence | lightReflection=0.25, flags=[ownColor] |
| `object_immovable` | `fireplace` | `%` | 37 | fireplace | lightReflection=0.38, flags=[flammable] |
| `object_immovable` | `hearth` | `%` | 37 | hearth | lightReflection=0.38, flags=[flammable] |
| `object_immovable` | `object_barrel_ale` | `0` | 48 | wooden barrel with ale | lightReflection=0.38, objectHP=25, objectAP=4 |
| `object_immovable` | `object_barrel_empty` | `0` | 48 | wooden barrel | lightReflection=0.38, objectHP=25, objectAP=4 |
| `object_immovable` | `object_barrel_water` | `0` | 48 | wooden barrel with water | lightReflection=0.38, objectHP=25, objectAP=4 |
| `object_immovable` | `object_table_wooden` | `·` | 219 | wooden table | lightReflection=0.38, objectHP=25, objectAP=4, flags=[flammable] |
| `object_immovable` | `plant_bush` | `·` | 15 | shrubbery | flags=[ownColor] |
| `object_immovable` | `sign_post` | `·` | 24 | wooden signpost | lightReflection=0.38 |
| `object_immovable` | `water_obj` | `~` | 126 | water | lightReflection=0.60, flags=[ownColor,IsIndestructible] |
| `container` | `chest_wooden` | `·` | 255 | wooden chest | lightReflection=0.38, maxCapicity=100 |
| `shelv` | `storage_shelves` | `·` | 219 | wooden storage shelves | lightReflection=0.38, flags=[flammable] |
| `shelv` | `wardrobe_wooden` | `·` | 219 | wooden wardrobe | lightReflection=0.38, flags=[flammable] |
| `pile` | `pile_generic` | `%` | 37 | loot | lightReflection=0.50 |
| `corpse` | `corpse` | `·` | 1 | corpse | lightReflection=0.50 |
| `bed` | `bed_wooden_red` | `·` | 219 | wooden bed | lightReflection=0.38, flags=[walkable] |
| `bed` | `bed_wooden_red2` | `·` | 222 | wooden bed | lightReflection=0.38, flags=[walkable,ownColor] |
| `bed` | `bed_wooden_red_90` | `·` | 220 | wooden bed | lightReflection=0.38, flags=[walkable,ownColor] |
| `bed` | `bed_wooden_red_90_2` | `·` | 223 | wooden bed | lightReflection=0.38, flags=[walkable,ownColor] |
| `bed` | `bed_wooden_beige` | `·` | 219 | wooden bed | lightReflection=0.38, flags=[walkable] |
| `bed` | `bed_wooden_biege2` | `·` | 222 | wooden bed | lightReflection=0.38, flags=[walkable,ownColor] |
| `bed` | `bed_wooden_biege_E` | `·` | 221 | wooden bed | lightReflection=0.38, flags=[walkable,ownColor] |
| `bed` | `bed_wooden_biege_90` | `·` | 220 | wooden bed | lightReflection=0.38, flags=[walkable,ownColor] |
| `bed` | `bed_wooden_biege_90_2` | `·` | 223 | wooden bed | lightReflection=0.38, flags=[walkable,ownColor] |
| `scenery` | `plant_leaves_1rad` | `·` | 178 | leave | flags=[walkable,ownColor] |
| `scenery` | `plant_leaves_2rad` | `·` | 176 | leave | flags=[walkable,ownColor] |
| `scenery` | `plant_leaves_3rad` | `·` | 178 | leave | flags=[walkable,ownColor] |
| `scenery` | `plant_leaves_3rad_E` | `·` | 222 | leave | flags=[walkable,ownColor] |
| `scenery` | `plant_leaves_3rad_N` | `·` | 223 | leave | flags=[walkable,ownColor] |
| `scenery` | `plant_leaves_3rad_S` | `·` | 220 | leave | flags=[walkable,ownColor] |
| `scenery` | `plant_leaves_3rad_W` | `·` | 221 | leave | flags=[walkable,ownColor] |
| `item` | `armour_simple_leather` | `&` | 38 | simple leather armour | itemType=armour, armourPoints=2 |
| `item` | `arrow` | `·` | 27 | Arrow | itemType=projectile, flags=[stackable] |
| `item` | `axe_battle` | `·` | 226 | battleaxe | itemType=weapon, damage=1d6+1 |
| `item` | `axe_great` | `(` | 40 | great axe | itemType=weapon, damage=2d6+2, cost=1 H |
| `item` | `axe_hand` | `·` | 231 | hand axe | thrown weapon, damage=1d6, cost=1 H |
| `item` | `bow_short` | `{` | 123 | Shortbow | itemType=weapon, damage=1d6 |
| `item` | `dagger` | `(` | 40 | dagger | thrown weapon, damage=1d4+1, cost=1 H |
| `item` | `dart` | `+` | 43 | dart | thrown weapon, damage=1d4, cost=1 H |
| `item` | `bread_barley` | `∞` | 236 | barley bread | itemType=food, weight=230 g, cost=6 H |
| `item` | `bread_loaf` | `≈` | 247 | loaf of bread | itemType=food, stackable, weight=500 g, cost=6 H |
| `item` | `bread_oat` | `∞` | 236 | oat bread | itemType=food, weight=230 g, cost=6 H |
| `item` | `bread_rye` | `∞` | 236 | rye bread | itemType=food, weight=230 g, cost=6 H |
| `item` | `sling` | `·` | 235 | sling | ranged weapon, damage=1d8, no STR modifier, range=9/150/300, load=2, weight=44, AP=1, HP=2, cost=1 H |
| `item` | `coin_golden` | `·` | 246 | golden coin | flags=[stackable], value=1 GC=6912 H |
| `item` | `coin_silver` | `·` | 246 | silver coin | flags=[stackable], value=1 SC=288 H |
| `item` | `coin_small_silver` | `·` | 246 | small silver coin | flags=[stackable], value=1 SSC=12 H |
| `item` | `coin_hoofling` | `·` | 246 | hoofling | flags=[stackable], value=1 H |
| `item` | `commoner_vest_outfit` | `·` | 234 | commoner's vest outfit | itemType=clothes |
| `item` | `eating_knife` | `(` | 40 | eating knife | itemType=weapon, damage=1d3 |
| `item` | `glaive` | `(` | 40 | glaive | two-handed weapon, damage=1d10+2, cost=1 H |
| `item` | `hammer_great` | `(` | 40 | great hammer | two-handed weapon, damage=1d10+3, cost=1 H |
| `item` | `hatchet` | `·` | 231 | hatchet | thrown weapon, damage=1d6, cost=1 H |
| `item` | `goose_beak` | `·` | 231 | goose beak | itemType=weapon, damage=1d3 |
| `item` | `item_bench_E` | `·` | 222 | wooden bench | flags=[flammable] |
| `item` | `item_bench_W` | `·` | 221 | wooden bench | flags=[flammable] |
| `item` | `item_candle` | `.` | 46 | candle | carriedLightTiers=0, flags=[flammable] |
| `item` | `item_chair_wooden` | `h` | 104 | wooden chair | itemType=improvisedShield, damage=1d6, flags=[flammable] |
| `item` | `item_chair_wooden_mirrored` | `h` | 104 | wooden chair | itemType=improvisedShield, damage=1d6, flags=[flammable] |
| `item` | `item_ext_lantern` | `.` | 46 | extinguished lantern | itemType=lightsource, flags=[flammable] |
| `item` | `item_ext_torch` | `·` | 231 | extinguished torch |  |
| `item` | `item_lantern` | `.` | 46 | lantern | itemType=lightsource, carriedLightTiers=2, flags=[flammable] |
| `item` | `item_stone_big` | `·` | 220 | big stone | flags=[flammable] |
| `item` | `item_stone_small1` | ``` | 96 | stone | flags=[flammable,stackable]; canonical shared Stone stack id |
| `item` | `item_stone_small2` | `'` | 39 | stone | flags=[flammable,stackable]; merged into the shared Stone stack in Inventory |
| `item` | `item_stool_wooden` | `n` | 110 | wooden stool | itemType=improvisedShield, damage=1d6, flags=[flammable] |
| `item` | `item_torch` | `·` | 231 | torch | itemType=lightsource, emitLight=torch_light, carriedLightTiers=4 |
| `item` | `key_iron` | `·` | 12 | iron key | itemType=key, flags=[IsIndestructible] |
| `item` | `javelin` | `·` | 231 | javelin | thrown weapon, damage=1d8+1, cost=1 H |
| `item` | `mace` | `i` | 105 | mace | itemType=weapon, damage=1d8 |
| `item` | `oswins_silver_hammer` | `·` | 231 | Oswin's silver hammer | itemType=weapon, damage=1d8+2, flags=[noArticle] |
| `item` | `plant_chamomile` | `*` | 42 | chamomile | flags=[walkable,stackable] |
| `item` | `potion_healing` | `·` | 173 | Potion of Healing | itemType=potion |
| `item` | `potion_vigor` | `·` | 173 | Potion of Vigor | itemType=potion |
| `item` | `shield_heater` | `·` | 31 | Heater shield | itemType=shield, damage=1d4 |
| `item` | `shortspear` | `·` | 179 | shortspear | thrown weapon, damage=1d8+1, cost=1 H |
| `item` | `sword_long` | `(` | 40 | longsword | itemType=weapon, damage=1d8 |
| `item` | `sword_short` | `(` | 40 | short sword | itemType=weapon, damage=1d6 |
| `item` | `sword_wooden` | `(` | 40 | wooden sword | itemType=weapon, damage=1d2 |
| `item` | `travelers_boots` | `·` | 28 | worn leather ankle boots | itemType=boots |
| `npc` | `bugbear` | `b` | 98 | Bugbear | being_type=humanlike, size=medium |
| `npc` | `cat_ginger` | `c` | 99 | Ginger | being_type=animal, size=small, flags=[noArticle] |
| `npc` | `giant` | `G` | 71 | Hill giant | being_type=humanlike, size=huge |
| `npc` | `goblin` | `g` | 103 | goblin | being_type=humanlike, size=small |
| `npc` | `goose` | `g` | 103 | goose | being_type=animal, size=small |
| `npc` | `goose_albert` | `g` | 103 | Albert (goose) | being_type=animal, size=small, flags=[canOpenDoors,immortal] |
| `npc` | `gorrin_baker` | `·` | 1 | Gorrin | being_type=humanlike, size=medium, flags=[canBeRevived] |
| `npc` | `gerrit_night_guard` | `·` | 1 | Gerrit Lamb | being_type=humanlike, size=medium, flags=[canBeRevived] |
| `npc` | `hob_night_guard` | `·` | 1 | Hob Marlin | being_type=humanlike, size=medium, flags=[canBeRevived] |
| `npc` | `mouse` | `m` | 109 | Tiny mouse | being_type=animal, size=tiny |
| `npc` | `orc`, `type: ` *(malformed in `tiles.json5` — the lenient parser splits it)* | `O` | 79 | Orc | being_type=humanlike, size=medium |
| `npc` | `orson_whitby` | `·` | 1 | Orson Whitby | being_type=humanlike, size=medium, flags=[canBeRevived] |
| `npc` | `oswin_innkeeper` | `·` | 1 | Oswin | being_type=humanlike, size=medium, flags=[immortal] |
| `npc` | `rat`, `type: ` *(malformed in `tiles.json5` — the lenient parser splits it)* | `r` | 114 | Tavern rat | being_type=animal, size=small |


| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| TLD-001 | `tiles.json5` is parsed by a lenient, line-based block parser: unquoted keys, `//` comments, trailing commas, missing closing quotes, and `\`-continued lines are all tolerated; each malformed entry is skipped silently | `[IMPL]` | `Json5Lenient.ParseBlocks`, `Json5TileParser.Parse` | `Json5Lenient.cs`, `Json5TileParser.cs` |
| TLD-002 | A tile's `states` map supplies per-state `glyph`, `walkable`, `transparent`; a state without a glyph inherits the top-level glyph | `[IMPL]` | `TileState` | `Json5TileParser.cs` |
| TLD-003 | Flags actually read by gameplay: `walkable`, `canGoUp`, `canGoDown`, `stackable`, `noArticle`, `canOpenDoors`, `immortal`, `canBeRevived`, `transparent`, `IsIndestructible`, `trainingTarget`. (`walkable`/`transparent` can also be supplied per state instead — `TLD-002`.) | `[IMPL]` | `TileDefinition.Flags` | `TileDefinition.cs` |
| TLD-004 | Flags present in data but **never read by any code**: `flammable`, `canDig` | `[UNUSED]` | — | `TileDefinition.cs` |
| TLD-005 | Missing `transparent` = opaque; `wall_window_glass` is the only wall that is transparent | `[IMPL]` | `IsOpaque` | `GameConsole.cs` |
| TLD-006 | `objectHP` marks a damageable object; `objectAP` subtracts from damage. A `trainingTarget` with `IsIndestructible` is attackable without finite HP, and `IsIndestructible` prevents HP loss and breaking | `[IMPL]` | `ResolveObjectAttackAt` | `GameConsole.cs:3873` |
| TLD-006b | The `dummy` is a non-walkable immovable ObjTile with AP 3 and unlimited HP. Any equipped weapon may hit it; ranged and thrown attacks support it both in and out of combat, with normal ammunition, range, skill and projectile rules. Melee object attacks still cost one action out of combat. It is not an NPC and cannot enter combat or award XP. Legacy NPC-layer placements migrate on load if the object layer is free; occupied object layers are retained and reported | `[IMPL]` | `flags: [IsIndestructible, trainingTarget]` | `GameConsole.cs:ResolveObjectAttackAt`, `MigrateLegacyTrainingDummies`, `GameConsole.Throw.cs` |
| TLD-007 | `maxCapicity` (sic — misspelled in code) caps a container's contents in **kg** | `[IMPL]` | `TileDefinition.MaxCapacity` | `TileDefinition.cs:24` |
| TLD-008 | `emitLight` names a light source in `LightSources.All`; unknown names emit nothing | `[IMPL]` | `LightSources` | `LightSources.cs` |

### 3.3.1 Light sources

| ID | Source id | Radius (tiles) | Hue shift | Flickers | Code Ref |
|---|---|---|---|---|---|
| LGT-001 | `warm_candle_light` | 1 | −15° | no | `LightSources.cs` |
| LGT-002 | `fireplace_light` | 2 | −15° | yes (per-position `FireplaceFlicker`) | `LightSources.cs`, `FireplaceFlicker.cs` |
| LGT-003 | `torch_light` | (default 1) | −15° (used as absolute target hue for carried-light warmth) | no | `LightSources.cs` |
| LGT-004 | Emit-light neighbour scan is capped at a hard 9 tiles regardless of radius | `[IMPL]` | `EmitLightRadius = 9` | `GameConsole.cs` |
| LGT-005 | Carried light (lantern/torch) projects brightness tiers | `[IMPL]` | factors `{1.0, 0.75, 0.55, 0.4, 0.25}` at distance 1..5; lantern `carriedLightTiers = 2`, torch = 4; own tile ×0.6 | `GameConsole.cs:2214`, `tiles.json5` |
| LGT-006 | Going underwater extinguishes a lit lantern/torch in hand, replacing it with the `extinguishedItem` and putting that in the pack | `[IMPL]` | `ExtinguishCarriedLights` | `GameConsole.Skills.cs` |

### 3.4 Movement

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| WLD-018 | A step succeeds iff the target cell is walkable **and** not blocked by the object/NPC layer **and** the water rule allows it | `[IMPL]` | `IsWalkable` + `CanStepBetweenWater` | `GameConsole.cs:HandleDirectionInput` |
| WLD-019 | `type: wall` is never walkable, regardless of flags | `[IMPL]` | `floorDef.Type == "wall" → false` | `GameConsole.cs:IsWalkable` |
| WLD-020 | `type: container` and `type: shelv` **always** block walking (loot them instead) | `[IMPL]` | — | `GameConsole.cs:IsWalkable` |
| WLD-021 | `type: object_immovable` blocks walking unless the player is already standing on one (i.e. after jumping onto it, they can chain across objects) | `[IMPL]` | `_standingOnObject` | `GameConsole.cs:IsWalkable` |
| WLD-022 | A door is impassable to `huge`/`giant` player sizes | `[IMPL]` | `SizeCanFitThroughDoor` | `GameConsole.cs` |
| WLD-023 | An NPC on a tile blocks it **unless** the NPC is `tiny` or the player is `tiny` | `[IMPL]` | `npcIsTiny || playerIsTiny` | `GameConsole.cs:IsWalkable` |
| WLD-024 | Door state cycling: a door with state order `closed/open/locked/jammed` — `open` unlocks only with a matching key; pressing **close on an already-closed door locks it** if the player carries the key; `jammed` and `locked` block entry | `[IMPL]` | `TryToggleDoor` | `GameConsole.cs` |
| WLD-025 | Stairs are free (no clock advance, no action cost) and set the current level, position, facing unchanged | `[IMPL]` | `TryUseStair` | `GameConsole.cs:4241` |
| WLD-026 | Breaking a door removes `MainTile` entirely and marks the cell `IsBrokenGap` = permanently walkable, not re-closable/re-lockable | `[IMPL]` | `BreakDoorAt` | `GameConsole.cs` |
| WLD-027 | Breaking an object clears the Obj layer only (`ObjTile/ObjState/ObjCurrentHP = null`) | `[IMPL]` | `BreakObjectAt` | `GameConsole.cs` |

#### 3.4.1 Jumping (`j` / combat `Jump` — Athletics)

Jumping is driven by **Athletics** (`SKL-ATHLETICS`), not a separate Jump skill (`GameConsole.Skills.cs`, `GameConsole.cs:2319,4215`, `GameConsole.Combat.cs:1794`).

| ID | Rule | Status | Value / Formula | Code Ref |
|---|---|---|---|---|
| WLD-047 | **Initiating & cost**: press `j` in exploration (costs **1 action**) or pick `Jump` in combat (costs **`CombatJumpApCost = 2 AP`**; blocked while Stunned, Prone, or `Fatigue ≥ 7` Semi-Conscious). Press any of the 8 directions to aim, press the **same** direction again to extend up to `max + 1`, `Enter` to commit, `Esc` to cancel. Steady `@` = safe range; blinking `@` = desperate (`max + 1`); blinking red `X` = blocked path or landing | `[IMPL]` | 1 action / `2 AP` | `GameConsole.Skills.cs:134`, `GameConsole.Combat.cs:1794` |
| WLD-048 | **Max cardinal jump distance** (`ComputeMaxJumpDistance`): let `athletics = ApplyFatigueToSkill(Fatigue, Athletics)` and `weightKg = CarriedWeightGrams / 1000.0`. Base `d = floor(sqrt(0.4 × max(0, athletics − weightKg) − 9.75) − 0.5)` (`0` when inner `≤ 0`), then in exact order: (1) if `badLegs ≥ 2` → **0** (cannot even enter aim); (2) if `d ≥ 5` and `athletics < 115` → clamp `d = 4`; (3) if any equipped item has `armourType: "Heavy"` → `d -= 1`; (4) if `badLegs == 1` → `d = min(d, 1)`; (5) clamp `max(0, d)`. A "bad leg" is disabled by failed Serious-wound resistance, a Major wound, or active Stun Location on `Right Leg` or `Left Leg` | `[IMPL]` | `ComputeMaxJumpDistance` | `GameConsole.Skills.cs:31-74` |
| WLD-049 | **Diagonal jump distance**: `cardinalMax <= 0 ? 0 : max(1, floor(cardinalMax / 1.5))` | `[IMPL]` | `GetJumpMaxDistanceForDirection` | `GameConsole.Skills.cs:84` |
| WLD-050 | **Desperate jump (`max + 1`)**: the cursor may always extend **1 tile past** `maxForDirection` (even when `max == 0`, giving a 1-tile desperate jump so long as `badLegs < 2`). Succeeding on a `max + 1` jump lands on the target tile and ends **Prone** — *unless* the target tile is water (`depth ≥ 1`), in which case the jumper dives in cleanly instead | `[IMPL]` | `hardCap = maxForDir + 1` | `GameConsole.Skills.cs:182,278,303` |
| WLD-051 | **Flight path vs landing (`CanJumpTo`)**: intermediate tiles (`1 .. distance − 1`) are blocked **only** by `type: "wall"` (`IsJumpPathBlockedByWall`) — you **can** jump over void/gaps (`MainTile == null`), deep water, closed/locked doors, NPCs, chests, shelves, and furniture. The **landing** tile (`IsJumpLandable`) must exist, not be a `wall`, be walkable in its current state (or `IsBrokenGap`), hold **no NPC** (even tiny), not hold a `container` or `shelv`, fit the player's size if it is an open `door`, and pass `CanStepBetweenWater`. Unlike walking, a jump **may land directly on `object_immovable`** (tables, beds), setting `_standingOnObject = true` | `[IMPL]` | `CanJumpTo`, `IsJumpLandable` | `GameConsole.cs:4215-4283` |
| WLD-052 | **Athletics check & distance modifier**: `adjustedSkill = max(0, athletics + skillMod)` where `skillMod = −GetJumpRollModifier(distance)` (see table below); roll `d100` via `CombatMath.GetDegree(roll, adjustedSkill)` (`1–5` always succeed, `ceil(adjusted/10)` crit, `96–98` fail, `99–100` fumble, or `100` only when `adjusted > 100`) | `[IMPL]` | `ConfirmJump` | `GameConsole.Skills.cs:284-296`, `GameConsole.cs:2319` |
| WLD-053 | **Failed jump (`Fail`)**: falls 1 tile short (`landDist = distance − 1`); if that tile fails `CanJumpTo` or `CanStepBetweenWater`, backs up toward the origin tile by tile (`landDist--`) until a valid tile is found, or stays on the starting tile if `landDist == 0` | `[IMPL]` | short-landing loop | `GameConsole.Skills.cs:314-335` |
| WLD-054 | **Fumbled jump (`Fumble`)**: resolves the same short landing as `Fail`, **plus** knocks the jumper **Prone**, **plus** runs `ResolveJumpFumbleInjury`: roll `d100` vs fatigue-adjusted `Endurance` — **Critical**: `0` damage (unhurt); **Success**: `1` damage; **Fail / Fumble**: `1d4` damage to a random leg (`1d2`: 1 = Right Leg, 2 = Left Leg), followed by `ProcessWoundConsequences` (which can inflict a Serious/Major leg wound and stun) | `[IMPL]` | `ResolveJumpFumbleInjury` | `GameConsole.Skills.cs:337-382` |
| WLD-055 | **Prone outside vs inside combat**: outside combat `ApplyJumpProne` logs `"You scramble back to your feet."` immediately with no status applied; inside combat it adds `"prone"`, requiring `Regain Footing` (`2 AP` + Athletics check) on a later turn | `[IMPL]` | `ApplyJumpProne` | `GameConsole.Skills.cs:231-241` |

**Jump distance breakpoints (before Heavy armour `−1` and bad-leg caps)**:

| `Athletics (after fatigue) − Weight_kg` | Cardinal max `d` | Diagonal max (`floor(d / 1.5)`, min 1) | Extra gate |
|---|---|---|---|
| `< 30` | **0** *(1 desperate)* | **0** *(1 desperate)* | `< 2` bad legs |
| `30 – 39.9` | **1** | **1** | — |
| `40 – 54.9` | **2** | **1** | — |
| `55 – 74.9` | **3** | **2** | — |
| `75 – 99.9` | **4** | **2** | — |
| `100 – 129.9` | **5** *(4 if `athletics < 115`)* | **3** *(2 if capped at 4)* | `athletics ≥ 115` |
| `130 – 164.9` | **6** *(4 if `athletics < 115`)* | **4** *(2 if capped at 4)* | `athletics ≥ 115` |

**Jump distance roll modifiers (`GetJumpRollModifier`, negated onto Athletics)**:

| Jump distance aimed | `JumpDistanceRollModifier` | Skill modifier applied (`−mod`) |
|---|---|---|
| **1 tile** | `−50` | **`+50`** |
| **2 tiles** | `−20` | **`+20`** |
| **3 tiles** | `−10` | **`+10`** |
| **4 tiles** | `+10` | **`−10`** |
| **5 tiles** | `+20` | **`−20`** |
| **`d > 5` tiles** | `20 + (d − 5) × 10` | **`−(20 + (d − 5) × 10)`** |

#### 3.4.2 Swimming, water depth, breath & drowning

Player water state persists in `PlayerState.Water` (`WaterState`). NPC pursuit uses the combat/awareness swim thresholds in `CMB-121`; full player-style drowning/breath state is still player-only.

| ID | Rule | Status | Value / Formula | Code Ref |
|---|---|---|---|---|
| WLD-056 | **Water depth classes** (`GetWaterDepth` on `cell.MainTile`): `0` = dry land, `1` = `water_shallow` (wade normally, no roll, clears `Floundering` and resets `SwimLoadActions = 0`), `2` = `water_deep`, `3` = `water_verydeep` | `[IMPL]` | depth `0..3` | `GameConsole.Skills.cs:43-52,113-121` |
| WLD-057 | **Swim weight limit**: `SwimWeightLimitGrams = ((STR + CON) / 2) × 1000.0` grams — **`(STR + CON) / 2` uses integer division** (floors odd sums before `× 1000`, e.g. `STR 13 + CON 12 = 25 → 12 000 g = 12 kg`). If `CarriedWeightGrams ≥ SwimWeightLimitGrams` (`IsTooHeavyToSwim`), the character **cannot swim**: they immediately sink (`Underwater = true`), hold their breath, and walk along the bottom | `[IMPL]` | `floor((STR + CON) / 2) × 1000 g` | `GameConsole.Skills.cs:57-59` |
| WLD-058 | **Bottom-walking exit restrictions (`CanStepBetweenWater`)**: only enforced when `IsTooHeavyToSwim()` is true. From **very deep (`3`)**, you can **only** move (step or jump) onto another **very deep (`3`)** tile — you must drop weight below the limit to leave. From **deep (`2`)**, you can move into `shallow (1)`, `deep (2)`, or `very deep (3)`, **never directly onto dry land (`0`)** — exit via shallows or drop gear | `[IMPL]` | `CanStepBetweenWater` | `GameConsole.Skills.cs:86-105` |
| WLD-059 | **When `Swim` is rolled (`AfterPlayerStep`, `RollSwimming`)**: if `!IsTooHeavyToSwim()`, roll `d100` vs `ApplyFatigueToSkill(Fatigue, Swim)` when stepping from `0/1 → 2/3` (entering deep/very deep water) **and again** when stepping `2 → 3` (deep → very deep). Moving `2 → 2`, `3 → 3`, `3 → 2`, or exiting to `0/1` requires **no new roll**. **Jumping** into `depth ≥ 2` always submerges you first (`Floundering = true` → `Underwater = true`, extinguishing held lights!), then if `!IsTooHeavyToSwim()` immediately rolls `Swim` (`swimUp: true`) to surface | `[IMPL]` | `AfterPlayerStep`, `RollSwimming` | `GameConsole.Skills.cs:108-170` |
| WLD-060 | **`Swim` roll outcomes**: **Success / Critical** → `SwimRollPassed = true`, `Floundering = false` (surface swimming). **Fail** → `Floundering = true` (slip underwater and hold breath until reaching `depth ≤ 1`). **Fumble** → `Floundering = true` **plus `+1` Fatigue level** (`LoseFatigueFromWater(1)`) | `[IMPL]` | `RollSwimming` | `GameConsole.Skills.cs:153-169` |
| WLD-061 | **Load fatigue while surface-swimming (`SwimFatigueIntervalActions`)**: on each action in `Depth ≥ 2` while `!Underwater`, compute `ratio = CarriedWeightGrams / SwimWeightLimitGrams`. Below `0.30`, no fatigue is lost; from `0.30` up to `< 1.00`, `SwimLoadActions` increments and inflicts **`+1` Fatigue level** every `N` actions (table below) | `[IMPL]` | `SwimFatigueIntervalActions` | `GameConsole.Skills.cs:65-75,182-193` |
| WLD-062 | **Going underwater (`RefreshUnderwater`)**: `Underwater` is true iff `Depth ≥ 2` **and** (`IsTooHeavyToSwim` **or** `Floundering` **or** `Fatigue ≥ 4` `Exhausted`). Reaching **Exhausted** (level 4) — e.g. from swim-load fatigue — immediately forces a surface swimmer underwater! Transitioning into `Underwater` sets `BreathActions = 0`, snapshots `BreathLimit = max(1, ApplyFatigueToSkill(Fatigue, Endurance))`, **extinguishes carried lights** in `WeaponHand`/`ReadyHand` (replacing any item with `extinguishedItem` in `tiles.json5` with its unlit item in `Storage`), and switches audio to `ambience_underwater` | `[IMPL]` | `RefreshUnderwater`, `ExtinguishCarriedLights` | `GameConsole.Skills.cs:230-260,338-357` |
| WLD-063 | **Holding breath & asphyxia (`DoAsphyxiaRoll`)**: each underwater action increments `BreathActions`. At `BreathActions == BreathLimit`, and every **`AsphyxiaRepeatActions = 20` actions** thereafter (`BreathLimit + 20`, `+ 40`, …), roll `d100` vs current `ApplyFatigueToSkill(Fatigue, Endurance)`: **Critical** → `0` Fatigue; **Success** → `+1` Fatigue; **Fail** → `+1d2` Fatigue; **Fumble** → `+1d3` Fatigue. Lost levels are also added to `Water.SuffocationLost` | `[IMPL]` | `BreathLimit`, every `20` actions | `GameConsole.Skills.cs:199-206,268-297` |
| WLD-064 | **Drowning threshold**: if `DoAsphyxiaRoll` leaves `Fatigue ≥ 6` (**`Incapacitated`**), the player **drowns and dies immediately** (`KillCombatant`) — three levels earlier than ordinary Fatigue death (`9 = Dead`, which still guards `LoseFatigueFromWater` on fumbles/load) | `[IMPL]` | `Fatigue ≥ 6` (`Incapacitated`) on asphyxia; `≥ 9` otherwise | `GameConsole.Skills.cs:292-296,364` |
| WLD-065 | **Suffocation & water fatigue recovery**: once breathing again (`!Underwater`) with `SuffocationLost > 0`, `SuffocationRecover` ticks once per action and restores **`1` non-blood-loss Fatigue level every `SuffocationRecoverActions = 40` actions** (`Fatigue > BloodLossFatigue`, syncing Stamina upward). Once out of deep water (`Depth < 2` and `SuffocationLost == 0`) and out of combat, `ProcessStaminaRecoveryTick` continues at the same **`1` level per `40` actions** cadence for any remaining swim-load, swim-fumble, or combat exertion Fatigue (`DSC-56` fixed in v0.12) | `[IMPL]` | `1` level / `40` actions | `GameConsole.Skills.cs:209-227`, `GameConsole.Fatigue.cs:ProcessStaminaRecoveryTick` |
| WLD-066 | **Reaching / looting items in water (`WaterGateForRetrieve`)**: `Get` (`g`) or `Loot` (`Shift+L`) targeting a cell at `depth == 2` (`deep`) requires a `Swim` roll at **`Swim − 25`**; at `depth == 3` (`very deep`) at **`Swim − 65`** (`ApplyFatigueToSkill(Fatigue, max(0, Swim + mod))`). In **combat**, `very deep` (`3`) cannot be reached at all, and `deep` (`2`) costs **`3 AP`** (`CombatItemActionCost (2) + 1`). Failing the roll still spends the action / AP | `[IMPL]` | deep `−25` (+1 AP in combat), very deep `−65` (no combat) | `GameConsole.LootTargets.cs:23-60` |

**Swimming load-fatigue intervals (`SwimFatigueIntervalActions`)**:

| Carried load vs `SwimWeightLimitGrams` | `< 30 %` | `30–39 %` | `40–49 %` | `50–59 %` | `60–69 %` | `70–79 %` | `80–89 %` | `90–99 %` | `≥ 100 %` |
|---|---|---|---|---|---|---|---|---|---|
| **Actions per `+1` Fatigue level** | **0 (never)** | **200** | **100** | **45** | **30** | **20** | **15** | **10** | **Sinks immediately** (`Underwater`) |

#### 3.4.3 Doors, containers, keys & lockpicking

Doors live on `MainTile` (`type: "door"`, lock id `cell.LockId`, difficulty `cell.LockDC`); containers live on `ObjTile` (`type: "container"`, lock id `cell.ObjLockId`, difficulty `cell.ObjLockDC`). Keys and Lockpicking are the two ways past a lock (`GameConsole.cs:4768`, `GameConsole.LootTargets.cs:338`, `GameConsole.Skills.cs:77-202`).

| ID | Rule | Status | Value / Formula | Code Ref |
|---|---|---|---|---|
| WLD-067 | **Unlocking & locking with a key**: `PlayerHasKeyFor(lockId)` checks `Storage` case-insensitively for any item with `ItemInstance.LockId == lockId`. Pressing `o` + cardinal direction on a `locked` door with its key sets `MainState = "open"` (1 action). Pressing `c` + cardinal direction on an **already `closed`** door that has a non-empty `LockId` with its key sets `MainState = "locked"` (1 action). Looting (`Shift+L`) a `locked` container with its `ObjLockId` key permanently sets `ObjState = "open"` (1 action) and opens the loot window. Keys never wear out or get consumed (`INV-033`) | `[IMPL]` | `TryToggleDoor`, `TryLootInDirection` | `GameConsole.cs:2385,4809-4865`, `GameConsole.LootTargets.cs:338-360` |
| WLD-068 | **Who can pick locks & how to invoke**: press `s` (`OpenSkillMenu`) → select `Lockpicking` → press one of the **4 cardinal directions** (`Up`, `Down`, `Left`, `Right` — diagonals are not accepted). **Every character can attempt Lockpicking**, even if they did not choose `Lockpicking` at creation (`GetPlayerSkillRaw("lockpicking")` returns `0` when untrained). Not available in combat; blocked at `Fatigue ≥ 7` (`Semi-Conscious`, `"You are too weak to try."`) | `[IMPL]` | 1 action; 4 cardinal directions | `GameConsole.Skills.cs:14-48,105-145` |
| WLD-069 | **Valid lockpick targets**: an adjacent `door` (`MainTile`) or `container` (`ObjTile`) whose active state is `"locked"`. If `"jammed"`, refuses with `"The lock is jammed beyond picking."`; if anything else (`"open"`, `"closed"`), refuses with `"That door/container isn't locked."` | `[IMPL]` | `TryLockpickInDirection` | `GameConsole.Skills.cs:114-133` |
| WLD-070 | **Lockpick item requirement**: `easy`, `hard`, `veryHard`, and `nearlyImpossible` require at least one `item_lockpick` in `Storage` (`PlayerHasLockpick`). **`trivial` (and any blank/unknown `lockDC`, `DSC-45`) requires NO lockpick item.** Because `item_lockpick` does not yet exist in `tiles.json5` (`DSC-05`, `OQ-07`), only `trivial`/unlabelled locks can be picked in the shipped game | `[IMPL]` | `RequiresLockpick` | `GameConsole.Skills.cs:77-94` |
| WLD-071 | **Lockpicking roll formula**: `adjustedSkill = ApplyFatigueToSkill(Fatigue, max(0, Lockpicking + modifier))`; roll `d100`. Degree = `autoSuccessRolls.Contains(roll) ? Success : CombatMath.GetDegree(roll, adjustedSkill)`. *(Quirk `DSC-57`*: because `autoSuccessRolls` is checked *before* `GetDegree`, rolls `1–5` return plain `Success` rather than `Critical`, and on `nearlyImpossible` rolls `2–5` still fall through to `GetDegree`'s `roll <= 5` auto-success!)* | `[IMPL]` | `GetLockDcInfo`, `TryLockpickInDirection` | `GameConsole.Skills.cs:143-150` |
| WLD-072 | **Lockpicking outcomes by degree**: **Critical** → opens lock, **keeps lockpick intact**; **Success** → opens lock, **consumes 1 `item_lockpick`** (if `requiresLockpick`); **Fail** → lock stays `"locked"`, **consumes 1 `item_lockpick`** (if `requiresLockpick`); **Fumble** → **consumes 1 `item_lockpick`** (if `requiresLockpick`) and, if the tile's `states` defines `"jammed"`, sets `MainState`/`ObjState = "jammed"` | `[IMPL]` | 1 action + `SavePlayerState` on every attempt | `GameConsole.Skills.cs:152-189` |
| WLD-073 | **What "opening" a picked lock sets**: picking a **door** sets `MainState = "closed"` (`OpenPickedLock` — it unlocks the door; press `o` on a subsequent action to swing it open). Picking a **container** sets `ObjState = "open"` (`OpenPickedContainer`, or first non-`"locked"` state) | `[IMPL]` | door → `"closed"`, container → `"open"` | `GameConsole.Skills.cs:191-202` |
| WLD-074 | **`jammed` state in shipped data**: neither `door_wooden`, `door_wooden_90`, nor `chest_wooden` in `DATA/tiles.json5` defines a `"jammed"` state today (`DSC-58`), so fumbles log `"Your pick snaps!"` and leave the lock `"locked"` (and can be retried) | `[PARTIAL]` | no shipped tile has `states.jammed` | `DATA/tiles.json5:480,504,691`, `GameConsole.Skills.cs:169` |
| WLD-084 | **Brawn: forcing a door with the shoulder**: press `s` (`OpenSkillMenu`) → select **`Brawn`** → press one of the **4 cardinal directions** (no diagonals), exactly like Lockpicking (`WLD-068`). Targets the adjacent tile's `door` (`MainTile`). A door that is already `"open"` is refused (`"The door is already open."`); a tile with no door is refused (`"There's no door there to shoulder."`). **An unlocked but `closed` door needs no roll at all** - Brawn simply swings it `"open"` (1 action, plays `openSound`). A `"locked"` or `"jammed"` door is forced with a **Brawn** check (`WLD-085`). Blocked at `Fatigue ≥ 7` (`Semi-Conscious`, `IsImpaleIncapacitated`): `"You are too weak to try."` | `[IMPL]` (new v0.47) | 1 action; 4 cardinal directions | `GameConsole.Skills.cs:TryBrawnInDirection`, `GetPlayerBrawnForDoor`, `GameConsole.cs:AwaitingBrawnDirection` |
| WLD-085 | **Brawn difficulty from the door's `objectAP`**: the door resists with its `objectAP`. `objectAP ≤ 5` (the default for every shipped door - `door_wooden` and `door_wooden_90` are both `5`) is a **Standard** Brawn check; **every further 5 AP raises the Difficulty Grade by one step**: `10` → **Hard**, `15` → **Formidable**, `20` → **Herculean**, `25+` → **Hopeless**. Formally `steps = floor(max(0, objectAP - 5) / 5)`, graded through `SkillDifficulty.Apply` / `SkillDifficulty.Name`. Because Brawn is `STR + SIZ`, an untrained character still rolls it. Fatigue applies first (`ApplyFatigueToSkill`) and the grade is applied as a **floor** (`SkillDifficulty.Floor`) so a hard door can never *improve* an already fatigue-withered Brawn. A grade that reduces Brawn to `0` (Hopeless) is reported without a roll: `"… but it does not budge. (objectAP 25 - Hopeless, Brawn 0%)"` | `[IMPL]` (new v0.47) | `5 / 10 / 15 / 20 / 25 AP` → `Standard / Hard / Formidable / Herculean / Hopeless` | `GameConsole.Skills.cs:BrawnDifficultySteps`, `GetPlayerBrawnForDoor` |
| WLD-086 | **Brawn outcomes by degree**: **Critical** or **Success** → **the lock is wrecked, never the door**: `MainState` becomes `"open"` and `LockId` / `LockDC` are cleared (`"the lock gives way with a crack - it hangs loose now"`, `openSound`). The tile stays an ordinary door - it can be opened and closed freely afterwards, but can **never be locked again** (`TryToggleDoor` reports `"This door has no lock."`). `BreakDoorAt` is **not** used. **Fail** → the door holds and the shoulder-strike costs `1d2 × AWF` Stamina through `SpendStamina` (which can itself push the player down a Fatigue band). **Fumble** → the same Stamina cost **plus `1d3` damage to the Chest** (`ApplyDamageToPool` + red flash) - you wrench your shoulder on the door. Every attempt costs 1 action and saves player state. **Sound**: every attempt opens with the shoulder charge `door_wooden_shoulder_bash` (`door_wooden_shoulder_bash1.wav` / `door_wooden_shoulder_bash2.wav`, picked at random by `SoundManager`); on success the door's `openSound` is **queued behind it** (`EnqueueSound`, so the thud finishes first), while Fail and Fumble play **only** the shoulder bash. There is **no lockpick-style item requirement and no jam**: a failed force can always be retried | `[IMPL]` (new v0.47) | lock destroyed + door opened / `1d2×AWF` Stamina / `+1d3` Chest on Fumble | `GameConsole.Skills.cs:TryBrawnInDirection`, `ApplyBrawnFumble` |
| WLD-075 | **Stair arrival picks a free landing tile**: the stair's stored destination is a target, not a guarantee. The destination tile is used when the arriving actor can stand there; otherwise the eight neighbours are scanned and **one free walkable neighbour is chosen at random** (reservoir sampling, so the pick is uniform, and the scan order does not bias it). If all nine tiles are occupied or impassable, **nothing moves**: the player stays on the stair they are on and the status line reads **"The way is occupied."** (`StairArrivalBlockedMessage`), while an unengaged NPC silently waits and retries on later turns. An arriving actor is **never** placed on the player or on another NPC. Applies to the player's own `<`/`>` transition and to every NPC level change - pursuit, routine return, scripted `moveTo`, and ally following | `[IMPL]` | all transitions | `TryUseStairArrival`, `TryTransitionNpc`, `TryFindPlayerArrivalTile`, `TryFindNpcArrivalTile`, `IsArrivalTileFree` | `GameConsole.LevelArrival.cs`, `GameConsole.cs:TryUseStair`, `GameConsole.NpcPursuit.cs`, `GameConsole.Combat.cs:StepNpcTowardReturnPoint`, `NpcActionRunner.cs` |
| WLD-076 | **Allies follow the player across levels, but only while the player is in combat**: when the player changes level **during a fight** (`_combatEncounter != null`), every allied (`Team: playerAlly`) NPC left behind on the old level gets the player as its remembered destination, so it can find the portal and walk across on later world actions. The memory is a **navigation goal only** - it never permits a cross-floor attack. Outside combat **no ally is granted** a follow memory, and any stale one is dropped, so an ally returns to its routine instead of trailing the player around town. Routine return and idle scheduling defer to the pursuit, as for hostiles | `[IMPL]` | free (movement only) | `UpdateAllyFollowAfterPlayerTransition`, `TryGetNpcPursuitPortal` (`allyFollowingPlayer`), `TryFollowNpcPursuit` | `GameConsole.LevelArrival.cs`, `GameConsole.NpcPursuit.cs` |
| WLD-077 | **An engaged ally withdraws before following**: if a following ally still has an opponent in melee reach it does **not** cross the level. It tries to break away first (`ExecuteNpcWithdraw` against that opponent) and only uses the stairs on a later turn, once no opponent engages it. Stunned, prone or `Fatigue ≥ Incapacitated` allies take no pursuit step at all. Hostile pursuers keep their previous behaviour and never follow while engaged | `[IMPL]` | 1 AP (withdraw) | `TryFollowNpcPursuit` (engagement branch) | `GameConsole.NpcPursuit.cs` |

**Lock difficulty table (`GetLockDcInfo` — live code; `LockDifficulty.cs` 5/10/15/20/25 is unused dead code, `DSC-04`)**:

| `lockDC` / `objLockDC` (case-insensitive) | Skill modifier | Needs `item_lockpick`? | `autoSuccessRolls` set | Effective `adjustedSkill` if untrained (`Lockpicking = 0`, Fresh) |
|---|---|---|---|---|
| `trivial` *(or blank / null / unknown label)* | **`+40`** | **No** | `{1, 2, 3, 4, 5}` | **40 %** |
| `easy` | **`+20`** | Yes | `{1, 2, 3, 4, 5}` | **20 %** |
| `hard` | **`0`** | Yes | `{1, 2, 3, 4, 5}` | **0 %** *(still succeeds on raw 1–5)* |
| `veryhard` | **`−20`** | Yes | `{1, 2, 3, 4, 5}` | **0 %** *(still succeeds on raw 1–5)* |
| `nearlyimpossible` | **`−50`** | Yes | `{1}` *(note: 2–5 still succeed via `GetDegree`, `DSC-57`)* | **0 %** *(succeeds on raw 1–5 in live code)* |

### 3.5 Travel & time of day

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| WLD-028 | Day/night changes FOV radius and brightness: exterior FOV interpolates 10 → 14 (05:30–12:00), 14 → 12 (12:00–20:00), 12 → 8 (20:40–21:00), then flat 8 all night; enclosed is always 4 | `[IMPL]` | `SolarLighting.ComputeExteriorFovRadius`, `InteriorFovRadius = 4`, `NightFovRadius = 8` | `SolarLighting.cs`, `GameConsole.cs:508` |
| WLD-029 | Brightness: night floor 25 %, noon peak 100 %, afternoon plateau 95 % → 85 %, dusk 55 %; a change ≥ 2 % triggers a lighting refresh | `[IMPL]` | `NightFloorBrightness`, `NoonPeakBrightness`, `PlateauStartBrightness`, `PlateauEndBrightness`, `DuskBrightness`, `BrightnessChangeThresholdPercent` | `SolarLighting.cs` |
| WLD-030 | Vision band per cell: `Bright` inside the main radius, `Dim` inside `mainRadius × 4` (day) / `×10` (night), else `NotVisible` | `[IMPL]` | `DimmerRadiusMultiplierDay = 4`, `DimmerRadiusMultiplierNight = 10` | `GameConsole.cs` |
| WLD-031 | The FOV is a **120° cone** in the facing direction with Bresenham LOS; tiles outside the cone are not visible even if lit | `[IMPL]` | `FovConeDegrees = 120`, `FieldOfView.Compute` | `FieldOfView.cs` |
| WLD-032 | No fast travel exists; `SignFastTravelId` is dead data | `[UNUSED]` | — | `WorldModel.cs` |
| WLD-033 | There is no weather, no random encounters, no wandering spawns; every NPC exists from world load | `[IMPL]` | — | `npcStartState.json` |

### 3.6 Locations, NPCs, spawns

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| WLD-034 | NPC instances are authored in `npcStartState.json` and are the only source of NPCs; each placement gets its own `InstanceId` and its own stats/gear | `[IMPL]` | `NpcStateDto` | `NpcState.cs` |
| WLD-035 | Ambient/positional sounds are rectangles in `areas.json5`; at a border between distinct ambient sounds, mix both at 65% for the area being faced and 35% for the other area. If facing sideways along the border, mix at 50% each. Multipliers apply to each sound's configured/time-variant volume. The secondary area is the smallest containing area with a different ambient ID; away from a border only the selected area's loop plays. | `[IMPL]` | `UpdateAmbientArea`, `FindTwoSmallestAreasAt`, `GetBorderAmbientMix`, `SetActiveAmbients` | `GameConsole.Sound.cs`, `SoundManager.cs`, `DATA/areas.json5` |
| WLD-036 | NPC "areas" (`npcAreas.json5`) are walkable bounds with portals; NPCs route between them via BFS over the area graph and walk tile-by-tile | `[IMPL]` | `AreaGraph.FindAreaRoute` | `NpcPathfinding.cs` |
| WLD-037 | When hostility/pursuit/combat interrupts an NPC's routine, its origin `(RoutineReturnLevel, RoutineReturnX, RoutineReturnY, RoutineReturnFacingDx/Dy, RoutineReturnState)` is saved and any in-flight `PendingPath` is cleared while keeping `ActiveMoveTarget`; after combat, surviving non-hostile NPCs walk back at `BasicSpeed` (opening doors or crossing portals if needed), restore their facing/state, and resume their routine (`NearestArea` fallback if no origin was recorded) | `[IMPL]` | `CaptureNpcRoutineReturnPoint`, `ReturnDisplacedCombatantsToArea`, `ContinueReturningNpcsToArea`, `ResumeRoutineAfterReturn` | `GameConsole.Combat.cs`, `NpcActionRunner.cs` |
| WLD-038 | NPC routines (`npcRoutines.json5`) are schedules keyed by `startTime` ("HH:MM"); the active entry is the latest start ≤ now, or the last entry of the day if before the first start | `[IMPL]` | `GetActiveScheduleEntry` | `NpcActionRunner.cs` |
| WLD-039 | A schedule entry contains `actions` (`moveTo`, `openDoor`, `closeDoor`, `takeItem`, `placeItem`, `wait`, `attackTrainingTarget`; a `moveTo` state change applies on arrival), an `idleBehavior`, `reuseIdleFrom`, or a `randomPool` of labelled action lists. A pool chooses uniformly among nonempty options when the previous option completes, until the next schedule boundary | `[IMPL]` | `ApplyActionInstantly`, `EnsureWorkQueued` | `NpcActionRunner.cs` |
| WLD-041 | **Sleep is a world freeze, not a simulation.** While the player sleeps the clock jumps but no `PerformAction` runs, so no NPC walks, no animal hunts and no mouse spawns. On waking, `FastForwardThroughTimeSkip` rebuilds the world instead of replaying it tick by tick: crossed schedule boundaries give up only their *important* side effects (doors, taken/placed items, equipped gear - `ReplayImportantEffects`; `moveTo` is skipped and narration is dropped), then the entry live at wake time decides where each NPC stands (WLD-078). Multi-day skips (the 84-hour coma) are covered by counting boundaries in absolute minutes | `[IMPL]` | `FastForwardThroughTimeSkip`, `CollectCrossedEntries`, `ReplayImportantEffects` | `NpcActionRunner.cs`, `GameConsole.cs:UpdateSleepFade` |
| WLD-078 | **Wake placement per schedule entry** (`ApplyWakeSnapshot`). The entry active at wake time fills `ActiveIdleBehavior`/`CurrentScheduleLabel` and then decides the placement, even when no schedule boundary was crossed: (a) a **go-to-bed walk** - an entry whose final `moveTo` carries `changeCurrentState`, e.g. `go_to_sleep`/`go_home_to_bed` - puts the NPC at the **end** of that walk and adopts that state, so it is *in bed, asleep*, not stranded halfway down the corridor; (b) any **other walk** puts it on a **random waypoint** of that entry and queues the remaining waypoints (`ResumeEntryWalk`), so it continues its round from there - e.g. the night guard is found somewhere along `town_night_patrol_road`; (c) an **idle-only** entry puts it on a random weighted idle target. `wakePlacement` overrides (a)/(b) per entry: `randomOnPath` (default for walks), `entryEnd` (default for go-to-bed walks), `keepPosition` (do not move, take only the entry's state) | `[IMPL]` | `ApplyWakeSnapshot`, `TryApplyWakePlacement`, `IsSettleEntry` | `NpcActionRunner.cs`, `DATA/npcRoutines.json5` |
| WLD-079 | **A sleeper keeps its spot.** An NPC already `sleeping`/`sleep` at the start keeps its spot only if the wake-time entry still ends in sleep; if its active entry calls for a patrol or other waking activity, it wakes and follows WLD-078. An NPC that *went to bed during* the skip ends up on its bed tile (WLD-078a) | `[IMPL]` | `WasAsleepBeforeSkip`, `IsSleepState` | `NpcActionRunner.cs` |
| WLD-080 | **Wake placement never stacks or teleports onto the player.** `TryPlaceAtTarget` uses the waypoint when it is free, otherwise a uniformly random free tile among its eight neighbours (reservoir sampling, same rule as `WLD-075`), and, if all nine are taken, leaves the NPC in place and resumes the entry from there (unless it is a sleeping or `keepPosition` entry). `CanSnapNpcTo` rejects tiles that are not walkable for that NPC and tiles `IsPlayerAt` reports as the player's | `[IMPL]` | `TryPlaceAtTarget`, `CanSnapNpcTo`, `SnapNpcTo`, `INpcWorldAccess.IsPlayerAt` | `NpcActionRunner.cs`, `GameConsole.cs` |
| WLD-081 | **NPCs without a routine are untouched by a wake-up**: no entry to consult and no repositioning. Their own behaviour (simple-animal AI, pursuit, combat) simply resumes | `[IMPL]` | `FastForwardThroughTimeSkip` skip guard | `NpcActionRunner.cs` |
| WLD-082 | **Animal-AI schedule entries.** A schedule entry may instead carry `behavior` (`hunt` / `wander` / `sleep`) plus `bounds` (`[x1,y1,x2,y2]` roaming rectangle), optional `level` and `anchor`. Such entries are owned by `SimpleAnimals`, not the waypoint runner: they have no `actions`/`idleBehavior`, `NpcActionRunner.Tick` queues nothing for them, and `GetAnimalEntry` exposes the entry active at a given minute so the animal layer reads its windows from data instead of hardcoded hours. `cat_ginger` (`cat_ginger_routine`) wanders 06:00-18:00, hunts mice 18:00-20:45 and sleeps 20:45-06:00, all inside `[-41,-21,28,10]`; the mouse spawn window (18:00-02:00) stays separate | `[IMPL]` | `NpcScheduleEntry.Behavior/Bounds/Level/Anchor`, `GetAnimalEntry`, `GetAnimalBehaviorAt` | `NpcRoutines.cs`, `NpcActionRunner.cs`, `GameConsole.SimpleAnimals.cs`, `DATA/npcRoutines.json5` |
| WLD-083 | **Animals after a wake-up** (`ReseedAnimalsAfterSleep`, called from both sleep paths right after the NPC fast-forward). A `sleep` animal stays exactly where it curled up; a `hunt` or `wander` animal is dropped on a random free tile inside its entry's `bounds` (uniform pick, never on the player) and keeps its current behaviour - waking at 19:00 finds the cat mid-hunt, waking at 23:00 finds him still asleep on the same doorstep. Any live mouse is dropped (its spawn block no longer means anything) | `[IMPL]` | `ReseedAnimalsAfterSleep`, `TryRelocateAnimal` | `GameConsole.SimpleAnimals.cs`, `GameConsole.cs:UpdateSleepFade` |
| WLD-039b | **Guard training:** Gerrit’s 13:00–20:00 random pool can select `train_dummy`: walk to `(-54,5)` and deliver ten melee strikes at the training target at `(-53,4)`, one per player action. Each valid strike faces the dummy and uses the same automatic-hit object damage roll as the player (weapon damage plus Damage Bonus, less object AP, minimum zero). A visible strike shows only a floating damage number; its positional impact sound uses the fireplace’s 1-tile full-volume and 9-tile cutoff radii, inverse-square falloff and listener-relative stereo pan; the indestructible target loses no HP. An absent, inaccessible, wrong-level or non-training target, or an unusable weapon, cancels training safely. Schedule changes, combat interruption and sleep cancel pending practice; on waking the active pool can choose anew. No combat or XP is created | `[IMPL]` | `randomPool`, `attackTrainingTarget`, `minTurns/maxTurns = 10` | `DATA/npcRoutines.json5`, `NpcActionRunner.cs`, `GameConsole.NpcSystem.cs` |
| WLD-040 | NPC walking is budget-based: each `PerformAction` adds `BasicSpeed` (tiles.json5, default 1.0) to `MoveBudget`; one tile is consumed per full point | `[IMPL]` | `NpcActionRunner.Tick` | `NpcActionRunner.cs` |
| WLD-042 | NPC perception: a per-tile `npcVision.json` entry (FOV angle, FOV radius, visible-distance tables per target size, day/night) overrides a hard-coded size table; only humanlike NPCs without data fall back to the player's FOV | `[IMPL]` | `GetNpcVisibleDistance` | `GameConsole.cs`, `DATA/npcVision.json` |
| WLD-043 | Fog of war tracks exploration separately from cells in 64×64 chunks for the main world and each interior level; fully explored chunks persist as a flag, partial exploration as a packed 4096-bit mask. Current full FOV (bright and dim cells) is remembered; new games additionally reveal a circular starting area with radius equal to the current full FOV radius. Unexplored terrain is grayscale with ObjTiles/NPCs hidden and is 50% dimmer at night; explored terrain retains its colors and uses the normal unseen ambient-lighting recipe (including the pre-fog night brightness). Discovered ObjTiles, previously seen corpses, and previously seen ground items remain in map memory while their corresponding content is still present; NPCs and unseen corpses/items are hidden outside current sight. | `[IMPL]` | `ExplorationMap`, `RememberVisibleCells`, `RenderFogCell` | `WorldModel.cs`, `WorldSerializer.cs`, `GameConsole.FogOfWar.cs` |

**Shipped NPC vision defaults (fallback tables)**

| Target size | Day | Night (no light) | Night (lantern tier ≤ 2) | Night (torch tier > 2) |
|---|---|---|---|---|
| tiny | 2 | 1 | 1 | 2 |
| small | 12 | 2 | 3 | 4 |
| medium | 35 | 3 | 5 | 8 |
| large | 25 | 5 | 9 | 12 |
| huge | 67 | 15 | 20 | 30 |
| giant | 100 | 70 | 70 | 70 |

Constant names: `NpcSizeVisibleDistanceDay`, `NpcSizeVisibleDistanceNight`, `NpcSizeVisibleDistanceNightLantern`, `NpcSizeVisibleDistanceNightTorch`.

### 3.7 Transitions world ↔ local ↔ combat

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| WLD-043 | Entering a named level sets `_currentLevelName`; every cell lookup then resolves inside that level's own chunks, coordinates are **level-local** | `[IMPL]` | `GetCell` | `GameConsole.cs` |
| WLD-044 | `player_save.json` stores `CurrentLevelName`; a null value means the main world | `[IMPL]` | `PlayerSerializer.cs` |
| WLD-045 | Combat does **not** switch map or render mode; it overlays a combat bar and changes the input mode | `[IMPL]` | `CombatMenuState` | `GameConsole.Combat.cs` |
| WLD-046 | An NPC crossing a portal (area graph) costs no extra move budget | `[IMPL]` | `IsPortalJump` | `NpcActionRunner.cs` |

---

## 4. Character Sheet

### 4.1 Creation pipeline

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| CHR-001 | Creation is a 10-row menu: Gender, Race, Culture, Class, Characteristics, Height/Weight, Attributes, Skills, Name, Continue | `[IMPL]` | `rowCount = 10` | `charCreation.cs:HandleCcMainMenu` |
| CHR-002 | **No dice are rolled for characteristics.** Every attribute starts at the race minimum and is raised with an **80-point pool** (1 point = +1) | `[IMPL]` | `CcRemainingPoints`, pool 80 | `charCreation.cs` |
| CHR-003 | Each attribute is clamped to `[raceMin, raceMax]` from `races.json5:minMax` | `[IMPL]` | `GetRaceBounds` | `charCreation.cs` |
| CHR-004 | Culture is auto-set for non-humans; only humans pick between Barbarian / Civilised / Nomadic / Primitive | `[IMPL]` | `CcHumanCultureOptions` | `charCreation.cs` |
| CHR-005 | Class list is filtered by race (`allowedRaces`) or, for humans, by `humanAllowed` + `humanCultures` (empty culture list = any culture) | `[IMPL]` | `GetAllowedClasses` | `charCreation.cs:1413` |
| CHR-006 | Class prerequisites are **skill thresholds** — a prerequisite is met when the skill's final value ≥ 50 (see `SKL-000`); Combat-Style prerequisites use the class's own style | `[IMPL]` | `GetUnmetClassRequirements` | `charCreation.cs` |
| CHR-007 | The combat style is not chosen manually — it is the class's `combatStyleName` (null for caster/priest classes) | `[IMPL]` | `_ccCombatStyle` | `charCreation.cs` |
| CHR-008 | Height is picked from the SIZ row's `heightMin..heightMax` range in `sizeTable.json5` | `[IMPL]` | `GetCurrentSizeEntry` | `charCreation.cs` |
| CHR-009 | Body frame is Slender / Medium / Heavy and selects the weight band for the same SIZ row | `[IMPL]` | `slenderMin..Max`, `mediumMin..Max`, `heavyMin..Max` | `charCreation.cs` |
| CHR-010 | Age is rolled once per race from `characteristics.json5:ageTable` using the **plain `Random` RNG**, not `Dice` | `[IMPL]` | `_ccRng.Next(1, sides+1)` | `charCreation.cs:RollDiceFormula` |
| CHR-011 | 100 skill points may be distributed; max +10 per skill; Combat Style also draws from the pool | `[IMPL]` | `SkillPointPool = 100`, `SkillBonusCapPerSkill = 10` | `charCreation.cs:220` |
| CHR-012 | A character is finalisable only when gender, race, culture, class, all 80 characteristic points, height/frame/weight, a non-empty name, and all class prerequisites are satisfied | `[IMPL]` | `TryFinalizeCharacterCreation` | `charCreation.cs` |
| CHR-013 | Finalising **overwrites `player_start.json` on disk** and then reloads it as a new game | `[IMPL]` | `PlayerSerializer.Save(_player, PlayerStartPath)` | `charCreation.cs:FinalizeCharacterCreation` |
| CHR-014 | The name is capped at 24 characters | `[IMPL]` | `_ccNameInputBuffer.Length < 24` | `charCreation.cs` |

### 4.2 Characteristics

| ID | Attribute | Range (human) | Used by | Code Ref |
|---|---|---|---|---|
| CHR-015 | STR | 3–18 human; race table otherwise | carry capacity, damage bonus, athletics/brawn/swim bases, improvised-shield requirement (≥ 15) | `races.json5`, `charCreation.cs` |
| CHR-016 | CON | 3–18 | healing rate, HP per location, carry capacity, endurance/swim bases | same |
| CHR-017 | SIZ | 8–19 human | height/weight band, damage bonus, HP per location | same |
| CHR-018 | DEX | 3–18 | initiative, AP, evade/unarmed bases, off-hand eligibility | same |
| CHR-019 | INT | 8–18 | AP, initiative, many skill bases | same |
| CHR-020 | POW | 3–18 | magic points, luck points, willpower base | same |
| CHR-021 | CHA | 3–18 | experience modifier, social skill bases | same |

Race characteristic bounds (`races.json5`) — the authoritative table:

| Race | STR | CON | SIZ | DEX | INT | POW | CHA |
|---|---|---|---|---|---|---|---|
| Human | 3–18 | 3–18 | 8–19 | 3–18 | 8–18 | 3–18 | 3–18 |
| Dwarf | 11–21 | 11–21 | 6–12 | 3–18 | 8–18 | 3–18 | 3–18 |
| Elf | 5–15 | 3–18 | 7–12 | 11–21 | 9–19 | 3–18 | 3–18 |
| Gnome | 3–13 | 8–18 | 4–12 | 5–20 | 10–20 | 3–18 | 3–18 |
| Half-elf | 3–18 | 8–18 | 4–17 | 5–18 | 10–18 | 3–18 | 3–18 |
| Half-orc | 9–19 | 8–18 | 9–19 | 3–18 | 7–17 | 3–18 | 3–13 |
| Halfling | 3–13 | 9–19 | 7–9 | 6–21 | 8–18 | 3–18 | 7–17 |

### 4.3 Derived statistics — formulas

| ID | Stat | Formula (exact) | Status | Code Ref |
|---|---|---|---|---|
| CHR-022 | **Action Points** | `table(INT+DEX)` on `actionPointsTable` = 1 for 0–12, 2 for 13–24, 3 for 25–36; **+1 per full 12 above 36** (`ceil((sum−36)/12)`) | `[IMPL]` | `charCreation.cs:ResolveBreakpointInt`, constant `actionPointsStep = 12` |
| CHR-023 | **Damage Bonus** (a dice string, not a number) | `table(STR+SIZ)` on `damageModifierTable`, e.g. 21–25 → `+0`, 26–30 → `+1d2`, 61–70 → `+2d6`, 121–130 → `+2d10+1d4`; **above 130 it clamps to the last entry** (string table does not step) | `[IMPL]` | `charCreation.cs:ResolveBreakpointString` |
| CHR-024 | **Healing Rate** | `table(CON)` on `healingRateTable` = 1 for 0–6, 2 for 7–12, 3 for 13–18, **+1 per 6 above 18** | `[IMPL]` | `healingRateStep = 6` |
| CHR-025 | **Experience Modifier** | `table(CHA)` = −1 for 0–6, 0 for 7–12, +1 for 13–18, +1 per 6 above 18 | `[IMPL]` (modifier never applied — see `OQ-02`) | `experienceModifierStep = 6` |
| CHR-026 | **Luck Points** | `table(POW)` = 1 for 0–6, 2 for 7–12, 3 for 13–18, +1 per 6 above 18 | `[PARTIAL]` (displayed only) | `luckPointsStep = 6` |
| CHR-027 | **Magic Points** | `= POW` exactly | `[PARTIAL]` (displayed only, no spells) | `charCreation.cs` |
| CHR-028 | **Initiative** | `round((DEX + INT) / 2.0, 1)` — one decimal | `[IMPL]` | `charCreation.cs` |
| CHR-029 | **Movement Rate** | 6 for human/dwarf/elf/half-elf/half-orc, **4** for gnome/halfling | `[IMPL]` | `RaceMovementTable` |
| CHR-030 | **Hit Points per location** | `table(CON+SIZ)` on `hitPointsByLocationTable` giving Abdomen/Chest/Head/Arm/Leg; arms and legs duplicated left/right; **+1 to all five per full 5 above 40** | `[IMPL]` | `hitPointsStep = 5`, `ResolveHpLocations` |
| CHR-031 | HP string format written to disk | `"Head N / Chest N / Abdomen N / Arms N / Legs N"` (5-location shorthand) or the full 7-location form | `[IMPL]` | `CombatMath.FormatHitPoints`, `ParseHitPoints` |
| CHR-032 | **Carry capacity** | `Weight_kg × 0.5 × (STR + CON) / 24` kg | `[IMPL]` | `GameConsole.cs:GetCarryCapacityKg` |
| CHR-033 | **Skill base value** | `EvaluateSkillFormula(formula, characteristics)`; `X x N` and `X * N` multiply, a bare integer adds, a bare attribute adds | `[IMPL]` | `charCreation.cs:EvaluateSkillFormula` |
| CHR-034 | **Combat Style value** | `STR + DEX` + the points bought in creation | `[IMPL]` | `charCreation.cs:FinalizeCharacterCreation` |
| CHR-035 | **Skill tier labels** (display only) | ≥ 110 Paragon, ≥ 91 Master, ≥ 71 Expert, ≥ 51 Proficient, ≥ 31 Competent, ≥ 1 Novice | `[IMPL]` | `GameConsole.CharSheet.cs:277` |

#### HP-by-location table (`characteristics.json5:hitPointsByLocationTable`)

| CON+SIZ | Abdomen | Chest | Head | Arm | Leg |
|---|---|---|---|---|---|
| 1–5 | 2 | 3 | 2 | 1 | 1 |
| 6–10 | 3 | 4 | 3 | 1 | 2 |
| 11–15 | 4 | 5 | 4 | 2 | 3 |
| 16–20 | 5 | 6 | 5 | 3 | 4 |
| 21–25 | 6 | 7 | 6 | 4 | 5 |
| 26–30 | 7 | 8 | 7 | 5 | 6 |
| 31–35 | 8 | 9 | 8 | 6 | 7 |
| 36–40 | 9 | 10 | 9 | 7 | 8 |
| +5 above 40 | +1 | +1 | +1 | +1 | +1 |

#### Damage-modifier table (`characteristics.json5:damageModifierTable`)

| STR+SIZ | Modifier | STR+SIZ | Modifier |
|---|---|---|---|
| 0–5 | `-1d8` | 51–60 | `+1d12` |
| 6–10 | `-1d6` | 61–70 | `+2d6` |
| 11–15 | `-1d4` | 71–80 | `+1d8+1d6` |
| 16–20 | `-1d2` | 81–90 | `+2d8` |
| 21–25 | `+0` | 91–100 | `+1d10+1d8` |
| 26–30 | `+1d2` | 101–110 | `+2d10` |
| 31–35 | `+1d4` | 111–120 | `+2d10+1d2` |
| 36–40 | `+1d6` | 121–130 | `+2d10+1d4` |
| 41–45 | `+1d8` | > 130 | clamps to `+2d10+1d4` |
| 46–50 | `+1d10` | | |

### 4.4 Level & XP

| ID | Rule | Status | Value | Code Ref |
|---|---|---|---|---|
| CHR-036 | **There is no character level and no level-up in code.** XP is a counter shown as `Experience: x / next` | `[PARTIAL]` | no `Level` field anywhere | `PlayerState.cs`, `GameConsole.Experience.cs` |
| CHR-037 | The next-threshold display uses the **highlighted** curve, not the full table | `[IMPL]` | `Highlighted = {2000, 32000, 750000, 2000000, 3000000}`; above 3,000,000 it keeps showing 3,000,000 | `ExperienceTable.cs:GetNext` |
| CHR-038 | `ExperienceTable.Thresholds` (20 entries, 1k→3M) exists but is **never called** | `[UNUSED]` | — | `ExperienceTable.cs` |
| CHR-039 | XP is awarded **once per non-ally NPC**, the first time the **Player** or a **`playerAlly` NPC** inflicts any **Major** wound or kills them (`_player.ExperiencePoints` or `allyNpc.ExperiencePoints` += `npc.ExpPoints`); **non-ally creatures (`wildlife`/`neutral`) and enemy NPCs do not earn XP**. Earning XP in combat also restores **1 non-blood-loss Fatigue level** (`FAT-018`) | `[IMPL]` | `npc.ExpPoints`, `npc.ExpAwarded`, `npc.ExperiencePoints` | `GameConsole.Experience.cs:AwardExperienceIfMajorWound`, `RestoreFatigueFromCombatExp` |
| CHR-040 | No XP means no mechanical growth: skills never improve after creation | `[IMPL]` | no `Skills[...] +=` outside `charCreation.cs` | grep over `*.cs` |
| CHR-041 | Each `ExperienceModifier` point is documented as "one extra roll" for Humans but is never used in an XP formula | `[PARTIAL]` | `ExperienceModifierNote` | `charCreation.cs` |

Shipped per-NPC XP values (`ExpPoints` in `npcStartState.json` / `monsters.json5`):

| NPC | XP | NPC | XP |
|---|---|---|---|
| `goblin` | 65 | `bugbear`, `orc`, `oswin_innkeeper`, others | 0 (field absent) |

### 4.5 Resources

| ID | Resource | Max | Regen | Cost | Status | Code Ref |
|---|---|---|---|---|---|---|
| RES-001 | Hit Points | per location, from `CHR-030` | `HealingRate × days` once per new game day, **21 days** after the Serious wound was taken | damage only | `[IMPL]` | `GameConsole.Wounds.cs` (`SeriousWoundRecoveryDelayDays = 21`) |
| RES-002 | Action Points (combat) | `FatigueAdjustedAp(Fatigue, ActionPoints)` | refreshed every round | 1 per attack/move step, 2 per item action | `[IMPL]` | `GameConsole.Fatigue.cs` |
| RES-003 | Fatigue | 0 (Fresh) … 9 (Dead) | non-blood-loss: `−1` level / `40` actions outside combat (and on bed sleep), `−1` level on earning combat EXP (Player & `playerAlly` NPCs), or `1d3+1` via `potion_vigor`, or food at `12 H` per level (maximum `2` levels per `12` in-game hours, eaten only outside Combat mode); Blood-Loss (`BloodLossFatigue`): `−1` level / day starting the day after bleeding stops | combat Stamina drain (`FAT-009`–`FAT-013`, floors at `6 Incapacitated`), bleeding, swimming, asphyxia | `[IMPL]` | `GameConsole.Fatigue.cs`, `GameConsole.Wounds.cs`, `GameConsole.Experience.cs` |
| RES-004 | Breath (underwater) | `BreathLimit = max(1, Endurance after fatigue)` actions | reset on surfacing | 1 action = 1 breath | `[IMPL]` | `GameConsole.Skills.cs` |
| RES-005 | Luck Points | `CHR-026` | never | **never spent** | `[UNUSED]` | `PlayerState.LuckPoints` |
| RES-006 | Magic Points | `CHR-027` | never | **never spent** | `[UNUSED]` | `PlayerState.MagicPoints` |
| RES-007 | Coin | unbounded | — | H is the base unit; `12 H = 1 SSC`, `24 SSC = 1 SC`, `24 SC = 1 GC`; trade prices display in SSC/H | `[IMPL]` | `TradeCurrency.cs` |
| RES-008 | Weapon HP | `weaponHP` per weapon | not regenerated | Damage Weapon / bow parry / bow ward / `DamageWeapon` effect | `[IMPL]` | `GameConsole.CombatEffects.cs`, `GameConsole.Combat.cs` |
| RES-009 | Stamina Pool (`Stamina`) | `MaxSP = max(1, raw Athletics × 3)` (`(STR + DEX) × 3` fallback when unlisted) | outside combat: `1` Fatigue band per `40` actions (and on bed sleep) up to `100%` (`MaxSP`) or `zone_lowest + 10%` of `BloodLossFatigue`; combat EXP gain (`FAT-018`), `potion_vigor` and food eaten outside Combat mode (`FAT-022`) sync upward | combat move/jump/regain footing (`× AWF`), floor take (`1`), evade (`2`), parry/attack (`× WWF`), bow shot (`1 / 1.5 / 2`), `Bash` wall-slam / failed `object_immovable` check (`0.14 × MaxSP`) | `[IMPL]` (new v0.12, `×2` v0.13, Bash/EXP v0.18) | `GameConsole.Fatigue.cs:GetMaxStaminaPool`, `SpendStamina`, `GameConsole.Experience.cs` |

### 4.6 Status effects

| ID | Effect | Source | Duration | Mechanical effect | Status | Code Ref |
|---|---|---|---|---|---|---|
| EFF-001 | **Stunned** | Serious/Major wound → `1d3` Active/Reactive turns | decremented on completed own turns, not round start | Cannot attack; may Parry/Evade for 1 AP per attempt. No ordinary-stun skill penalty; head Stun Location retains Formidable-or-worse | `[IMPL]` | `SetWoundStunTurns`, `CompleteStunTurn` |
| EFF-002 | **Prone** | leg Serious/Major wound; desperate jump; Evade; failed Regain Footing | until Regain Footing (2 AP + Athletics) or combat end (auto-cleared) | cannot attack or jump; must spend a turn getting up; NPCs auto-get-up; landing plays the `body_fall_prone` sfx | `[IMPL]` | `GameConsole.Evade.cs`, `GameConsole.Wounds.cs` |
| EFF-003 | **Bleeding** | `Bleed` special effect (weapon needs `combatEffects: ["bleed"]`) | until stopped (potion/bandage) or death | loses **1 Fatigue level per combat round**; outside combat 1 level per `BleedIntervalActions` actions | `[IMPL]` | `GameConsole.Fatigue.cs` |
| EFF-004 | **Blinded** | `Blind Opponent` effect | `1d3` of the victim's own **turns** | combat skill −25 | `[IMPL]` | `GameConsole.CombatEffects.cs:BlindSkillPenalty = 25` |
| EFF-005 | **Disarmed** | `Disarm Opponent` effect | until re-armed (NPC: 2 AP; player: pick the weapon up) | combat style = 0 unless a shield is held | `[IMPL]` | `GameConsole.CombatEffects.cs` |
| EFF-006 | **Off-hand weapon** | weapon in the Ready hand, or an NPC using its left arm | while held | combat skill −40 | `[IMPL]` | `GameConsole.Hands.cs:OffHandSkillPenalty = 40` |
| EFF-007 | **Floundering / underwater** | failed Swim roll / too heavy / exhausted | until shallows or a successful Swim roll | holds breath; Endurance roll per breath limit | `[IMPL]` | `GameConsole.Skills.cs` |
| EFF-008 | **Sleeping** | NPC routine `changeCurrentState: "sleeping"` | until the routine changes | NPC is idle, not in combat until woken by detection | `[PARTIAL]` | `NpcActionRunner.cs` |
| EFF-009 | **Unconscious** | immortal NPC reduced to 0 | until combat ends (`ReviveImmortalsAfterCombat`) | out of the fight (`IsOutOfFight`) | `[IMPL]` | `GameConsole.Corpse.cs` |
| EFF-010 | **Dead** | see `CMB-041` | permanent (player: run ends) | out of the fight; body on Obj layer | `[IMPL]` | `GameConsole.Corpse.cs` |
| EFF-011 | **Jammed lock** | Lockpicking fumble on a tile with a `jammed` state | permanent | cannot be picked again | `[IMPL]` | `GameConsole.Skills.cs` |

### 4.7 Fatigue ladder & Combat Stamina Pool

| Level | Name | Stamina Pool band (`SP / MaxSP`) | Zone anchor (`zone_lowest + 10%`) | Skill modifier (`ApplyFatigueToSkill`) | AP penalty | Initiative penalty | Movement | Bleed / drowning / gate implications |
|---|---|---|---|---|---|---|---|---|
| 0 | Fresh | `100% – 89%` (`≥ 89%`) | `100%` | unchanged (`× 1`) | 0 | 0 | normal | — |
| 1 | Winded | `88% – 75%` (`75% .. < 89%`) | **`85%`** (`75% + 10%`) | **−1/3** (`ceil(skill × 2/3)`) | 0 | 0 | normal | — |
| 2 | Tired | `74% – 60%` (`60% .. < 75%`) | **`70%`** (`60% + 10%`) | **−1/3** (`ceil(skill × 2/3)`) | 0 | 0 | **−1 tile** | — |
| 3 | Wearied | `59% – 45%` (`45% .. < 60%`) | **`55%`** (`45% + 10%`) | **−1/2** (`ceil(skill / 2)`) | 0 | 2 | **−1 tile** | — |
| 4 | Exhausted | `44% – 25%` (`25% .. < 45%`) | **`35%`** (`25% + 10%`) | **−1/2** (`ceil(skill / 2)`) | **1** | 4 | halved (floor) | forced underwater when swimming |
| 5 | Debilitated | `24% – 12%` (`12% .. < 25%`) | **`22%`** (`12% + 10%`) | **to 1/5** (`ceil(skill / 5)`) | **1** | 6 | halved (floor) | — |
| 6 | Incapacitated | **`11% – 5%`** (`5% .. < 12%`) | **`11%`** (`zone ceiling`) | **to 1/5** (`ceil(skill / 5)`) | **2** | 8 | immobile (`0`) | cannot jump/move in combat; asphyxia drowns |
| 7 | Semi-Conscious | **`4% – 0%`** (`< 5%`) | **`4%`** (`zone ceiling`) | skills → **0** | no AP | — | immobile | **Stamina drain floor**; cannot pick locks; all combat reactions disabled; collapsed player is put in Auto mode |
| 8 | Comatose | — *(bleed / asphyxia only)* | `0%` (no Stamina) | skills → 0 | no AP | — | immobile | never from Stamina drain |
| 9 | Dead | — *(bleed / asphyxia only)* | `0%` | — | — | — | — | death |

Constant names: `FatigueFresh…FatigueDead` (0–9), `ApplyFatigueToSkill`, `FatigueApPenalty`, `FatigueAdjustedAp`, `FatigueInitiativePenalty`, `ApplyFatigueMovement`, `StaminaToFatigueLevel`, `GetZoneAnchorPercent`. `ApplyFatigueToSkill` returns **0** when `skill <= 0` or `level ≥ 7`, and otherwise rounds up (`Math.Ceiling`) after multiplying by `2/3` (`Winded`/`Tired`), `1/2` (`Wearied`/`Exhausted`), or `1/5` (`Debilitated`/`Incapacitated`).

#### Combat Stamina action costs & weight factors (`AWF` / `WWF`)

Every combatant — the player, human NPCs, and monsters/animals — has a **Stamina Pool (`MaxSP`)** equal to **three times** its raw, unpenalized `Athletics` skill (`raw Athletics × 3`, or `(STR + DEX) × 3` fallback when an NPC/animal has no `"athletics"` skill entry). Combat actions deduct Stamina via `SpendStamina`; crossing below a band threshold immediately raises `Fatigue` (bottoming out at `6 = Incapacitated` when `SP` reaches `0`).

| Action | Base SP cost | Weight factor applied | Effective SP cost formula | Code Ref |
|---|---|---|---|---|
| **Move 1 tile in combat** (player cursor path or NPC path) | `1.0` / tile | **`AWF`** | `tilesMoved × 1.0 × AWF` | `GameConsole.Combat.cs:CommitCombatMove`, `MoveNpcAlongPath` |
| **Regain Footing** (from prone) | `1.0` | **`AWF`** | `1.0 × AWF` | `GameConsole.Evade.cs:PerformRegainFooting` |
| **Jump** (in combat) | `2.0` | **`AWF`** | `2.0 × AWF` | `GameConsole.Combat.cs:FinishCombatJump` |
| **Take item from floor** (single item, ground pile, corpse, or NPC `TryNpcRearm`) | `1.0` | none | `1.0` | `GameConsole.CombatItems.cs:TakeItemFromCell`, `GameConsole.cs:2783`, `GameConsole.CombatEffects.cs:TryNpcRearm` |
| **Evade** (diving against a projectile) | `2.0` | none | `2.0` | `GameConsole.Evade.cs:RollEvade` |
| **Parry** (weapon, shield, improvised shield, or bow) | `1.0` | **`WWF`** (parry item) | `1.0 × WWF` | `GameConsole.CombatEffects.cs:HandlePlayerParryDecision`, `RollNpcDefence` |
| **Melee Attack / Hit** | `2.0` | **`WWF`** (attack weapon) | `2.0 × WWF` | `GameConsole.CombatEffects.cs:ResolveAttack` |
| **Shoot bow** (`id` contains `"bow_short"`, e.g. `bow_short`, `hunting_bow_short`) | `1.0` | none | `1.0` | `GameConsole.Ranged.cs:ResolveRangedAttackAtCursor`, `GetBowShotStaminaCost` |
| **Shoot bow** (`id` contains `"bow_composite"`) | `1.5` | none | `1.5` | same |
| **Shoot bow** (`id` contains `"bow_long"`) | `2.0` | none | `2.0` | same |

- **Armour Weight Factor (`AWF`)**: $\text{AWF} = 1 + \frac{\text{ArmourWeight}_{\text{kg}}}{30}$, where $\text{ArmourWeight}_{\text{kg}}$ sums `weight / 1000.0` across equipped **`Armour` + `Boots` + `Helmet` + `Clothing` + `Shield` (`shield` and `improvisedShield`)** (`GetArmourWeightKg`). *Examples*: leather armour (`1.5 kg`) + boots (`0.9 kg`) + vest (`0.45 kg`) = `2.85 kg` → `AWF = 1.095`; adding a heater shield (`2.7 kg`) = `5.55 kg` → `AWF = 1.185`; carrying a wooden chair (`8.0 kg`, `improvisedShield`) in hand = `10.85 kg` → `AWF = 1.362`.
- **Weapon Weight Factor (`WWF`)**: $\text{WWF} = 1 + \frac{\text{WeaponWeight}_{\text{kg}}}{3}$, using `GetAttackWeaponTileId` for attacks and `GetParryTileId` for parries (`0 kg` → `WWF = 1.0` when unarmed). *Examples*: short sword (`0.65 kg`) → `WWF = 1.217` (`2.433 SP` hit, `1.217 SP` parry); heater shield (`2.7 kg`) → `WWF = 1.90` (`1.90 SP` parry); wooden chair (`8.0 kg`) → `WWF = 3.667` (`7.333 SP` hit!).

#### Fatigue sources, Stamina Pool rules, hard gates & recovery (`GameConsole.Fatigue.cs`, `GameConsole.Skills.cs`, `GameConsole.Wounds.cs`)

| ID | Rule | Status | Value / Formula | Code Ref |
|---|---|---|---|---|
| FAT-001 | **Source — Bleeding (in combat)**: a combatant with the `"bleeding"` effect loses **`1` Fatigue level at the start of every combat round** (`TickBleeding`), incrementing `BloodLossFatigue` by `1` and pulling `Stamina` down to **`zone_lowest + 10%`** (`FAT-014`); reaching `9` (`Dead`) kills them (`"bleeds to death"`) | `[IMPL]` | `+1` Fatigue & `+1` `BloodLossFatigue` / round; SP → `zone_lowest + 10%` | `GameConsole.Fatigue.cs:TickBleeding`, `LoseFatigueLevels`, `GameConsole.Combat.cs:484` |
| FAT-002 | **Source — Bleeding (outside combat)**: each player action increments `BleedActions`; at `BleedIntervalActions(HealingRate)` — `30` actions for `HealingRate <= 1`, else `(30 × HealingRate) / 5 + 30` (integer division, e.g. rate 2 → `42`, rate 3 → `48`) — the creature loses **`1` Fatigue level** via `LoseFatigueLevels` (`+1` `BloodLossFatigue`, SP → `zone_lowest + 10%`) | `[IMPL]` | `30` (HR ≤ 1) or `(30×HR)/5 + 30` actions | `GameConsole.Fatigue.cs:BleedIntervalActions`, `ProcessBleedingAndRecovery` |
| FAT-003 | **Source — Swimming under load**: surface-swimming in `depth ≥ 2` with `CarriedWeightGrams / SwimWeightLimitGrams` in `30 % .. < 100 %` loses **`1` Fatigue level every `200 / 100 / 45 / 30 / 20 / 15 / 10` actions** (`WLD-061`), syncing `Stamina` down to `zone_lowest + 10%` | `[IMPL]` | `SwimFatigueIntervalActions` | `GameConsole.Skills.cs:65-75,182-193,359` |
| FAT-004 | **Source — Swimming fumble**: fumbling (`99–100`, or `100` if skill `> 100`) a `Swim` roll on water entry or jump-surface loses **`1` Fatigue level** immediately in addition to floundering underwater (`WLD-060`), syncing `Stamina` down to `zone_lowest + 10%` | `[IMPL]` | `+1` Fatigue on Fumble | `GameConsole.Skills.cs:167-169,359` |
| FAT-005 | **Source — Underwater asphyxia**: once `BreathActions >= BreathLimit` (`max(1, Endurance after fatigue)`), and every **`20` actions** thereafter, an `Endurance` check inflicts **`0` (Crit) / `+1` (Success) / `+1d2` (Fail) / `+1d3` (Fumble)** Fatigue levels (`WLD-063`). Reaching **`Fatigue ≥ 6` (`Incapacitated`)** during an asphyxia roll **drowns and kills the player immediately** (`WLD-064`) | `[IMPL]` | `0 / 1 / 1d2 / 1d3`; drowns at level `6` | `GameConsole.Skills.cs:268-297` |
| FAT-006 | **Hard activity gates by Fatigue level**: at **`≥ 4` (`Exhausted`)**, a swimmer in deep/very deep water is forced underwater (`RefreshUnderwater`); at **`≥ 6` (`Incapacitated`, incl. `0% SP`)**, movement budget is `0` (immobile — the combat gait menu forces Hold Ground and combat Jump is disabled) and asphyxia is fatal; at **`≥ 7` (`Semi-Conscious`)**, all skills become `0`, combat AP becomes `0`, combat Parry/Evade/Switch-hands are disabled (`IsFatigueIncapacitated`), Lockpicking is refused, and the player is switched to forced Auto mode (`FAT-019`) | `[IMPL]` | levels `4`, `6`, `7`, `9` | `GameConsole.Fatigue.cs:43,69-103`, `GameConsole.Combat.cs:1745,1812`, `GameConsole.Skills.cs:233,292`, `GameConsole.Skills.cs:140` |
| FAT-007 | **Recovery — Suffocation fatigue**: levels lost in `DoAsphyxiaRoll` are tracked in `Water.SuffocationLost` and recover once breathing again (`!Underwater`) at **`1` non-blood-loss Fatigue level per `40` actions** (`SuffocationRecoverActions = 40`, clamped above `BloodLossFatigue` and syncing `Stamina` upward) | `[IMPL]` | `−1` Fatigue / `40` actions | `GameConsole.Skills.cs:209-227` |
| FAT-008 | **Recovery — Post-bleeding Blood-Loss Fatigue**: when bleeding stops (`StopBleeding` via healing potion), `BleedStoppedDay` is recorded; starting the **next game day** (`today - BleedStoppedDay >= 1`), `ProcessDailyBloodLossRecovery` restores **`1` `BloodLossFatigue` (and `Fatigue`) level per elapsed game day** (including multi-day bed sleep), syncing `Stamina` upward to the recovered band (`100%` when `Fresh`) | `[IMPL]` | `−1` `BloodLossFatigue` / day after bleeding stops | `GameConsole.Fatigue.cs:StopBleeding`, `ProcessDailyBloodLossRecovery` |
| FAT-009 | **Combat Stamina Pool (`MaxSP`)**: `GetMaxStaminaPool(c)` equals **three times** raw, unpenalized `Athletics` (`GetCombatantSkillValueRaw(c, "athletics") × 3`), falling back to `(STR + DEX) × 3` when `Athletics <= 0` (e.g. animals/monsters without an `"athletics"` entry), clamped `≥ 1.0`. Persisted as `double? Stamina`, `int BloodLossFatigue`, and `int StaminaRecoverActions` on `PlayerState` / `PlayerSerializer` and both Game & Map Editor `NpcStateDto`; lazily initialized from `GetZoneAnchorStamina(MaxSP, Fatigue)` when `null` | `[IMPL]` (new v0.12, `×2` v0.13; now `×3`) | `MaxSP = max(1, (raw Athletics or STR+DEX) × 3)` | `GameConsole.Fatigue.cs:GetMaxStaminaPool`, `EnsureStaminaInitialized`, `PlayerState.cs`, `NpcState.cs` |
| FAT-010 | **Stamina percentage → Fatigue bands (`StaminaToFatigueLevel`)**: `pct = (Stamina / MaxSP) × 100%` maps to `0 Fresh` (`≥ 89%`), `1 Winded` (`75% .. < 89%`), `2 Tired` (`60% .. < 75%`), `3 Wearied` (`45% .. < 60%`), `4 Exhausted` (`25% .. < 45%`), `5 Debilitated` (`12% .. < 25%`), `6 Incapacitated` (`5% .. < 12%`), and **`7 Semi-Conscious`** (`< 5%`, i.e. `0` Stamina included). The spent end of the ladder therefore reads **`Debilitated` → `Incapacitated` → `Semi-Conscious`**, with `0` Stamina being `Semi-Conscious`. Stamina expenditure clamps at `0.0` SP, so **fighting fatigue bottoms out at `Semi-Conscious` (7)**, and **`Comatose` (8) and `Dead` (9) are reachable only through Bleed, drowning, or asphyxia** (`FAT-005`, `FAT-014`) | `[IMPL]` (new v0.12; floor raised to `Semi-Conscious` v0.46) | `89 / 75 / 60 / 45 / 25 / 12 / 5 / 0 %` | `GameConsole.Fatigue.cs:StaminaToFatigueLevel`, `SpendStamina` |
| FAT-011 | **Armour Weight Factor (`AWF`)**: `GetArmourWeightFactor(c) = 1.0 + (ArmourWeight_kg / 30.0)`, where `ArmourWeight_kg` sums `weight / 1000.0` of equipped `Armour`, `Boots`, `Helmet`, `Clothing`, **plus any equipped `shield` or `improvisedShield` in the hands** (`ReadyHand` / `WeaponHand` on the player; `Equipment.ReadyHand` and non-disarmed `WeaponTileId` / `Equipment.WeaponHand` on an NPC) | `[IMPL]` (new v0.12, `+Shield` v0.13) | `1 + (Armour_kg / 30)` | `GameConsole.Fatigue.cs:GetArmourWeightKg`, `GetArmourWeightFactor` |
| FAT-012 | **Weapon Weight Factor (`WWF`)**: `1.0 + (WeaponWeight_kg / 3.0)`, evaluated from `GetAttackWeaponTileId(c)` for melee attacks (`GetAttackWeaponWeightFactor`) and `GetParryTileId(c)` for parries (`GetParryWeaponWeightFactor`); `0 kg` (`WWF = 1.0`) when unarmed | `[IMPL]` (new v0.12) | `1 + (Weapon_kg / 3)` | `GameConsole.Fatigue.cs:GetWeaponWeightFactorForTile` |
| FAT-013 | **Combat action Stamina costs & drains (`SpendStamina`)**: applies to player, NPCs, and monsters: engaged Walk and unengaged Run spend `1.0 × AWF` per tile (`CommitCombatMove`, `MoveNpcAlongPath`, `CMB-122`); unengaged Walk is free; Withdraw movement spends the same per-tile cost. Other action costs: regain footing `1.0 × AWF` (`PerformRegainFooting`), combat jump `2.0 × AWF` (`FinishCombatJump`), take item from floor/pile/corpse or NPC re-arm `1.0` (`TakeItemFromCell`, `HandleContainerInput`, `TryNpcRearm`), projectile evade `2.0` (`RollEvade`), parry `1.0 × WWF` (`HandlePlayerParryDecision`, `RollNpcDefence`), melee attack `2.0 × WWF` (`ResolveAttack`), bow shot `1.0` (`bow_short`), `1.5` (`bow_composite`), `2.0` (`bow_long`) (`GetBowShotStaminaCost`), and `Bash` wall-slam or failed `object_immovable` balance check `0.14 × MaxSP` (`−14%`, `DrainBashStamina` — `CMB-117`) | `[IMPL]` (updated v0.18) | see table above | `GameConsole.Fatigue.cs`, `Combat.cs`, `CombatEffects.cs`, `Evade.cs`, `Ranged.cs`, `CombatItems.cs` |
| FAT-014 | **Blood-Loss & water zone anchor (`zone_lowest + 10%`)**: when Blood Loss (`LoseFatigueLevels`) or water (`LoseFatigueFromWater`) increases `Fatigue` to `after`, `SyncStaminaDownToFatigueLevel` pulls `Stamina` down to `min(Stamina, MaxSP × GetZoneAnchorPercent(after) / 100)`: **`100%`** (`Fresh`), **`85%`** (`Winded`, `75%+10%`), **`70%`** (`Tired`, `60%+10%`), **`55%`** (`Wearied`, `45%+10%`), **`35%`** (`Exhausted`, `25%+10%`), **`22%`** (`Debilitated`, `12%+10%`), **`11%`** (`Incapacitated` — `lowest+10%` would be `15%`, outside its `5-11%` band, so it is pinned to the band ceiling), **`4%`** (`Semi-Conscious` — same reasoning, `lowest+10%` would be `10%`; pinned to the `0-4%` ceiling so a visible sliver of Stamina survives instead of an exact zero), **`0%`** (`Comatose` and `Dead`) — e.g. `Winded → Tired` via Blood Loss sets `Stamina` to **`70%`** | `[IMPL]` (new v0.12) | `100 / 85 / 70 / 55 / 35 / 22 / 11 / 4 / 0 %` | `GameConsole.Fatigue.cs:GetZoneAnchorPercent`, `SyncStaminaDownToFatigueLevel` |
| FAT-015 | **Natural Stamina & non-blood-loss Fatigue recovery (`ProcessStaminaRecoveryTick`)**: outside combat while `!IsBleeding(c)` (and for the player, while `!Underwater && Depth < 2 && SuffocationLost == 0`), both the player and NPCs/monsters accumulate `StaminaRecoverActions` and recover **`1` non-blood-loss Fatigue level every `40` actions** (`StaminaRecoverIntervalActions = 40`, matching Swimming recovery) down to `BloodLossFatigue`, syncing `Stamina` upward (`100%` at `Fresh`, else `zone_lowest + 10%`) and topping spent `Fresh` Stamina back to `100%` (`MaxSP`). Bed sleep (`UpdateSleepFade`) advances `(elapsedMinutes × 8)` actions through `AdvanceSleepFatigueAndStaminaRecovery` (`DSC-56` closed) | `[IMPL]` (new v0.12) | `1` level / `40` actions (5 min) | `GameConsole.Fatigue.cs:ProcessStaminaRecoveryTick`, `AdvanceSleepFatigueAndStaminaRecovery`, `GameConsole.cs:966` |
| FAT-016 | **Potion of Vigor (`potion_vigor`, `DrinkVigorPotion`)**: shipped in `DATA/tiles.json5` (`itemType: "potion"`, glyph `173`, `#df1515`, weight `300 g`, cost `"25"` H, not stocked at vendors yet). Drinking (`2 AP` in combat, `1 AP` if quick-slotted) rolls **`1d3 + 1`** (`2–4`) and restores up to `min(roll, Fatigue − BloodLossFatigue)` Fatigue levels (syncing `Stamina` upward, or refilling spent `Stamina` to `100%` when already `Fresh`); **has no effect on Fatigue gained through Blood Loss** | `[IMPL]` (new v0.12) | `−(1d3+1)` non-blood-loss Fatigue | `DATA/tiles.json5:1016`, `GameConsole.Wounds.cs:DrinkVigorPotion` |
| FAT-017 | **Upper combat bar SP% display (`GetPlayerStaminaPercentDisplay`)**: `BuildCombatStateSegments` formats the Fatigue segment on row 1 as **`{Fatigue} (SP {spPct}%)`** (e.g. `Tired (SP 60%)`), rounding `SP / MaxSP × 100` to `1..100%` whenever `SP > 0` and `0%` only when `SP <= 0`. The Character Sheet (`GameConsole.CharSheet.cs`) and NPC Examine (`GameConsole.cs`) display the Fatigue word alone without `(SP %)` | `[IMPL]` (new v0.12) | `Tired (SP 60%)` on row 1 only | `GameConsole.CombatStatusBar.cs:111-117`, `GameConsole.Fatigue.cs:GetPlayerStaminaPercentDisplay` |
| FAT-018 | **Combat EXP Fatigue restoration (`RestoreFatigueFromCombatExp`)**: when the **Player** or a **`playerAlly` NPC** earns EXP in combat (`AwardExperienceIfMajorWound`, `CHR-039` / `CMB-093`), `RestoreFatigueFromCombatExp` restores **`1` non-blood-loss Fatigue level** (`after = Fatigue − 1` when `Fatigue > BloodLossFatigue`), syncing `Stamina` upward via `SyncStaminaUpToFatigueLevel` (`100%` if `Fresh`, else `zone_lowest + 10%`); if already `Fresh` (`Fatigue == 0 && BloodLossFatigue == 0`) with `< 100%` Stamina, tops `Stamina` back up to `100%` (`MaxSP`). Has **no effect** on `BloodLossFatigue`; non-ally creatures (`wildlife`/`neutral`) and enemy NPCs never earn EXP | `[IMPL]` (new v0.18) | `−1` non-blood-loss Fatigue on combat EXP | `GameConsole.Experience.cs:AwardExperienceIfMajorWound`, `RestoreFatigueFromCombatExp`, `NpcState.cs` |
| FAT-019 | **Fatigue collapse hands the fight to Auto mode**: when Stamina drain (`SpendStamina`) pushes the **player** to `Semi-Conscious` or worse, or `PumpCombat` finds him there, `_isAutoCombat` is forced on (`_autoCombatForcedByFatigue`) and any open `ChoosingAction` menu is dropped, so the encounter resolves with no player input. The player has **no AP** at `≥ 7` and is skipped by `GetNextActor` every round, so rounds run at normal speed (sounds, animations, `EndCombatRound`) - the fight is not fast-forwarded, the player simply never acts. `HandleCombatModeInput` swallows action keys while `IsFatigueIncapacitated`, so the menu cannot be reopened. If Fatigue recovers mid-fight the forced flag releases control back to the player (`"You recover enough to fight again."`). `PumpCombat` advances the round only when some combatant still has AP, so an NPC that collapses to `0` AP cannot spin the loop | `[IMPL]` (new v0.46) | forced `_isAutoCombat`, 0 player AP | `GameConsole.Fatigue.cs:SpendStamina`, `EnterFatigueCollapse`, `GameConsole.Combat.cs:PumpCombat`, `HandleCombatModeInput`, `IsFatigueIncapacitated`, `EndCombat` |
| FAT-020 | **Auto-mode turns must always make progress**: `RunAutoPlayerTurn` may only return with its action point untouched when it has genuinely handed control back to the player. When the auto target is dead, gone or unreachable it re-acquires one (`FindAutoCombatTarget`: nearest living, conscious, non-ally enemy on the player's level, an already-Engaged one preferred) while the collapse-forced Auto mode is active; otherwise Auto mode ends and the turn is still spent (`ActionPointsRemaining = 0` + `MarkActedAndAdvanceCycleIfNeeded`). A turn that cannot act is likewise spent (prone / cannot attack / target out of reach). `PumpCombat` additionally checks that each auto turn changed either the actor's AP or the menu state, and spends the turn if it did not, so no single auto turn can hang the loop | `[IMPL]` (new v0.53) | `RunAutoPlayerTurn`, `FindAutoCombatTarget`, `PumpCombat` | `GameConsole.Combat.cs` |
| FAT-021 | **Unplayable rounds end the fight instead of spinning**: a round where every combatant's `ActionPointsMax` is `0` (all at `Semi-Conscious` or worse, because `FatigueAdjustedAp` grants nobody AP) cannot be played out at all - re-rolling it produces the identical round forever. `PumpCombat` detects that case in its nobody-can-act branch and calls `EndUnplayableCombatRound()`, which resolves the round once (clock, `TickBleeding`, logs) and then ends the encounter via the normal `EndCombat()` cleanup, so a collapsed bleeding player leaves combat instead of freezing the game. Rounds with at least one combatant holding AP keep the old behaviour (exhausted round -> `EndCombatRound()`) | `[IMPL]` (new v0.53) | `EndUnplayableCombatRound`, `PumpCombat` | `GameConsole.Combat.cs` |
| FAT-022 | **Food-based Fatigue recovery (`EatFood`)**: eating an `itemType: "food"` outside Combat mode (food cannot be quick-slotted) adds its `cost` (in H) to persisted progress; every `12 H` restores one level of Fatigue above `BloodLossFatigue` and syncs Stamina upward. Partial H carry forward (two foods at `6 H` restore one level; `14 H` restores one and banks `2 H`). Eating can restore at most `2` levels before a cooldown; after the second recovery, further eating cannot restore Fatigue until 12 in-game hours have passed from that recovery. Food value eaten during the cooldown remains banked, and progress/cooldown plus game-clock ticks persist across saves | `[IMPL]` | `12 H / level`; `2` recovery levels / 12 hours | `GameConsole.Food.cs`, `PlayerState.cs`, `PlayerSerializer.cs`, `GameClock.cs` |

---

## 5. Inventory & Equipment

### 5.1 Slots

Equipment is a `Dictionary<string, ItemInstance?>` that always contains every slot (`EnsureEquipmentSlots`). Slot ids are **case-insensitive** and are what `player.json` stores.

| ID | Slot (id) | Label | Accepted `itemType` values | Status | Code Ref |
|---|---|---|---|---|---|
| INV-001 | `Helmet` | Helmet | `helmet`, `crown`, `hat` | `[IMPL]` | `EquipmentSlots.cs` |
| INV-002 | `Eyes` | On Eyes | `glasses` | `[IMPL]` | same |
| INV-003 | `Neck` | Neck | `amulet` | `[IMPL]` | same |
| INV-004 | `WeaponHand` | Weapon Hand | `staff`, `tool`, `weapon`, `improvisedShield`; `shield` only when Ready Hand is incapacitated | `[IMPL]` | same |
| INV-005 | `ReadyHand` | Ready Hand | `bow`, `shield`, `lightsource`, `weapon`, `improvisedShield` | `[IMPL]` | same |
| INV-006 | `Clothing` | Clothing | `clothes` | `[IMPL]` | same |
| INV-007 | `Armour` | Armour | `armour` | `[IMPL]` | same |
| INV-008 | `Cloak` | Cloak | `cloak` | `[IMPL]` | same |
| INV-009 | `Bracers` | Bracers | `bracers` | `[IMPL]` | same |
| INV-010 | `LeftRing` | Left Ring | `ring` | `[IMPL]` | same |
| INV-011 | `RightRing` | Right Ring | `ring` | `[IMPL]` | same |
| INV-012 | `Gloves` | Gloves | `gauntlets`, `gloves` | `[IMPL]` | same |
| INV-013 | `Belt` | Belt | `girdle`, `belt` | `[IMPL]` | same |
| INV-014 | `Boots` | Boots | `boots` | `[IMPL]` | same |
| INV-015 | `Quiver` | Quiver | `projectile` | `[IMPL]` | same |
| INV-016 | A **bow fits either hand** (was: a bow never fits the Ready hand). In the Weapon hand it shoots; in the Ready hand it can **ward a location** while a one-handed weapon fills the Weapon hand — and every blow that ward stops damages the bow | `[IMPL]` (reversed in v0.9) | `FilterSlotsForWeapon` exempts bow defs from the one-handed rule; `ChooseEquipSlot` keeps a bow in the Weapon hand when nothing is there | `GameConsole.Hands.cs`, `GameConsole.cs:ChooseEquipSlot` |
| INV-017 | A **non-one-handed weapon never fits the Ready hand** — except a bow, which is exempt so it can ward there | `[IMPL]` | same filter, `!isBow` guard | `GameConsole.Hands.cs` |
| INV-018 | An `improvisedShield` needs **STR ≥ 15** to be held in either hand | `[IMPL]` | `ImprovisedShieldMinStr = 15` | `GameConsole.Hands.cs` |
| INV-019 | Two-handed weapons require both hands free; gloves block ring slots; a helmet blocks the Eyes slot | `[PARTIAL]` | `GameConsole.CombatItems.cs:33,35` | same |
| INV-020 | Ring/eyes conflicts are only enforced during **combat** item actions, not in the inventory screen | `[PARTIAL]` | `CombatUnequipSlots` | `GameConsole.CombatItems.cs` |

### 5.2 Capacity, weight, stacking

| ID | Rule | Status | Value / Formula | Code Ref |
|---|---|---|---|---|
| INV-021 | Carried weight = sum of storage weights + sum of equipped weights, in grams | `[IMPL]` | `Σ weight × max(1, quantity)` | `GameConsole.cs:2335,2346` |
| INV-022 | Carry capacity | `[IMPL]` | `Weight_kg × 0.5 × (STR + CON) / 24` **kg** — e.g. 70 kg & STR+CON 20 → **29.2 kg**; 80 kg & 29 → **48.3 kg**; 90 kg & 33 → **61.9 kg**. Item `weight` values in `tiles.json5` are **grams**, so 29.2 kg = 29 200 g | `GetCarryCapacityKg` |
| INV-023 | Pick-ups are quantity-clamped to what fits: `fit = floor(freeGrams / itemWeight)`, clamp 0..wanted | `[IMPL]` | `MaxAffordableQuantity` | `GameConsole.cs:2361` |
| INV-024 | There is **no slot-count limit** on storage — only weight | `[IMPL]` | `Storage` is an unbounded list | `PlayerState.cs` |
| INV-025 | Stacking is flag-driven: only `flags: ["stackable"]` merges into an existing stack; a stack of 1 stays one item | `[IMPL]` | `PutIntoContainer` uses the `stackable` check | `GameConsole.cs:2921` |
| INV-026 | Coins are ordinary carried item stacks and may appear in Inventory; the trade merchandise list excludes coin stacks, and settlement re-mints holdings as the minimal GC/SC/SSC/H set | `[IMPL]` | `TradeCurrency.IsCoinTileId`, `TradeCurrency.SetCoinHoldings` | `GameConsole.Trade.cs`, `TradeCurrency.cs` |
| INV-027 | Coin conversion | `[IMPL]` | `12 H = 1 SSC`, `24 SSC = 1 SC`, `24 SC = 1 GC` (`288 H = 1 SC`, `6912 H = 1 GC`) | `TradeCurrency.cs` |
| INV-028 | All `cost` values in `tiles.json5` are **Hooflings (H)**; `12 H = 1 SSC` | `[IMPL]` | `ParseCostHooflings` | `TradeCurrency.cs` |
| INV-029 | Quick slots: **2** potion slots; a quick-slotted potion costs 1 AP in combat instead of 2. Food cannot be quick-slotted | `[IMPL]` | `QuickSlotCount = 2` | `PlayerState.cs`, `GameConsole.cs:3380` |
| INV-030 | Quiver capacity | `[IMPL]` | `QuiverCapacity = 24` (a larger stack is split; the remainder stays in storage) | `PlayerState.cs`, `MoveToQuiver` |
| INV-031 | Taking projectiles from a container takes at most **24** at a time | `[IMPL]` | `ProjectileTakeAtOnce = 24` | `GameConsole.cs:2708` |
| INV-032 | A container's capacity (kg) is checked before putting something in; it is **skipped for ground piles** | `[IMPL]` | `MaxCapacity` × 1000 g vs current content | `GameConsole.cs:2908` |
| INV-033 | Keys are never consumed by use and are excluded from trades | `[IMPL]` | `PlayerHasKeyFor`, `IsKeyType` | `GameConsole.cs:2375` |
| INV-048 | **UI display of weight**: the Inventory window shows the right-aligned equipped items weight `X.X kg` (one empty row below `Boots` or `Quiver`) directly above `Stuff I carry: X.X kg` (storage only), plus `Total:` below the storage list with its `X.X kg` value aligned in the same column as the `Stuff I carry` weight (storage + equipped); the Character Sheet shows body `Weight: N kg` (rolled/chosen from `sizeTable.json5` by `SIZ` and Slender/Medium/Heavy frame, `CHR-009`), **never the maximum carry capacity (`GetCarryCapacityKg`)** — the cap is only felt when pick-up clamps quantity (`"That's all you can carry."`) or refuses (`"I can't carry it now."`) | `[IMPL]` (updated v0.23) | `DrawInventoryMenu`, `DrawCharSheetWindow` | `GameConsole.cs:2990,3051,5810-5822,5898`, `GameConsole.CharSheet.cs:219` |

**How carried weight interacts with all three game systems (`Carry` vs `Jump` vs `Swim`)**:

| Threshold | Exact formula | Units | Mechanical effect when reached / increased |
|---|---|---|---|
| **Max carry capacity** (`INV-022`) | `BodyWeight_kg × 0.5 × (STR + CON) / 24` | **kg** (`× 1000` for grams) | **Hard pickup & trade ceiling.** You cannot pick up or buy past this weight (`CanCarryAdditional`, `MaxAffordableQuantity`). Does **not** directly penalise walking speed or Fatigue on dry land. |
| **Jump effective skill** (`WLD-048`) | `Athletics_after_fatigue − (CarriedGrams / 1000.0)` | **kg** subtracted 1-for-1 from Athletics % | **Continuous jump-range reduction.** Every 1 kg carried costs 1 point of `Athletics − Weight_kg` in `ComputeMaxJumpDistance` (breakpoints at `30 / 40 / 55 / 75 / 100` for `1..5` tiles), even well below max carry capacity. |
| **Swim weight limit** (`WLD-057`) | `floor((STR + CON) / 2) × 1000` | **grams** (`floor((STR+CON)/2)` kg) | **Soft fatigue + hard sink threshold.** `< 30 %` of this limit = swim tirelessly; `30–99 %` = `+1` Fatigue every `200..10` actions; **`≥ 100 %` = sink immediately**, hold breath, and suffer deep/very-deep water exit restrictions (`WLD-058`). Typically **much lower** than max carry capacity (e.g. 80 kg body, `STR 15 + CON 14 = 29`: carry cap = **48.3 kg**, swim limit = **14.0 kg**!). |

### 5.3 Item categories (as implemented)

| ID | Category | `itemType` value | Behaviour | Status |
|---|---|---|---|---|
| ITM-001 | Weapon | `weapon` | damage/AP/HP/size/reach from the tile; parry with it; can break | `[IMPL]` |
| ITM-002 | Shield | `shield` | parries (shield wins over weapon), wards neighbouring locations by size, always guards Left Arm | `[IMPL]` |
| ITM-003 | Improvised shield | `improvisedShield` | a chair/stool: swings as a two-handed 1d6 club, also wards | `[IMPL]` |
| ITM-004 | Armour | `armour` | `armourPoints` per hit location, `armourType` (Heavy → −1 jump), `armourPenalty` (stored, **never used**) | `[IMPL]`/`[UNUSED]` |
| ITM-005 | Boots | `boots` | protects both legs | `[IMPL]` |
| ITM-006 | Clothes | `clothes` | cosmetic/occupies the Clothing slot | `[IMPL]` |
| ITM-007 | Projectile | `projectile` | arrow/bolt ammunition stored in the Quiver; sling stones use the dedicated Pouch and stone tile ids | `[IMPL]` |
| ITM-008 | Potion | `potion` | consumables (`Drink` / `Quick slot`): `potion_healing` heals Minor `1d6+1` / Serious `1` & stops bleeding; `potion_vigor` restores `1d3+1` non-blood-loss Fatigue levels (`FAT-016`) | `[IMPL]` |
| ITM-009 | Light source | `lightsource` | `carriedLightTiers`, `extinguishedItem` on going under | `[IMPL]` |
| ITM-010 | Key | `key` | matched against cell `LockId` | `[IMPL]` |
| ITM-011 | Generic item | (none) | stones, herbs, benches — carry/drop only; `item_stone_small1` and `item_stone_small2` combine into one shared Stone stack in Inventory and are eligible sling ammo | `[IMPL]` |
| ITM-012 | Staves / tools / amulets / rings / helmets / belts / cloaks / bracers / glasses | listed in `EquipmentSlots` but **no shipped tile uses them** | `[PARTIAL]` |
| ITM-013 | Food | `food` | consumables (`Eat`): can only be eaten outside Combat mode; adds its `cost` in H toward Fatigue recovery; `12 H` restores one non-blood-loss Fatigue level, subject to the 2-level/12-hour cap (`FAT-022`). Food cannot occupy a quick slot | `[IMPL]` |

### 5.4 Actions & edge cases

| ID | Action | AP (combat) | Clock | Rules / edge cases | Status | Code Ref |
|---|---|---|---|---|---|---|
| INV-034 | Pick up (`,` on own tile) | — | 1 action | Only if the cell's ItemTile is a plain `type: item`; a `pile_generic` must be looted instead | `[IMPL]` | `PerformPickup` |
| INV-035 | Get (`g` + direction) | 2 AP | 1 action | Directional or `Enter` for own tile; opens the chooser if ≥ 2 lootables | `[IMPL]` | `TryTakeInDirection` |
| INV-036 | Loot (`Shift+L` + direction) | 2 AP | 1 action | Bodies, containers, shelves, piles, or a single item | `[IMPL]` | `TryLootInDirection` |
| INV-037 | Auto-equip on pickup | free | — | `StoreOrEquipPickedUp` equips into the first free compatible slot | `[PARTIAL]` | `GameConsole.cs` |
| INV-038 | Equip from inventory | 0 (out of combat) | free | The item goes to the **first empty compatible slot**; if all are full the item stays in storage | `[IMPL]` | `GameConsole.cs:3427` |
| INV-039 | Unequip during combat | 1 AP (**helmet 2 AP**) | — | Cloak can be dropped for free | `[IMPL]` | `CombatUnequipApCost = 1`, `GetCombatUnequipCost` |
| INV-040 | Drop | 0 | free | Whole stack or a typed quantity; on an occupied cell the ground item becomes a `pile_generic` and **both** items live in `Cell.Items` | `[IMPL]` | `PlaceItemInCell`, `ConfirmDropQuantity` |
| INV-041 | Dropping a damaged weapon carries its `WeaponHp` onto the cell | `[IMPL]` | `cell.ItemWeaponHp` | — | `PlaceItemInCell` |
| INV-042 | Drink a potion | 2 AP (1 AP if quick-slotted) | — | Only if it is your proactive turn; `potion_healing` heals Minor locations `1d6+1`, Serious **1**, and stops bleeding; `potion_vigor` restores `1d3+1` non-blood-loss Fatigue levels (`FAT-016`) | `[IMPL]` | `GameConsole.cs:3448`, `DrinkHealingPotion`, `DrinkVigorPotion` |
| INV-043 | Add to quiver | — | free | Takes up to 24; requires a matching bow for the ammo type | `[IMPL]` | `MoveToQuiver` |
| INV-044 | Ammo/weapon matching | — | — | `bow_*` ↔ id starting with `arrow`; `crossbow_*` → `bolt*` (**no crossbow or bolt tile exists**); `sling` uses `item_stone_small1` / `item_stone_small2` from its Pouch | `[IMPL]` | `PlayerState.AmmoMatchesWeapon`, `PlayerState.IsSlingStone` |
| INV-045 | Keyring view lists `itemType: key` items | — | free | display only | `[IMPL]` | `GameConsole.cs:5832` |
| INV-046 | Loot in deep water | +1 AP | — | Requires a Swim roll at −25 (deep) / −65 (very deep); very deep is unreachable in combat | `[IMPL]` | `WaterGateForRetrieve` |
| INV-047 | **Switch hands** — a hand menu entry that moves a one-handed weapon to the **other** hand, in **either** direction, while that other hand is empty | **0 (free)** | free (no action, no round) | Offered on **both** the Weapon Hand and the Ready Hand rows. Conditions: the slot holds `itemType: weapon` whose `weaponType` is `One-handed`, **a bow** (`ranged…`) or **`thrown`**; the **other hand is empty**; the destination slot accepts the item (via `FilterSlotsForWeapon`); weapon HP > 0; and the **arm being moved to** has HP > 0 (`WeaponHand`↔`Right Arm`, `ReadyHand`↔`Left Arm`). Two-handed weapons, shields, torches and armour never switch. Free because the weapon was already drawn — the character is only re-gripping it or making room. **Ready→Weapon** makes the weapon the attacking one again and, because the ward belongs to the Ready hand, clears any Ward Location (`_wardLocation`) the moved weapon was providing; **Weapon→Ready** frees the Weapon hand so a newly equipped weapon lands there instead of the Ready hand (equipping picks the first empty compatible slot, and `WeaponHand` is first in `EquipmentSlots.Order`) | `[IMPL]` (v0.7, both directions v0.8, thrown weapons v0.43) | `BuildSlotChosenOptions`, `GetHandSwapDirection`, `IsHandSwappableWeapon`, `SwitchHands`, `HandSwapDirection` | `GameConsole.HandSwap.cs`, `GameConsole.cs:3254` |
| INV-049 | Sling Pouch | — | — | `item_stone_small1` and `item_stone_small2` consolidate as one shared `Stone` stack in Inventory. Equipping the sling selects Weapon Hand; its persisted Pouch contents (capacity 20) auto-fill from carried stones and render on the virtual `Pouch: Stones xN` row below Quiver, or at Quiver's position if no Quiver is equipped. Stones picked up while the sling is equipped can refill the Pouch. Add/empty/examine work through the row outside combat. Pouch weight is carried weight; firing spends one Pouch stone and no stamina. | `[IMPL]` | `PlayerState.SlingPouchContents`, `DrawInventoryMenu`, `GameConsole.Ranged.cs` |
| INV-050 | Eat food | Unavailable in Combat mode | free outside combat | `itemType: "food"` consumes one item and cannot be quick-slotted. Its Hoofling cost accumulates toward `1` non-blood-loss Fatigue level per `12 H`; leftover value carries forward. At most `2` levels can be restored before a 12-hour cooldown, which begins at the second recovery; food value eaten during the cooldown remains banked. | `[IMPL]` | `BuildStorageChosenOptions`, `EatFood` |

### 5.5 Loot sources & tables

| ID | Source | Contents | Status | Code Ref |
|---|---|---|---|---|
| LUT-001 | NPC corpse | The NPC's `Storage` list **plus** the weapon in its hand (with its weapon HP) | `[IMPL]` | `ConvertNpcToCorpse` |
| LUT-002 | Containers (`chest_wooden`) | Authored in the map (`Cell.Content`), may be locked (`ObjLockId`/`ObjLockDC`) | `[IMPL]` | `WorldSerializer.cs`, `OpenObjectLoot` |
| LUT-003 | Shelves / wardrobes (`shelv`) | Same backing list as containers, never locked in shipped data | `[IMPL]` | `GetContainerBackingList` |
| LUT-004 | Ground piles | Everything ever dropped on that cell | `[IMPL]` | `Cell.Items` |
| LUT-005 | Vendor stock | `vendors.json5` formulas; restock every 7 days | `[PARTIAL]` | `EnsureVendorStocked` |
| LUT-006 | **No random loot tables exist** — no `TreasureType` reader, no gold drops | `[UNUSED]` | `NpcStateDto.TreasureType` is never read | `NpcState.cs:141` |

---

## 6. Combat

### 6.1 Initiation & end

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| CMB-001 | Combat starts when the player attacks an NPC (`Shift+A`, or `Attack` in the combat-less path) **or** when an NPC detects the player and is hostile | `[IMPL]` | `TryPlayerAttackNpc` sets the NPC's `Team = "enemy"`, `Disposition = "hostile"`, then `StartCombat` | `GameConsole.Combat.cs:402` |
| CMB-002 | Attacking an ally is refused (`"You can't attack an ally."`) | `[IMPL]` | `Team == "playerAlly"` | same |
| CMB-003 | All NPCs already in `CurrentState == "combat"` join the encounter; every other hostile within **70** tiles may escalate, allies within **30** tiles may join | `[IMPL]` | `NpcAlertRadius = 70`, `AllyJoinRadius = 30` | `GameConsole.NpcAwareness.cs` |
| CMB-004 | Combat ends when no non-player, non-ally combatant remains, or when every active enemy is farther from every active friend than the encounter-start distance (Euclidean; captured from the initiating hostile to the player) | `[IMPL]` | `IsCombatOver`, `CombatEncounter.StartDistance` | `GameConsole.Combat.cs` |
| CMB-005 | On end: prone is removed from everyone, auto-mode is cancelled, immortals are revived, displaced survivors walk home; hostile NPCs at Debilitated enter retreat and return to their saved starting position, then resume approaching only after recovering to Wearied | `[IMPL]` | `EndCombat`, `ReturnDisplacedCombatantsToArea`, `UpdateNpcAwareness` | `GameConsole.Combat.cs`, `GameConsole.NpcAwareness.cs` |

### 6.2 Turn order & action economy

“Turn” for stun duration means one completed Active opportunity or performed Reactive action. See §6.6 for grouped item/attack examples and the shared timer rules.

| ID | Rule | Status | Formula | Code Ref |
|---|---|---|---|---|
| CMB-006 | **AP-cycle initiative system.** Everyone gets `ActionPoints` AP per round. The round is played in *cycles*: each cycle gives every combatant with `AP_remaining > 0` one Active opportunity. Reactions spend the same AP pool but do not mark the defender as having taken an Active turn. Spend 1 AP per attack/Parry/Evade and normal movement/item costs. | `[IMPL]` | `CycleActionPoint` starts at 1 and increments when nobody can act at the current threshold | `GameConsole.Combat.cs:613 MarkActedAndAdvanceCycleIfNeeded` |
| CMB-007 | Initiative is rolled **once per round**, then re-rolled every round | `[IMPL]` | see `CMB-008` | `RollInitiativeAndStartRound` |
| CMB-008 | Initiative value | `[IMPL]` | `d10 + round(Initiative) − fatigueInitiativePenalty` | `RollInitiativeAndStartRound` |
| CMB-009 | Tie-breaks: higher DEX first, then random (`Guid`) | `[IMPL]` | `ThenByDescending(IsPlayer ? DEX : npc.DEX).ThenBy(Guid.NewGuid())` | same |
| CMB-010 | Starting AP per round | `[IMPL]` | `FatigueAdjustedAp(Fatigue, ActionPoints)`; 0 AP at Fatigue ≥ Semi-Conscious | `GameConsole.Fatigue.cs` |
| CMB-011 | At round start every bleeding combatant loses 1 Fatigue level; stun durations do not tick at round start | `[IMPL]` | `TickBleeding`; stun uses `CompleteStunTurn` | `RollInitiativeAndStartRound` |
| CMB-012 | A round advances the clock by `RoundTicks = 100` (≈ 0.625 min) and runs the idle-NPC runner, corpse decay and awareness | `[IMPL]` | `EndCombatRound` | `GameConsole.Combat.cs:487` |
| CMB-013 | **No free attacks of opportunity, no facing-based bonus** — facing only changes the FOV | `[IMPL]` | — | — |
| CMB-014 | **Levels won** | `[IMPL]` | `rank(attacker) − rank(defender)` but only if the winner's rank ≥ Success (2); otherwise 0 | `GameConsole.CombatEffects.cs:LevelsWon` |

### 6.3 Player actions (per turn)

Menu: `Attack` (→ `Regain Footing` while prone), `Ward` (only when holding a ward item), `Dither`, `Auto`. **`Move` is not a menu entry** — after any proactive action the player is offered a gait.

| ID | Action | Cost | Effect | Status |
|---|---|---|---|---|
| CMB-015 | Attack | 1 AP | Opens the target cursor (melee = attacker weapon reach & visible; ranged = weapon min/max range & visible) | `[IMPL]` |
| CMB-016 | Ward | **free** | Choose a warded location; returns to the previous menu | `[IMPL]` |
| CMB-017 | Dither | all AP | Sets AP to 0 and goes to gait selection | `[IMPL]` |
| CMB-018 | Auto | — | Picks a target and automates the rest of the fight; also auto-parries | `[IMPL]` |
| CMB-019 | Regain Footing | 2 AP | `Athletics` check; success stands up, failure stays prone (and the turn is spent) | `[IMPL]` |
| CMB-020 | Gait — Hold Ground | 0 | no move, keeps facing | `[IMPL]` |
| CMB-021 | Gait — Walk | 0 AP; Stamina only while Engaged | unengaged budget = `MovementRate/2` in cycle 1, `MovementRate` from cycle 2; Engaged Walk = one tile | `[IMPL]` |
| CMB-022 | Gait — Run | 0 AP; spends the normal movement Stamina cost per tile | unengaged budget ×2; **not allowed while Engaged** (`IsCombatantEngaged`) except Withdraw movement | `[IMPL]` |
| CMB-023 | Gait — Sprint | — | prints `"Sprint is not implemented yet."` | `[UNKNOWN]` → `OQ-04` |
| CMB-024 | Gait menu is only offered in cycles **1 and 2**; from cycle 3 an un-locked player silently Holds Ground | `[IMPL]` | `CycleActionPoint >= 3 → FinishAttackerTurn` | `BeginPlayerGaitSelection` |
| CMB-025 | A prone player is never offered a gait: forced Hold Ground | `[IMPL]` | same method | — |
| CMB-026 | Unengaged movement budgets use cardinal tiles and diagonals cost 1.5; Engaged one-tile steps (including diagonal) cost exactly one; fatigue modifies normal budgets per `RES-003` | `[IMPL]` | `ApplyFatigueMovement` | `GetPlayerGaitMoveDistanceLimit`, `ComputePathCost` |
| CMB-027 | Combat jump | 2 AP | `j`; same jump rules as exploration; ends prone if "desperate" | `[IMPL]` |
| CMB-028 | Combat item actions (equip/unequip/drink/loot/put away) | 2 AP, unequip 1 AP (helmet 2) | only on your proactive turn | `[IMPL]` |

### 6.4 Hit, damage, crit, armour — step by step

**Step 1 — attack skill**
`skill = CombatStyleValue − (blinded ? 25 : 0) − (off-hand ? 40 : 0)`, or 0 when disarmed without a shield except for humanlike NPCs fighting unarmed; then `ApplyFatigueToSkill`. `CMB-029` `[IMPL]` — `GetEffectiveCombatSkill`.

**Step 2 — attack roll** `roll = d100`, `degree = GetDegree(roll, skill)` (`GLB-026`). A hit requires `degree ≥ Success`. `CMB-030`

**Step 3 — defence**
* NPC defender: if it holds a parry item (a shield, else the wielded weapon) it parries automatically — one d100 vs the same skill. `CMB-031`
* Player defender: prompted `Evade / Parry / (Ward) / Skip` unless the attacker is outside the player's **Bright** visibility band (then no reaction is possible), or the player is fatigue-incapacitated, or the attack missed and the player has no parry item. `CMB-032`
* Projectile vs the player: `Evade / shield Parry / Skip`; NPCs prefer a usable shield, otherwise auto-evade when `Evade ≥ 50` and distance > 2. `CMB-033`

**Step 4 — levels won & special effects** — `n = |LevelsWon|`; the winner picks `n` effects from `GetAvailableEffects` (once each). `CMB-034`

**Step 5 — hit location** `d20` → `CMB-035`:

| d20 | Location | Pool key | Armour slot |
|---|---|---|---|
| 1–3 | Right Leg | `Right Leg` | Boots |
| 4–6 | Left Leg | `Left Leg` | Boots |
| 7–9 | Abdomen | `Abdomen` | Armour |
| 10–12 | Chest | `Chest` | Armour |
| 13–15 | Right Arm | `Right Arm` | Bracers + Gloves |
| 16–18 | Left Arm | `Left Arm` | Bracers + Gloves |
| 19–20 | Head | `Head` | Helmet |

`Choose Location` overrides this. `CMB-036`

**Step 6 — raw damage** `CMB-037`

```
weaponRoll = rollExpression(weapon.damage)     // 0 if the main-hand weapon is broken
bonusRoll  = rollExpression(damageBonus)       // "+0" if weapon.dmgMod == "no"
raw        = weaponRoll + bonusRoll
```
Default weapon damage when unarmed / no weapon: **`1d3`**. Player damage bonus comes from `PlayerState.DamageBonus`; NPC bonus from `NpcStateDto.DamageBonus`.

**Step 7 — parry reduction** `CMB-038`

```
sizeDiff = sizeRank(attackerWeapon) − sizeRank(parryItem)      // S=0 M=1 L=2 H=3 E=4, missing = M
sizeDiff <= 0  → damage 0
sizeDiff == 1  → damage = floor(damage / 2)
```
`Enhance Parry` → damage 0 regardless.

**Step 8 — ward reduction** (non-projectile, not parried) `CMB-039`

```
wardDiff = sizeRank(attackerWeapon) − sizeRank(wardItem)
<= 0 → 0, == 1 → floor(damage / 2)
```

**Step 9 — armour** `CMB-040`
`armour = sum of the equipped items' ArmourPoints for that location` (player) or `ParseArmourPointsAt(npc.ArmourPoints, poolKey)` (NPC); `Bypass Armor` → 0.
`finalDamage = max(0, raw − armour)` — **never negative**.

**Step 10 — apply & consequences** `CMB-041`
`pool = max(−base, pool − finalDamage)`; then `ProcessWoundConsequences` (severity, stun, disarm, prone, death rolls), then XP award, then bleed start.

#### Rule index for steps 1–10

The narrative steps above use these IDs; they are collected here so every referenced ID has a row.

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| CMB-029 | Attack skill = `CombatStyleValue − (blinded ? 25 : 0) − (offHand ? 40 : 0)`, 0 when disarmed with no shield except for unarmed humanlike NPCs, then fatigue applied | `[IMPL]` | `BlindPenalty = 25`, `OffHandSkillPenalty = 40` | `GetEffectiveCombatSkill` |
| CMB-030 | Attack roll `d100` → `GetDegree`; a hit needs `degree ≥ Success` | `[IMPL]` | ≥ Success = Success or Critical | `CombatMath.GetDegree` |
| CMB-031 | NPC defender parries automatically whenever it has a parry item (shield first, else the wielded weapon) | `[IMPL]` | no choice is made; the same `GetEffectiveCombatSkill` is rolled | `TryNpcParry` |
| CMB-032 | Player defender is prompted `Evade / Parry / (Ward) / Skip`, except when the attacker is outside the Bright band, the player is fatigue-incapacitated, or the attack missed and the player has no parry item | `[IMPL]` | Bright band = `VisibilityBand.Bright` | `GameConsole.CombatEffects.cs:190-215` |
| CMB-033 | Projectile vs the player: `Evade / shield Parry / Skip`; NPCs prefer usable shield parry, otherwise auto-evade when `Evade ≥ 50` and distance > 2 | `[IMPL]` | `ShouldAutoEvade` | `GameConsole.Evade.cs` |
| CMB-034 | Levels won `n = abs(LevelsWon(attack, defence))`; the winner picks `n` effects from `GetAvailableEffects`, each usable once | `[IMPL]` | tie-breaking in `GLB-028` | `CompleteExchange` |
| CMB-035 | Hit location = `d20` on the 1–20 table (Right Leg 1–3, Left Leg 4–6, Abdomen 7–9, Chest 10–12, Right Arm 13–15, Left Arm 16–18, Head 19–20), unless `Choose Location` forced it | `[IMPL]` | the forced location scans d = 1..20 for the first matching pool key | `CombatMath.RollHitLocation` |
| CMB-036 | Weapon damage `= RollExpression(tile.damage) + RollExpression(DamageBonus)`, default `1d3` when unarmed; `dmgMod:"no"` zeroes the bonus only | `[IMPL]` | a broken main-hand weapon rolls 0 for the weapon part | `ApplyAttackDamageQueued` |
| CMB-037 | Parry cut: `sizeDiff = rank(attackerWeapon) − rank(defenderParryItem)`; ≤ 0 → damage 0, = 1 → halved (integer), `fullDeflect` (`Enhance Parry`) → 0 | `[IMPL]` | integer division rounds down | same |
| CMB-038 | Ward cut (new, `CMB-105`): only when not parried and not a projectile; `wardDiff ≤ 0` → 0, `= 1` → halved | `[IMPL]` | see §6.9 | same |
| CMB-039 | Armour: `armour = GetPlayerArmourAt(poolKey)` (player) or `ParseArmourPointsAt(npc.ArmourPoints, poolKey)` (NPC); `Bypass Armor` forces 0 | `[IMPL]` | per-location AP from the equipment slot named in the d20 table | same |
| CMB-040 | `finalDamage = max(0, raw − armour)` — never negative | `[IMPL]` | — | same |
| CMB-041 | Apply: `pool = max(−base, pool − finalDamage)`, then `ProcessWoundConsequences`, XP, bleed | `[IMPL]` | see §6.5–6.7 | `ApplyDamageToPool` |

### 6.5 Wounds & death

| ID | Rule | Status | Formula | Code Ref |
|---|---|---|---|---|
| CMB-042 | Severity of a location | `[IMPL]` | `current ≤ −base` → **Major**; `current ≤ 0` → **Serious**; `current < base` → **Minor**; else None | `CombatMath.ClassifyLocation` |
| CMB-043 | A Serious wound (location reaches 0 HP or below), or existing Major-wound path, records a permanent location scar and stuns for `1d3` **Active/Reactive turns** | `[IMPL]` | `SetWoundStunTurns` keeps `max(existing, new)`; cannot attack, but may Parry/Evade if AP and physical ability permit | `GameConsole.Wounds.cs` |
| CMB-044 | Serious arm wound drops that hand's item only on failed opposed Endurance; Major arm wounds always disable/drop — Right Arm → `WeaponHand`, Left Arm → `ReadyHand` | `[IMPL]` | `DropHandItemFor` | `GameConsole.Wounds.cs` |
| CMB-045 | Serious leg wound → prone only on failed opposed Endurance; Major leg wound → prone | `[IMPL]` | `AddEffect(defender, "prone")` | same |
| CMB-046 | Limb + Major + lost opposed Endurance-vs-attack-roll → death | `[IMPL]` | `CompareOpposed(d100, Endurance, attackerAttackRoll, attackerCombatStyle)`; ties favour the defender (`cmp >= 0`) | same |
| CMB-047 | Torso (Head/Chest/Abdomen): **Major → death; or losing the opposed Endurance roll → death** (so any Serious torso wound can kill if the resistance roll fails) | `[IMPL]` | same | same |
| CMB-048 | A pool at `≤ −base` in Head/Chest/Abdomen kills outright — implemented through `CMB-047` (Major + isTorso) | `[IMPL]` | `ClassifyLocation` | same |
| CMB-049 | Player death sets `_isPlayerDead`, shows `YOU DIED`; `Enter`/`Esc` returns to the title screen | `[IMPL]` | `KillCombatant`, `DrawDeathScreen` | `GameConsole.Combat.cs:290` |
| CMB-050 | Immortal NPCs go **unconscious** instead of dying and revive when combat ends | `[IMPL]` | `NpcIsImmortal`, `ReviveImmortalsAfterCombat` | `GameConsole.Corpse.cs` |
| CMB-051 | `HealthCondition` label updated after every wound | `[IMPL]` | `uninjured / minor… / serious… / major… / unconscious / dead` | `UpdateHealthConditionLabel` |

### 6.6 Special effects (won by levels of success)

Combat Special Effects are tactical manoeuvres earned whenever one side beats the other by **one or more degrees (levels) of success** in a melee exchange (`GameConsole.CombatEffects.cs`, `GameConsole.CombatLocation.cs`) or on an un-evaded ranged hit (`LandProjectile`).

#### Offensive effect selection determines the body strike (2026-11-16)

For the **original melee attacker**, selecting effects replaces a plain body
strike unless at least one selected **body-strike effect survives counters**:

- **Share one body strike:** Bash, Bleed, Bypass Armor, Choose Location,
  Circumvent Parry, Impale, Stun Location and Sunder. Marksman belongs to this
  category for projectile location modification; it is not a melee option.
- **Effect only:** Disarm Opponent and Trip Opponent; neither grants body damage
  or a body hit-location roll. Their resistance rolls still happen normally.
- **Weapon damage only:** Damage Weapon rolls against weapon AP/HP, not a body
  location. It does not grant an additional body strike.
- **Modifier only:** Force Failure does not itself authorize a body strike; its
  selected follow-up determines that. Defensive effects are not offensive picks.

Example: Trip alone trips without a body hit; Trip + Impale applies Trip and one
Impale-modified strike. If Impale is countered, Trip can still resolve, but body
damage/location are not rolled. Countered Disarm + surviving Damage Weapon deals
weapon damage only. Multiple surviving body-strike picks modify **one shared
hit**, not one hit each. The existing attack success, parry/ward/armour and
independent interruption checks still apply. No selected effects (including
choosing none/closing the wheel) retains ordinary attack resolution.

This gate does **not** remove automatic prepared-counter response hits or their
compatible substitutions. The reverse Blind Opponent counter remains effect-only.
Arise, Prepare Counter and Withdraw remain excluded from counter targets.
Defensive selection does not grant a new hit and does not automatically grant
immunity to the original attack; existing defensive/parry rules are unchanged.
Accidental Injury retains its own attacker-self-damage/location roll.

#### Earning levels of success (Melee vs Ranged)

Each d100 roll produces one of four degrees (`CombatMath.RollDegree`), mapped by `DegreeRank` to `Fumble = 0`, `Fail = 1`, `Success = 2`, `Critical = 3` (`GameConsole.CombatEffects.cs:103-118`).

- **Melee (`CompleteExchange` → `LevelsWon` — `CMB-109`)**:
  - If the defender **did not roll a parry** (`!ex.DefenceRolled` — chose `Skip`, held no melee weapon/shield, was struck from outside the `Bright` FOV band, or was Fatigue-Incapacitated), `defDegree` defaults to **`Fail` (`1`)**.
  - Whenever at least one side rolled `≥ Success`, `LevelsWon = DegreeRank(attack) − DegreeRank(defence)`: positive values award levels to the **Attacker**, negative values award `|LevelsWon|` levels to the **Defender**, and `0` (equal degrees) awards **none**.
  - When **both** sides rolled `< Success`, `LevelsWon = 0` **except** when one side rolled **`Fumble` (`0`)** and the other **`Fail` (`1`)**, which awards **1 level** to the `Fail` side. Consequently:
    - An attacker **Fumble** awards **1 level to the defender even if the defender skipped parrying or is unarmed** (`LevelsWon(Fumble, Fail) = −1`).
    - Parrying a **missed** attack (`Attack = Fail` — offered to a parry-capable player via `"misses - parry anyway to try for a special effect?"`) earns `1` defender level on a `Success` parry, `2` defender levels on a `Critical` parry, **or hands `1` level to the attacker if the parry fumbles** (`LevelsWon(Fail, Fumble) = +1`).

**Melee `LevelsWon(attack, defence)` lookup matrix:**

| Attack \ Defence | **Critical (`3`)** | **Success (`2`)** | **Fail / Skipped (`1`)** | **Fumble (`0`)** |
|---|---|---|---|---|
| **Critical (`3`)** | `0` *(parried, tie)* | **Attacker `1`** *(parried!)* | **Attacker `2`** | **Attacker `3`** |
| **Success (`2`)** | **Defender `1`** *(parried)* | `0` *(parried, tie)* | **Attacker `1`** | **Attacker `2`** |
| **Fail (`1`, miss)** | **Defender `2`** | **Defender `1`** | `0` | **Attacker `1`** *(miss; only immediate effects act)* |
| **Fumble (`0`, miss)** | **Defender `3`** | **Defender `2`** | **Defender `1`** *(even without parrying)* | `0` *(double fumble)* |

- **Ranged projectiles (`LandProjectile` & `GetProjectileEffects` — `CMB-110`)**:
  - Projectiles can be shield-parried (force vs shield size); an evade instead avoids the hit completely. If the target's `Evade` dive succeeds (`cmp >= 0`), the shot misses completely and **no** special effects are awarded (`GameConsole.Evade.cs:124-129`).
  - If the shot hits (target could not evade, chose `Skip`, or failed `Evade`), `LandProjectile` compares `px.AttackDegree` against a fixed `Fail` baseline (`Math.Max(1, LevelsWon(px.AttackDegree, RollDegree.Fail))`):
    - **Ranged `Success`** → **1 level** of success.
    - **Ranged `Critical`** → **2 levels** of success.
  - The projectile pool is **Marksman** (`weaponType: ranged…`, only when Choose Location is unavailable), **Stun Location** (launch weapon has `stunLocation`), **Bypass Armor** (Critical), and **Choose Location** (close opening/rear shot or Critical). The launch weapon is captured in `ProjectileExchange.WeaponId`, so throwing/unequipping cannot lose its tags. Thrown weapons may offer Stun Location but do not currently qualify for Marksman. Bash, Bleed, Damage Weapon, Disarm Opponent, Trip Opponent and Force Failure are not projectile effects.

#### Prepare Counter, Sunder and armor condition (2026-11-16)

##### 17. `Prepare Counter` — Defensive, melee only
- **Eligibility:** defender wins effect levels in hand-to-hand combat, not while wielding a ranged/thrown weapon. Unarmed preparation is allowed but cannot produce a damaging counter until a usable melee weapon is equipped. No Critical, actual parry roll or weapon content tag is required. Not offered in projectile exchanges (including thrown weapons), and no preparations trigger against ranged/thrown shots.
- **Selection:** select Prepare Counter to open an **alphabetical horizontal target-effect wheel**. Its row, normal text and highlighted text/background use the **Choose Location popup's inventory palette**, not the ordinary orange-red effect selection colors. Left/Right wraps; Enter commits one pick; Esc returns without spending it. Prepare Counter remains available for repeated picks; each pick selects a separate effect, including another charge against the same effect.
- **Allowed target effects (implemented only):** Bash, Bleed, Blind Opponent, Bypass Armor, Choose Location, Damage Weapon, Disarm Opponent, Stun Location, Sunder, Impale, Trip Opponent. Exclude Accidental Injury, Arise, Circumvent Parry, Enhance Parry, Force Failure, Marksman, Prepare Counter, Withdraw, and future Rapid Reload/Maximize Damage. Other unimplemented effects are not selectable yet.
- **Lifetime/trigger:** a preparation belongs to the defender, can answer any melee opponent during this encounter, and expires when consumed or combat ends. When the attacker selects the matching effect against the prepared defender, consume **one** matching charge, cancel **only that incoming effect**, and immediately counter with the same effect (or compatible substitute) plus an automatic weapon-damage hit. Other selected effects still apply. The original body strike is suppressed when no selected body-strike effect survives (even if a non-damaging pick survives); a lone matched effect therefore causes no incoming damage, even against an unarmed defender. Surviving Damage Weapon deals only weapon AP/HP damage. See the offensive effect-selection rule above. A subsequent matching attempt needs another preparation. Preparing several counters does not cause all charges to fire on one effect.
- **Current weapon matters:** reevaluate at trigger time, not preparation time. Unarmed, unusable/broken weapon, or ranged/thrown weapon means there is **no damaging counter**; the matching incoming effect is still cancelled and the preparation consumed. Exception: an Impale preparation may respond with Bash using a usable real shield in ReadyHand even without a melee weapon. This applies to every prepared effect, not just Bleed.
- **Substitutions:** if Bash or Stun Location was prepared but the current weapon lacks `combatEffects: ["bash"]`, randomly choose Bleed (only if the current weapon supports it) or Choose Location. If Bleed was prepared but the current weapon cannot Bleed, randomly choose Stun Location (only with the bash capability) or Choose Location. If Sunder was prepared but the current weapon is not Two-handed, choose uniformly among compatible Bleed, Stun Location and Choose Location; unsupported alternatives are omitted, so Choose Location is always the fallback. For Impale, retain Impale when the weapon supports it; otherwise use Bash if a usable real shield is in ReadyHand, else Stun Location (without re-running the ordinary Bash/Stun substitution). The preparation still matches the originally chosen incoming effect.
- **Automatic response:** no attack roll, AP/SP payment, extra effect budget, or extra Active/Reactive turn. Opposed resistance to the countered effect fails automatically. Normal damage rolls, armour/ward absorption, injury requirements for Bleed/Stun Location, and wound/death checks still apply. Countered Choose Location targets a lowest-current-AP location automatically (no second wheel). Immediate weapon damage/disarm effects retain their normal damage/physical target rules. A counter cannot itself trigger another preparation. Ordinary offensive effects are countered by the actual defender; **Blind Opponent is the explicit exception**: the original attacker can counter that defensive blinding effect. This cancels only Blind Opponent, blinds the enemy defender automatically for 1d3 Turns, requires no weapon/extra hit/AP/SP/roll, and does not trigger another preparation.
- **NPC/auto:** may choose Prepare Counter defensively under the normal priority list. NPCs evaluate their retained **current target** without retargeting; if it is absent, down or no longer in the encounter, use the opponent in the current melee exchange. Player auto-combat uses the exchange opponent. For each preparation, read both current striking weapons and apply the following precedence:
  1. Opponent has a usable Two-handed weapon → uniformly choose **Sunder, Choose Location, Blind Opponent, Disarm Opponent, Trip Opponent** (20% each).
  2. Both weapons have `bleed` → always prepare **Bleed**.
  3. Both weapons have `bash` → always prepare **Stun Location**.
  4. Own weapon has `bleed`, opponent has `bash` → uniformly choose **Stun Location, Choose Location, Blind Opponent, Disarm Opponent, Trip Opponent**.
  5. Own weapon has `bash`, opponent has `bleed` → uniformly choose **Bleed, Choose Location, Blind Opponent, Disarm Opponent, Trip Opponent**.
  6. No matching weapon rule → uniformly choose the four general counters: **Choose Location, Blind Opponent, Disarm Opponent, Trip Opponent**.
  Two-handed precedence and Bleed-before-Bash for dual-tag weapons are overlap policies. Weapon tags use the existing `combatEffects` data, not item names. The choice is what incoming effect to prepare **against**, not the compatible response that may later replace it. Repeated preparation picks evaluate separately and may repeat a target effect; existing single-use consumption and trigger-time substitutions are unchanged. Explicit player target-wheel selections are unchanged. Preparations are combat-only, not saved.
- **NPC counter-choice regression checks:** test both Bleed, both Bash, each mixed pairing, and an opposing Two-handed weapon (including one also tagged Bleed/Bash). Enumerate all five random slots for each mixed/Two-handed pool; no options outside that pool may be chosen. Test dual tags (Bleed wins over Bash), untagged/unarmed fallback, repeated preparations, current-target-versus-attacker differences, absent/down/stale targets, player auto-combat, and explicit player wheel selection. Changing weapons before trigger must still use the existing compatible-response rules.

##### 18. `Sunder` — Offensive, melee only
- Available when the striking weapon has `weaponType: "Two-handed"` (case-insensitive), is usable and not broken. No new tile tag or Critical requirement. Ranged/thrown exchanges do not offer it. One pick per exchange.
- Calculate rolled weapon damage plus the existing Damage Modifier, then apply **parry and passive ward reductions** normally. Remaining damage is applied to the struck protection's **current AP**, permanently reducing it toward zero. Any excess after the protection reaches zero damages that location's HP. A fully stopped blow damages neither armor nor HP. Example: 7 post-parry damage against 5 current AP leaves armor at 0 and causes 2 location HP damage; 3 against 5 leaves armor at 2 and causes no HP damage. Ordinary hits absorb the remaining AP but do not wear it further.
- Layer order: Helmet on Head; Armour on Chest/Abdomen; Bracers then Gloves on Arms; Boots on Legs. Damage exhausts outer layers before inner layers. Condition belongs to the **whole equipment item**, so damage to chest armor also lowers its abdomen protection, and a shared bracer/boot item protects both corresponding limbs at its remaining AP.
- Bypass Armor remains non-stackable. **Bypass Armor + Sunder** skips armour reduction and directs the full post-parry/ward damage to the struck location's current AP. Location HP takes **zero** damage, even when AP is exhausted or absent; excess is discarded. This overrides ordinary Sunder's overflow-to-HP rule. If Bash is also selected, its wall bonus is directed to the same struck location's AP rather than Chest HP; Bash movement/stamina effects remain unchanged.
- Existing weapon HP, parry-item wear, wounds, stamina and death rules are unchanged. Armor is not deleted at 0 AP. Repair actions are **not added yet**; the immutable `tiles.json5` default remains available as the future repair maximum.

**Persistent armor condition / backward compatibility:**
- `ItemInstance.CurrentArmourPoints` and item/ground DTO `CurrentArmourPoints` are nullable integers: missing/null means pristine tile-default AP; explicit `0` means no protection. Effective values clamp to `[0, tile default]`. Player equipment/storage, containers, piles, trade, NPC equipment/storage and corpse loot preserve this condition. Single ground items use nullable `Cell.ItemArmourPoints`, preserved in world saves and converted when folding into/extracting from piles. Templates are never modified.
- NPCs whose aggregate `ArmourPoints` include protection not represented by equipment use `NpcStateDto.CurrentArmourByLocation` (canonical HP-location → remaining AP) for that remainder; missing/empty dictionaries mean the aggregate defaults. Equipment-item condition takes priority for the equipment portion. Save and editor serialization mirror all new fields. Old world/player/NPC files need no migration. Character-sheet location AP reflects current protection; examining damaged armor shows current/default AP.
- No new DATA content definitions/tunables are needed: existing weaponType, combatEffects and armorPoints define eligibility and defaults; JSON5 files are unchanged.

**NPC Damage Weapon vs Disarm:** if both are eligible, a `Dice.D2` roll randomly orders them at the existing Disarm priority slot; neither always wins that choice. Other priorities and Force Failure's requirement for an opposed-roll follow-up remain intact. NPC/auto may still select both if it has enough effect picks.

**Automated checks:** `python tests/check_counter_sunder.py` runs dependency-free source-contract checks and rule-example accounting (not compiled gameplay or serialization round-trip tests). Build both solutions and run the scenarios below in a .NET-equipped environment.

**Regression scenarios (runtime verification required):**
1. Player/NPC defensive wins: Prepare Counter appears on defensive hand-to-hand wins, including unarmed/passive-fumble wins, but not while wielding ranged/thrown. Confirm both wheels stay alphabetical; counter-target colors match Choose Location. Esc refunds/no preparation; repeated picks select two independent targets or two charges for the same target. Bypass Armor and Sunder cannot repeat.
2. Prepare Disarm/Trip/Bleed/Stun/Sunder: unrelated incoming effect does not consume the preparation; matching melee effect consumes exactly one and auto-counters with damage and no opposed save. On the next matching attempt no counter happens unless another charge was prepared. Enemy preparations do not answer the counter. Ranged/thrown shots neither trigger nor consume preparations.
3. Change weapon after preparing: sword→mace, mace→sword, two-handed→one-handed, then unarmed/ranged/thrown. Verify compatible substitutions; the last three invalid states cancel the incoming attack without counter damage. Blocked/absorbed counter damage still respects armor and injury-dependent status rules.
4. Sunder with 0/partial/full parry/ward reduction; damage below/equal/above current AP, multiple armor layers, no armor, Bypass Armor combination, and shared chest/abdomen and arm/leg items. Subsequent ordinary hits use reduced AP, with no negative values. Test player, equipped NPC and aggregate-only NPC.
5. Save/load armor at pristine/null, positive and zero AP; unequip/re-equip, drop/pickup, empty tile/pile conversion, container storage/looting, trade, NPC death/corpse decay, editor world/NPC round-trips. None may restore lost AP; old files stay pristine. Tile defaults remain unchanged for future repairs.
6. NPC with both Damage Weapon/Disarm and one available pick: repeated choices must exercise both preferences; test also Force Failure combinations and enough picks for both.

#### Pool filtering, Player Wheel UI, AI priority & execution order

1. **Side & prerequisite filtering (`GetAvailableEffects`, `KeepOnlyEffectsForSide`)**:
   - Every effect belongs to an `EffectSide` (`GameConsole.CombatLocation.cs:32-48`):
     - **Offensive (`Attacker` only — 9)**: `Bash`, `Bleed`, `Bypass Armor`, `Choose Location`, `Circumvent Parry`, `Impale`, `Marksman`, `Stun Location`, `Sunder`.
     - **Defensive (`Defender` only — 6)**: `Accidental Injury`, `Arise`, `Blind Opponent`, `Enhance Parry`, `Prepare Counter`, `Withdraw`.
     - **Either side (`Either` — 4)**: `Damage Weapon`, `Disarm Opponent`, `Force Failure`, `Trip Opponent`.
   - `GetAvailableEffects` builds the eligible candidate list; the player UI sorts its own copy by displayed effect name using ordinal alphabetical order and `KeepOnlyEffectsForSide` strips any option disallowed for the winner's side. If `options.Count == 0`, the exchange proceeds directly to strike resolution without opening the wheel.
2. **Pick budget, uniqueness & Player Wheel UI (`CMB-111`)**:
   - Picks granted = `levelsWon` when Prepare Counter is available (it may repeat); otherwise `min(levelsWon, options.Count)`.
   - Each committed non-stackable pick is **removed** from `_effectWheelOptions` (`CommitEffectPick`). **Prepare Counter** stays available and may be picked repeatedly for separately chosen counters. All other implemented effects remain one pick each, including Bypass Armor. Maximize Damage is not implemented; its future stacking is deferred.
   - For a manually controlled player (`!_isAutoCombat`), `CombatMenuState.ChoosingSpecialEffect` renders the horizontal wheel centered in the bottom combat bar (`[ Effect Name ]` highlighted on orange-red) and prints `${EffectName}: ${EffectHelp}  (Left/Right = browse, Enter = choose, Esc = done)`:
     - **Wheel navigation sound:** moving Left/Right to another effect plays `ui_gear_click` once, including wraparound, Force Failure follow-up and Prepare Counter's target wheel. A single-option wheel stays silent because the selection does not change. Enter/Esc, hit-location popup navigation, rendering and AI choices do not play this navigation sound. `DATA/sound_fx.json5` maps it to `DATA/SFX/ui_gear_click.wav` at volume 1.0; the WAV must be present in the runtime DATA/SFX directory. Verify one click per cursor movement in both directions, including wraparound, and no click for a one-option wheel.
     - `Left` / `Right`: cycle options (wrapping). **Right advances alphabetically**, Left goes backward. Both melee and projectile wheels initially select the alphabetically first available effect. The selected label stays centered, so a three-effect wheel initially shows `Bash [ Accidental Injury ] Arise`; moving right shows `Accidental Injury [ Arise ] Bash`. Removed/unavailable effects leave no empty slots. Force Failure's filtered follow-up and restored lists keep the same alphabetical order; cancelling the follow-up retains the existing cursor-on-Force-Failure behavior. Existing close-aimed projectile hit-location prompts are unchanged; if cancelled back to the wheel, Choose Location remains selected.
     - **Full reference order (including future effects):** Accidental Injury → Arise → Bash → Bleed → Blind Opponent → Bypass Armor → Choose Location → Circumvent Parry → Damage Weapon → Disarm Opponent → Enhance Parry → Entangle → Force Failure → Grip → Impale → Marksman → Maximize Damage → Prepare Counter → Rapid Reload → Scar Foe → Select Target → Slip Free → Stun Location → Sunder → Trip Opponent → Withdraw. Prepare Counter, Sunder and Impale are now implemented; the remaining future effects are not enabled by this UI change. Sorting by display name inserts them in this order when implemented. AI priorities and effect execution order are unchanged.
     - **Ordering regression checks:** exercise melee attacker/defender and projectile wheels with three or more eligible effects. Confirm initial alphabetical selection, right/left wrapping and centered labels; repeat after removing picks and entering/cancelling Force Failure's follow-up. Confirm one/two-option wheels work, close-aimed location prompts remain intact, and NPC/auto priorities do not change.
     - `Enter`: commits the highlighted option (or, for **`Choose Location`**, opens `CombatMenuState.ChoosingEffectLocation` — a 24-column `"Hit location"` popup directly above the combat bar listing `Head`, `Chest`, `Abdomen`, `Right Arm`, `Left Arm`, `Right Leg`, `Left Leg`; `Up`/`Down` navigate, `Enter` locks the target location and spends the pick, `Esc` returns to the wheel **without** spending the pick).
     - `Esc` (on the wheel): finishes selection immediately (`FinishEffectSelection`), forfeiting any unspent picks.
3. **NPC & Auto-combat selection (`ChooseEffectsAI` & `PickLocationAI` — `CMB-089`, `CMB-112`)**:
   - Used by all NPCs and by the player while `Auto` combat (`_isAutoCombat`) is enabled.
   - Evaluates this fixed priority order (`GameConsole.CombatLocation.cs:225-240`) and takes the first `levels` eligible entries:
     `Arise → Withdraw → Enhance Parry → Accidental Injury → Circumvent Parry → Bypass Armor → Disarm Opponent → Bleed → Stun Location → Blind Opponent → Trip Opponent → Marksman → Bash → Choose Location → Damage Weapon`. If Force Failure is eligible, AI reserves two picks for it and the first useful opposed effect in this order, then spends any remaining budget normally.
   - **Smart skip guards**:
     - **`Bypass Armor`** is skipped if the target has `0` Armour Points across all 7 hit locations (`!TargetHasAnyArmour(target)`).
     - **`Choose Location`** is skipped if `PickLocationAI(target)` returns `null`. `PickLocationAI` selects: (1) a location currently at **`Serious`** wound severity, preferring **`Right Arm`** (`TargetWeaponHandLocation`) first and otherwise the first `Serious` location in `HitLocations` order; else (2) a uniformly random (`1dN`) unarmoured (`ArmourPoints ≤ 0`) location; else (3) `null` when all 7 locations have armour and none are `Serious`.
4. **Pre-strike execution order & lost-weapon consequences (`ApplyEffects` → `ResolveStrike` — `CMB-113`)**:
   - In melee, `ApplyEffects` runs **synchronously in pick order before `ResolveStrike`**.
   - Before each pick in the loop, `if (IsCombatantDown(ex.Attacker)) break;` aborts any remaining picks if an earlier effect (such as `Accidental Injury`) killed, knocked unconscious, or stunned the attacker; `ResolveStrike` likewise checks `!IsCombatantDown(attacker)`.
   - **Immediate effects** (`Accidental Injury`, `Arise`, `Blind Opponent`, `Damage Weapon`, `Disarm Opponent`, `Trip Opponent`, `Withdraw`) resolve their rolls, item HP damage, status changes, or drops **immediately** inside `ApplyEffects` — even if the attack roll was a `Fail` or `Fumble`.
   - **Strike-modifier effects** (`Bash`, `Bleed`, `Bypass Armor`, `Choose Location`, `Circumvent Parry`, `Enhance Parry`, `Stun Location`) set flags on `MeleeExchange` (`ex.Bash`, `ex.Bleed`, `ex.BypassArmour`, `ex.ChosenLocation`, `ex.ParryBypassed`, `ex.ParryEnhanced`) that only matter if `ResolveStrike` proceeds to `ApplyAttackDamageQueued` (`!IsCombatantDown(attacker) && !ex.HitCancelled && ex.AttackDegree >= Success`).
   - **`WeaponLostConsequences`**: whenever `Damage Weapon` shatters the loser's main-hand weapon (`0 HP`) or `Disarm Opponent` knocks it free:
     - If the loser was the **Attacker**, sets **`ex.HitCancelled = true`** — **the attacker's blow never lands**.
     - If the loser was the **Defender**, sets **`ex.ParryLost = (GetParryTileId(defender) == null)`** — **cancelling the defender's parry** unless they still hold a shield in `ReadyHand`.

#### Summary of Combat Special Effects & supporting rules

| ID | Effect / Rule | Side & Reach | Prerequisites | Mechanical summary | Status | Code Ref |
|---|---|---|---|---|---|---|
| CMB-052 | `Accidental Injury` | Defender (Melee) | Attacker rolled **`Fumble`** | Attacker hits **itself** (`weapon.damage + DamageBonus`, random `d20` location, **armour ignored**), running full wound/death/XP rules | `[IMPL]` | `GameConsole.CombatEffects.cs:380, 572` |
| CMB-053 | `Arise` | Defender (Melee) | Defender is **`prone`** | Immediately removes `"prone"` for **0 AP, 0 SP, no `Athletics` roll** | `[IMPL]` | `GameConsole.CombatEffects.cs:383, 565` |
| CMB-054 | `Bleed` | Attacker (Melee) | Attacking weapon lists `"bleed"` in `combatEffects` | Sets `ex.Bleed`; if `finalDamage > 0`, defender rolls opposed **`Endurance`** vs original attack roll (ties save) or gains `"bleeding"` (`−1` Fatigue/round in combat) | `[IMPL]` | `GameConsole.Fatigue.cs:434-475` |
| CMB-055 | `Blind Opponent` | Defender (Melee) | Defender rolled a **`Critical` parry** | Attacker rolls opposed **`Evade`** vs defender's original Critical parry roll (ties save); on failure, blinded for **`1d3`** of its own turns (**`−25`** Combat Style) | `[IMPL]` | `GameConsole.CombatEffects.cs:389, 613` |
| CMB-056 | `Bypass Armor` | Attacker (Melee & Ranged) | Attacker rolled **`Critical`** | Sets `ignoreArmour = true`: Step 9 Armour Points = **`0`** for that hit only (does not repair damaged protection) (parry & passive ward reductions still apply) | `[IMPL]` | `GameConsole.CombatLocation.cs:122, 205` |
| CMB-057 | `Choose Location` | Attacker (Melee & Ranged) | Melee: any attacker level win; Ranged: **close range for opening/rear shots** or **`Critical`** | Replaces Step 5 `d20` roll with chosen body part (`Head, Chest, Abdomen, Right Arm, Left Arm, Right Leg, Left Leg`) | `[IMPL]` | `GameConsole.CombatLocation.cs:102, 124` |
| CMB-058 | `Circumvent Parry` | Attacker (Melee) | **`Critical`** attack against a **`Success`** parry (`ex.Parried`) | Sets `ex.ParryBypassed = true` (`ex.Parried → false`), skipping Step 7 parry cut & bow-parry wear (Step 8 passive ward can still apply) | `[IMPL]` | `GameConsole.CombatEffects.cs:397`, `CombatLocation.cs:197` |
| CMB-059 | `Damage Weapon` | Either (Melee) | Winner has strike/parry item; loser has non-disarmed main-hand weapon with **`WeaponHP > 0`** | `dealt = max(0, winnerStrikeRoll − loserWeapon.weaponAP)` off per-instance `WeaponHP`; at `0 HP` shatters, drops at feet as `"broken …"`, and triggers `WeaponLostConsequences` | `[IMPL]` | `GameConsole.CombatEffects.cs:399, 444` |
| CMB-060 | `Disarm Opponent` | Either (Melee) | Loser has disarmable main-hand weapon (`!IsAnimal`) & `CanOverpowerGrip` | Opposed `loser CombatStyle + sizeMod` vs winner's original roll (or auto-disarm if `steps ≥ 4`); on loss, weapon flies away and triggers `WeaponLostConsequences` | `[IMPL]` | `GameConsole.CombatEffects.cs:403, 489` |
| CMB-061 | `Enhance Parry` | Defender (Melee) | **`Critical`** parry against a **`Success`** attack (`ex.Parried`) | Sets `ex.ParryEnhanced = true`: Step 7 `rawDamage = 0` **regardless of weapon size difference** | `[IMPL]` | `GameConsole.CombatEffects.cs:405`, `CombatLocation.cs:212` |
| CMB-062 | **Disarm size-step difficulty** | — | `steps = rank(disarmerItem) − rank(victimWeapon)` (`S=0..E=4`, unarmed=`0`, missing=`1`) | Victim's effective `CombatStyle`: `≤−3` Automatic (no roll), `−2` ×2 (Very Easy), `−1` ×1.5 (Easy), `0` unchanged, `+1` ×2/3 (Hard), `+2` ×1/2 (Formidable), `+3` ×1/5 (Herculean), `≥+4` Hopeless (no resistance); round fractions up | `[IMPL]` | `GameConsole.Combat.cs:256-278` |
| CMB-063 | **Disarm grip check** | — | `d = disarmer.STR`, `v = victim.STR` | Offered & resolved only when **`2 × d ≥ v`** (including counter disarms) | `[IMPL]` | `GameConsole.Combat.cs:249-254` |
| CMB-064 | **NPC equipment recovery** | — | Non-animal NPC with a functional hand and no weapon, or no shield | Routes to the nearest reachable ground weapon; without a shield it may pick up a visible dropped shield, including `improvisedShield` only when NPC STR ≥ 15. A real weapon is prioritized when the NPC needs both; otherwise the improvised shield is equipped as a shield, not as its weapon. Movement costs `1 AP` per step, pickup costs `2 AP` and `1 SP`; ground piles are searched by item instance | `[IMPL]` | `TryNpcRearm`, `NpcCanSeeItem` | `GameConsole.CombatEffects.cs` |
| CMB-126 | **NPC target selection** | NPC combat AI | First target is the closest eligible enemy; retain it unless another target dealt a larger single hit, or a larger-SIZ enemy NPC is within 2 tiles. A melee NPC whose target is stunned or disarmed switches to a nearby (≤2 tiles), armed, non-stunned enemy if one exists; otherwise it keeps attacking that target. Prone alone never causes disengagement. | `[IMPL]` | `ChooseNpcCombatTarget`, `RecordThreatDamage` | `GameConsole.Combat.cs` |
| CMB-127 | **NPC fatigue retreat** | Hostile NPC | Only at `Debilitated` fatigue does a hostile attempt Withdraw and head to its saved routine start; it enters Alert only after fatigue recovers to `Wearied`, then resumes approaching. The encounter ends for both sides once all enemies exceed the start-distance threshold. | `[IMPL]` | `RunNpcCombatTurn`, `ReturnDisplacedCombatantsToArea`, `UpdateNpcAwareness` | `GameConsole.Combat.cs`, `GameConsole.NpcAwareness.cs` |
| CMB-128 | **Ally tactical Withdraw** | `playerAlly` NPC | Withdraw is not a panic response: an ally may use it only when another active enemy on the ally's own level exists within two tiles of its current target's distance; with one local enemy, tactical target-selection/retreat rules are skipped. Both enemy counting and distance comparisons exclude other floors; a stale current opponent on another level disallows tactical Withdraw. | `[IMPL]` | `ShouldAllyWithdrawTactically`, `ChooseEffectsAI` | `GameConsole.CombatEffects.cs` |
| CMB-129 | **NPC swimming and pursuit** | Hostile NPC | Shallow water requires effective Swim >35%; deep/very deep requires >55% and carried equipment below `((STR+CON)/2) × 1000g`. Animals count as carrying no equipment. Ranged NPCs may shoot from land or shallow water. A blocked pursuit enters stationary Alert for 300 game actions, then returns to its start and re-engages if it detects a target en route. | `[IMPL]` | `CanNpcEnterWaterDepth`, `MoveHostileNpcTowardPlayer`, `StartNpcBlockedPursuitAlert` | `GameConsole.Combat.cs`, `GameConsole.NpcAwareness.cs`, `GameConsole.Ranged.cs` |
| CMB-130 | **Outmanoeuvre vs prone** | Player melee action | A prone target remains a valid Outmanoeuvre target; the acting combatant’s Evade skill receives Easy (+50%, e.g. 44% → 66%) for the opposed roll. | `[IMPL]` | `HandleCombatInput` Outmanoeuvre resolution | `GameConsole.Combat.cs` |
| CMB-131 | **Ready-hand shield attack when Weapon Hand is empty** | Player/NPC melee | If there is no wielded melee weapon and `WeaponHand` is empty (or unusable), an equipped Ready-hand `shield` or `improvisedShield` is used as the attack item. Its own `Damage` expression is rolled; a weapon in the Ready hand takes precedence. This lets the attacker select and strike melee targets with the shield. | `[IMPL]` | `GetAttackWeaponTileId`, `ApplyAttackDamageQueued` | `GameConsole.Hands.cs`, `GameConsole.Combat.cs` |
| CMB-132 | **Continuous attack-target cursor movement** | Player combat target selection | Cursor movement across visible tiles is independent of melee strike eligibility, so invalid intermediate cells do not trap the cursor. Normal melee attacks are range-checked when Enter is pressed; Outmanoeuvre selection remains based on engagement. L-size non-shield weapons and Outmanoeuvre may navigate up to two tiles. | `[IMPL]` | `IsValidAttackCursorTile`, `ResolveAttackAtCursor` | `GameConsole.Combat.cs` |
| CMB-133 | Combat sound: shield Bash uses `shield_bash`; weapon Bash with `combatEffects: ["bash"]` uses `bluntweapon_bash`; a shield parrying a non-ranged attack chooses randomly from the five `shield_weapon_hit` clips. | `[IMPL]` | `ApplyBash`, `ResolveParrySoundId` | `GameConsole.CombatEffects.cs`, `GameConsole.CombatSound.cs`, `DATA/sound_fx.json5` |
| CMB-134 | `Stun Location` | Attacker (Melee & Projectile) | Launch/strike weapon lists `stunLocation`; final injury > 0; target alive | Opposed Endurance vs original attack roll (ties resist); on loss, limb/head disabled for damage own-turn completions, or torso loses 14% MaxSP | `[IMPL]` | `GameConsole.CombatStunLocation.cs`, `ApplyAttackDamageQueued` |
| CMB-135 | `Trip Opponent` | Either (Melee) | Target standing; winner has an actual original attack/parry roll | Target's highest fatigue-adjusted Brawn/Evade/Acrobatics opposes winner's original roll (ties resist); on loss add prone immediately; defensive Trip cancels the tripped attacker’s incoming strike | `[IMPL]` | `GetAvailableEffects`, `ApplyTripOpponent` |
| CMB-136 | `Marksman` | Attacker (Projectile) | Launch weaponType starts with `ranged`; projectile not evaded; Choose Location unavailable | Choose a neighbouring hit location relative to the original d20 location, not an arbitrary location | `[IMPL]` | `GetProjectileEffects`, `MarksmanAdjacentLocations` |
| CMB-137 | `Force Failure` | Either (Melee) | Opponent fumbled, ≥2 levels and an eligible opposed effect | Costs one pick plus a mandatory second pick for Bleed, Blind Opponent, Disarm Opponent, Stun Location or Trip Opponent; that resistance fails without rolling | `[IMPL]` | `CompleteExchange`, `CommitEffectPick`, `ApplyEffects` |
| CMB-109 | **Melee `LevelsWon` matrix** | Melee | Every melee exchange (`CompleteExchange`) | Unrolled defence = `Fail`; `≥ Success` uses `DegreeRank(atk) − DegreeRank(def)`; both `< Success` = `0` except `Fumble` vs `Fail` = `1` level for the `Fail` side | `[IMPL]` | `GameConsole.CombatEffects.cs:111-118, 349` |
| CMB-110 | **Ranged levels of success** | Ranged | Non-evaded projectile hit (`LandProjectile`) | Compares `px.AttackDegree` vs `Fail` (`Success = 1`, `Critical = 2`); pool contains eligible Marksman, Stun Location, Bypass Armor (Crit) and Choose Location (close opening/rear shot or Crit) | `[IMPL]` | `GameConsole.CombatLocation.cs:118-174` |
| CMB-111 | **Effect wheel UI & pick uniqueness** | Player UI | `!_isAutoCombat` & `options.Count > 0` | `levels-limited picks (Prepare Counter may repeat); `Left/Right` browse, `Enter` commits & removes option (max 1× each), `Esc` finishes early; `Choose Location` opens 7-part upward menu | `[IMPL]` | `GameConsole.CombatLocation.cs:245-360` |
| CMB-112 | **AI skip guards & `PickLocationAI`** | AI / Auto | `ChooseEffectsAI` | Priority `CMB-089`, skipping `Bypass Armor` when target has `0 AP` everywhere and `Choose Location` unless target has a `Serious` part (`Right Arm` first) or a `0 AP` part | `[IMPL]` | `GameConsole.CombatLocation.cs:78-95, 225-239` |
| CMB-113 | **Pre-strike effect execution** | Melee | `ApplyEffects` before `ResolveStrike` | Runs in pick order; halts if `IsCombatantDown(attacker)`; losing main-hand weapon cancels attacker strike (`HitCancelled`) or unshielded defender parry (`ParryLost`) | `[IMPL]` | `GameConsole.CombatEffects.cs:276, 415-442` |
| CMB-114 | **Disarm throw distance & landing** | Melee | Failed disarm save or `Hopeless` | `distance = floor(max(0, roll(winner.DamageBonus)) × 1.2)`; random `1d8` dir (`distance` cardinal, `floor(distance/1.5)` diagonal), stopping before walls/closed doors or deep water (`depth ≥ 2`) | `[IMPL]` | `GameConsole.CombatEffects.cs:521-535, 640-662` |
| CMB-115 | **Weapon `combatEffects` tags** | Data | `DATA/tiles.json5` `combatEffects` | `"bleed"`, `"bash"`, `"stunLocation"` and `"impale"` are live; Sunder uses Two-handed eligibility rather than its legacy tag | `[IMPL]` | `GameConsole.Fatigue.cs:718-727`, `tiles.json5` |
| CMB-116 | `Bash` | Attacker (Melee) | `defender.SIZ ≤ attacker.SIZ × 2` AND (`"bash"` weapon, equipped `"shield"`, or `WeaponHand` `"improvisedShield"`) | Knocks target away from attacker (`1` tile per `3` raw dmg w/ shield or `1` per `5` w/ `"bash"` weapon, `1.5` diagonal cost); if a real shield slams the target into a wall, adds `1d6` damage to Chest (other Bash tools add `1d4` to Chest); wall impact drains `−14%` Stamina; Hard `max(Acrobatics, Athletics)` check (`ceil(×2/3)`) or `"prone"` & `−14%` Stamina if forced into `object_immovable` | `[IMPL]` | `GameConsole.CombatEffects.cs:388, 444-785`, `Combat.cs:1245-1430` |
| CMB-117 | **Bash wall-slam & `object_immovable` balance roll** | Melee | `Bash` active on strike (`ApplyAttackDamageQueued`) | Back-to-wall (`type: "wall"` behind target): `0` move; real-shield Bash applies separate `1d6` damage to the Chest pool, while other Bash tools apply separate `1d4` damage to Chest; if not down, target loses **`14%` Stamina (`0.14 × MaxSP`)**; `type: "object_immovable"` at target's back or along knockback trajectory: stops on preceding tile and rolls `d100` vs `ceil(max(Acrobatics, Athletics) × 2/3)` (`< Success` → **`"prone"` + `−14%` Stamina**) | `[IMPL]` | `GameConsole.CombatEffects.cs:573-785`, `Combat.cs:1325-1430` |

---

#### How each Combat Special Effect works in detail

##### 1. `Accidental Injury` (`CMB-052`) — Defensive, Melee only
- **When offered**: Winner is the **Defender** and `ex.AttackDegree == RollDegree.Fumble` (`99–100`, or `100` at effective skill `≥ 100`). Because an unrolled defence counts as `Fail` (`CMB-109`), the defender wins at least `1` level on every attacker Fumble **even without parrying or holding a weapon** (`2` levels on a `Success` parry, `3` on a `Critical` parry).
- **Resolution (`ApplyAccidentalInjury`, `GameConsole.CombatEffects.cs:572-611`)**:
  1. Rolls the **attacker's own strike damage** via `RollStrikeDamage(attacker)`: `weapon.damage + DamageBonus` (`"1d3"` fallback if unarmed; `0` weapon roll if the attacker's main-hand weapon is broken; `+0` bonus if `dmgMod: "no"`).
  2. Rolls a random `d20` hit location on **the attacker** (`CombatMath.RollHitLocation`).
  3. **Ignores all armour, parry, and ward reductions** (`finalDamage = Math.Max(0, raw)`), spawns a floating damage number on the attacker's tile, and plays the hit sound.
  4. If `finalDamage > 0`, applies HP loss (`ApplyDamageToPool`), full wound consequences (`ProcessWoundConsequences(attacker, attacker, …)` — `1d3`-round stun on Serious/Major, dropped hand item/prone on a failed Serious limb resistance or a Major limb wound, opposed `Endurance` vs the attacker's own fumbled `AttackRoll` on Serious torso / Major limb, unconditional death on Major torso), and **`AwardExperienceIfMajorWound(winner, attacker)`** (granting the player full XP if an enemy maims or kills itself).
- **Interactions**: Runs inside `ApplyEffects`. If the self-inflicted wound kills, knocks unconscious, or stuns the attacker (`IsCombatantDown(ex.Attacker)`), any remaining defender picks abort (`break`) and `ResolveStrike` skips the attack.

##### 2. `Arise` (`CMB-053`) — Defensive, Melee only
- **When offered**: Winner is the **Defender** and `IsProne(winner)` is `true` (`"prone"` status active). While prone, a combatant cannot attack or jump (`CMB-075`), **can still parry**, and can also earn `Arise` passively if an attacker fumbles against them.
- **Resolution (`ApplyArise`, `GameConsole.CombatEffects.cs:565-569`)**: Immediately removes `"prone"` (`RemoveEffect(winner, "prone")`) and logs `"uses the opening to scramble back to your/their feet!"`.
- **Interactions**: Saves **`RegainFootingApCost = 2 AP`**, **`1 × AWF` Stamina**, and bypasses the **`Athletics` check** (which can otherwise fail and leave the character prone for the rest of their turn). Ranked **#1** in `ChooseEffectsAI`.

##### 3. `Bash` (`CMB-116`, `CMB-117`) — Offensive, Melee only
- **When offered (`GetAvailableEffects`, `CanBashBySize`, `CanUseBash`)**:
  1. Winner is the **Attacker** (`!winnerIsDefender`).
  2. **SIZ gate (`CanBashBySize`)**: Target's `SIZ` is **at most `2×` the attacker's `SIZ`**:
     ```
     defender.SIZ <= attacker.SIZ * 2
     ```
     *(e.g. a `SIZ 12` character can Bash enemies up to `SIZ 24`, and cannot Bash a `SIZ 25` enemy).*
  3. **Equipment gate (`TryGetBashDamagePerTile`)** — at least one of:
     - **`improvisedShield` in `WeaponHand`** (`HasWeaponHandImprovisedShield` — `item_chair_wooden`, `item_chair_wooden_mirrored`, `item_stool_wooden`, requiring usable `WeaponHand`; an `improvisedShield` in `ReadyHand` does **not** grant `Bash`) → **`3` raw damage per tile**.
     - **Equipped `itemType: "shield"`** (`HasEquippedRealShield` — e.g. `shield_heater` in `ReadyHand` with `Left Arm > 0` or in `WeaponHand` with usable `WeaponHand`; if `WeaponHand` is empty, `GetAttackWeaponTileId` falls back to the Ready-hand shield per `CMB-131`, so the strike rolls the shield's own `damage`, e.g. `1d4`) → **`3` raw damage per tile** *(takes precedence over `"bash"` weapon if both are equipped)*.
     - **Striking weapon with `"bash"` in `combatEffects`** (`AttackerHasCombatEffect(attacker, "bash")` — `mace`, `sword_wooden`) → **`5` raw damage per tile**.
- **Resolution (`ApplyBash` → `ApplyAttackDamageQueued` → `ExecuteBashKnockback` / `ResolveBashImmovableObstacleCheck`)**:
  1. **Push direction**: `(dx, dy) = (sign(defX − atkX), sign(defY − atkY))` — pushes straight away from the attacker (cardinal or diagonal, e.g. an opponent standing `NE` of the attacker is bashed in the `NE` direction `(+1, −1)`).
  2. **Standing back to a wall (`IsBashWallBlockingStep`, `DrainBashStamina`, `CMB-117`)**:
     - If the tile immediately behind the recipient `(defX + dx, defY + dy)` is a `type: "wall"` tile (or both orthogonal corner tiles are walls on a diagonal push), the recipient **does not move**. A Bash using a real `itemType: "shield"` applies an additional **`1d6` directly to the Chest pool**; other Bash tools apply an additional **`1d4` directly to Chest**. If not dead or unconscious, the recipient suffers a **`−14%` Stamina drain** (`SpendStamina(defender, MaxSP × 0.14)`, updating Fatigue if crossing into a lower Stamina band and clamping at `0%` / `Incapacitated`).
  3. **Knockback distance (prior to parry, ward & armour)**:
     - Uses `rawTotal = weaponRoll + bonusRoll` (**including `DamageBonus`**, before any parry, ward, or armour subtraction):
       ```
       cardinalTiles = max(0, rawTotal) / pointsPerTile     // 3 for shield/improvisedShield, 5 for "bash" weapon
       maxTiles      = cardinalTiles <= 0 ? 0
                     : (diagonal ? max(1, floor(cardinalTiles / 1.5)) : cardinalTiles)
       ```
       matching the `1.5` diagonal movement-cost rule (`GetMaxTilesForDirection` / `GetJumpMaxDistanceForDirection`). Because `rawTotal` is pre-reduction, knockback still occurs even when armour or parry reduces `finalDamage` to `0`.
  4. **Step-by-step trajectory & `type: "object_immovable"` check (`IsBashImmovableBlockingStep`, `ExecuteBashKnockback`, `ResolveBashImmovableObstacleCheck`, `CMB-117`)**:
     - Steps `1..maxTiles` along `(dx, dy)`, stopping before walls, closed doors, narrow doors for huge/giant creatures, containers/shelves, or occupied tiles (`NpcTile` / player).
     - If there is a `type: "object_immovable"` tile (tables, barrels, stone fences, bushes, fireplaces, etc.) **immediately at the recipient's back** (checked even if `maxTiles == 0`) or **anywhere along the knockback path** (e.g. bashed up to `3` tiles and a barrel sits on the `2nd` tile, so the recipient moves `1` tile and stops in front of the barrel), the recipient stops on the preceding tile and (if not dead/unconscious) must pass a **Hard skill check** using `max(Acrobatics, Athletics)` (both fatigue-adjusted; NPC `Athletics` falls back to `STR + DEX` when unlisted):
       ```
       baseSkill = max(Acrobatics, Athletics)
       hardSkill = ceil(baseSkill * 2 / 3)      // reduced by one-third (e.g. 40% -> 40 - 13 = 27%)
       ```
       Rolling `d100` via `RollCombatDegree(hardSkill)`: on `≥ Success` (e.g. `14` vs `27%`) the recipient stays standing with no extra Stamina loss; on `< Success` (e.g. `28` vs `27%`) the recipient becomes **`"prone"`** **and suffers a `−14%` Stamina drain** (`SpendStamina(defender, MaxSP × 0.14)`).

##### 4. `Bleed` (`CMB-054`) — Offensive, Melee only
- **When offered**: Winner is the **Attacker** and the weapon actually used for the strike (`GetAttackWeaponTileId(winner)`) includes `"bleed"` in its `DATA/tiles.json5` `combatEffects` list (`AttackerHasCombatEffect(winner, "bleed")`).
  - **Shipped tiles with `"bleed"`**: `sword_short` (*Short Sword*), `sword_long` (*Long Sword*), `axe_battle` (*Battleaxe*), and `goose_beak` (*Goose* natural weapon). Never offered on ranged shots.
- **Resolution (`ApplyBleed` → `ApplyAttackDamageQueued` → `TryStartBleeding`, `GameConsole.Fatigue.cs:434-475`, `GameConsole.Combat.cs:1045-1046`)**:
  1. `ApplyBleed` sets `ex.Bleed = true`.
  2. **Damage & state gates**: `TryStartBleeding` runs **only** if the strike hits (`AttackDegree >= Success`, not cancelled), deals **`finalDamage > 0` after parry, ward, and armour**, and the defender is neither already `"bleeding"` nor dead. If armour/parry/ward absorbs all damage, `Bleed` does nothing.
  3. **Opposed resistance roll**: Defender rolls `d100` against effective **`Endurance`** (fatigue-scaled) in an Opposed Roll (`CombatMath.CompareOpposed`) against the attacker's **original `AttackRoll`** vs `GetEffectiveCombatSkill(attacker)`. **Ties favour the defender (`cmp >= 0`)**.
  4. **Ongoing effect (`cmp < 0`)**: Adds `"bleeding"`, resets `BleedActions = 0`, clears `BleedStoppedDay = null`, and inflicts **+1 Fatigue level** (tracked in `BloodLossFatigue`, pulling Stamina down to `zone_lowest + 10%`: `85 / 70 / 55 / 35 / 22 / 11 / 0%` — see **§4.7**) at the **start of every combat round** (`TickBleeding`) — or every `max(20, 120 / max(1, HealingRate))` actions outside combat — all the way to **`Dead` (`9`)** until stopped (e.g. by drinking a Healing Potion).

##### 5. `Blind Opponent` (`CMB-055`) — Defensive, Melee only
- **When offered**: Winner is the **Defender**, `ex.DefenceRolled == true`, and `ex.DefenceDegree == RollDegree.Critical` (a Critical parry against a `Success`, `Fail`, or `Fumble` attack; if the attack was also `Critical`, `LevelsWon = 0`).
- **Resolution (`ApplyBlindOpponent`, `GameConsole.CombatEffects.cs:613-636`)**:
  1. **Opposed resistance roll**: The **attacker** rolls `d100` against effective **`Evade`** (fatigue-scaled) in an Opposed Roll against the defender's **original Critical parry roll** (`ex.DefenceRoll` vs `ex.DefenceSkill`). **Ties favour the attacker (`cmp >= 0`)** — because the defender rolled a `Critical`, the attacker must roll a **Critical `Evade`** with an equal or higher `d100` value (`GLB-028`) to resist.
  2. **Duration & tick bookkeeping**: On failed resistance, roll and store exactly `1d3` Turns. Shared versioned Active/Reactive Turn completion ticks blindness once, including Parry, Evade and explicit Skip (melee or projectile). The application Turn does not consume the newly applied duration; no `+1` compensation is stored. Re-blinding replaces the remaining duration, without stacking. Prepared-counter blindness uses the same application path. No completed Turn means no tick; AP spent is not the number of ticks. All blindness clears at combat boundaries.
  3. **Penalty (`BlindSkillPenalty = 25`)**: Subtracts a flat **`−25`** from `CombatStyleValue` **before** multiplicative Fatigue scaling (`GetEffectiveCombatSkill`), penalizing melee attacks, parries, and bow shots, and appends `" (blinded)"` to combat roll logs. Map FOV rendering is unaffected.

##### 6. `Bypass Armor` (`CMB-056`) — Offensive, Melee & Ranged
- **When offered**: Winner is the **Attacker** and `AttackDegree == RollDegree.Critical` (both melee and non-evaded ranged shots).
- **Resolution (`ApplyBypassArmor` / `LandProjectileWithEffects` → `ApplyAttackDamageQueued`)**:
  - Sets `ex.BypassArmour = true` (melee) or `ignoreArmour = true` (ranged).
  - In Step 9 (`GameConsole.Combat.cs:985-987`), forces `armour = 0` at the struck location regardless of worn gear or NPC `ArmourPoints`, logging `"armour bypassed"`.
- **Interactions & edge cases**:
  - Bypasses **Armour Points (Step 9) only** — Step 7 **Parry** reduction and Step 8 passive **Ward** reduction still apply normally! Against a `Success` parry (`LevelsWon(Critical, Success) = 1`), `Circumvent Parry` is needed to slip past an equal/larger parrying weapon; against a `Fail`/skipped defence (`LevelsWon = 2`), a Critical attacker can combine **`Bypass Armor` + `Choose Location`** (or `+ Bleed`) on the same blow.
  - `ChooseEffectsAI` skips `Bypass Armor` if the target has `0 AP` on all 7 locations (`!TargetHasAnyArmour`).

##### 7. `Choose Location` (`CMB-057`) — Offensive, Melee & Ranged
- **When offered**:
  - **Melee**: Whenever the **Attacker** wins `≥ 1` level of success (`!winnerIsDefender`). *(Quirk: if the attacker missed with `Fail` and the defender fumbled a parry, `Choose Location` appears in the wheel, though `ResolveStrike` still logs a miss because `AttackDegree < Success`.)*
  - **Ranged**: non-evaded hit within the launch weapon’s close range on an opening/rear shot (`IsCloseAimedProjectile`), or Critical at any legal range.
- **Resolution (`ApplyChooseLocation` / `LandProjectileWithEffects` → `ApplyAttackDamageQueued`)**:
  - **Player**: Selects any of the 7 hit locations (`Head`, `Chest`, `Abdomen`, `Right Arm`, `Left Arm`, `Right Leg`, `Left Leg`) from the upward popup (`CMB-111`).
  - **NPC / Auto (`PickLocationAI`)**: Targets `Right Arm` if already `Serious`, else the first `Serious` location, else a random `0 AP` location (or declines the effect if none exist — `CMB-112`).
  - In Step 5 (`GameConsole.Combat.cs:948-956`), overrides the `d20` roll by matching `forcedLocation` against `CombatMath.RollHitLocation(1..20)` and logs `"Hit location: <Location> (chosen)"`.
- **Interactions**: Does **not** bypass passive **Ward Location** (Step 8) — aiming at a body part covered by the defender's shield/ward item still strikes that ward unless parried.

##### 8. `Circumvent Parry` (`CMB-058`) — Offensive, Melee only
- **When offered**: Winner is the **Attacker**, `ex.AttackDegree == RollDegree.Critical`, **and** `ex.Parried == true` — which happens **only** when **`Attack = Critical` and `Defence = Success`** (`1` level won).
- **Resolution (`ApplyCircumventParry`, `GameConsole.CombatLocation.cs:197-202`)**:
  - Sets `ex.ParryBypassed = true`, flipping `ex.Parried` to **`false`**.
  - Skips Step 7 parry damage reduction completely (even against a larger weapon or shield) and skips `ApplyParryItemWear` (a parrying bow is slipped past rather than hit).
  - Because `parried` is now `false` in `ApplyAttackDamageQueued`, **Step 8 passive Ward (`!parried && IsLocationWarded`) becomes eligible again** if the blow lands on a warded location.

##### 9. `Damage Weapon` (`CMB-059`) — Offensive or Defensive (`Either`), Melee only
- **When offered (`GetAvailableEffects`, `GameConsole.CombatEffects.cs:399-401`)**:
  1. Winner has a strike/parry item (`GetAttackWeaponTileId(winner) != null` for attacker, `GetParryTileId(winner) != null` for defender — an **unarmed** combatant has `null` and cannot use `Damage Weapon`, whereas a defender parrying with a **shield** can).
  2. Loser is not disarmed (`!IsDisarmed(loser)`) and holds a **main-hand** weapon (`GetMainHandTileId(loser)`) whose current per-instance `WeaponHP` is **`> 0`**. Weapons with no `weaponHP` in `tiles.json5` (animal natural weapons like `wolf_bite`, `goose_beak`), already-broken `0 HP` weapons, and off-hand items/shields in `ReadyHand` cannot be targeted.
- **Resolution (`ApplyDamageWeapon`, `GameConsole.CombatEffects.cs:444-487`)**:
  1. Winner rolls strike damage for **the item they used**: `item.damage` (`"1d3"` fallback — used when a defender parries with a shield, since shields define no `damage` field; `0` if broken main-hand weapon) `+ winner.DamageBonus` (`+0` if `dmgMod: "no"`).
  2. Subtracts the loser weapon's **`weaponAP`**:
     ```
     dealt = max(0, itemRoll + bonusRoll − loserWeapon.weaponAP)
     ```
  3. If `dealt == 0`, logs `"The <weapon> shrugs off the blow."` Otherwise updates `_player.WeaponHp[key]` (`key = item.InstanceId` for player items, `"npc:" + npc.InstanceId` for NPCs) to `now = max(0, curHp − dealt)`.
  4. **At `now == 0` (shattered)**:
     - Drops the broken weapon on **the loser's own tile** (`DropWeaponAt(loser, lx, ly)`), preserving `0 HP` in `_player.WeaponHp` so its display name becomes `"broken <name>"` (`GetItemDisplayName`); if re-equipped, its weapon die rolls `0` (`CMB-036`) and it cannot parry (`GetParryTileId` ignores broken main-hand weapons).
     - Triggers **`WeaponLostConsequences` (`CMB-113`)**: cancels the strike (`ex.HitCancelled = true`) if the loser was the attacker, or removes the parry (`ex.ParryLost = true`) if the loser was an unshielded defender.

##### 10. `Disarm Opponent` (`CMB-060`, `CMB-062`–`CMB-064`, `CMB-114`) — Offensive or Defensive (`Either`), Melee only

- **Drop sound:** a successful Disarm that places the weapon on the ground queues the dropped weapon’s existing `dropSound` from `tiles.json5`, resolved through `sfx` in `sound_fx.json5` (e.g. `dropSound: "mace_drop"`). Applies to player and NPC victims, and offensive/defensive Disarm. Resisted/ineligible disarms, natural weapons and missing drop sounds remain silent. Other forced-drop causes are unchanged. No separate Disarm sound setting is needed.
- **Sound regression checks:** disarm a mace from player/NPC hands onto empty ground and an existing pile; hear `mace_drop` once per successful drop. Verify resisted disarms and weapons without `dropSound` stay silent, and ordinary inventory-drop audio still plays once.
- **When offered (`GetAvailableEffects`, `GameConsole.CombatEffects.cs:403-404`)**:
  1. **`HasDisarmableWeapon(loser)`**: Loser is **not an animal** (`bodyType != "animal"`), **not already disarmed**, and holds a `WeaponHand` / `WeaponTileId` item with `itemType == "weapon"` (shields and Ready-hand off-hand weapons are not targeted).
  2. **Grip check (`CanOverpowerGrip`, `CMB-063`, `GameConsole.Combat.cs:249-254`)**: Using `d = disarmer.STR` and `v = victim.STR`:
     ```
     2 × d >= v
     ```
     (e.g. `STR 8` disarms up to `STR 16`; `STR 10` up to `STR 20`; `STR 12` up to `STR 24`). Even an **unarmed** combatant can choose `Disarm Opponent` if this `STR` gate passes.
- **Resolution (`ApplyDisarmOpponent`, `GameConsole.CombatEffects.cs:489-536`)**:
  1. **Weapon size-step modifier (`TryGetDisarmDifficulty`, `CMB-062`)**: Compare `steps = rank(disarmerItem) − rank(victimWeapon)` where `S = 0, M = 1, L = 2, H = 3, E = 4` (tile with no `weaponSize` = `M (1)`; unarmed / `null` item = `S (0)`):

     | `steps` (`disarmer − victim`) | Resister's grade | Resistance skill |
     |---|---|---|
     | `≤ −3` | Automatic | No roll; keeps weapon |
     | `−2` | Very Easy | Double effective skill |
     | `−1` | Easy | Effective skill × 1.5 |
     | `0` | Standard | Unchanged |
     | `+1` | Hard | Effective skill × 2/3 |
     | `+2` | Formidable | Effective skill / 2 |
     | `+3` | Herculean | Effective skill / 5 |
     | `≥ +4` | Hopeless | No resistance attempt; disarmed |

  2. **Opposed resistance roll**: Only the character resisting Disarm receives the size grade, regardless of their original attack/defence role. Fractional skills round up. The disarmer's original attack/parry roll and skill remain unchanged. Existing head-stun/embedded-weapon skill floors still apply. The victim rolls Combat Style against that original roll, with ties favouring the victim (`cmp >= 0`). Automatic/Hopeless do not roll. Force Failure and prepared-counter forced resistance failure override Automatic, preserving their existing guaranteed-failure rule. The twice-STR eligibility limit applies to counter disarms too.
  3. **Throw distance & landing (`FindDisarmLandingTile`, `CMB-114`)**: On a failed resistance roll (or `Hopeless`):
     - Rolls the **disarmer's** `DamageBonus` (`DamageBonusExprFor(winner, null)`): `distance = floor(max(0, bonusRoll) × 1.2)` (`0` when `DamageBonus` is `+0` or negative, dropping the weapon at the victim's feet).
     - Picks a random `1d8` direction (`distance` tiles cardinal, `floor(distance / 1.5)` tiles diagonal) and steps outward from the victim's tile, stopping short of map edges, walls/closed doors (`!IsCellPassableForDrop`), or deep/very-deep water (`GetWaterDepth >= 2`; shallow water `1` is allowed).
     - Drops the weapon on that tile (`DropWeaponAt`) and runs **`WeaponLostConsequences` (`CMB-113`)** (`HitCancelled = true` if attacker lost weapon; `ParryLost = true` if unshielded defender lost weapon).
  4. **Re-arming (`CMB-064`)**:
     - **Player**: Picks up / re-equips manually via Loot/Inventory (`CombatItemActionCost = 2 AP`, `1` SP floor pickup).
     - **NPC (`TryNpcRearm`)**: Tracks `_npcDroppedWeapons[npc.InstanceId]`. On its turn, if the weapon is still intact (`!IsBrokenItem`) and still on that ground tile, walks toward a reachable adjacent tile (`1 AP` per move, or an opposed outmanoeuvre when engagement prevents walking) and spends **`NpcRearmApCost = 2 AP`** + **`1` SP** (`StaminaBaseTakeFloorCost`) to re-equip (`Disarmed = false`); if someone else took the weapon, the weapon broke, or no path exists, the NPC abandons it and fights unarmed (`1d3`).

##### 11. `Enhance Parry` (`CMB-061`) — Defensive, Melee only
- **When offered**: Winner is the **Defender**, `ex.DefenceRolled == true`, `ex.DefenceDegree == RollDegree.Critical`, `ex.AttackDegree >= RollDegree.Success`, and `ex.Parried == true` — which occurs **exclusively** when **`Attack = Success` and `Defence = Critical`** (`1` defender level).
- **Resolution (`ApplyEnhanceParry` → `ApplyAttackDamageQueued`, `GameConsole.CombatLocation.cs:212-217`, `GameConsole.Combat.cs:959-963`)**:
  - Sets `ex.ParryEnhanced = true` (`fullDeflect = true`).
  - Overrides Step 7's weapon-size cut (`CMB-037`): whereas an ordinary parry only halves damage against a weapon `1` size larger (`sizeDiff == 1`) and stops **zero** damage against a weapon `≥ 2` sizes larger (`sizeDiff >= 2`), **`Enhance Parry` sets `rawDamage = 0` regardless of weapon sizes** and logs `"(parried, force deflected)"`.
- **Tactical & AI note**: When the defender's parry item is already **≥ the attacker's weapon size** (`sizeDiff <= 0`), an ordinary parry **already** reduces `rawDamage` to `0` (`CMB-037`), so picking `Enhance Parry` adds no extra protection — a manual player should pick `Blind Opponent`, `Disarm Opponent`, or `Damage Weapon` instead. AI now skips Enhance Parry when its ordinary successful parry already fully blocks damage (`sizeDiff <= 0`). Manual eligibility is unchanged.

---

#### Weapon `combatEffects` tags in `DATA/tiles.json5` (`CMB-115`, `DSC-06`)

Seven weapon/creature tiles in `DATA/tiles.json5` declare a `combatEffects` array, parsed into `TileDefinition.CombatEffects`. **`"bleed"`**, **`"bash"`**, and **`"stunLocation"`** are wired to special effects in C#:

| Tag | Status | Effect in code | Tiles declaring this tag in `DATA/tiles.json5` |
|---|---|---|---|
| `bleed` | `[IMPL]` | Unlocks **`Bleed`** (`CMB-054`) on melee attacks | `sword_short`, `sword_long`, `axe_battle`, `goose_beak` |
| `bash` | `[IMPL]` | Unlocks **`Bash`** (`CMB-116`, `1` tile / `5` raw damage) on melee attacks *(shields & `WeaponHand` improvised shields also unlock `Bash` at `1` tile / `3` raw damage)* | `sword_wooden`, `mace` |
| `impale` | `[IMPL]` | Double weapon roll; injuring melee hits embed the actual weapon (section 19 below) | `sword_short`, `sword_long`, `bow_short` |
| `stunLocation` | `[IMPL]` | Unlocks Stun Location on melee/projectile hits (`CMB-134`); requires damage penetrating parry/ward/armour | `mace`, `oswins_silver_hammer` |
| `sunder` | `[UNUSED]` | Parsed only — no caller (`DSC-06`, `OQ-11`) | `axe_battle` |

##### 12. `Withdraw` (`CMB-121`) — Defensive, Melee only
- **When offered**: The **Defender** wins at least one level of success and is currently Engaged with the attacker (`IsEngagedWith`).
- **Resolution**: The defender breaks off engagement with that particular opponent and chooses **Walk** or **Run**. They must leave that opponent’s reach; no step may move closer. Normal movement pathing and Fatigue-adjusted MovementRate budgets apply. It costs no AP, but the movement spends the standard per-tile Stamina cost. If another opponent still Engages the defender, Run is not available and the Walk is limited to one step that preserves that other engagement. NPC defenders choose a legal move away from the attacker automatically.
- **Interaction**: Engagement is otherwise recalculated from positions and weapon reach; Withdraw does not create a permanent escape flag. The attacker may re-engage by moving back into reach.

##### 13. `Stun Location` (`CMB-134`) — Offensive, Melee & Projectile
- **Unlock:** `combatEffects: ["stunLocation"]` on the weapon used, currently `mace` and `oswins_silver_hammer`. No Critical is required. A selected effect only attempts resistance after **positive final damage**, after parry/ward/armour and wound consequences. Dead targets are ignored. It does not bypass armour or guarantee a stun.
- **Resistance:** fresh d100 using fatigue-adjusted Endurance against the attacker's **original attack roll and effective skill**. `CompareOpposed >= 0` saves, including ties/both failures. Force Failure may suppress this resistance in melee, but never removes the positive-injury requirement.
- **Arm:** disable the struck arm for `finalDamage` of the victim's completed Active/Reactive turns and drop its held item. Existing real-shield strap rules still apply: real shields remain equipped but cannot be used on an incapacitated arm. The opposite healthy hand can still be used under normal hand/off-hand rules.
- **Leg:** disable the struck leg for the same duration. One disabled leg halves MovementRate (integer division); two give zero movement. Jumping with either incapacitated leg is blocked. The effect itself does **not** automatically add prone; an associated Serious/Major wound still may.
- **Head:** for `finalDamage` completed Active/Reactive turns, no attacks, throws, jumps, or inventory actions (including equip/drop/drink/reload/loot). Allow **Walk as one random adjacent step**, not Run/Sprint or a chosen destination; ordinary prone, immobility and engagement restrictions still apply. Parry remains available. All skill checks are at least **Formidable**: cap the adjusted skill at `ceil(base skill / 2)` using the default Formidable grade; keep any lower skill from blindness/off-hand/fatigue/other difficulty rather than raising it or multiplying the same status floors together. Lockpicking, Jumping and Swim retain their existing custom calculations. The cap is applied in shared skill accessors, Combat Style, perception, swimming, and the NPC Athletics fallback. Head-only stun permits Evade/projectile shield parry, but a simultaneous ordinary wound stun does **not** forbid those reactions; AP, prone and fatigue/physical restrictions still apply. This timer is independent of ordinary `StunRoundsRemaining`.
- **Chest/Abdomen:** instead of a timed disability, spend `0.14 × maximum Stamina Pool` once (not 14% of current SP). Normal stamina/fatigue clamping applies.
- **Lifetime:** reapplication keeps `max(existing, damage)`, not a sum. `CompleteStunTurn` ticks once after a completed **Active turn or performed Reactive turn**, after its resolution. Item preparation and an attack in the same Active opportunity count once; an additional Parry/Evade counts once separately. Newly applied/refreshed stuns do not lose duration on the turn that inflicted/refreshed them. Stun Location timers remain combat-only and unsaved; ordinary wound stun is stored separately. The log prints incoming damage duration even when a longer existing timer wins.

##### 14. `Trip Opponent` (`CMB-135`) — Either side, Melee only
- **Unlock:** win a melee level with an actual original attack/parry roll, against a target that is not already prone. No weapon tag, Critical, size limit, or extra AP/SP cost is required. A passive defender level from an attacker fumble **without a parry roll** cannot unlock Trip/Disarm: there is no original resistance-opposing roll.
- **Resistance:** choose the target's highest fatigue-adjusted **Brawn, Evade, Acrobatics**. Equal skill values prefer Brawn, then Evade, then Acrobatics. Roll fresh d100 against the winner's original attack roll/skill (offensive) or parry roll/skill (defensive). Ties and both-fail outcomes keep the target standing. Force Failure bypasses the roll.
- **Result:** losing the resistance adds `prone` immediately, before strike damage. This is a balance test, **not** the projectile dive: a successful resistance does not cause prone. Prone then uses normal attack/jump restrictions, Hold Ground, and Regain Footing (2 AP/Athletics).
- **Strike cancellation:** if a defensive Trip succeeds and the **attacker becomes prone**, set `HitCancelled`: the incoming strike deals no damage and does not apply its on-hit effects. Resisted Trip does not cancel anything; offensive Trip does not cancel the winner’s own strike. There is still no size/leg-anatomy immunity.

##### 15. `Marksman` (`CMB-136`) — Offensive, Projectile only
- **Unlock:** a non-evaded hit from a launch weapon whose `weaponType` starts with `ranged` (including sling), **only when Choose Location is not available on that shot**. Thus close opening/rear shots and Critical hits offer Choose Location and omit Marksman. No data tag is required. Thrown-type weapons currently do not qualify.
- **Resolution:** roll the original d20 location once, then allow only adjacent locations: Head→Chest; Chest→Head/Abdomen; Abdomen→Chest/Right Leg/Left Leg; either Arm→Chest; either Leg→other Leg/Abdomen. The original location itself is not selectable.
- **UI/AI:** the same Up/Down/Enter location selector is used with the restricted list. AI prefers an adjacent Serious wound, otherwise an adjacent unarmoured location, otherwise the first adjacent location. This differs from Choose Location, which permits any body part when unlocked.
- **No redundant choice:** pool filtering is shared by player and AI; Marksman and Choose Location never appear together. The available Choose Location replaces Marksman rather than costing an extra pick.
- **Projectile timing exception (clarified 2026-11-16):** knowing the original location when selecting Marksman is intentional, not an information leak. A successful shot stages one base location and raw damage roll before Evade; if the projectile is not evaded, eligible effects may move the location while retaining the same raw roll. Armour uses the final location; HP/wounds follow committed effects. See the projectile timing clarification below for the implementation gap.

##### 16. `Force Failure` (`CMB-137`) — Either side, Melee only
- **Unlock:** the opponent actually rolled a Fumble, at least two levels were won, and an available effect calls for opposed resistance. It is not offered merely because the opponent skipped parrying, nor on projectiles (which have no fumbled parry baseline).
- **Cost/UI:** one pick selects Force Failure; a mandatory next pick selects **Bleed, Blind Opponent, Disarm Opponent, Stun Location, or Trip Opponent**. Thus the combination costs **two distinct effect picks**, not extra AP. During follow-up, Esc cancels Force Failure and refunds its pick. Remaining third-level budget can still buy another unique effect, including in AI selection.
- **Execution:** `ForcedFailureEffect` applies to the first opposed effect selected **after** Force Failure. Only that resistance automatically fails, without d100/RNG consumption. Other prerequisites still apply (e.g. Stun Location/Bleed need damage; Disarm needs a valid weapon/grip).

#### Head-stun actions and timer units (clarification)

While head-stunned, the player action menu offers **Walk**, **Hold Ground**, and defensive **Ward** when eligible (a prone character gets Regain Footing instead of Walk). Walk/Hold Ground spends 1 AP. Choosing Walk immediately rolls one of the eight adjacent directions using `Dice.D8` (diagonals included); no target cursor opens and the player cannot choose or cancel the destination after rolling. Attempt only the rolled tile: if blocked, occupied, out of bounds, or disallowed by existing movement/engagement rules, remain in place with **no reroll**. The attempted action still spends its AP and completes one timer tick, even if no movement occurs. Closed doors are not opened by this attempt. It does not inherit a previously locked Run gait. Auto mode holds instead of attacking. Head-stunned NPCs similarly spend 1 AP to attempt a single random adjacent step under the same no-reroll rule; they do not rearm or shoot. Prone NPCs use the normal Regain Footing action. Defensive Withdraw also attempts just one randomly rolled walking tile, must still satisfy Withdraw’s legal-exit conditions, and cannot Run. A failed direction leaves the character in place. After another allowed action (e.g. Regain Footing), the player may choose Walk or Skip before any random destination is rolled. The skill floor does not grant a reaction forbidden by another condition.

**Confirmed turn definition:** a combat round contains Active and Reactive opportunities. An **Active turn** is the combatant’s own opportunity, ending after its main action and optional gait, or an explicit hold. If AP permit, taking an item from the ground/re-equipping/drinking and then attacking is one Active turn, not one timer tick per item operation. Item actions retain their existing AP costs; they return to the action menu while AP remain. NPC successful rearming can likewise be followed by an attack in the same Active opportunity. Moving toward an item without yet taking it still ends an Active turn normally.

A **Reactive turn** is an actually performed **Parry or Evade attempt**, successful or failed. Each requires and spends **1 AP** from the same per-round pool as Active actions, in addition to existing stamina costs. Zero AP means no reaction. An explicit **Skip** also completes one timed Reactive turn, without spending defense AP/SP. Passive ward protection, free Ward selection, looking, facing, and an unavailable/illegal reaction do not tick stun. Skipping optional movement completes the existing Active turn and is not an additional tick. Defensive special effects/Withdraw are part of the reaction that earned them, not extra timer ticks.

**Shared timer policy:** ordinary Serious/Major-wound stun (`1d3`) and timed limb/head Stun Location effects (`finalDamage`) decrease once per completed own Active/Reactive turn. Example (a leg Stun Location timer that does not forbid attacking): start with 4 AP and a timer of 3; pickup (2 AP) plus Attack (1 AP) is one Active turn, leaving timer 2 and 1 AP. A later Parry spends that last AP and leaves timer 1. Taking no action at zero AP does not advance a timer. Player and NPC use the same completion hooks. An ordinary-stunned character may spend 1 AP to Hold Ground for an Active turn but cannot attack; it may still Parry/Evade. Head Stun Location and Serious/Major head-wound stun both impose the Formidable-or-worse skill floor and random-Walk/inventory restrictions.

Completion is guarded against double counting. Application serials are captured at turn start so an injury inflicted during a reaction does not immediately consume one of its own stun turns. Reapplication retains the longer remaining duration and starts counting the refreshed status on subsequent turns. Round start only replenishes AP/ticks the existing bleeding rules: it no longer shortens stun.

**Scars/save compatibility:** `ScarredLocations` is a persistent list of unique canonical HP-pool names on player/NPC state; a Serious/Major wound adds its location and healing does not remove it. It currently records scarring without cosmetic/stat modifiers or a dedicated scar UI. Missing fields in older saves default to an empty list. The existing `StunRoundsRemaining` field name is retained for compatibility, but its value now means **remaining Active/Reactive turns**, not rounds; older numeric values are used as the remaining turn count. Player saves now preserve this counter too. The editor mirrors NPC scar/stun fields so load/save does not discard them. Limb/head Stun Location timers still clear at combat boundaries and are not saved. Existing Major-wound, torso resistance/death and limb-drop rules are unchanged.

**Audit and regression scenarios:** see [Combat special-effects audit](COMBAT_EFFECTS_AUDIT.md) for confirmed fixes, unresolved design issues, and checks covering all 19 effects. The latest turn update adds save-state scar tracking and mirrors those fields in the editor; no tile/map content definitions changed.

### 6.6.1 Weapon reach, Engagement & combat movement

`weaponSize` is the sole tile field used to derive melee reach/engagement distance
(with the shield override below). The obsolete `weaponReach` field has been
removed from canonical `DATA/tiles.json5` and the editor tile model/parser.
Legacy files containing it still load: both parsers ignore unknown fields.
No save migration or combat-behaviour change is required.

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| CMB-118 | **Engagement is positional and per-opponent, not a permanent combat flag** | `[IMPL]` | A combatant is Engaged whenever either opponent’s melee weapon can reach them; both weapons do not need to reach each other. It ends dynamically when no opponent has reach. Ranged weapons do not grant melee reach. | `IsCombatantEngaged`, `IsEngagedWith` |
| CMB-119 | **Melee reach by weapon size, with shield override** | `[IMPL]` | Ordinary S/M weapons strike adjacent tiles (including diagonals); L weapons reach the second cardinal tile or adjacent diagonals; H weapons reach the second cardinal or diagonal tile; E weapons reach cardinal distances 2–4. Intervening walls/closed doors block attacks and engagement; objects do not. `shield` and `improvisedShield` attack reach is always short (adjacent-only), regardless of their `weaponSize`. Weapon size remains in use for parry/ward and other size-based combat checks. Attacks can only target within the attacker’s own melee reach. | `IsWithinMeleeReach`, `GetMeleeWeaponTileId` |
| CMB-120 | **Movement while Engaged** | `[IMPL]` | Walk exactly one tile to orbit the opponent, preserving the current Chebyshev distance and remaining within engagement; no closing or leaving the zone. Run and Jump are unavailable. Engaged diagonals cost one movement point (no 1.5 multiplier). | `IsPositionAllowedWhileEngaged`, `TryBeginCombatJump`, `GetPlayerGaitMoveDistanceLimit` |
| CMB-121 | **Withdraw (defensive special effect)** | `[IMPL]` | A defender who wins a defensive level while Engaged with that attacker may select `Withdraw`. They choose Walk or Run and move outside that opponent’s reach; every step must not move closer. It breaks off only that opponent’s engagement, and Run remains disallowed if another opponent still Engages them. | `SpecialEffect.Withdraw`, `ApplyWithdraw`, `EndExchangeTurn`, `IsWithdrawPathAllowed` |
| CMB-122 | **Unengaged combat movement & Stamina** | `[IMPL]` | MovementRate-based Walk/Run distances remain as before (Walk is half MovementRate in cycle 1, full thereafter; Run ×2, modified by Fatigue). Unengaged Walk costs no Stamina; Run costs the same per-tile Stamina that engaged Walk uses. Walking into an opponent’s reach stops at the first tile of Engagement. | `GetPlayerGaitMoveDistanceLimit`, `CommitCombatMove`, `MoveNpcAlongPath` |
| CMB-123 | **Ranged weapon minimum distance** | `[IMPL]` | Minimum empty-tile gap to shoot is 2 for IDs containing `bow`, 3 for `sling`, and 1 for `crossbow` (crossbow matched first); center distances are one larger. Throws use their first range band as minimum gap, with adjacent melee allowed. Maximum range still applies. | `GetRangedMinimumDistance`, `IsValidAttackCursorTile`, `ResolveRangedAttackAtCursor` |
| CMB-124 | **Outmanoeuvre** | `[IMPL]` | Player combat action (1 AP), shown in the combat menu only while the Player is Engaged and selected instead of Attack against an Engaged enemy. Opposed fatigue-adjusted `Evade` vs enemy effective Combat Style via `CompareOpposed`; player must win with `Success`/`Critical` while enemy is `Fail`/`Fumble`. On success choose a one-tile Walk that either enters the player's melee reach while outside an enemy's extended (L-size) weapon reach, or increases distance and disengages from that opponent. Existing movement constraints against other Engagers remain. | `GameConsole.Combat.cs` |
| CMB-125 | **Engaged status display** | `[IMPL]` | Show `engaged` in player combat status and NPC Examine State only while combat mode is active and that combatant is currently Engaged. | `GameConsole.CombatStatusBar.cs`, `GameConsole.cs` |

### 6.7 Ranged combat

| ID | Rule | Status | Formula / value | Code Ref |
|---|---|---|---|---|
| CMB-065 | A weapon is ranged when `weaponType` starts with `ranged` | `[IMPL]` | `IsRangedDef` | `GameConsole.Ranged.cs` |
| CMB-066 | Cost to shoot | `[IMPL]` | `wep.load + 1` AP; ranged stamina cost is unchanged except sling shots cost zero stamina | `GameConsole.Ranged.cs:210`, `GetRangedShotStaminaCost` |
| CMB-067 | Range | `[IMPL]` | `close/effective/max` counts empty tiles between shooter and target: `14/100/200` allows center distance 201; beyond effective range is Hard (×2/3, rounded up). One/two-band legacy values use their last band as max | same |
| CMB-068 | Minimum distance | `[IMPL]` | weapon-specific minimum Chebyshev distance; sling requires ≥ 2 tiles; see `CMB-123` | `GetRangedMinimumDistance`, `IsValidAttackCursorTile` |
| CMB-069 | Ammo must match the bow's prefix; the quiver holds ≤ 24 | `[IMPL]` | `AmmoMatchesWeapon` | `PlayerState.cs` |
| CMB-070 | Line of fire can be blocked; the cursor turns red | `[IMPL]` | `IsRangedLineBlocked` | `GameConsole.Ranged.cs` |
| CMB-071 | Projectile travel animation | `[IMPL]` | `ProjectileMsPerTile = 35` ms/tile. Player and NPC thrown weapons use their tile definition's glyph (e.g. shortspear `179`) and foreground color, including throws at objects; other ammunition uses glyph `*` (42), except stones use glyph `249` (sling stone foreground `#787878`) | same |
| CMB-072 | On a hit the target may Evade (opposed `Evade` vs the shooter's **original attack roll**); success **and** failure both leave the target prone | `[IMPL]` | `RollEvade` | `GameConsole.Evade.cs` |
| CMB-073 | Ranged attacks prompt for `Choose Location` inside the weapon’s first range band on an opening shot (Shift+A outside combat), or in combat when the target faces its back to the attacker. Selection occurs after a successful non-evaded hit in the existing effect pipeline; Esc returns to the effect wheel. Critical hits still offer Choose Location at any range and Bypass Armor | `[IMPL]` | `IsCloseAimedProjectile`, `GetProjectileEffects` | `GameConsole.CombatLocation.cs:118` |
| CMB-074 | A bow used to parry takes damage like `Damage Weapon` (a Critical parry spares it) | `[IMPL]` | `ApplyParryItemWear` | `GameConsole.Hands.cs` |

#### Ranged/thrown update (2026-11-16)

- **Shield equipment:** Equip from Storage prefers Ready Hand for both `shield` and `improvisedShield`, replacing its contents if necessary. When that arm is incapacitated, it uses a healthy Weapon Hand. A real shield cannot be equipped in Weapon Hand while Ready Hand is healthy; an improvised shield may still be wielded as a weapon there. The existing STR ≥ 15 requirement remains. Incapacitation drops improvised shields but leaves real shields strapped on (manual Drop still works); an incapacitated arm cannot parry.
- **Parry and Ward:** a usable shield in either hand takes priority for parries. After the player chooses Ward Location, active parries instead use a usable weapon in Weapon Hand; the shield continues passive warding. A real shield automatically guards its holding arm (Right Arm if in Weapon Hand). Shield parries are now available against projectiles as well as melee; NPCs prefer a usable shield, while a manual player chooses Parry/Evade/Skip. Force applies to both projectile parries and passive wards.
- **Difficulty:** a target already prone when the attack is rolled makes a ranged/thrown attack Formidable (×1/2, rounded up). Beyond effective range the shot is Hard (×2/3); Formidable supersedes Hard rather than stacking. These use the default multiplicative grade table and keep an already worse adjusted skill value. Maximum range is inclusive; targets beyond it cannot be selected.
- **Thrown weapons:** `itemType: "weapon", weaponType: "thrown"` uses thrown-range aiming with **Attack** in combat; there is no separate Throw action. Attack uses adjacent melee and otherwise the weapon's first range value as the minimum empty-tile gap, and its maximum range, projectile defenses, AP cost and instance-preserving landing rules. NPCs use adjacent melee and may throw at legal range while retaining another carried weapon (see NPC projectile follow-up below). Outside combat, **Shift+A** opens the aim cursor for the Weapon-hand thrown weapon, like a bow. `t` is Talk; Shift+T no longer throws. Arrows move the cursor, Enter confirms a visible hostile with a clear line, Esc cancels. An opening shot starts combat before resolving, without allowing an NPC action ahead of that shot. Shift+A retains directional object attacks when no ranged/thrown weapon is equipped.
- **Distance:** range values count empty tiles between shooter and target (Chebyshev center distance minus one). A thrown `range: "2/3/5"` requires center distance ≥ 3 for a throw, with close through 3, effective through 4, and maximum 6. Adjacent targets use melee without releasing the item; distance 2 is invalid. Bow minimum gap is 2, crossbow 1, sling 3. See the updated line-of-fire rules below.
- **Fired ammunition lifecycle:** ammunition fired by `weaponType: "ranged"` (including existing `ranged…` variants) is consumed at launch and disappears, whether it hits, misses, is parried or evaded. No recoverable item is spawned.
- **Thrown item lifecycle:** a throw costs `load + 1` AP (default load 0), removes the actual equipped instance into flight and places it only after resolution: a hit drops it on the target tile; an attack-roll miss, successful Evade, or successful Parry scatters it uniformly onto the target tile or one of its eight neighbors (Chebyshev radius 1). Scatter excludes absent terrain, walls and opaque/closed-door cells, but allows occupied tiles and existing item piles; if no candidate exists it falls back to the target tile. A failed Parry/Evade that lets the shot hit uses the target tile. It removes it from Weapon Hand and quick slots, and preserves its identity/weapon HP for retrieval. It is its own ammunition and needs no quiver. Animation uses the thrown tile’s own glyph and foreground color. Player and NPC ammunition glyph selection shares `GetProjectileGlyph` in `GameConsole.Ranged.cs`; thrown object attacks use the known weapon definition directly. Damage uses that weapon’s damage plus the thrower’s Damage Modifier, even after unequipping it. NPCs also use thrown-type weapons through their projectile AI while retaining another carried weapon; see the NPC projectile follow-up below.
- **Data:** `range` (also accepts `Range`) is `close/effective/max` in tiles; missing/invalid ranges default to 10, legacy one/two-band ranges use the last available band. Optional `force: "S"|"M"|"L"|"H"|"E"` is impact size, not physical reach. Ammunition force overrides firing-weapon force; missing force falls back to the firing weapon’s size, then M. Parry/ward reduction uses existing size ranks: impact ≤ shield = no damage, one rank larger = half, two or more = full. Invalid force/range reports `tiles.json5`, tile ID and field and uses a compatible fallback. Both editor and game parse the new fields without changing map format.
- **Content:** `javelin` is an unplaced authoring definition (`1d6`, M size/force, `2/3/5`, Damage Modifier enabled). Bow, sling and arrow define S force. Place a javelin using the editor to exercise the new action; no existing item was silently converted.

**Regression checks:** equip a real/improvised shield with healthy and incapacitated arms; verify default slot, disallowed real-shield Weapon Hand placement, injury drops, manual Drop, shield parries, and Weapon-hand parries after Ward. Shoot standing/prone enemies at close/effective/max and max+1; compare opening shots, rear shots and front shots for location selection. Use Attack at adjacent melee, below-minimum, close/effective/max and max+1 distances, verify tile color, Damage Modifier and recovery of the same item instance after hit/miss. Verify hits (including armour-blocked hits) land on the target tile; misses, successful shield parries and Evades land within one tile including diagonals and center, avoid walls/closed doors, and preserve weapon HP on empty ground and piles. Confirm failed defenses land on the target, and ranged ammo never appears on the ground for any outcome. Test S/M/L/H/E impact against differently sized shields, ammo-force precedence, missing fields, and malformed force/range diagnostics. Build both game and editor.

### 6.8 Prone, evade, ward

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| CMB-075 | Prone: cannot attack, cannot jump, must Regain Footing; NPCs spend their turn standing | `[IMPL]` | `IsProne`, `RunProneTurn` | `GameConsole.Evade.cs` |
| CMB-076 | Regain Footing: `n` = 2 AP, `Athletics` check; NPC fallback skill = its `athletics` value | `[IMPL]` | `RegainFootingApCost = 2` | same |
| CMB-077 | Evade requires at least 1 AP, not prone, and not fatigue-incapacitated. Ordinary wound stun and head Stun Location permit reactions; head Stun Location and Serious/Major head-wound stun both add the head skill floor | `[IMPL]` | `CanEvade` | same |
| CMB-078 | Ward: while holding a ward item the **player** may ward a location for **free**; the choice lasts the whole fight and is cleared at `StartCombat` and `EndCombat`. NPCs never ward — there is no per-NPC field to store a choice (`DSC-38`). | `[IMPL]` (player) / absent (NPC) | `_wardLocation` | `GameConsole.Ward.cs` |
| CMB-079 | Wardable locations: Head, Chest, Abdomen, Left Arm, Right Leg, Left Leg (**Right Arm is never wardable** — it is the weapon arm) | `[IMPL]` | `WardableLocations` | same |
| CMB-080 | A **shield** always guards `Left Arm`; a shield of size L covers 2 locations, H covers 3 (see tables) | `[IMPL]` | `WardCoverageL`, `WardCoverageH` | same |
| CMB-081 | A non-shield ward item (one-handed weapon, torch, **improvised shield**) covers **one** location | `[IMPL]` | `GetWardCoverage` returns `{chosen}` | same |
| CMB-082 | Torches ward as size **M**; a missing size counts as M | `[IMPL]` | `GetWardItemSizeLetter` | same |
| CMB-103 | Ward items accepted in the Ready hand: a real `shield`, an `improvisedShield` (chair/stool, needs STR 15), a **one-handed** or **thrown** `weapon`, a **bow** (`weaponType: ranged`), or `item_torch` / `item_ext_torch`. A two-handed weapon in the Ready hand cannot ward. | `[IMPL]` (bow added v0.9) | `GetWardItem`, `IsShieldItemType`, `IsRangedDef`, `ImprovisedShieldMinStr = 15` | `GameConsole.Ward.cs:GetWardItem` |
| CMB-104 | `isShield` (and therefore the free Left-Arm guard and the L/H multi-location coverage) is true **only** for `itemType:"shield"` — an improvised shield wards as an ordinary size-M object | `[IMPL]` | `GetWardItem` | same |
| CMB-105 | The ward cut happens **after** the parry cut and **only** when the blow was not parried and is not a projectile: `weaponSizeRank(attacker) − weaponSizeRank(wardItem)` ≤0 → damage 0, =1 → damage halved | `[IMPL]` | `WeaponSizeRank` | `GameConsole.Combat.cs:974-983` |
| CMB-106 | The damage log names the ward: `… = N, -2 armour = 0` gains `(warded)` only when the ward actually changed the roll | `[IMPL]` (fixed v0.2) | — | same |
| CMB-107 | A bow warded from the **Ready hand** works exactly like a parrying bow: every blow the ward **stops** damages it. `dealt = max(0, attackerWeaponRoll + attackerBonus - bow.weaponAP)` comes off the bow's per-instance weapon HP; at 0 the bow **breaks and is dropped on the defender's tile**, keeping its 0 HP so picking it up again shows it as broken. The escape is the mirror of the parry's: a parry is spared by the **defender's** Critical, a ward by the **attacker's Fumble**, since a ward has no roll of its own to crit with | `[IMPL]` (new v0.9) | same formula as `ApplyParryItemWear` / Damage Weapon | `GameConsole.Ward.cs:WardParryItemWear`, `GameConsole.Combat.cs:ApplyAttackDamageQueued` |
| CMB-108 | Warding with a bow is offered at the **same menus** as any other ward item: on your own turn, and while deciding how to react to a blow | `[IMPL]` (new v0.9) | `GetParryMenuOptions` / `GetCombatMenuOptions` already read `GetWardItem` | `GameConsole.Ward.cs` |

Ward coverage, size **L** shield:

| Chosen | Also guards |
|---|---|
| Head | Chest |
| Chest | Abdomen |
| Abdomen | Right Leg |
| Left Arm | Chest |
| Left Leg | Abdomen |
| Right Leg | Abdomen |

Ward coverage, size **H** shield:

| Chosen | Also guards |
|---|---|
| Head | Chest, Abdomen |
| Chest | Abdomen, Left Arm |
| Abdomen | Chest, Right Leg |
| Left Arm | Chest, Abdomen |
| Left Leg | Abdomen, Left Arm |
| Right Leg | Abdomen, Chest |

### 6.9 Enemy AI

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| CMB-083 | AI target priority | `[IMPL]` | 1) biggest single hit that candidate has landed on *me* (`GetThreatDamageFrom`), 2) highest wound rank (major > serious > minor), 3) nearest (Manhattan) | `ChooseNpcCombatTarget` |
| CMB-084 | AI turn: if stunned → AP = 0; if prone → stand; if disarmed → try to re-arm; else pick a target | `[IMPL]` | `RunNpcCombatTurn` | `GameConsole.Combat.cs:660` |
| CMB-085 | If target is within the NPC's own melee weapon reach, spend 1 AP and attack; otherwise spend 1 AP and path toward a free tile within that weapon's reach | `[IMPL]` | `IsWithinMeleeReach`, `FindApproachTileAdjacentTo`, `MoveNpcTowardTarget` | same |
| CMB-086 | NPC movement budget: an **unengaged** NPC may run (`2 × MovementRate`) and stops on first Engagement; an **engaged** NPC takes one legal orbiting step | `[IMPL]` | `MoveNpcAlongPath` | `GameConsole.Combat.cs:820-920` |
| CMB-087 | NPCs never end a move on the player's tile | `[IMPL]` | path is trimmed | same |
| CMB-088 | Pathfinding is local A* with a ±15-tile margin around start/target, and NPCs with `canOpenDoors` may path through doors | `[IMPL]` | `LocalPathfinder.FindPath` | `NpcPathfinding.cs` |
| CMB-089 | AI effect choice: priority list Arise → Withdraw → EnhanceParry → AccidentalInjury → CircumventParry → BypassArmor → DisarmOpponent → Bleed → StunLocation → BlindOpponent → TripOpponent → Marksman → Bash → ChooseLocation → DamageWeapon; ForceFailure reserves two picks for itself and an opposed effect, then spends remaining budget (with smart skip guards for unarmoured `BypassArmor` and pointless `ChooseLocation` — see `CMB-112`, §6.6); automated Player defense does not prompt for Withdraw | `[IMPL]` | `ChooseEffectsAI`, `PickLocationAI` | `GameConsole.CombatLocation.cs:228`, `GameConsole.CombatEffects.cs:385` |
| CMB-090 | AI auto-parries whenever it holds a parry item (never evades a melee blow) | `[IMPL]` | `RollNpcDefence` | same |
| CMB-091 | Hostile NPCs escalate from `alert` → `approaching` → `combat` when the player comes within 70 tiles; the perception roll uses the NPC's FOV cone and per-size visible distance | `[IMPL]` | `UpdateNpcAwareness`, `CanNpcDetectPlayerWithinRadius` | `GameConsole.NpcAwareness.cs` |
| CMB-092 | Combat sense: unseen enemies inside **8** tiles are only revealed if a `Perception − 40` check succeeds (99–100 fumble) | `[IMPL]` | `CombatSenseRadius = 8`, `CombatSensePerceptionBonus = −40` | `GameConsole.CombatSense.cs` |

### 6.10 Rewards

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| CMB-093 | XP is paid once per non-ally enemy, on the first Major wound (or death) inflicted by the **Player** or a **`playerAlly` NPC** (creatures & enemy NPCs never earn XP), and earning XP in combat restores **1 non-blood-loss Fatigue level** (`SyncStaminaUpToFatigueLevel`, or tops `Fresh` Stamina to `100%`) — see `CHR-039`, `FAT-018` | `[IMPL]` | `AwardExperienceIfMajorWound`, `RestoreFatigueFromCombatExp` | `GameConsole.Experience.cs` |
| CMB-094 | Loot is the corpse — no coins are generated, no treasure roll | `[IMPL]` | `ConvertNpcToCorpse` | `GameConsole.Corpse.cs` |
| CMB-095 | Corpses: grey out after **120** game minutes; at **day 7** become remains (contents spill to the ground + bloodstain); cleaned at **day 14** | `[IMPL]` | `CorpseGreyAfterMinutes = 120`, `CorpseDecayDays = 7`, `CorpseCleanupDays = 14` | same |
| CMB-096 | Editors can place non-decaying "quest corpses" with no death time | `[IMPL]` | `CorpseNoBlood`, `CorpseDeathDay == null` | same |

### 6.11 Worked example

> **Setup.** Player Kevin: `CombatStyleValue = 62`, `DamageBonus = "+1d2"`, wielding `sword_short` (`damage 1d6`, size M, AP 6, HP 8), Fatigue Fresh, not blinded, no armour. Goblin: `CombatStyleValue = 52`, `HitPoints "Head 4 / Chest 6 / Abdomen 5 / Arms 3 / Legs 4"`, `ArmourPoints "Head 3 / Chest 3 / Abdomen 3 / Arms 0 / Legs 0"`.
>
> 1. **Attack** — skill = 62. Roll `34` → `crit = ceil(62/10) = 7`, `34 > 7`, `34 ≤ 62` → **Success**.
> 2. **Defence** — the goblin holds `sword_short`, so it parries automatically: skill 52, roll `71` → **Fail**. `LevelsWon(Success, Fail) = 2 − 1 = 1` level for the attacker.
> 3. **Effect** — the player picks `Bleed` (the short sword has `combatEffects: ["bleed","impale"]`).
> 4. **Hit location** — `d20 = 11` → **Chest** (pool `Chest`, armour slot `Armour`).
> 5. **Damage** — weapon `1d6 = 4`, bonus `+1d2 = 2`, raw = 6. Parried but failed, so no reduction (`ex.Parried` is false because the parry failed). No ward. Goblin chest armour = 3 → `final = 6 − 3 = 3`.
> 6. **Pool** — Chest 6 → 3. Base 6, current 3 → **Minor** wound (`3 < 6`, `> 0`) → no stun, no death check.
> 7. **Bleed** — the goblin resists: Endurance 42, roll `55` → Fail; the player's original attack roll `34` vs skill 62 → Success. Attacker wins → the goblin is **bleeding**.
> 8. **Bookkeeping** — 1 AP spent, the player is offered a gait, the goblin is added to the threat table (3 damage on this defender).
> 9. **Next round** — the goblin loses 1 Fatigue level at round start (bleeding) and in the meantime takes `1d3 = 2` stun turns if another hit makes the wound Serious.

### 6.12 Attacking objects & doors (non-NPC)

Out of combat, `Shift+A` on a direction with no NPC attacks a breakable **Obj** tile (barrel, table, …) or a **door** on the Main layer. This path does **not** use the 10-step pipeline — no attack roll, no defence, no hit location.

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| CMB-097 | Only items whose tile id starts with `axe_`, `flail_` or `hammer_` can damage objects; anything else prints "You need a suitable weapon (axe, flail, hammer) equipped." | `[IMPL]` | `BluntWeaponPrefixes`, `CanAttackObjectsWith` | `GameConsole.cs:3804` |
| CMB-098 | Damage is automatic: `raw = rollExpression(weapon.damage) + rollExpression(player.DamageBonus)`; `final = max(0, round(raw − objectAP))` | `[IMPL]` | no degree check, no crit, no location | `GameConsole.cs:3876` |
| CMB-099 | Object HP defaults to the tile's `objectHP`; a door's HP lives in `cell.MainCurrentHP`, an object's in `cell.ObjCurrentHP` | `[IMPL]` | `objectHP 35`, `objectAP 5` for doors | `GameConsole.cs:3883` |
| CMB-100 | At 0 HP a door becomes a **permanent gap** (`MainTile = null`, `IsBrokenGap = true`, lock cleared) — it can never be closed, locked or re-broken; an object is simply removed from the Obj layer | `[IMPL]` | `BreakDoorAt`, `BreakObjectAt` | `GameConsole.cs:3913` |
| CMB-101 | Each object attack costs one ordinary action outside combat (`PerformAction`), so the clock advances | `[IMPL]` | | `GameConsole.cs:3829` |
| CMB-102 | `dmgMod == "no"` is **not** honoured here, and the DamageBonus is applied even for weapons that normally suppress it | `[PARTIAL]` | inconsistent with `CMB-037` → `DSC-21` | `ResolveObjectAttackAt` |

---

### 6.13 Shapeshifting Artifact

The Artifact is a combat-triggered, temporary body change. Its default form and fatigue thresholds are data-driven in `DATA/shapeshifting_artifact.json5`; the remembered NPC form persists as `PlayerState.ArtifactFormId` in the player save.

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| CMB-138 | **Remembered form** | Player earns combat XP | When the Player earns XP from an NPC's first Major wound/death award, that NPC's `TileId` becomes `ArtifactFormId`; the live encounter's next shift selection is updated too. Player saves persist the id; saves requested while shifted wait for normal body reversion. A fatal death acknowledgement discards deferred saves. If no id exists, the configured default is `goose_albert`. | `[IMPL]` | `AwardExperienceIfMajorWound`, `RememberArtifactFormFromExperience`, `PlayerSerializer` |
| CMB-139 | **Fatigue trigger** | Player during combat, not already shifted | On each Fatigue increase, check each newly crossed level in order from Winded (1) through Semi-Conscious (7). `fatigueRollMaxByLevel` indexes levels 0–7 and defaults to `[0, 3, 5, 7, 8, 9, 10, 12]`: a roll triggers at `1..threshold` (3%, 5%, 7%, 8%, 9%, 10%, 12%). A failed roll advances to the next worse newly crossed level; the first successful roll shifts the Player, at most once per combat. No trigger checks run at Comatose or worse. Individual roll details are written only to the Debug Log; the successful transformation message remains in the main message window. | `[IMPL]` | `SetFatigue`, `TryArtifactShapeshiftOnFatigueIncrease`, `Dice.D100` | `GameConsole.Fatigue.cs`, `GameConsole.Artifact.cs`, `DATA/shapeshifting_artifact.json5` |
| CMB-140 | **Form construction** | Successful trigger | The latest remembered NPC template supplies characteristics, skills, movement, size, weapon, armour and full hit-point pools (`BaseHitPoints`, falling back to `HitPoints`). Any weapons embedded in the Player are dropped onto the current ground tile as their existing item instances, retaining weapon condition; the body snapshot is captured afterward, so reversion does not restore them as embedded. The original Player body snapshot retains its stats, pre-shift HP/damage and remaining body conditions. The form starts at Fresh Fatigue with 100% of its own `MaxSP`; NPC glyph/colour render for the Player. | `[IMPL]` | `DropEmbeddedWeaponsAtPlayerFeet`, `TryTransformIntoRememberedForm`, `CreateArtifactFormBody`, `DrawPlayer` | `GameConsole.Artifact.cs`, `GameConsole.cs` |
| CMB-141 | **Nonhuman-form gear, defence & pickups** | `BeingType != "humanlike"` | Natural weapon and NPC armour are used by combat; natural weapons are not dropped as held items. All equipped slots (including Quiver) move into Storage and are not auto-restored. The form cannot open/use Player Inventory, but container Take/Put menus remain available; Put accesses Storage directly. Retrieved pickups go to Storage without auto-equipping or auto-filling the Quiver; existing carried weight capacity remains based on the original body. | `[IMPL]` | `UsesNaturalWeapon`, `GetPlayerArmourAt`, `StoreOrEquipPickedUp`, `GetCarryCapacityKg` | `GameConsole.Artifact.cs`, `GameConsole.Inventory.cs`, `GameConsole.CombatItems.cs`, `GameConsole.Container.cs`, `PlayerState.cs` |
| CMB-142 | **Reversion & Stamina carry-over** | Normal combat end or acknowledgement of player death | Restore the original body's stats, pre-shift HP/damage, wounds and effects; retain the form's final Fatigue, capped so restored `BloodLossFatigue` cannot exceed it. Set original-body Stamina to the top of that Fatigue band, not the form's numeric or percentage Stamina: Fresh `100%`, Winded `88%`, Tired `74%`, Wearied `59%`, Exhausted `44%`, Debilitated `24%`, Incapacitated `11%`, Semi-Conscious `4%`, Comatose/Dead `0%`. These ceilings differ from the `zone_lowest + 10%` recovery anchors. Gear and form pickups remain in Storage; former equipment stays unequipped. A fatal combat death remains fatal after the body is restored; death acknowledgement discards deferred saves. A QuickSave requested while shifted queues the whole world/player/NPC snapshot until normal reversion, avoiding a mismatched save. | `[IMPL]` | `RevertArtifactFormAfterCombat`, `GetStaminaCeilingForFatigueBand`, deferred `SavePlayerState` / `QuickSave` | `GameConsole.Artifact.cs`, `GameConsole.Combat.cs`, `GameConsole.cs`, `GameConsole.Fatigue.cs` |
| CMB-143 | **Transformation visual** | Shift and reversion | Eight grey `*` puffs radiate in the eight directions, moving one tile every `135 ms` up to three tiles and fading out over `520 ms`; the effect is advanced by `Update(TimeSpan)` and drawn in the map view. The `poof_of_smoke` SFX plays on both transformation and reversion. | `[IMPL]` | `SpawnArtifactSmokePuff`, `UpdateArtifactSmokePuffs`, `DrawArtifactSmokePuffs` | `GameConsole.Artifact.cs`, `GameConsole.cs` |

---

## 7. Skills

### 7.0 Skill system rules

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| SKL-000 | A skill's **value** is `base(formula, characteristics) + points bought at creation`. There is no skill improvement afterwards. | `[IMPL]` | base via `EvaluateSkillFormula` | `charCreation.cs` |
| SKL-00A | Class prerequisites count as met when the skill's final value is **≥ 50** | `[IMPL]` | `GetUnmetClassRequirements` uses 50 | `charCreation.cs` |
| SKL-00B | Skill checks are d100 `GetDegree` checks (`GLB-026`); opposed checks use `GLB-028` | `[IMPL]` | `CombatMath.GetDegree`, `CompareOpposed` | `CombatMath.cs` |
| SKL-00C | **Melee combat never uses a skill from this list.** Attacks and parries use `CombatStyleValue`, *not* `unarmed`, `evade` or any weapon skill | `[IMPL]` | `GetEffectiveCombatSkill` returns `CombatStyleValue` | `GameConsole.CombatEffects.cs` |
| SKL-00D | Fatigue is applied to a skill at the moment of the check (`ApplyFatigueToSkill`), never stored | `[IMPL]` | `×1` / `ceil(×2/3)` / `ceil(×1/2)` / `ceil(×1/5)`, `0` at ≥ Semi-Conscious | `GameConsole.Fatigue.cs` |
| SKL-00E | Only **8** skill ids are read by game code: `athletics`, `acrobatics`, `endurance`, `evade`, `swim`, `perception`, `lockpicking`, `unarmed` (unarmed only as a monster stat, never rolled). The other 53 exist as data + character-sheet display only. | `[IMPL]` | grep over `GetPlayerSkillRaw` / `GetCombatantSkillValue` | — |
| SKL-00F | The char-sheet skill tab lists every skill with its description; `X` opens the description in the Examine window | `[IMPL]` | `BuildCharSheetSkillRows` | `GameConsole.CharSheet.cs` |
| SKL-00G | Each skill's **base** is shown in parentheses as its formula; `language_racial` is displayed as "Language (&lt;race&gt;)" | `[IMPL]` | `UsesRaceName` | `charCreation.cs` |

### 7.1 Skill index

Counts: **23** standard + **38** professional + **7** combat styles = **68** entries. Combat styles are not per-skill here (they share one card, §7.4) — the value is class-derived.

> **Active skills at a glance (7 of the 61 non-combat skills are rolled in live gameplay):**
> 1. **`SKL-ATHLETICS`** (§7.2, full traversal & stamina rules in **§3.4.1 / §4.7 / §6.6**) — Jumping (`j` / combat `Jump`), `Regain Footing` while prone, **Combat Stamina Pool (`MaxSP = raw Athletics × 3`)**, and `Bash` `object_immovable` Hard balance check (`max(Acrobatics, Athletics)`).
> 2. **`SKL-ENDURANCE`** (§7.2, **§3.4.1 / §3.4.2 / §4.7 / §6.5**) — Wound-death resistance, bleed resistance, underwater breath limit & asphyxia, and jump-fumble leg injury resistance.
> 3. **`SKL-EVADE`** (§7.2, **§6.8**) — Dodging projectiles (lands prone) and resisting `Blind Opponent`.
> 4. **`SKL-PERCEPTION`** (§7.2) — Detecting unseen enemies within 8 tiles during combat.
> 5. **`SKL-SWIM`** (§7.2, full water/fatigue/drowning rules in **§3.4.2**) — Swimming in deep/very deep water and reaching submerged items.
> 6. **`SKL-ACROBATICS`** (§7.3, **§6.6**) — `Bash` `object_immovable` Hard balance check (`ceil(max(Acrobatics, Athletics) × 2/3)`).
> 7. **`SKL-LOCKPICKING`** (§7.3, full lock/key/DC rules in **§3.4.3**) — Picking locked doors and containers (`s` → Lockpicking).

`Base` = the creation formula. `Used by` = the only places the value is actually rolled.

| ID | Skill | Base formula | Status | Actually rolled by |
|---|---|---|---|---|
| `SKL-ATHLETICS` | Athletics | `STR+DEX` | `[IMPL]` | Jump distance check, Regain Footing, **Combat Stamina Pool (`MaxSP`)**, `Bash` `object_immovable` balance check |
| `SKL-BOATING` | Boating | `STR+CON` | `[UNUSED]` | — |
| `SKL-BRAWN` | Brawn | `STR+SIZ` | `[UNUSED]` | — (carry capacity uses STR/CON directly) |
| `SKL-CONCEAL` | Conceal | `DEX+POW` | `[UNUSED]` | — |
| `SKL-CUSTOMS` | Customs | `INTx2` | `[UNUSED]` | — |
| `SKL-DANCE` | Dance | `DEX+CHA` | `[UNUSED]` | — |
| `SKL-DECEIT` | Deceit | `INT+CHA` | `[UNUSED]` | — |
| `SKL-DRIVE` | Drive | `DEX+POW` | `[UNUSED]` | — |
| `SKL-ENDURANCE` | Endurance | `CONx2` | `[IMPL]` | Asphyxia, bleed resistance, wound-death resistance, breath limit, jump-fumble injury |
| `SKL-EVADE` | Evade | `DEXx2` | `[IMPL]` | Projectile evasion, Blind-Opponent resistance (not melee) |
| `SKL-FIRST_AID` | First Aid | `INT+DEX` | `[UNUSED]` | — (healing is potions + natural healing) |
| `SKL-INFLUENCE` | Influence | `CHAx2` | `[UNUSED]` | — |
| `SKL-INSIGHT` | Insight | `INT+POW` | `[UNUSED]` | — |
| `SKL-LOCALE` | Locale | `INTx2` | `[UNUSED]` | — |
| `SKL-LANGUAGE_COMMON` | Language (Common Tongue) | `INT+CHA+40` | `[UNUSED]` | — |
| `SKL-LANGUAGE_RACIAL` | Language (Racial) | `INT+CHA+40` | `[UNUSED]` | — |
| `SKL-PERCEPTION` | Perception | `INT+POW` | `[PARTIAL]` | Combat sense only (unseen enemies within 8 tiles) |
| `SKL-RIDE` | Ride | `DEX+POW` | `[UNUSED]` | — |
| `SKL-SING` | Sing | `CHA+POW` | `[UNUSED]` | — |
| `SKL-STEALTH` | Stealth | `DEX+INT` | `[UNUSED]` | — (the `h` key only draws NPC vision) |
| `SKL-SWIM` | Swim | `STR+CON` | `[IMPL]` | Entering deep water, reaching items in water |
| `SKL-UNARMED` | Unarmed | `STR+DEX` | `[UNUSED]` | — (melee uses CombatStyleValue) |
| `SKL-WILLPOWER` | Willpower | `POWx2` | `[UNUSED]` | — |
| `SKL-ARCANE_CASTING` | Arcane Casting | `INT+POW` | `[UNUSED]` | — (no spell system) |
| `SKL-ARCANE_KNOWLEDGE` | Arcane Knowledge | `INTx2` | `[UNUSED]` | — |
| `SKL-CHANNEL` | Channel | `POWx2` | `[UNUSED]` | — |
| `SKL-PIETY` | Piety | `POW+CHA` | `[UNUSED]` | — |
| `SKL-ACTING` | Acting | `CHAx2` | `[UNUSED]` | — |
| `SKL-ACROBATICS` | Acrobatics | `STR+DEX` | `[IMPL]` | `Bash` `object_immovable` Hard balance check (`max(Acrobatics, Athletics)`, `CMB-117`) |
| `SKL-ART` | Art | `POW+CHA` | `[UNUSED]` | — |
| `SKL-BINDING` | Binding | `POW+CHA` | `[UNUSED]` | — |
| `SKL-BUREAUCRACY` | Bureaucracy | `INTx2` | `[UNUSED]` | — |
| `SKL-COMMERCE` | Commerce | `INT+CHA` | `[UNUSED]` | — (trading has no skill roll) |
| `SKL-COURTESY` | Courtesy | `INT+CHA` | `[UNUSED]` | — (only a class prerequisite) |
| `SKL-CRAFT` | Craft | `DEX+INT` | `[UNUSED]` | — |
| `SKL-CULTURE` | Culture | `INTx2` | `[UNUSED]` | — |
| `SKL-DEVOTION` | Devotion | `POW+CHA` | `[UNUSED]` | — |
| `SKL-DISGUISE` | Disguise | `INT+CHA` | `[UNUSED]` | — |
| `SKL-ENGINEERING` | Engineering | `INTx2` | `[UNUSED]` | — |
| `SKL-EXHORT` | Exhort | `INT+CHA` | `[UNUSED]` | — |
| `SKL-FOLK_MAGIC` | Folk Magic | `POW+CHA` | `[UNUSED]` | — |
| `SKL-GAMBLING` | Gambling | `INT+POW` | `[UNUSED]` | — |
| `SKL-HEALING` | Healing | `INT+POW` | `[UNUSED]` | — |
| `SKL-INVOCATION` | Invocation | `INTx2` | `[UNUSED]` | — |
| `SKL-LITERACY` | Literacy | `INTx2` | `[UNUSED]` | — |
| `SKL-LOCKPICKING` | Lockpicking | `DEXx2` | `[IMPL]` | Picking doors and containers (Skills menu) |
| `SKL-LORE` | Lore | `INTx2` | `[UNUSED]` | — |
| `SKL-MECHANISMS` | Mechanisms | `DEX+INT` | `[UNUSED]` | Menu entry exists, returns “nothing to use it on right now” |
| `SKL-MEDITATION` | Meditation | `INT+CON` | `[UNUSED]` | — |
| `SKL-MUSICIANSHIP` | Musicianship | `DEX+CHA` | `[UNUSED]` | — |
| `SKL-MYSTICISM` | Mysticism | `POW+CON` | `[UNUSED]` | — |
| `SKL-NAVIGATION` | Navigation | `INT+POW` | `[UNUSED]` | — |
| `SKL-ORATORY` | Oratory | `POW+CHA` | `[UNUSED]` | — |
| `SKL-SEDUCTION` | Seduction | `INT+CHA` | `[UNUSED]` | — |
| `SKL-SHAPING` | Shaping | `INT+POW` | `[UNUSED]` | — |
| `SKL-SLEIGHT` | Sleight | `DEX+CHA` | `[UNUSED]` | — |
| `SKL-STREETWISE` | Streetwise | `POW+CHA` | `[UNUSED]` | — |
| `SKL-SURVIVAL` | Survival | `CON+POW` | `[UNUSED]` | — |
| `SKL-TEACH` | Teach | `INT+CHA` | `[UNUSED]` | — |
| `SKL-TRACK` | Track | `INT+CON` | `[UNUSED]` | — |
| `SKL-TRANCE` | Trance | `POW+CON` | `[UNUSED]` | — |


### 7.2 Standard skills (23 cards)

Each of these is always present on every character.

#### SKL-ATHLETICS: Athletics [IMPL]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None (every character has it) |
| Cost | Jump: one action (or 2 AP in combat). Regain Footing: 2 AP. |
| Cooldown | None |
| Range / Target / Area | Self |
| Duration | Instant |
| Code Ref | `GameConsole.Skills.cs:ConfirmJump`, `GameConsole.Evade.cs:PerformRegainFooting`, `GameConsole.CombatEffects.cs:ResolveBashImmovableObstacleCheck` |

**Effect** — Rolled to leap a gap (and for a fumbled jump, only Endurance is rolled afterwards), rolled to stand up while prone in combat, rolled (if higher than `Acrobatics`) at **Hard** difficulty (`ceil(skill × 2 / 3)`) to stay standing when knocked into an `object_immovable` by **`Bash`** (`CMB-117`), and sets the combatant's **Combat Stamina Pool (`MaxSP = raw Athletics × 3`, `(STR + DEX) × 3` fallback when unlisted; see `§4.7 FAT-009`–`FAT-015`)**.

**Formula** — `skill = ApplyFatigueToSkill(Fatigue, Athletics)`; a jump then applies `modifier = −GetJumpRollModifier(distance)` (the table `JumpDistanceRollModifier` = −50/−20/−10/+10/+20 for 1–5, so the *skill* modifier is distance 1 → **+50**, 2 → **+20**, 3 → +10, 4 → −10, 5 → −20; distances > 5 extrapolate to `−(20 + (d−5)×10)`), so `adjusted = max(0, skill + modifier)`. Check = `GetDegree(d100, adjusted)`.

**Scaling by skill level** — Higher Athletics raises **both** the check chance and the **maximum jump distance** (`ComputeMaxJumpDistance`: `max(0, floor(sqrt(0.4 × max(0, athletics − weight_kg) − 9.75) − 0.5))`, producing exact breakpoints at `athletics − weight_kg` = **`30` (1 tile), `40` (2), `55` (3), `75` (4), `100` (5), `130` (6)**; capped at 4 unless fatigue-adjusted Athletics ≥ **115**; `−1` for Heavy armour; capped at `1` with one Serious/Major leg, `0` with two). See **§3.4.1 (`WLD-047`–`WLD-055`)** for the full step-by-step jump pipeline and breakpoint tables.

**Interactions** — Athletics 115+ unlocks 5+ tile jumps. Regain Footing (`2 AP`) only needs any Success. Fatigue (`§4.7`) reduces both jump distance and roll target (`ceil(×2/3)` Winded/Tired, `ceil(×1/2)` Wearied/Exhausted, `ceil(×1/5)` Debilitated/Incapacitated, `0` Semi-Conscious+).

**Edge cases** — `inner ≤ 0` → max distance 0 (a 1-tile desperate jump is still aimable if `< 2` bad legs). Diagonals reach `max(1, floor(cardinalMax / 1.5))` when `cardinalMax > 0`. Aiming `max + 1` ("desperate") lands prone on Success (in combat only; out of combat you scramble straight up), unless landing in water (`depth ≥ 1`, a dive). Flight path is blocked **only** by `wall` tiles; landing is allowed on plain walkable floor or `object_immovable`. A failed jump lands at `distance − 1` (backing off further if unlandable, or staying put); a fumble also knocks prone and triggers `ResolveJumpFumbleInjury` (`Endurance` check: Critical `0`, Success `1`, Fail/Fumble `1d4` damage to a random leg + `ProcessWoundConsequences`).


#### SKL-BOATING: Boating [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` (base value + character-sheet display only) |

**Effect** — No code path reads this skill. There are no boats, no watercraft entities and no boating check anywhere in the project.

**Formula** — `base = STR + CON`

**Scaling by skill level** — No mechanical effect at any value.

**Interactions** — None.

**Edge cases** — If boating is added later, the natural hook is a boat item + `GetPlayerSkillRaw("boating")`.


#### SKL-BRAWN: Brawn [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. Forcing doors uses the **key/lock** system, not Brawn; carry capacity uses `Weight × 0.5 × (STR + CON) / 24` and does not consult this skill.

**Formula** — `base = STR + SIZ`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Listed as a Berserker class prerequisite (needs ≥ 50 to satisfy the class requirement).

**Edge cases** — —


#### SKL-CONCEAL: Conceal [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. There is no pickpocketing, no hiding of objects and no concealment mechanic.

**Formula** — `base = DEX + POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — None.

**Edge cases** — —


#### SKL-CUSTOMS: Customs [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. No law/social-norm checks exist; dialogue has only a fixed vendor option.

**Formula** — `base = INT × 2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — None.

**Edge cases** — —


#### SKL-DANCE: Dance [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled.

**Formula** — `base = DEX + CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — None.

**Edge cases** — —


#### SKL-DECEIT: Deceit [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. There is no lying/persuasion mechanic.

**Formula** — `base = INT + CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — None.

**Edge cases** — —


#### SKL-DRIVE: Drive [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. No carts or mounts exist as entities.

**Formula** — `base = DEX + POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — None.

**Edge cases** — —


#### SKL-ENDURANCE: Endurance [IMPL]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | Free (part of the resolving action) |
| Cooldown | None |
| Range / Target / Area | Self |
| Duration | Instant |
| Code Ref | `GameConsole.Wounds.cs:ProcessWoundConsequences`, `GameConsole.Fatigue.cs:TryStartBleeding`, `GameConsole.Skills.cs:DoAsphyxiaRoll`, `RefreshUnderwater`, `GameConsole.Skills.cs:ResolveJumpFumbleInjury` |

**Effect** — The resistance skill for **five** things: (1) resisting death/knockout from a Serious/Major wound (`§6.5`), (2) resisting a `Bleed` wound (`§4.7`), (3) setting `BreathLimit` when going underwater (`§3.4.2`), (4) withstanding underwater asphyxia every 20 actions (`§3.4.2`), and (5) mitigating leg injury on a fumbled jump (`§3.4.1`).

**Formula** — `ApplyFatigueToSkill(Fatigue, Endurance)`. Opposed (`CompareOpposed`, ties `cmp = 0` favour defender) for wound resistance and bleed resistance; plain non-opposed `GetDegree(d100, endurance)` check for asphyxia (`Crit 0 / Succ +1 / Fail +1d2 / Fumble +1d3` Fatigue) and jump-fumble injury (`Crit 0 / Succ 1 / Fail-or-Fumble 1d4` damage to a `1d2` leg).

**Scaling by skill level** — Higher Endurance makes wound-resistance, bleed-resistance and asphyxia checks more likely to pass; the breath limit is the Endurance value itself, so it directly buys extra actions underwater.

**Interactions** — Fatigue grades reduce it (−20 to −80, 0 at Semi-Conscious). It does **not** protect against fatigue loss from bleeding — that is unconditional.

**Edge cases** — A wound check happens only on Serious/Major wounds. On a limb, only a Major wound can be lethal (`!defenderWins && Major`); on a torso **any** lost resistance roll is lethal, and a Major torso wound kills even if the roll is won.


#### SKL-EVADE: Evade [IMPL]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | Not stunned, not prone, not fatigue-incapacitated (`CanEvade`) |
| Cost | Part of the reaction (free, uses your reaction choice) |
| Cooldown | None |
| Range / Target / Area | Self |
| Duration | Instant |
| Code Ref | `GameConsole.Evade.cs:RollEvade`, `GameConsole.CombatEffects.cs:ApplyBlindOpponent` |

**Effect** — Dodge a projectile (opposed vs the shooter's attack roll) and resist the `Blind Opponent` special effect (opposed vs the parry roll). It is **not** used for melee dodging — melee reactions are `Parry` or nothing.

**Formula** — `skill = ApplyFatigueToSkill(Fatigue, Evade)`; opposed roll `CompareOpposed(d100, evade, attackRoll, attackerSkill)`. Success **or** failure leaves the evader prone; only the `Skip` choice keeps you standing.

**Scaling by skill level** — Higher Evade wins more opposed rolls; NPCs auto-evade only at Evade ≥ 50 and distance > 2, so raising an NPC's Evade changes its AI behaviour.

**Interactions** — Prone blocks further evasion. `NpcAutoEvadeMinSkill = 50`, `NpcEvadeMinDistance = 2`. A successful evade ends with `AddEffect(prone)`.

**Edge cases** — Evading a shot always knocks you down (both outcomes except Skip). Evade cannot be chosen for a melee attack.


#### SKL-FIRST_AID: First Aid [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. Healing is done by `potion_healing` and by `HealingRate` natural healing; no bandaging action exists (though `StopBleeding` is exposed for one).

**Formula** — `base = INT + DEX`

**Scaling by skill level** — No mechanical effect.

**Interactions** — StopBleeding exists in code but no key/menu calls it for First Aid.

**Edge cases** — —


#### SKL-INFLUENCE: Influence [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. Dialogue has no skill-check branch.

**Formula** — `base = CHA × 2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Class prerequisite for Cleric and Bard.

**Edge cases** — —


#### SKL-INSIGHT: Insight [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled.

**Formula** — `base = INT + POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Class prerequisite for Cleric.

**Edge cases** — —


#### SKL-LOCALE: Locale [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. There is no map-reveal or local-knowledge mechanic.

**Formula** — `base = INT × 2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — None.

**Edge cases** — —


#### SKL-LANGUAGE_COMMON: Language (Common Tongue) [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. All NPC text is displayed without a language check.

**Formula** — `base = INT + CHA + 40`

**Scaling by skill level** — No mechanical effect.

**Interactions** — None.

**Edge cases** — The +40 makes language skills start high by design.


#### SKL-LANGUAGE_RACIAL: Language (Racial) [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only (`UsesRaceName`) |

**Effect** — Never rolled; displayed as `Language (<race name>)` on the sheet.

**Formula** — `base = INT + CHA + 40`

**Scaling by skill level** — No mechanical effect.

**Interactions** — None.

**Edge cases** — Same id for every race; the display name is the only difference.


#### SKL-PERCEPTION: Perception [PARTIAL]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | Combat only |
| Cost | Free (rolled once per NPC turn) |
| Cooldown | One roll per NPC turn |
| Range / Target / Area | 8 tiles (`CombatSenseRadius`) |
| Duration | Instant (reveals the enemy for the encounter) |
| Code Ref | `GameConsole.CombatSense.cs` |

**Effect** — The only skill check that reveals enemies you cannot see during combat.

**Formula** — **roll modifier, not skill modifier**: `adjusted = d100 + (−40)` (`CombatSensePerceptionBonus = −40`); sensed if `roll < 99 && adjusted ≤ perception`; the degree is then `GetDegree(max(1, adjusted), perception)`. A raw 99–100 always fails.

**Scaling by skill level** — Every +1 Perception makes the −40 penalty easier to beat; there is no other use.

**Interactions** — Enemies revealed by combat sense are drawn at full detail (`IsNpcSensedInCombat`). During combat, living/conscious allies (`playerAlly`) within **8 tiles Euclidean distance, inclusive**, on the current map are drawn at full detail outside the facing cone and in darkness **only with clear line of sight** from the player. Intervening opaque tiles (including walls and closed doors) block this ally visibility, using the existing Bresenham LOS rules. No Perception roll or ally AI `combat` state is required. Outside FOV, only the ally glyph/color/mirror is overlaid on normal fog; terrain, items, enemies and exploration memory are not revealed. Beyond 8 tiles or outside combat, normal visibility applies. Dead/unconscious allies keep the existing corpse/visibility rules.

**Ally visibility regression checks** — During combat, place an ally behind the player with a clear path at distance 8: its glyph must remain visible without turning or a Perception roll, even in an unexplored/dark cell or a non-combat AI state. Add an intervening wall or closed door: the ally must disappear; remove the wall or open the door: it must reappear. Repeat with the ally in AI `combat` state to verify no sensing fallback bypasses LOS. At distance 9, on another level, or after combat ends, it must follow normal FOV. Test diagonal distances (e.g. offset 5,6 is inside; 6,6 is outside), tiny allies, hit flashes, unconscious/dead allies, and verify no extra terrain/items/enemies are revealed or exploration bits recorded.

**Edge cases** — Because the −40 hits the **roll**, a Perception of 40 or less can never succeed (roll 1 − 40 = −39 is still > skill only if skill < −38… in practice ≤ 40 → impossible). At skill 45+ the odds rise quickly. Inside the bright FOV, or beyond 8 tiles, no roll happens and the enemy is simply hidden/revealed.


#### SKL-RIDE: Ride [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. No mount system.

**Formula** — `base = DEX + POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Class prerequisite for Cavalier.

**Edge cases** — —


#### SKL-SING: Sing [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled.

**Formula** — `base = CHA + POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Class prerequisite for Bard (both variants).

**Edge cases** — —


#### SKL-STEALTH: Stealth [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — **Never rolled.** The `h` key toggles a *visual* stealth overlay (draws NPC vision cones) but does not change any detection check — NPCs still detect the player by their own vision.

**Formula** — `base = DEX + INT`

**Scaling by skill level** — No mechanical effect.

**Interactions** — `_isStealthMode` affects only rendering (`BuildNpcVisionCells`, NPC vision tint).

**Edge cases** — This is the largest gap between data and code in the skill list — see `OQ-01`.


#### SKL-SWIM: Swim [IMPL]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | Free (rolled automatically on entering deep/very deep water); reaching a submerged item costs 1 action out of combat, or **3 AP** in deep water in combat (very deep is unreachable in combat) |
| Cooldown | Rolled on `0/1 → 2/3`, on `2 → 3`, and on jumping into `2/3` |
| Range / Target / Area | Self (or target loot cell for item retrieval) |
| Duration | The stretch of deep water (until returning to `depth ≤ 1`) |
| Code Ref | `GameConsole.Skills.cs:RollSwimming`, `TickWaterPerAction`, `GameConsole.LootTargets.cs:WaterGateForRetrieve` |

**Effect** — Governs whether you swim on the surface or flounder underwater in deep (`depth 2`) and very deep (`depth 3`) water, and whether you can retrieve items lying on submerged tiles. Full water, breath, fatigue, and drowning pipeline: **§3.4.2 (`WLD-056`–`WLD-066`)**.

**Formula** — `skill = ApplyFatigueToSkill(Fatigue, Swim)`; `GetDegree(d100, skill)`. Item retrieval (`WaterGateForRetrieve`): `ApplyFatigueToSkill(Fatigue, max(0, Swim − 25))` in deep water, `max(0, Swim − 65)` in very deep water.

**Scaling by skill level** — **Success / Critical** = surface swimming; **Fail** = floundering (`Underwater = true`, holds breath for `max(1, Endurance)` actions, then rolls Endurance every 20 actions or drowns at `Fatigue ≥ 6` `Incapacitated`); **Fumble** = floundering **plus `+1` Fatigue level**.

**Interactions** — Swim weight limit = `floor((STR + CON) / 2) × 1000 g` (integer division). At `≥ 100 %` of the limit you sink, hold breath, walk the bottom, and cannot exit `very deep` except to `very deep` or exit `deep` straight onto dry land (`WLD-058`). Surface-swimming at `< 30 %` of the limit costs 0 fatigue; `30–39 %` → 1 Fatigue / `200` actions; `40–49 %` → `100`; `50–59 %` → `45`; `60–69 %` → `30`; `70–79 %` → `20`; `80–89 %` → `15`; `90–99 %` → `10`.

**Edge cases** — No roll on `3 → 2`, `2 → 2`, `3 → 3`, or exiting to `0/1`. Jumping into `depth ≥ 2` always submerges first (extinguishing held torches/lanterns into `Storage`), then rolls `Swim` to kick back up. Reaching `Fatigue ≥ 4` (`Exhausted`) forces a swimmer underwater even after passing `Swim`. Suffocation fatigue recovers at `1 / 40` actions on surfacing, whereas load/fumble fatigue currently has no recovery path (`DSC-56`).


#### SKL-UNARMED: Unarmed [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, monster stat blocks only |

**Effect** — Never rolled. Fist attacks use `CombatStyleValue` and default damage `1d3`; a `goose_beak`-style natural weapon is a normal `weapon` tile.

**Formula** — `base = STR + DEX`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Listed as a Berserker class prerequisite.

**Edge cases** — The default `1d3` weapon damage applies whenever no weapon is readable, so it is what an “unarmed” strike actually deals.


#### SKL-WILLPOWER: Willpower [UNUSED]

| Field | Value |
|---|---|
| Type | Standard skill |
| Requirements | None |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs` only |

**Effect** — Never rolled. No mental coercion or fear mechanic exists.

**Formula** — `base = POW × 2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Class prerequisite for Cavalier and Cleric.

**Edge cases** — —


### 7.3 Professional skills (38 cards)

Exactly **3** of these can be chosen at creation (`ProSkillPicker`, capped at 3); the rest show on the sheet at 0.

#### SKL-ARCANE_CASTING: Arcane Casting [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation (1 of the professional picks) |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — No spell/magic system exists in the code — no mana cost, no casting action, no effect. Retained as class-prerequisite data only.

**Formula** — `base = INT+POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Used as a class prerequisite: Bard (Arcane) needs Arcane Casting ≥ 50.

**Edge cases** — Magic Points are computed and displayed but never spent (`RES-006`).


#### SKL-ARCANE_KNOWLEDGE: Arcane Knowledge [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation (1 of the professional picks) |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — No spell/magic system exists in the code — no mana cost, no casting action, no effect. Retained as class-prerequisite data only.

**Formula** — `base = INTx2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Used as a class prerequisite: Bard (Arcane) needs Arcane Knowledge ≥ 50.

**Edge cases** — Magic Points are computed and displayed but never spent (`RES-006`).


#### SKL-CHANNEL: Channel [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation (1 of the professional picks) |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — No spell/magic system exists in the code — no mana cost, no casting action, no effect. Retained as class-prerequisite data only.

**Formula** — `base = POWx2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Used as a class prerequisite: Bard (Druidic) and Cleric need Channel ≥ 50.

**Edge cases** — Magic Points are computed and displayed but never spent (`RES-006`).


#### SKL-PIETY: Piety [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation (1 of the professional picks) |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — No spell/magic system exists in the code — no mana cost, no casting action, no effect. Retained as class-prerequisite data only.

**Formula** — `base = POW+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Used as a class prerequisite: Bard (Druidic) and Cleric need Piety ≥ 50.

**Edge cases** — Magic Points are computed and displayed but never spent (`RES-006`).


#### SKL-ACTING: Acting [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = CHAx2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-ACROBATICS: Acrobatics [IMPL]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | Free reactive check |
| Cooldown | None |
| Range / Target / Area | Self |
| Duration | Instant |
| Code Ref | `GameConsole.CombatEffects.cs:ResolveBashImmovableObstacleCheck` (`CMB-117`) |

**Effect** — Rolled (when higher than `Athletics`) at **Hard** difficulty (`ceil(skill × 2 / 3)`, reduced by one-third) when `Bash` forces the character into a `type: "object_immovable"` obstacle (at their back or along the knockback path); failing (`< Success`) knocks the character `"prone"` and drains `−14%` Stamina (`0.14 × MaxSP`).

**Formula** — `base = STR+DEX`; `skill = ApplyFatigueToSkill(Fatigue, Acrobatics)` (`0` if not trained/present); `hardSkill = ceil(max(Acrobatics, Athletics) × 2 / 3)`.

**Scaling by skill level** — Each `+3` points in `Acrobatics` (above `Athletics`) raises the Hard balance roll target by `+2%` (e.g. `40% → 27%`, `60% → 40%`).

**Interactions** — Compares against fatigue-adjusted `Athletics` (`STR+DEX` fallback on NPCs) and uses whichever is larger. Class prerequisite for `Thief-Acrobat`.

**Edge cases** — —


#### SKL-ART: Art [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = POW+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-BINDING: Binding [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = POW+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-BUREAUCRACY: Bureaucracy [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INTx2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-COMMERCE: Commerce [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Trading is purely formula-based; no Commerce roll.

**Edge cases** — —


#### SKL-COURTESY: Courtesy [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Cavalier class prerequisite (≥ 50).

**Edge cases** — —


#### SKL-CRAFT: Craft [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = DEX+INT`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-CULTURE: Culture [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INTx2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-DEVOTION: Devotion [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = POW+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-DISGUISE: Disguise [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-ENGINEERING: Engineering [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INTx2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-EXHORT: Exhort [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-FOLK_MAGIC: Folk Magic [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = POW+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-GAMBLING: Gambling [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-HEALING: Healing [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-INVOCATION: Invocation [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INTx2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-LITERACY: Literacy [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INTx2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-LOCKPICKING: Lockpicking [IMPL]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | **None to attempt** — `s` → `Lockpicking` is offered to **every** character (untrained characters roll with `Lockpicking = 0`); `item_lockpick` in `Storage` is required for `easy` / `hard` / `veryHard` / `nearlyImpossible`, **not** for `trivial` or blank/unknown locks |
| Cost | One action (clock advances); not offered in combat (`s` is exploration-only) |
| Cooldown | None |
| Range / Target / Area | Adjacent cardinal tile (`s` → Lockpicking → `Up`/`Down`/`Left`/`Right`; diagonals not accepted) |
| Duration | Instant (permanent state change on target cell) |
| Code Ref | `GameConsole.Skills.cs:GetLockDcInfo`, `TryLockpickInDirection`, `OpenPickedLock`, `OpenPickedContainer` |

**Effect** — Unlocks a `"locked"` door (`MainTile` → sets `MainState = "closed"`, press `o` next to swing it open) or opens a `"locked"` container (`ObjTile` → sets `ObjState = "open"`). Full lock, key, and difficulty reference: **§3.4.3 (`WLD-067`–`WLD-074`)**.

**Formula** — `adjusted = ApplyFatigueToSkill(Fatigue, max(0, Lockpicking + modifier))`; `degree = autoSuccessRolls.Contains(d100) ? Success : CombatMath.GetDegree(d100, adjusted)`. Modifiers (`GetLockDcInfo`): `trivial +40` (no pick, auto `1–5`), `easy +20` (needs pick, auto `1–5`), `hard 0` (needs pick, auto `1–5`), `veryHard −20` (needs pick, auto `1–5`), `nearlyImpossible −50` (needs pick, auto `1`); **any blank, null, or unrecognised `lockDC` defaults to `trivial` (`+40`, no pick, auto `1–5`, per `DSC-45`)**.

**Scaling by skill level** — Higher Lockpicking raises `adjusted` (and above `50` adjusted opens a Critical window on rolls `6 .. ceil(adjusted/10)` — see `DSC-57`). Even an untrained character (`0`) has **40 %** on a `trivial` lock when Fresh.

**Interactions** — **Critical** unlocks and keeps the pick intact. **Success**, **Fail**, and **Fumble** each **consume 1 `item_lockpick`** whenever `requiresLockpick` is true (never on `trivial`/unlabelled). **Fumble** also sets `"jammed"` if the tile defines a `jammed` state (`DSC-58`: no shipped tile in `tiles.json5` currently defines `"jammed"`). Refused at `Fatigue ≥ 7` (`Semi-Conscious`).

**Edge cases** — `LockDifficulty.cs` (`5/10/15/20/25`) is dead code (`DSC-04`/`DSC-09`). `item_lockpick` is not yet in `tiles.json5` (`DSC-05`, `OQ-07`), so non-trivial locks cannot be attempted yet. Because `autoSuccessRolls` is evaluated *before* `GetDegree`, rolls `1–5` yield plain `Success` rather than `Critical`, and rolls `2–5` on `nearlyImpossible` still succeed via `GetDegree`'s `roll <= 5` rule (`DSC-57`).


#### SKL-LORE: Lore [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INTx2`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-MECHANISMS: Mechanisms [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `GameConsole.Skills.cs:10-44` |

**Effect** — The Skills menu offers `Mechanisms`, but selecting it only prints `"Mechanisms: nothing to use it on right now."` — no trap, lock or device check uses it.

**Formula** — `base = DEX + INT`

**Scaling by skill level** — No mechanical effect.

**Interactions** — Lockpicking handles all lock interaction instead.

**Edge cases** — Listed alongside Lockpicking in `UseSkillMenuItems`, so it looks implemented in the UI.


#### SKL-MEDITATION: Meditation [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+CON`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-MUSICIANSHIP: Musicianship [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = DEX+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-MYSTICISM: Mysticism [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = POW+CON`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-NAVIGATION: Navigation [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-ORATORY: Oratory [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = POW+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-SEDUCTION: Seduction [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-SHAPING: Shaping [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-SLEIGHT: Sleight [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = DEX+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-STREETWISE: Streetwise [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = POW+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-SURVIVAL: Survival [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = CON+POW`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-TEACH: Teach [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+CHA`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-TRACK: Track [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = INT+CON`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —


#### SKL-TRANCE: Trance [UNUSED]

| Field | Value |
|---|---|
| Type | Professional skill |
| Requirements | Chosen during creation |
| Cost | — |
| Cooldown | None |
| Range / Target / Area | — |
| Duration | — |
| Code Ref | `charCreation.cs`, `skills.json5` |

**Effect** — Never rolled; there is no code path that reads this skill.

**Formula** — `base = POW+CON`

**Scaling by skill level** — No mechanical effect.

**Interactions** — —

**Edge cases** — —

### 7.4 Combat styles (7 entries)

Combat styles are **not** in `standardSkills` or `professionalSkills`. They are a third, flat list of names in `skills.json5`, plus one value on the character: `CombatStyle` (string) and `CombatStyleValue` (int).

| ID | Rule | Status | Detail | Code Ref |
|---|---|---|---|---|
| SKL-CS-01 | There are **7** combat styles: `Berserker`, `Cavalier`, `Fighter`, `Paladin`, `Ranger`, `Thief`, `Thief-Acrobat` | `[IMPL]` | `skills.combatStyles` | `skills.json5` |
| SKL-CS-02 | The style is **derived from the class**, not chosen: `ClassDef.CombatStyleName` (7 of 14 classes have one; the other 7 have `null` → `CombatStyleValue = 0`) | `[IMPL]` | `_ccCombatStyle = cls?.CombatStyleName` | `charCreation.cs:798` |
| SKL-CS-03 | `CombatStyleValue = EvaluateSkillFormula("STR+DEX") + CombatStyleBonus`, capped at **+10** from the skill-point pool | `[IMPL]` | `SkillBonusCapPerSkill = 10` | `charCreation.cs:1253`, `charCreation.cs:1012` |
| SKL-CS-04 | `CombatStyleValue` is the **attack and parry skill for melee** (`GetEffectiveCombatSkill`). No other skill affects melee accuracy | `[IMPL]` | see `CMB-006` | `GameConsole.CombatEffects.cs:112` |
| SKL-CS-05 | The style **name has no mechanical effect**. It is displayed on the char sheet and used only to match a class prerequisite marked `combatStyle: true` | `[IMPL]` | `ResolvePrereqValue` | `charCreation.cs:298` |
| SKL-CS-06 | NPCs store `CombatStyle` + `CombatStyleValue` in `NpcStateDto`; the value is read, the name is not | `[IMPL]` | `monsters.json5`, `npcStartState.json` | `NpcState.cs:135` |
| SKL-CS-07 | No combat style grants a special ability, bonus, penalty, weapon restriction or tactic. All 7 are mechanically identical apart from their number | `[IMPL]` | grep: no read of `CombatStyle` string outside char-gen | — |

#### SKL-CS: Combat Style (all 7 named styles) [PARTIAL]

| Field | Value |
|---|---|
| Type | Character-level numeric skill (not a standard/professional skill) |
| Requirements | Class with `combatStyleName != null`: Berserker, Cavalier, Fighter, Paladin, Ranger, Thief, Thief-Acrobat |
| Cost | Up to 10 of the 100 creation skill points |
| Cooldown | None |
| Range / Target / Area | Self (used for every melee attack and parry) |
| Duration | Permanent |
| Code Ref | `charCreation.cs:1253`, `GameConsole.CombatEffects.cs:112`, `PlayerState.cs:33` |

**Effect** — The single number used for every melee attack roll, every parry roll, and the attacker skill in all opposed combat checks (disarm, bleed, evade-vs-attack, Enhance Parry).

**Formula** — `CombatStyleValue = EvaluateSkillFormula("STR+DEX", characteristics) + combatStyleBonus`, `combatStyleBonus ∈ [0, 10]`. At the moment of use, `GetEffectiveCombatSkill` applies: disarmed without a shield → **0** (except unarmed humanlike NPCs); blinded → **−25**; off-hand weapon → **−40**; then `ApplyFatigueToSkill(fatigue, max(0, value))`.

**Scaling by skill level** — Linear: every +1 is +1 % on attack and parry. There are no style-specific bonuses, so a Thief with 60 and a Paladin with 60 fight identically.

**Interactions** — `CHR-011` (creation pool), `CMB-006` (effective skill), `CMB-023` (no style-based gait or tactic), `CHR-020` (class rank requires style ≥ 50 where the class prerequisite is `combatStyle`).

**Edge cases** — A character whose class has no combat style has `CombatStyleValue = 0`: only rolls of 1–5 (always-success) can hit, and every opposed check is lost unless the opponent also fails. NPC `CombatStyleValue` comes straight from `monsters.json5` / `npcStartState.json` (e.g. `oswin_innkeeper` = 70, `goblin` = 52, `goose_albert` = 57, `cat_ginger` = 0) with no formula applied. The monster style `"Goblin Warrior"` is **not** in the `combatStyles` list — the list is unused by game code, so this is harmless but inconsistent (see `DSC-10`).


---

## 8. Balance Tables

Every tunable number found in code, in one place. Each row names the **exact identifier** to edit. Nothing here is duplicated by hand — earlier sections reference these rows.

### 8.1 Time & clock (`GameClock.cs`)

| Constant | Value | Meaning | Status |
|---|---|---|---|
| `TicksPerAction` | 20 | clock ticks per ordinary action | `[IMPL]` |
| `ActionsPerMinute` | 8 | actions per game minute | `[IMPL]` |
| `TicksPerMinute` | 160 (`8 × 20`) | derived | `[IMPL]` |
| `RoundTicks` | 100 | clock ticks per combat round (0.625 min) | `[IMPL]` |
| `MinutesPerDay` | 1440 | day length | `[IMPL]` |
| Start time | Day 1, 11:00 (`TotalTicks = 660 × 160`) | `GameClock()` ctor | `[IMPL]` |
| `DayNames` | 7 names, cycling | Plowsday…Restday | `[IMPL]` |

### 8.2 Combat & action points

| Constant | Value | Meaning | Status |
|---|---|---|---|
| `CombatItemActionCost` | 2 AP | equip / unequip / drink / loot / put away in combat | `[IMPL]` |
| `CombatUnequipApCost` | 1 AP | unequip (helmet costs 2 — `GetCombatUnequipCost`) | `[IMPL]` |
| `NpcRearmApCost` | 2 AP | NPC picking its weapon back up | `[IMPL]` |
| `RegainFootingApCost` | 2 AP | stand up from prone | `[IMPL]` |
| `CombatJumpApCost` | 2 AP | combat jump | `[IMPL]` |
| `QuickSlotCount` | 2 | consumable quick slots (1 AP to use in combat) | `[IMPL]` |
| `OffHandSkillPenalty` | 40 | off-hand weapon skill penalty | `[IMPL]` |
| `BlindSkillPenalty` | 25 | blinded skill penalty | `[IMPL]` |
| `ImprovisedShieldMinStr` | 15 | STR needed to use a chair/stool as a ward | `[IMPL]` |
| `NpcAutoEvadeMinSkill` | 50 | NPC auto-evades projectiles only at ≥ this Evade | `[IMPL]` |
| `NpcEvadeMinDistance` | 2 | …and only when the shooter is **more** than this many tiles away | `[IMPL]` |
| Ranged close range | first `range` band | range for opening/rear-shot `Choose Location`; Critical hits retain the any-range exception (`CMB-073`) | `[IMPL]` |
| `ProjectileMsPerTile` | 35 ms | cosmetic flight speed | `[IMPL]` |
| `ProjectileGlyph` | 42 (`*`) | projectile glyph | `[IMPL]` |
| `TargetWeaponHandLocation` | `"Right Arm"` | `Serious`-wounded hit location `PickLocationAI` targets first for `Choose Location` (`CMB-112`) | `[IMPL]` |
| `BashShieldDamagePerTile` | `3` | pre-mitigation damage per knockback tile for `shield` / `WeaponHand` `improvisedShield` (`CMB-116`) | `[IMPL]` |
| `BashWeaponDamagePerTile` | `5` | pre-mitigation damage per knockback tile for `"bash"` bludgeoning weapons (`CMB-116`) | `[IMPL]` |
| `BashStaminaDrainPercent` / `BashStaminaDrainFraction` | `14` / `0.14` | `14%` of `MaxSP` drained on `Bash` wall-slam, a failed `object_immovable` Hard check (`CMB-117`), **and** a `Stun Location` Chest/Abdomen blow (`CMB-134`) — one shared constant; the percent form also supplies the wording of every log line | `[IMPL]` (was `17%`; lowered v0.49) |
| `WeaponSizeOrder` | `S, M, L, H, E` | ranks 0–4 for parry/ward size maths | `[IMPL]` |
| Bow range cap | 100 tiles | `Math.Min(bowRange, 100)` at aim time | `[IMPL]` |
| Minimum shot distance | 2 tiles | `CMB-068` | `[IMPL]` |

### 8.3 Movement, jump, swim

| Constant | Value | Meaning | Status |
|---|---|---|---|
| `RaceMovementTable` | human/dwarf/elf/half-elf/half-orc **6**, gnome/halfling **4** | base movement rate | `[IMPL]` |
| Diagonal cost | 1.5 | `GLB-014` | `[IMPL]` |
| `JumpDistanceRollModifier` | 1→−50, 2→−20, 3→−10, 4→+10, 5→+20; >5 = `20+(d−5)×10` | used **negated** on the skill | `[IMPL]` |
| Jump distance | `max(0, floor(sqrt(0.4×max(0,athletics−weightKg)−9.75)−0.5))` | `ComputeMaxJumpDistance` | `[IMPL]` |
| Jump 5-tile gate | Athletics ≥ 115 | otherwise capped at 4 | `[IMPL]` |
| Heavy-armour jump | −1 tile | `IsHeavyArmourEquipped` | `[IMPL]` |
| Bad legs | 1 Serious leg → cap 1; 2 → 0 | `CountBadLegs` | `[IMPL]` |
| Diagonal jump | `max(1, floor(cardinal / 1.5))` | | `[IMPL]` |
| Swim weight limit | `((STR+CON)/2) × 1000 g` | ≥ limit → sink & walk the bottom | `[IMPL]` |
| `SwimFatigueIntervalActions` | <30 % 0, 30–39 % 200, 40–49 % 100, 50–59 % 45, 60–69 % 30, 70–79 % 20, 80–89 % 15, ≥90 % 10 | actions per fatigue level while swimming loaded | `[IMPL]` |
| Swim item retrieval | deep **−25**, very deep **−65** | `WaterGateForRetrieve` | `[IMPL]` |
| `AsphyxiaRepeatActions` | 20 | actions between asphyxia checks while under | `[IMPL]` |
| `SuffocationRecoverActions` | 40 | actions per recovered suffocation level | `[IMPL]` |
| `WaterFrameSeconds` | 0.25 s | water animation frame | cosmetic |

### 8.4 Fatigue, wounds, death, corpses

| Constant | Value | Meaning | Status |
|---|---|---|---|
| `FatigueFresh…FatigueDead` | 0…9 | ladder index | `[IMPL]` |
| `GetMaxStaminaPool` (`MaxSP`) | `max(1, raw Athletics × 3)` (`(STR + DEX) × 3` fallback) | combat Stamina Pool ceiling | `[IMPL]` |
| `StaminaToFatigueLevel` | `≥89%` Fresh, `≥75%` Winded, `≥60%` Tired, `≥45%` Wearied, `≥25%` Exhausted, `≥12%` Debilitated, `≥5%` Incapacitated, else Semi-Conscious | Stamina % → Fatigue (`0..7` floor) | `[IMPL]` |
| `fatigueRollMaxByLevel` | `[0, 3, 5, 7, 8, 9, 10, 12]` | d100 trigger range `1..N` for each newly crossed Fatigue level Winded through Semi-Conscious; no checks at Comatose or worse; configured with default form `goose_albert` | `[IMPL]`; `DATA/shapeshifting_artifact.json5` |
| `GetStaminaCeilingForFatigueBand` | `100 / 88 / 74 / 59 / 44 / 24 / 11 / 4 / 0 %` | restored-body Stamina ceiling on artifact reversion, Fresh through Dead | `[IMPL]` |
| `GetZoneAnchorPercent` | `100 / 85 / 70 / 55 / 35 / 22 / 11 / 4 / 0 %` | `zone_lowest + 10%` anchor (`Fresh..Semi-Conscious`); bottom two bands pinned to their own ceilings (see `FAT-014`) | `[IMPL]` |
| `GetArmourWeightFactor` (`AWF`) | `1 + (ArmourWeight_kg / 30)` | `Armour + Boots + Helmet + Clothing + Shield (incl. improvisedShield)` weight factor | `[IMPL]` |
| `GetWeaponWeightFactorForTile` (`WWF`) | `1 + (WeaponWeight_kg / 3)` | attack / parry weapon weight factor | `[IMPL]` |
| `StaminaBaseMoveCost` / `RegainFooting` / `FloorTake` / `Parry` | `1.0` (`× AWF` move/regain; flat `1.0` floor take; `× WWF` parry) | combat action SP costs | `[IMPL]` |
| `StaminaBaseJumpCost` / `Evade` / `Attack` | `2.0` (`× AWF` jump; flat `2.0` evade; `× WWF` melee attack) | combat action SP costs | `[IMPL]` |
| `GetBowShotStaminaCost` | `1.0` (`bow_short`), `1.5` (`bow_composite`), `2.0` (`bow_long`) | ranged shot SP cost | `[IMPL]` |
| `StaminaRecoverIntervalActions` | `40` actions (`5 min`) | `−1` non-blood-loss Fatigue level outside combat | `[IMPL]` |
| `potion_vigor` (`DrinkVigorPotion`) | `1d3+1` levels (`weight 300`, `cost "25" H`) | restores non-blood-loss Fatigue (`FAT-016`) | `[IMPL]` |
| Food recovery | `12 H` per Fatigue level; maximum `2` recoveries per `12` in-game hours | `itemType: "food"` is eaten from Inventory outside Combat mode; progress carries between meals and persists across saves (`FAT-022`) | `[IMPL]` |
| `ApplyFatigueToSkill` | `×1` (Fresh), `ceil(×2/3)` (Winded/Tired), `ceil(×1/2)` (Wearied/Exhausted), `ceil(×1/5)` (Debilitated/Incapacitated), `0` (`≥ 7` or `skill ≤ 0`) | multiplicative skill grade by level | `[IMPL]` |
| `FatigueApPenalty` | `0, 0, 0, 0, 1, 1, 2` | AP penalty for levels `0..6` (`≥ 7` gets `0` total AP) | `[IMPL]` |
| `FatigueInitiativePenalty` | `0, 0, 0, 2, 4, 6, 8` | by level | `[IMPL]` |
| `ApplyFatigueMovement` | Fresh/Winded normal; Tired & Wearied `−1` tile; Exhausted & Debilitated `floor(b/2)`; `≥` Incapacitated `0` | minimum `1` when `< Incapacitated` | `[IMPL]` |
| Bleed interval (out of combat) | `healingRate ≤ 1 ? 30 : (30 × healingRate)/5 + 30` actions per level | `BleedIntervalActions` | `[IMPL]` |
| Bleed interval (in combat) | 1 level per round | `EFF-003` | `[IMPL]` |
| `SeriousWoundRecoveryDelayDays` | 21 | days before a Serious location starts healing | `[IMPL]` |
| Daily healing | `HealingRate` per location per new day | `ApplyDailyHealing` | `[IMPL]` |
| Stun from Serious/Major | `1d3` Active/Reactive turns, existing value kept if larger | `SetWoundStunTurns` | `[IMPL]` |
| `CorpseGreyAfterMinutes` | 120 min | corpse turns grey | cosmetic |
| `CorpseDecayDays` | 7 days | corpse becomes bones | `[IMPL]` |
| `CorpseCleanupDays` | 14 days | corpse removed | `[IMPL]` |
| `CorpseTileId` | `"corpse"` | corpse object tile | `[IMPL]` |
| `ProjectileTakeAtOnce` | 24 | max projectiles taken from a container per action | `[IMPL]` |
| `QuiverCapacity` | 24 | max arrows in the quiver | `[IMPL]` |
| `SlingPouchCapacity` | 20 | max sling stones stored in the separate persisted Pouch contents | `[IMPL]` |

### 8.5 Inventory, containers, trade

| Constant | Value | Meaning | Status |
|---|---|---|---|
| Carry capacity | `Weight_kg × 0.5 × (STR+CON) / 24` kg | `GetCarryCapacityKg` | `[IMPL]` |
| `maxCapicity` (data key) | per container, kg | misspelled `MaxCapacity` in the tile source | `[IMPL]` |
| `HooflingsPerSsc` | 12 | `12 H = 1 SSC` | `[IMPL]` |
| `SscPerSc` | 24 | `24 SSC = 1 SC` | `[IMPL]` |
| `ScPerGc` | 24 | `24 SC = 1 GC` | `[IMPL]` |
| `HooflingsPerGc` | 6912 | `6912 H = 1 GC` | `[IMPL]` |
| Tile `cost` unit | H | all `cost` values in `tiles.json5` are Hooflings; prices/balances display SSC and H (`16 H` → `1 SSC, 4 H`) | `[IMPL]` |
| Vendor `defaultQty` | `"2d4"` (`vendor_orson_whitby`) | restock quantity | `[IMPL]` |
| Vendor `defaultPriceFormula` | `"cost*1.1+1d3"` | buy price, calculated in H | `[IMPL]` |
| Vendor `sellBackRate` | 0.5 | vendor pays `max(1 H, round(cost × 0.5))` | `[IMPL]` |
| Vendor `gold` | `"3d100+100"` | configured in SSC, converted to H on restock | `[IMPL]` |
| Vendor `restockDays` | 7 | in-game days per restock | `[IMPL]` |
| Vendor stock `minRank` | 0 by default; Orson's five stock entries currently require Rank 0 | higher-rank stock is seeded but hidden from the trade list until the player's class rank qualifies | `[IMPL]` |
| Vendor dialogue | `DATA/dialogues.json5` | NPC `DialogueId` selects a node graph; Orson's default greetings are random, with 09:00–10:00 and 17:30–18:30 overrides; `openVendor` enters trading | `[IMPL]` |
| Talk range | 1 or 2 cardinal tiles | adjacent or with one clear tile between; an intervening wall blocks the farther check | `[IMPL]` |
| Restock level gate | `level = 1` hard-coded | `MinLevel > 1` entries never appear | `[IMPL]` (dead) |

### 8.6 Sight, light, world

| Constant | Value | Meaning | Status |
|---|---|---|---|
| `Chunk.Size` | 64 | tiles per chunk edge | `[IMPL]` |
| `FovConeDegrees` | 120 | player vision cone | `[IMPL]` |
| `InteriorFovRadius` | 4 | interior/enclosed radius | `[IMPL]` |
| `MaxExteriorFovRadius` | 14 | noon exterior radius | `[IMPL]` |
| `NightFovRadius` | 8 | flat night radius | `[IMPL]` |
| Exterior FOV ramp | 05:30 8→10, 06:30 10→14, 12:00 14→12, 20:00 12→8, 20:40 8→8, 21:00→8 flat | `ComputeExteriorFovRadius` | `[IMPL]` |
| `NightFloorBrightness` | 25 % | night ambient | `[IMPL]` |
| `NoonPeakBrightness` | 100 % | noon | `[IMPL]` |
| `PlateauStartBrightness` / `PlateauEndBrightness` | 95 % / 85 % | 13:00 / 18:00 | `[IMPL]` |
| `DuskBrightness` | 55 % | 20:00 | `[IMPL]` |
| `BrightnessChangeThresholdPercent` | 2 % | lighting refresh threshold | `[IMPL]` |
| `DimmerRadiusMultiplierDay` / `Night` | 4 / 10 | outer dim ring | `[IMPL]` |
| `EnclosedUnseenBrightness` | 0.25 | unseen brightness factor | `[IMPL]` |
| `NightOrEnclosedBrightBoost` / `FovBrightBoost` / `FovDimBoost` | 1.15 / 1.15 / 1.05 | brightness boosts | cosmetic |
| `EmitLightRadius` | 9 | max emitLight scan | `[IMPL]` |
| `CarriedLightSelfFactor` | 0.6 | how much your own light lights you | cosmetic |
| `CarriedLightTierFactors` | 1.0, 0.75, 0.55, 0.4, 0.25 | per tier | cosmetic |
| `LightSources` | `warm_candle_light` (−15°, r1), `fireplace_light` (flicker, r2), `torch_light` (−15°) | `LightSources.All` | `[IMPL]` |
| `NpcAlertRadius` | 70 tiles | out-of-combat hostile alert zone | `[IMPL]` |
| `AllyJoinRadius` | 30 tiles | allies join a fight | `[IMPL]` |
| `CombatSenseRadius` | 8 tiles | combat Perception radius | `[IMPL]` |
| `CombatSensePerceptionBonus` | −40 (on the **roll**) | `SKL-PERCEPTION` | `[IMPL]` |
| `DoorPenalty` | 2.0 | pathfinding cost of a door | `[IMPL]` |
| `NpcSpeechHearRadius` | 8 tiles | NPCs "hear" speech lines | cosmetic |
| `NpcSpeechFlyRows` / `Cols` | 4 / 4 | speech flyover block | cosmetic |
| `SleepFadeOutSeconds` / `In` | 2.0 / 2.0 | bed sleep fade | cosmetic |
| `FloatingDamageDurationMs` / `FloatingHealDurationMs` | 1500 / 1500 | floating numbers | cosmetic |

**NPC size → full-detail visibility distance** (independent of FOV radius):

| Size | Day | Night | Night + lantern (tiers ≤ 2) | Night + torch (tiers > 2) |
|---|---|---|---|---|
| tiny | 2 | 1 | 1 | 2 |
| small | 12 | 2 | 3 | 4 |
| medium | 35 | 3 | 5 | 8 |
| large | 25 | 5 | 9 | 12 |
| huge | 67 | 15 | 20 | 30 |
| giant | 100 | 70 | 70 | 70 |

Constant names: `NpcSizeVisibleDistanceDay`, `NpcSizeVisibleDistanceNight`, `NpcSizeVisibleDistanceNightLantern`, `NpcSizeVisibleDistanceNightTorch`.

### 8.7 Shipped creatures (`DATA/monsters.json5`)

| id | STR | CON | SIZ | DEX | INT | POW | CHA | AP | Dmg bonus | MP | Move | Init | Hit points | Armour | Weapon | XP | Style value |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `bugbear` | `2d6+12` | `2d6+8` | `2d6+14` | `3d6` | `2d6+3` | `3d6` | `2d6` | 2 | `1d6` | 11 | 4 | 9 | Hd8 Ch10 Ab9 Ar7 Lg8 | Hd2 Ch8 Ab8 Ar2 Lg2 | `sword_long` | — | **0** |
| `goblin` | `1d6+4` | `3d6` | `1d6+4` | `4d6` | `2d6+5` | `3d6` | `2d6` | 3 | `-1d2` | 11 | 4 | 11 | Hd4 Ch6 Ab5 Ar3 Lg4 | Hd3 Ch3 Ab3 Ar0 Lg0 | `sword_short` | **65** | 52 |
| `orc` | `2d6+7` | `3d6+2` | `2d6+7` | `3d6` | `2d6+4` | `3d6` | `2d6` | 2 | `1d2` | 11 | 6 | 10 | Hd6 Ch8 Ab7 Ar5 Lg6 | Hd8 Ch5 Ab5 Ar0 Lg3 | `axe_battle` | — | **0** |

Note the `Arms N` / `Legs N` shorthand is expanded to both sides by `CombatMath.ParseHitPoints`.

### 8.8 Shipped NPC instances (`DATA/npcStartState.json`)

| Instance | Name | Team / disposition | Move | Init | Style value | Hit points | Weapon | Vendor? |
|---|---|---|---|---|---|---|---|---|
| `oswin_innkeeper` | Oswin | `playerAlly` / friendly | 4 | 10 | 70 | Hd8 Ch10 Ab9 Ar7 Lg8 | `oswins_silver_hammer` | no |
| `goose_albert` | — | `playerAlly` / friendly | 4 | 0 | 57 | Hd4 Ch5 Ab6 Ar3 Lg4 | `goose_beak` | no |
| `goblin` ×2 | goblin | `enemy` / neutral | 4 | 11 | 52 | Hd4 Ch6 Ab5 Ar3 Lg4 | `sword_short` | no |
| `cat_ginger` | — | neutral | 0 | 0 | 0 | — | — | no |

`ExpPoints` is present only on the two goblins (65 each).

### 8.9 Weapons, armour, shields (`tiles.json5`)

`weaponAP` is the weapon's own armour-piercing/threshold value when it is used to parry or as a target; `weaponHP` is its durability pool (`RES-008`). Both are `0`/absent-safe.

Ordinary L-size weapons reach second cardinals or adjacent diagonals; H reaches second cardinals/diagonals; E reaches cardinal distances 2–4. S/M reach adjacent tiles. Extended reach is blocked by intervening walls or closed doors, not objects. `shield` and `improvisedShield` attacks are always adjacent-only, though their size still counts for parry/ward calculations.

| id | `damage` | `weaponSize` | `weaponAP` | `weaponHP` | weight (g) | `cost` (H) | `itemType` | `combatEffects` |
|---|---|---|---|---|---|---|---|---|---
| `sword_wooden` | `1d2` | M | 6 | 3 | 450 | 1 | weapon | `bash` |
| `sword_short` | `1d6` | M | 6 | 8 | 650 | 33 | weapon | `bleed`, `impale` |
| `sword_long` | `1d8` | M | 6 | 12 | 450 | 1 | weapon | `bleed`, `impale` |
| `mace` | `1d8` | M | 6 | 6 | 520 | 1 | weapon | `bash`, `stunLocation` |
| `axe_battle` | `1d6+1` | M | 4 | 8 | 850 | 1 | weapon | `bleed`, `sunder` |
| `oswins_silver_hammer` | `1d8+2` | M | 3 | 8 | 1200 | 1 | weapon | — |
| `eating_knife` | `1d3` | S | 5 | 4 | 100 | — | weapon | — |
| `goose_beak` | `1d3` | S | 5 | 4 | 100 | 1 | weapon | — |
| `bow_short` | `1d6` | — | 4 | 4 | 900 | 1 | weapon | — |
| `shield_heater` | `1d4` (bash) | L | 6 | 12 | 2700 | — | shield | — |
| `item_chair_wooden` | `1d6` | M | 6 | 12 | 8000 | — | improvisedShield | — |
| `item_chair_wooden_mirrored` | `1d6` | M | 6 | 12 | 8000 | — | improvisedShield | — |
| `item_stool_wooden` | `1d6` | M | 6 | 12 | 5000 | — | improvisedShield | — |
| `armour_simple_leather` | — | — | — | — | 1500 | — | armour | `armourType Light`, AP **2**, `armourPenalty 2` (stored, never used) |
| door (generic) | — | — | — | — | — | — | door | `objectHP 35`, `objectAP 5` |

`bow_short` also carries `range "14/100/200"` and `load 2` (`§6.7`). `cost` is in H. `bleed`, `bash`, `stunLocation` and `impale` are consumed by code; Sunder uses `weaponType: "Two-handed"`, not the legacy `sunder` tag.
### 8.10 Character-creation tables (`DATA/characteristics.json5`)

Fully tabulated in `§4.2`–`§4.3`. Identifier → data key:

| Table | JSON key | Step key | Used by |
|---|---|---|---|
| Action Points | `actionPointsTable` | `actionPointsStep` (12) | `CHR-015` |
| Damage modifier | `damageModifierTable` | — | `CHR-016` |
| Healing rate | `healingRateTable` | `healingRateStep` (6) | `CHR-017` |
| Experience modifier | `experienceModifierTable` | `experienceModifierStep` (6) | `CHR-025` (never applied) |
| Luck points | `luckPointsTable` | `luckPointsStep` (6) | `CHR-026` |
| Hit points by location | `hitPointsByLocationTable` | `hitPointsStep` (5) | `CHR-030` |
| Age | `ageTable` | — | `CHR-013` |
| Size / height / weight | `sizeTable.json5` | — | `CHR-014` |
| Race attribute bounds | `races.json5` | — | `CHR-004` |
| Class stats & prerequisites | `classes.json5` | — | `CHR-008`, `CHR-020` |

Creation budgets: `CharacteristicsPointPool = 80`, `SkillPointPool = 100`, `SkillBonusCapPerSkill = 10`, max **3** professional skills, name ≤ 24 chars.

### 8.11 XP

| Constant / data | Value | Meaning | Status |
|---|---|---|---|
| `ExperienceTable.Thresholds` | `1000, 2000, 4000, 8000, 16000, 32000, 64000, 125000, 250000, 500000, 750000, 1000000, 1250000, 1500000, 1750000, 2000000, 2250000, 2500000, 2750000, 3000000` | full curve, **never read** | `[UNUSED]` |
| `ExperienceTable.Highlighted` | `2000, 32000, 750000, 2000000, 3000000` | the displayed "next" targets | `[IMPL]` |
| `npc.ExpPoints` | `goblin` 65, all others 0 | per-creature award | `[IMPL]` |
| Award trigger | first Major wound **or** death, once per NPC | `ExpAwarded` latch | `[IMPL]` |

### 8.12 Magic numbers not promoted to a named constant

| Location | Literal | What it controls |
|---|---|---|
| `GameConsole.cs` `ResolveObjectAttackAt` | `"1d2"` | fallback weapon damage when nothing is equipped |
| `GameConsole.CombatEffects.cs` `RollDamage` | `"1d3"` | unarmed / missing-weapon damage |
| `GameConsole.Skills.cs` fumble | `"1d2"` / `"1d4"` | which leg, endurance-fail damage |
| `GameConsole.Skills.cs` | `"1d2"` / `"1d3"` | asphyxia damage on Fail / Fumble |
| `GameConsole.Wounds.cs` | `"1d6+1"` | Minor-wound healing potion amount |
| `GameConsole.Corpse.cs` | `"#660000"`, `"#808080"` | blood / grey corpse tint |
| `GameConsole.cs` class-rank gate | `50` | prerequisite threshold (`SKL-00A`) |
| `GameConsole.Trade.cs` `EnsureVendorStocked` | `1` | hard-coded vendor stock level |
| `GameConsole.Combat.cs` `CanOverpowerGrip` | `2 × d ≥ v` | `disarmer.STR` vs `victim.STR` grip gate for `Disarm Opponent` (`CMB-063`) |
| `GameConsole.CombatEffects.cs` Disarm throw | `floor(bonus × 1.2)`, `floor(dist / 1.5)` | disarm throw distance & diagonal scaling (`CMB-114`) |
| `GameConsole.Combat.cs` / `CombatEffects.cs` Bash | `"1d4"` other-tool Chest bonus / `"1d6"` real-shield Chest bonus, `0.14` (`−14%` SP), `ceil(skill × 2/3)`, `SIZ × 2` | Bash back-to-wall bonus damage + Stamina drain, Hard `object_immovable` roll (`−1/3`) + failed-roll Stamina drain, and max target `SIZ` (`CMB-116`, `CMB-117`) |
| `charCreation.cs` name limit | `24` | character-name length |


---

## 9. Code Map

### 9.1 Repository layout

| Path | Role | Authoritative? |
|---|---|---|
| `MyRoguelike/MyRoguelike/` | the game — 74 `.cs` files, one `partial class GameConsole` spread over ~40 partials plus ~30 helper classes | **yes** |
| `DATA/` | 21 data files (`tiles.json5`, `1town_map.json`, `races.json5`, `classes.json5`, `skills.json5`, `monsters.json5`, `npcs.json5`, `shapeshifting_artifact.json5`, …) | **yes** |
| `RoguelikeMapEditor/RoguelikeMapEditor/` | standalone map/NPC authoring tool — 24 `.cs` files, its own copies of `TileDefinition`, `NpcState`, `LockDifficulty`, `ItemInstance`, `EquipmentSlots`, and `NpcAttributeCalculator` / `NpcSkillFormula` (which re-implement the game's derivation formulas) | secondary — mirrors the game, never read by it |

Runtime files written by the game (all in `DATA/`, next to the executable's working directory):

| File | Written by | Meaning |
|---|---|---|
| `player_start.json` | character creation (`charCreation.cs:FinalizeCharacter`) | the template a NEW GAME copies from; **overwritten** by each new character |
| `player_save.json` | `F2` / bed sleep / any `SavePlayerState()` | the live player |
| `world_save.json` | `GameConsole.SaveWorld` | overlay of changed chunks/levels |
| `npcSaveState.json` | `GameConsole.SaveNpcStates` | live NPC list |

`1town_map.json`, `npcStartState.json`, `NpcVision.json`, `tiles.json5`, `races.json5`, `classes.json5`, `skills.json5` and the other definition files are **read-only** to the game.

### 9.2 File → system responsibility

| File | Lines | Systems covered |
|---|---|---|
| `Program.cs` | 29 | window 110×60, `18x18font.font`, game start |
| `GameConsole.cs` | 5112 | main loop, input dispatch (`ProcessKeyboard`), map render + lighting, FOV/bands, world/level load & save, inventory & containers, pickup/drop, doors & stairs, beds & sleep, examine/look, object (non-NPC) combat, floating numbers, trade UI hooks |
| `GameConsole.Combat.cs` | 2134 | encounter start/end, cycle/AP engine, player action menus, gait & movement budget, targeting cursors, NPC combat turns, initiative, target selection. **`PumpCombat()` is the single driver** |
| `GameConsole.CombatEffects.cs` | 825 | melee exchange, parry, special-effect catalogue & AI priority, `GetEffectiveCombatSkill`, blindness bookkeeping, `RollDamage` |
| `GameConsole.Wounds.cs` | 455 | damage application, wound severity, stun, death, endurance resist, daily healing, bleed bookkeeping, `DrinkHealingPotion` & `DrinkVigorPotion` |
| `GameConsole.Fatigue.cs` | 808 | fatigue ladder, Combat Stamina Pool (`MaxSP = Athletics × 3`, bands, `zone_lowest + 10%` anchors), `AWF` (incl. shields) / `WWF`, skill/AP/initiative/movement modifiers, bleed→fatigue (`BloodLossFatigue`), shapeshift trigger hook, `40`-action & bed-sleep recovery |
| `GameConsole.Artifact.cs` | 488 | remembered NPC form, body snapshot/transformation/reversion, natural weapon/armour, deferred saves, smoke-puff VFX and poof SFX |
| `ShapeshiftingArtifactDefinition.cs` | 81 | load/validate `DATA/shapeshifting_artifact.json5` defaults and d100 fatigue thresholds |
| `GameConsole.Evade.cs` | 202 | projectile evasion, `Regain Footing`, NPC auto-evade |
| `GameConsole.Ward.cs` | 218 | ward locations, coverage tables L/H, wardable items |
| `GameConsole.Ranged.cs` | 277 | bows, load cost, projectile flight, range/aim |
| `GameConsole.CombatLocation.cs` | 361 | Choose Location (melee + ranged), body-part targeting |
| `GameConsole.CombatItems.cs` | 152 | in-combat equip / unequip / drink / put away costs |
| `GameConsole.Inventory.cs` | 1521 | Inventory display and menus, item consume/drop/equip actions, food access outside combat and `Eat` interaction; quick slots exclude food |
| `GameConsole.Food.cs` | 107 | food-value Fatigue recovery, 12-hour cap/lockout and persisted meal progress |
| `GameConsole.Container.cs` | 607 | container Take/Put menus, Storage transfers, quantity prompts, corpse/ground-pile contents |
| `GameConsole.CombatSense.cs` | 75 | Perception-based enemy sensing (`CombatSenseRadius`) |
| `GameConsole.CombatSound.cs`, `CombatSoundTable.cs` | 148 / 218 | `sound_fx.json5` rule tables → sfx ids |
| `GameConsole.Hands.cs` | 181 | WeaponHand / ReadyHand rules, off-hand penalty, improvised shields |
| `GameConsole.Corpse.cs` | 547 | corpse creation, decay, cleanup, immortal revive |
| `GameConsole.Skills.cs` | 421 | jump aim, max distance, Athletic check, fumble |
| `GameConsole.Skills.cs` | 373 | water depth, swimming, breath, asphyxia, suffocation |
| `GameConsole.Water.cs` | 125 | water surface animation/colour |
| `GameConsole.Skills.cs` | 193 | `s` menu: Lockpicking (live), Mechanisms (stub) |
| `GameConsole.CharSheet.cs` | 408 | 3-tab character sheet, skill list + descriptions |
| `GameConsole.LevelArrival.cs` | 168 | stair/portal **arrival**: destination-or-random-free-neighbour landing, never on the player/another NPC, blocked player transition message and ally follow (`WLD-075`–`WLD-077`) |
| `GameConsole.HandSwap.cs` | 153 | Inventory **Switch hands**, both directions between the hands while the other is empty, free, with the conditions that gate it (v0.7–v0.8; thrown weapons v0.43) |
| `GameConsole.CombatStatusBar.cs` | 157 | the black combat bar under the info bar: damaged-location HP + State line (v0.3), indented one column to align with the place name (v0.6) |
| `GameConsole.Experience.cs` | 67 | XP line, `AwardExperienceIfMajorWound` |
| `GameConsole.LootTargets.cs` | 443 | loot/take target selection, water gate |
| `GameConsole.Trade.cs` | 394 | two-column trade window, net H settlement, restock |
| `GameConsole.Dialogue.cs` | 143 | `t` talk window (vendor option only) |
| `GameConsole.NpcSystem.cs` | 472 | NPC load/save, routines, speech bubbles, `NpcActionRunner` wiring |
| `GameConsole.NpcAwareness.cs` | 229 | out-of-combat detection, alert radius, pursuit |
| `GameConsole.NpcSleepIndicator.cs` | 130 | "Zzzz" animation |
| `GameConsole.FloatingHeal.cs` | 73 | `+N` heal numbers |
| `GameConsole.PauseMenu.cs` | 173 | Esc menu, keybindings list, save/load |
| `GameConsole.Sound.cs`, `SoundQueue.cs` | 211 / 47 | positional & queued sound playback |
| `charCreation.cs` | 1636 | full creation flow, attribute/skill/class logic, `player_start.json` write |
| `CombatMath.cs` | 135 | `GetDegree`, `CompareOpposed`, hit locations, HP-string parse/format, wound severity |
| `Dice.cs` | 81 | `Roll`, `RollExpression`; `SkillCheck` (**dead**) |
| `ExperienceTable.cs` | 25 | `Thresholds` (dead) + `Highlighted` (live) |
| `GameClock.cs` | 104 | tick clock, day names, saved-time restoration |
| `SolarLighting.cs` | 287 | sun brightness / hue / saturation, exterior FOV radius |
| `FieldOfView.cs` | 134 | cone + LOS |
| `LightSources.cs` | 107 | three emitLight definitions |
| `FireplaceFlicker.cs`, `ColorHsb.cs` | 85 / 106 | flicker + HSV helpers |
| `WorldModel.cs` | 306 | `Cell`, `Chunk`, `Level`, `WorldMap`, corpse fields |
| `WorldSerializer.cs` | 575 | `1town_map.json` / `world_save.json` |
| `PlayerState.cs`, `PlayerSerializer.cs` | 304 / 316 | player model + `player_save.json`, including food progress/cooldown and persisted game-clock ticks |
| `NpcState.cs`, `NpcStateSerializer.cs` | 153 / 57 | NPC DTO + `npcStartState.json` / `npcSaveState.json` |
| `NpcActionRunner.cs` | 642 | schedules, idle behaviour, move budget, instant replay |
| `NpcPathfinding.cs` | 210 | area graph, BFS, door penalty |
| `NpcRoutines.cs`, `NpcVisionDefinition.cs`, `NpcVisionSerializer.cs` | 149 / — / — | routine + vision data shapes |
| `NpcSpeech.cs`, `NpcVoiceConfig.cs` | 119 / 45 | speech-tag parser, voice config |
| `TradeCurrency.cs` | 92 | coin maths in H/SSC/SC/GC and SSC/H price formatting |
| `VendorData.cs` | 85 | `vendors.json5` + price/qty formula evaluator |
| `ItemInstance.cs`, `EquipmentSlots.cs`, `TileDefinition.cs`, `TileState.cs` | 45 / 121 / 153 / 7 | item model, slot rules, tile schema |
| `AreaDefinition.cs`, `Json5AreaParser.cs`, `Json5TileParser.cs`, `Json5Lenient.cs` | 52 / 56 / 201 / 326 | data loaders (lenient JSON5) |
| `LockDifficulty.cs` | 30 | **dead** DC table |
| `CorpseData.cs`, `EffectLoader.cs`, `SoundDefinition.cs`, `SoundFxSerializer.cs`, `SoundManager.cs`, `RandomStartLoopPlayer.cs`, `GrammarHelpers.cs`, `CyrillicFont.cs` | — | supporting helpers |

### 9.3 Where to edit what

| I want to change… | Edit |
|---|---|
| a tile's stats / add an item | `DATA/tiles.json5` (see `§3.3`, `§8.9`) |
| creature archetypes | `DATA/monsters.json5` (`§8.7`) |
| shapeshift default form / fatigue trigger chances | `DATA/shapeshifting_artifact.json5`; loader in `ShapeshiftingArtifactDefinition.cs` |
| a placed NPC's gear/stats | `DATA/npcStartState.json` (`§8.8`) |
| races / attribute bounds | `DATA/races.json5` |
| classes / prerequisites / combat style | `DATA/classes.json5` |
| skills, formulas, descriptions | `DATA/skills.json5` |
| derived-stat breakpoints | `DATA/characteristics.json5`, `DATA/sizeTable.json5` |
| vendor stock/prices | `DATA/vendors.json5` |
| ambient zones | `DATA/areas.json5` |
| NPC schedules / idle behaviour | `DATA/npcRoutines.json5` |
| NPC vision overrides | `DATA/NpcVision.json` |
| action point / clock pacing | `GameClock.cs` `TicksPerAction`, `ActionsPerMinute`, `RoundTicks` |
| combat math | `CombatMath.cs` (degrees), `GameConsole.CombatEffects.cs` (damage pipeline) |
| the 15 equipment slots | `EquipmentSlots.cs` |
| key bindings | `GameConsole.cs:ProcessKeyboard` (**not** `keyboard.json5`) |
| FOV / lighting | `SolarLighting.cs`, `GameConsole.cs` (constants block at 490–535) |
| map geometry | `1town_map.json` via `RoguelikeMapEditor` |

### 9.4 External files the code expects but the repo does not ship

| Path | Expected by | Consequence today |
|---|---|---|
| `tiles.json` | `GameConsole.TilesetPath` | falls back to `tiles.json5` (`GameConsole.cs:1035`) |
| `NpcVision.json` | `GameConsole.NpcVisionPath` | load is optional; defaults used (`§3.6`) |
| `DATA/{SFX,Ambience,Music}/**/*.wav` | `EffectLoader.GetEffect` | `File.OpenRead` throws if a referenced sfx file is missing; `SoundManager` guards most call sites |
| `item_lockpick` tile | `PlayerHasLockpick` / `ConsumeLockpick` | **no such tile exists** (`DSC-05`). Mitigated in v0.2: every lock in the shipped map is trivial and unlabelled locks now default to trivial too (`DSC-45`), so nothing needs a pick yet |
| `sword_magic` tile | `vendors.json5` stock | this vendor entry still resolves to nothing; `bread_loaf` was added in v0.69 |
| crossbow / bolt tiles | `AmmoMatchesWeapon` | dormant branch (`INV-044`) |

---

## 10. Discrepancies & Open Questions

Each entry states what the code **does now**, so the spec stays truthful, and flags the question.

Marker on the ID column:

| Marker | Meaning |
|---|---|
| **✅** | **Fixed in code** after this spec was first written (`DSC-01`, `03`, `15`, `36`–`37`, `41`–`47`). The "What happens" column still describes the **original** behaviour; the fix is recorded in the final column. |
| **📄** | **Documented only.** The behaviour is intended or still undecided (`DSC-38`, `39`, `40` — all open design questions, see `OQ-16`–`OQ-18`); nothing was changed. |
| **✓** | **Checked and already consistent** — no action needed (`DSC-55`). |
| *(none)* | Still live. |

### 10.1 Discrepancies (code vs. code, or code vs. intent)

| ID | Where | What happens | Why it matters | Suggested resolution |
|---|---|---|---|---|
| DSC-01 ✅ | `GameConsole.Combat.cs:ResolveStrike` | the whole `ApplyAttackDamageQueued` call was executed **twice** per melee hit — once unconditionally *before* the hit check at `GameConsole.CombatEffects.cs:276`, once inside the `if (!IsCombatantDown(attacker) && !ex.HitCancelled && ex.AttackDegree >= Success)` block | two independent `Dice.D20()` hit-location rolls and two damage rolls per hit, so the **same hit landed on two locations**; damage, wound severity, stun and the log doubled. XP was **not** doubled (`ExpAwarded` latch, `GameConsole.Experience.cs:44`), parry-weapon wear was already once-only, bleeding could only start once (`TryStartBleeding` guards on `IsBleeding`), stun took the `Math.Max` of two 1d3 rolls | **Fixed (v0.2)** at `GameConsole.CombatEffects.cs:275-281` — The stray unconditional `ApplyAttackDamageQueued(...)` was deleted; the guarded block now calls `ApplyAttackDamageQueued(...)` then `ApplyParryItemWear(ex)`, with the miss log in `else if` |
| DSC-02 | `Dice.cs:SkillCheck` vs `CombatMath.GetDegree` | two different d100 success rules: `SkillCheck` treats 1/2/4/5 as always-success and 96–100 as always-fail; `GetDegree` uses `ceil(skill/10)` crits, 1–5 success, 96–98 fail, 99–100 fumble | `SkillCheck` is **never called**, but a future caller would silently disagree with the rest of the game | delete `SkillCheck` or re-point it at `GetDegree` |
| DSC-03 ✅ | `GameConsole.Skills.cs:GetLockDcInfo` | the third tuple element (`AutoSuccessRolls`) was discarded by every caller | 5 %-of-rolls auto-success tuning did nothing; Nearly Impossible is meant to only auto-succeed on a 1 | **Fixed (v0.2)** at `GameConsole.Skills.cs:TryLockpickInDirection` — `autoSuccessRolls` is now consumed: a raw d100 in the set counts as a `Success` even when `CombatMath.GetDegree` would have failed the roll |
| DSC-04 | `LockDifficulty.cs` | table `{ Trivial 5, Easy 10, Average 15, Hard 20, VeryHard 25 }` is **never read** | a second, contradictory lock DC system exists in the file tree | delete the class |
| DSC-05 | `PlayerHasLockpick()` | requires a `item_lockpick` inventory tile that does not exist in `tiles.json5` | every non-trivial lock is unpickable in a shipped game | add the tile |
| DSC-06 (partly resolved) | `GameConsole.CombatEffects.cs`, `GameConsole.Sunder.cs` | Sunder is implemented based on `weaponType: "Two-handed"`, not the legacy `sunder` tag. Impale is implemented with embedding and withdrawal. | See §6.6, section 19 | Preserve legacy tags for compatibility |
| DSC-07 | `GameConsole.Fatigue.cs:ProcessWoundConsequences` | a **Major torso** wound kills outright, regardless of the Endurance roll; the roll only matters for Serious torso and Major limb | `CMB-047` reads as "any torso wound can be resisted", which is false | decide the intent |
| DSC-08 | `GameConsole.Skills.cs` / `GameConsole.Wounds.cs` | `Endurance` is used for asphyxia, bleed resistance and wound death, but **Fatigue** loss from bleeding is unconditional | a 120-Endurance character bleeds out at the same speed as a 20-Endurance one | add a resist roll if intended |
| DSC-09 | `GameConsole.Skills.cs` vs `LockDifficulty.cs` | live lock modifiers are +40/+20/0/−20/−50 by label; the dead DC table says 5…25 | see `DSC-04`; `SKL-LOCKPICKING` documents the live set | — |
| DSC-10 | `DATA/monsters.json5` vs `DATA/skills.json5` | monster style `"Goblin Warrior"` is not in `combatStyles` (`Berserker, Cavalier, Fighter, Paladin, Ranger, Thief, Thief-Acrobat`) | the `combatStyles` list is unused by code, so nothing breaks — but the two files disagree | keep the list in sync |
| DSC-11 | `DATA/monsters.json5` | the `goblin` object has **no comma** after its `Skills { … }` block, and `bugbear`/`orc` have no `CombatStyle`/`CombatStyleValue` at all | bugbear and orc fight with combat skill **0** (only 1–5 can hit) — probably not intended | give them values |
| DSC-12 | `DATA/classes.json5` | `berserker`, `cavalier`, `fighter`, `paladin`, `ranger`, `thief`, `thief-acrobat` declare `combatStyleName`; 7 classes declare none → `CombatStyleValue = 0` | a Magic-User/Cleric/Druid/Monk/Bard can only hit on 1–5 | add a style or an explicit unarmed style |
| DSC-13 (partly resolved) | `DATA/vendors.json5` | `sword_magic` still has no tile definition; `bread_loaf` was added in v0.69 | the `sword_magic` vendor row remains invisible; bread now stocks normally | add `sword_magic` or remove its stock row |
| DSC-14 | `GameConsole.Trade.cs:EnsureVendorStocked` | `int level = 1; // no player level system yet` — every `minLevel > 1` entry is filtered out | higher-tier stock can never appear | wire to a level if one is added |
| DSC-15 ✅ | `GameConsole.Trade.cs:TryConfirmTrade` | sold and bought items were removed by **TileId** (`FirstOrDefault(TileId == …)`), not by `InstanceId`; the trade rows themselves minted a brand-new `InstanceId` for every entry, so the original identity was lost on opening the window | selling one of two identical damaged weapons could remove the wrong one (its weapon HP was then looked up under the *other* item's id) | **Fixed (v0.2)** at `GameConsole.Trade.cs:OpenTradeWindow`, `TryConfirmTrade` — Trade rows now carry the real `InstanceId` from storage; removal tries `InstanceId` first and only falls back to `TileId` when the save predates instance ids |
| DSC-16 | `GameConsole.CombatEffects.cs:ApplyDamageWeapon` | NPC weapon wear is stored in the **player's** `WeaponHp` dictionary under the key `"npc:<id>"` | NPC weapon HP lives on the player save; two goblins with the same tile id share one HP pool | move to `NpcStateDto` |
| DSC-17 | `GameConsole.cs:ProcessKeyboard` | several guard blocks are duplicated verbatim | dead code; makes input tracing harder | delete duplicates |
| DSC-18 | `GameConsole.Combat.cs` | `BeginPlayerGaitSelection` only offers a gait in cycles 1–2; from cycle 3 an un-locked player is silently forced to Hold Ground | undocumented in-game; players cannot move on later cycles at all | decide whether that is intended |
| DSC-19 | `GameConsole.Combat.cs` | a prone player is never offered a gait (forced Hold Ground) | consistent with `CMB-025`, but means a prone player who is out of AP range cannot retreat | intended? |
| DSC-20 | `GameConsole.Combat.cs` | `Sprint` prints "not implemented yet" but is a menu entry with no AP cost | a player can pick it and lose the choice | hide the entry until implemented |
| DSC-21 | `GameConsole.cs:ResolveObjectAttackAt` | object damage uses the **raw** `DamageBonus` with no `dmgMod == "no"` suppression, and does not use the melee degree check at all | a 0-skill character smashes a door exactly as well as a master | intentional simplification? |
| DSC-22 | `GameConsole.cs:ResolveObjectAttackAt` | object damage subtracts `ObjectAP` and rounds, but the melee pipeline does not model object AP the same way | two damage models | document both (`§6.12`) |
| DSC-23 | `GameConsole.CharSheet.cs` | the skill tab shows the **stored** value with no fatigue modifier | the sheet can disagree with a live roll | add a "current" column |
| DSC-24 | `GameConsole.Experience.cs` | XP is awarded on the first **Major wound**, not on death — killing the same NPC later pays nothing | a player who majors a goblin and runs away keeps the XP | intended? |
| DSC-25 | `ExperienceTable.cs` | `Thresholds` (20 entries) unused; `Highlighted` (5 entries) is what the UI shows | the two curves disagree past 3 M | pick one |
| DSC-26 | `charCreation.cs:FinalizeCharacter` | creating a character **overwrites** `player_start.json` | a NEW GAME later starts from the most recent character, not a designer-authored default | copy to a separate template |
| DSC-27 | `GameConsole.Skills.cs` | `Mechanisms` is offered in the menu but always answers "nothing to use it on right now" | looks implemented, is not | hide or implement |
| DSC-28 | `GameConsole.cs` / `WorldModel.cs` | `TransferSymbol`, `TransferDestMapId`, `SignFastTravelId`, `SceneryTile` are written by the editor but never read for behaviour | dead map data | delete or implement |
| DSC-29 | `Json5TileParser` + `DATA/tiles.json5` | the file contains unterminated strings (`id: "rat,`, `id: "orc,`); the lenient parser tolerates them | any strict JSON tool (including the editor) will choke | fix the quoting |
| DSC-30 | `GameConsole.Combat.cs` `GetEffectiveCombatSkill` | a disarmed character with a shield keeps its full combat style, but a disarmed character without one drops to **0** | asymmetric, undocumented in-game | document or change |
| DSC-31 | `DATA/monsters.json5` `bugbear` | `CombatStyle`/`CombatStyleValue` absent → 0, but its `Skills` block lists `unarmed: 70` which is **never** used | looks like a stat, is not one | use `CombatStyleValue` |
| DSC-32 | `NpcStateDto.ExpPoints` | default `0`; only the goblin defines 65 | every other creature is worth nothing | fill in XP |
| DSC-33 | `GameConsole.Corpse.cs` | corpse decay (grey at 120 min, bones at 7 d, removed at 14 d) runs only on `PerformAction` | sleeping past 14 days does not clean corpses until the next action | acceptable, but note it |
| DSC-34 | `GameConsole.NpcAwareness.cs` | hostility requires `Disposition == "hostile"` **and** team `enemy`/`wildlife`. Being inside the 70-tile `NpcAlertRadius` only sets `CurrentState = "alert"` and rotates the NPC up to **2** compass steps toward the player; escalation to `hostile` needs an actual visibility roll. Shipped goblins start `Disposition: "neutral"` | the alert radius never starts a fight by itself — only sight does | document it as intended, or escalate on alert |
| DSC-35 | `PlayerState.QuickSlotIds` | quick slots are pruned by `InstanceId` on every inventory change, but the id is a GUID minted at creation and **not** re-minted when an item is equipped | equipping a quick-slotted potion leaves a dangling id until the next prune | harmless, but fragile |
| DSC-36 ✅ | `GameConsole.Wounds.cs:GetEquippedShieldTileId` | the test was hard-coded `itemType == "shield"`, so `itemType:"improvisedShield"` (a chair or stool) never counted as a shield — even though `EquipmentSlots` lets one into **either** hand and `IsShieldItemType` existed to cover exactly this case | a chair could not parry and, more visibly, **the Ward entry never appeared** while holding one; the helper `IsShieldItemType` had zero callers | **Fixed (v0.2)** at `GameConsole.Wounds.cs:40-50` — Now `IsShieldItemType(d.ItemType)`, covering `shield` and `improvisedShield` |
| DSC-37 ✅ | `GameConsole.Ward.cs:GetWardItem` | after `DSC-36`, `GetEquippedShieldTileId` returns improvised shields too, so `GetWardItem` was setting `isShield = true` for a chair | a chair would have guarded the **Left Arm for free** and could have covered two locations like an L shield, contradicting the function's own doc comment ("isShield is true only for a real shield") | **Fixed (v0.2)** at `GameConsole.Ward.cs:64-78` — `isShield` is now true only when the ward item's `itemType` is really `"shield"`; a chair wards one location only, as an M object |
| DSC-38 📄 | `GameConsole.Ward.cs:GetWardSet` | `_wardLocation` is added to the ward set **only** for the player: `if (c.IsPlayer && _wardLocation != null)` | an NPC holding a shield gets `{"Left Arm"}` and nothing else — NPCs can never ward a chosen location, and never will, because there is no per-NPC field to store the choice | needs an `NpcStateDto` field if NPC warding is wanted |
| DSC-39 📄 | Special-effect wheel (`GameConsole.CombatEffects.cs:15`) | there is **no `Ward Location` entry** in the `SpecialEffect` enum or in `GetAvailableEffects` | Ward is only reachable as a free action from the action/parry menus (see `CMB-0xx`), never as a combat manoeuvre that costs a level of success | decide whether warding should also be a manoeuvre |
| DSC-40 📄 | `DATA/1town_map.json`, `npcStartState.json`, `vendors.json5` | the tile `shield_heater` exists in `tiles.json5` (1d4, size L, AP 6, HP 12) but is placed **nowhere**: 0 occurrences in the world map, in NPC start equipment, or in vendor stock. 30 improvised shields (chairs/stools) *are* placed | with `DSC-36` fixed, the only way to ward in a real game is to pick up a chair; no actual shield can be obtained | place one or stock one |
| DSC-41 ✅ | `GameConsole.Combat.cs` action and parry menus | `_combatMenuIndex` / `_parryMenuIndex` were never clamped, but the option arrays are rebuilt every frame — `GetCombatMenuOptions()` drops the `Ward` entry the moment the Ready hand empties, and the inventory **is** reachable from `ChoosingAction` (`Combat.cs:1363`) | pressing Tab/Enter with a stale index threw `IndexOutOfRangeException`; the draw path also highlighted nothing | **Fixed (v0.2)** at `GameConsole.Combat.cs:1456-1477`, `:1640-1660`, `DrawCombatBarOptions:2069` — Both handlers snapshot the option list, `Math.Clamp` the index (**not** reset to 0 — that would silently move the cursor from Auto to Attack), and index the snapshot; `DrawCombatBarOptions` also clamps defensively |
| DSC-42 ✅ | `GameConsole.Combat.cs:ApplyAttackDamageQueued` | the player branch read the damage expression from whatever sat in `WeaponHand`; the NPC branch read `GetAttackWeaponTileId` but could never honour `dmgMod:"no"` (`if (attacker.IsPlayer && …)`) | a fighter attacking with the weapon in the **Ready** hand, or with a shield after losing the weapon arm, dealt damage from the wrong item; NPC `dmgMod:"no"` weapons wrongly added the damage bonus | **Fixed (v0.2)** at `GameConsole.Combat.cs:925-945` — One shared block using `GetAttackWeaponTileId(attacker)` + `DamageBonus`, with `dmgMod:"no"` applied to both sides; the unused `defenderName` local was removed |
| DSC-43 ✅ | `GameConsole.Combat.cs:ApplyAttackDamageQueued` damage log | the line printed `rawTotal` (the **pre-parry** sum) as the total and then `finalDamage`, so a parried hit read e.g. `1d8=7 + +1=1 = 8, -2 armour = 0` | parried and warded hits looked like arithmetic errors; the ward branch also set a `warded` flag that was then never printed, so a blow stopped by a shield was indistinguishable from an ordinary hit | **Fixed (v0.2)** at `GameConsole.Combat.cs:991-1002` — The log now reads `1d8=7 + +1=1 -> 3 (parried), -2 armour = 1`, showing the reduced value plus `(parried)` / `(parried, force deflected)` / `(warded)` only when the value actually changed |
| DSC-44 ✅ | `GameConsole.Trade.cs:EnsureVendorStocked` | restock used `existing.Quantity = Math.Max(existing.Quantity, qty)` | a vendor bought down to 1 of a restockable item never recovered to its rolled quantity — `Max` keeps the larger of stock-on-hand and the new roll, so it only ever *added* when the player had bought it to near zero… and when the player had left it full, a lower roll was ignored. Either way the restock was not the rolled quantity | **Fixed (v0.2)** at `GameConsole.Trade.cs:56` — `existing.Quantity = qty;` |
| DSC-45 ✅ | `GameConsole.Skills.cs:GetLockDcInfo` default arm | an unrecognised or absent `lockDC` fell through to `(0, true, …)` — i.e. **Hard and requiring a lockpick that does not exist** | any door the map editor left unlabelled was permanently unpickable | **Fixed (v0.2)** at `GameConsole.Skills.cs:73-90` — The `default:` arm is now `(+40, false, …)`, matching the user decision that all locks in the first city are trivial |
| DSC-46 ✅ | `RoguelikeMapEditor/AreaSerializer.cs` vs `Json5AreaParser.cs` | **The editor reads and writes the key `ambientSoundId`; the game reads `ambientSound`.** `DATA/areas.json5` uses `ambientSound` in all 4 places that set one (0 use `ambientSoundId`) | **Live data loss.** Open the editor, touch any area, save → every area's `AmbientSoundId` is null (the editor never loaded it) and `Save` omits the field entirely, so **all 4 ambient loops vanish from `areas.json5`**, and `UpdateAmbientArea` falls back to silence. There is no UI for the field either, so it cannot be re-authored from the editor. `TileViewerConsole.cs:3579` even has a comment claiming it "preserves fields the editor has no UI for (e.g. ambientSoundId)" — the preservation reads a field that was never populated | **Fixed (v0.5)** at `RoguelikeMapEditor/AreaSerializer.cs:425-432` and `:95-115` — the reader now looks up `ambientSound` and `positionalSound`, and `Save` writes both under those names. The writer also collects its optional trailing fields into a list first, so the comma before `rect` is decided by what is actually present rather than by a chain of ternaries |
| DSC-47 ✅ | `RoguelikeMapEditor/AreaModel.cs` | the editor's `AreaDefinition` has **no `PositionalSoundId`** field at all (the game's has `AmbientSoundId` *and* `PositionalSoundId`) | `areas.json5` line 38 sets `positionalSound: "river_flow"` on `river_1` (a real id in `sound_fx.json5`). That line is **not** read by the editor and **not written back**, so it is deleted on the next area save — the river goes silent | **Fixed (v0.5)** at `RoguelikeMapEditor/AreaModel.cs:39` — `AreaDefinition` in the editor now has `PositionalSoundId`, read/written as `positionalSound`; `TileViewerConsole.cs`'s area-edit path carries it through when an area is replaced |
| DSC-48 | `RoguelikeMapEditor/WorldSerializer.cs` vs the game's | the editor's `Cell` and `CellDto` are missing **three** fields the game has: `ItemWeaponHp` (int?), `CorpseDeathMinute` (long?), `OtherCorpses` (List&lt;CorpseData&gt;) | **Latent data loss.** `1town_map.json` currently has none of them (0 occurrences), so nothing is broken today — but the first save from the editor after any corpse or damaged ground-item exists would erase that state: corpses would lose their grey-out timestamp and stacked bodies, and damaged weapons on the ground would be silently repaired | mirror the three fields and their DTOs |
| DSC-49 | `RoguelikeMapEditor/WorldSerializer.cs:GroundItemDto` | the editor's `GroundItemDto` has no `InstanceId` (the game's does, and the game's `FromGroundDto` preserves it) | an item lying on the ground gets a fresh `InstanceId` every time the editor loads and saves. Anything keyed on that id — `_player.WeaponHp` is keyed by `InstanceId` — is orphaned, so **ground-weapon wear is lost** even though the HP field itself survives (see `DSC-48`) | add `InstanceId` and preserve it |
| DSC-50 | `RoguelikeMapEditor/Json5TileParser.cs` | `combatEffects` is parsed with `Json5Lenient.GetString`, which calls `.ToString()` on the parsed value. All 8 authored `combatEffects` in `tiles.json5` are **arrays**, which the parser stores as `List<string>` — so `.ToString()` yields the literal type name `System.Collections.Generic.List`1[System.String]` instead of `"bash"` / `"bleed,impale"` | the editor builds a wrong `TileDefinition.CombatEffects`. Today the editor UI never reads that field (checked: 0 reads), so it is invisible — but the parser is wrong, and the game's own parser has to work around it with a `GetJoinedList` helper (`DSC-51`) | use the same `GetJoinedList` join |
| DSC-51 | `RoguelikeMapEditor/TileDefinition.cs` + `Json5TileParser.cs` | the editor's tile model is **10 fields behind** the game: `Career`, `DmgMod`, `Range`, `Load`, `DrawSoundId`, `ShootSoundId`, `ExtinguishedItemId`, `EnterSoundId`, `JumpSoundId`, `NoArticle` are all absent (47 fields vs the game's 57) | the editor cannot show or author them. Because tiles are authored by hand in `tiles.json5` and the editor never writes that file, this is **display-only** today — but the pale mirror of a model that the game keeps extending | bring the model and parser level with the game |
| DSC-52 | `RoguelikeMapEditor/TileDefinition.cs` flags | the editor keeps the raw `Flags` list (so `flags:` round-trips) but has no `Immortal` / `CanBeRevived` / `NoArticle` booleans; the game derives those three from the flag list in `Json5TileParser` | nothing is lost from the file, but any editor code reading `tile.Immortal` would not compile / any derived check the game makes is invisible to the editor | derive the three flags the same way |
| DSC-53 (partly fixed) | `RoguelikeMapEditor/NpcState.cs` | Editor now preserves `StunRoundsRemaining` (turn units) and `ScarredLocations`. `BaseHitPoints` is still runtime-initialized when absent. | Scar/stun fields survive editor serialization; old files use empty/zero defaults | No map-format migration required |
| DSC-54 | `RoguelikeMapEditor/EquipmentSlots.cs` vs the game's | the editor's `EquipmentSlots.Order` has 14 slots; the game's has 15 (`Quiver` missing). The editor's `AllowedItemTypes` also lacks `Quiver` and the `weapon` / `improvisedShield` entries the game added to `ReadyHand`/`WeaponHand` | `NpcEquipmentDto` has no `Quiver` field in **either** project (verified identical), and the game never equips a quiver on an NPC, so this is consistent — but the editor's `AllowedItemTypes` also predates the `improvisedShield` support, so an editor-side slot-compatibility check would reject a chair in a hand the game allows | align the lists; decide whether NPCs get quivers |
| DSC-55 ✓ | `RoguelikeMapEditor/Json5Lenient.cs` vs `Json5Lenient.cs` | **identical** (only the namespace differs), confirmed by diff | — | no action; the shared parser really is shared, which is why `DSC-46`/`DSC-47` are the *only* key-name mismatches rather than a systemic problem | — |
| DSC-56 ✅ | `GameConsole.Skills.cs:LoseFatigueFromWater` vs `GameConsole.Fatigue.cs:ProcessBleedingAndRecovery` | Fatigue lost to **swimming under load** (`SwimFatigueIntervalActions`, `30–99 %` of swim limit) or to a **fumbled `Swim` roll** called `LoseFatigueFromWater(1)` without incrementing `Water.SuffocationLost` and without setting `BleedStoppedDay`; bed sleep (`UpdateSleepFade`) only advanced the clock | unlike suffocation fatigue (`−1` per 40 actions) and post-bleeding fatigue (`−1` per game day), **swim-load and swim-fumble Fatigue never recovered** unless the player later bled and stopped bleeding | **Fixed (v0.12)** at `GameConsole.Fatigue.cs:ProcessStaminaRecoveryTick`, `AdvanceSleepFatigueAndStaminaRecovery`, `GameConsole.cs:966` — All non-blood-loss Fatigue (`Fatigue > BloodLossFatigue`, including combat exertion, swim-load, and swim-fumble) now recovers outside combat and out of deep water at `1` level per `40` actions (`StaminaRecoverIntervalActions = 40`), and bed sleep advances both daily Blood-Loss recovery and `40`-action Stamina/Fatigue recovery |
| DSC-57 | `GameConsole.Skills.cs:148-150` vs `CombatMath.GetDegree` | `TryLockpickInDirection` computes `autoSuccessRolls.Contains(roll) ? RollDegree.Success : CombatMath.GetDegree(roll, adjustedSkill)`. Two unintended interactions: (1) rolls `1–5` short-circuit to plain `Success` **before** `GetDegree` can return `Critical` (`roll <= ceil(skill/10)`), so rolls `1–5` consume a pick and `adjustedSkill <= 50` can **never** crit; (2) on `nearlyImpossible` (`autoSuccessRolls = {1}`), rolls `2–5` fall through to `GetDegree`, which still has `if (roll <= 5) return Success` — so `2–5` auto-succeed anyway | `nearlyImpossible`'s 1 %-only auto-success cap is bypassed by `GetDegree`, and rolling `01` downgrades a Critical into a pick-consuming Success | check `Critical` before `autoSuccessRolls`, and pass the custom auto-success cap into `GetDegree` |
| DSC-58 | `GameConsole.Skills.cs:169`, `GameConsole.cs:TryToggleDoor`, `DATA/tiles.json5` | Lockpicking fumbles look up `"jammed"` in `def.StateOrder`, and `TryLockpickInDirection` blocks picking `"jammed"` locks — yet **no shipped door or container in `tiles.json5` (`door_wooden`, `door_wooden_90`, `chest_wooden`) defines a `jammed` state**, and even if one did, `TryToggleDoor` (`o`) and `TryLootInDirection` (`Shift+L`) only guard `"locked"`, so `"jammed"` would open like an unlocked door/chest | fumbles never jam anything today (they also log `"Your pick snaps!"` on pick-less trivial locks), and adding `jammed` to `tiles.json5` later without guarding `TryToggleDoor`/`TryLootInDirection` would let `o`/`Shift+L` open jammed locks | add `jammed` to `tiles.json5` and guard `TryToggleDoor` + `TryLootInDirection` when lock jamming is wanted |

### 10.2 Open questions

| ID | Question | Why it matters | Where it bites |
|---|---|---|---|
| OQ-01 | **Stealth is data-only.** `stealth` is never rolled; `h` only toggles a vision overlay. Should stealth become a real opposed check against NPC vision, or be removed from the skill list? | it is the single largest "listed but absent" mechanic; a Thief's whole identity is built on it | `SKL-STEALTH`, `CTL-016` |
| OQ-02 | **`ExperienceModifier` is computed but never applied.** Should XP awards be multiplied by it (`+1` = ×1.1? one extra roll?), or dropped? | affects every XP number in `§8.11` | `CHR-025`, `CHR-041` |
| OQ-03 | **Advertised keys `d`, `k`, `T`, `S` do nothing.** Drink exists via the inventory; Kick, Throw and a discrete Swim action do not. Implement, or remove from the keybindings screen? | the on-screen list contradicts the game | `§2.6`, `CTL-*` |
| OQ-04 | **`Sprint` is unimplemented** but offered as a gait. What should it cost (AP? fatigue?), and what multiplier over Run (×2) should it give? | blocks a full movement model | `CMB-023`, `DSC-20` |
| OQ-05 | **No level / no advancement exists at all.** XP accumulates and does nothing. Is the intent (a) XP → level → skill points, (b) XP → level → nothing visible yet, or (c) XP is cosmetic? | every progression balance number depends on the answer | `CHR-036`–`CHR-040`, `§8.11` |
| OQ-06 | **Torso Major wound is unconditionally fatal** (`DSC-07`). Is that deliberate (Mythras-style lethal chest hit) or should the Endurance roll apply? | changes lethality dramatically | `CMB-047` |
| OQ-07 ✅ | **No lockpick item exists** (`DSC-05`). **Answered:** all locks in the first city are trivial, and unlabelled locks now default to trivial (`DSC-45`), so nothing in the shipped map needs a pick. The `item_lockpick` tile is still missing — revisit when harder locks arrive. | locks work now; the item is still a dangling reference | `SKL-LOCKPICKING` |
| OQ-08 | **NPC combat styles are 0 for bugbear and orc** (`DSC-11`). What values were intended? | both creatures currently miss on all but 1–5 | `§8.7` |
| OQ-09 ✅ | **Double damage in `ResolveStrike`** (`DSC-01`). **Answered:** it was a bug, not a rule — fixed. See `DSC-01-fix`. | — | `§6.4` |
| OQ-10 | **The 7 combat-style names carry no mechanical difference** (`SKL-CS-07`). Should each style grant a distinct manoeuvre or weapon-set bonus? | currently class choice only changes the number | `§7.4` |
| OQ-11 (partly resolved) | Sunder is now implemented for Two-handed melee weapons with persistent armor AP damage. Impale is implemented with persistent embedding and withdrawal. | Legacy `sunder` tag is not the eligibility gate | `§6.6`, sections 17/18 |
| OQ-12 | **`TreasureType` / random loot does not exist** (`LUT-006`). Should creatures drop rolled loot, or is hand-authored `Storage` the plan? | all loot economy depends on it | `§5.5` |
| OQ-13 | **Journal (`Shift+J`) is always empty** and there is no quest system. Is a quest log planned? | `CTL-011` is `[PARTIAL]` | `§2.6` |
| OQ-14 | **Sleeping is only available from a bed**, and jumps the clock in 30-minute steps with no fatigue benefit. Should sleep restore fatigue or HP? | currently sleep is a pure time-skip | `GLB-008`, `RES-001` |
| OQ-15 | **`SceneryTile` never renders with behaviour and `flammable` / `IsIndestructible` / `ownColor` / `canDig` flags are never read.** Which flags are meant to be live? | the tile legend documents them as if they work | `§3.2`, `§3.3` |
| OQ-16 | **No real shield can be obtained** (`DSC-40`). Should `shield_heater` be placed in the starting area, added to a vendor, or crafted? Without one, warding is chair-only. | Ward is a headline mechanic with no proper equipment | `DSC-40`, `§6.9` |
| OQ-17 | **NPCs cannot ward** (`DSC-38`). Give `NpcStateDto` a warded-location field so shield-bearing NPCs use the rule the player has, or leave NPC warding out deliberately? | one-sided rule; any future shield-bearing enemy is strictly weaker than the player | `DSC-38`, `§6.9` |
| OQ-18 | **Should `Ward Location` be a special effect too** (`DSC-39`)? As written it is a free action; Mythras makes it a manoeuvre. If it stays free, a player can ward every round at no cost. | free warding is strictly better than any other use of AP | `DSC-39` |

---

---

## 11. Changelog

Active/Reactive turns (2026-11-16): Parry/Evade now require and spend 1 AP; wound and Stun Location durations count completed Active and Reactive turns, not rounds. Ordinary wound stun allows reactions without adding a skill penalty. Item preparation can continue into an attack in one Active opportunity. Serious/Major wounds persist unique scarred locations; editor and player save compatibility updated.

Orson Whitby vendor dialogue (2026-12-12): Added a JSON5 node-graph dialogue loader with a JSON5 normalizer, random/default and time-window greetings, option actions, and a two-tile cardinal talk range. Orson's missing runtime start state now matches his map placement; his Halvard's stock replaces Gorrin's vendor definition and adds lanterns, torches, candles, an eating knife, and a hand axe. Vendor stock `minRank` is enforced in trade listings, with Orson's entries all at Rank 0. Added source regression checks.

Combat-effects decisions (2026-11-16): successful defensive Trip cancels the incoming strike; Choose Location suppresses Marksman; head stun allows only one-tile walking and defensive actions, blocks inventory use/attacks, and imposes a Formidable-or-worse skill floor. Timers remain own-action based, with the former player/NPC difference explained in §6.6.

Combat-effects audit (2026-11-16): documented all 16 enum effects, including Stun Location, Trip Opponent, Marksman and Force Failure; corrected live-tag and projectile-pool claims. Fixed missing original-roll guards, launch-weapon effect metadata, lost AI third picks, combined-stun reaction eligibility, and incapacitated movement/jump bypasses. See `COMBAT_EFFECTS_AUDIT.md`.

Build fix (2026-11-16): parenthesized the conditional expression in `GameConsole.CombatStunLocation.cs:BodyPartTurnKey` to resolve C# compiler error CS8361. The player/NPC body-part tracking keys and combat rules are unchanged.

| Version | Date | Summary |
|---|---|---|
| 0.1 | 2026-11-12 | First full pass. Written against commit `3960b8b` on branch `arena/706ba897-myroguelikedev`. Sections 0–11 complete: conventions & RNG, world map + full 115-tile legend, character sheet & creation, inventory & equipment, combat (10-step pipeline, wounds, effects, AI, worked example), all 68 skills in individual cards + 7 combat styles, consolidated balance tables, code map, 35 discrepancies and 15 open questions. Documented as-is; no code was changed. |
| 0.2 | 2026-11-12 | Review round 2, on branch `arena/35701aa2-myroguelikedev`. **Code was changed** for the first time — 10 discrepancies fixed: `DSC-01` (double damage per hit), `DSC-03` (dead auto-success rolls), `DSC-15` (trade matched by tile id), `DSC-36/37` (improvised shields could not parry or ward; then would have warded too well), `DSC-41` (unclamped combat menu cursors), `DSC-42` (damage read from the wrong hand), `DSC-43` (misleading damage log, unprinted ward), `DSC-44` (vendor restock), `DSC-45` (unlabelled locks defaulted to hard). New entries `DSC-36`–`DSC-45` document each, with a `-fix` row giving the change. Three new open questions `OQ-16`–`OQ-18` (shield availability, NPC warding, ward as a manoeuvre). `OQ-07` and `OQ-09` answered. The design answers from review round 1 (no levels, trivial locks, bugbear/orc unimplemented, extra skills later) are folded in. |
| 0.3 | 2026-11-12 | Review round 3 (`arena/bd4790e0-myroguelikedev`). **New UI feature:** a black combat status bar on row 1, directly under the info bar (Map / coordinates / time). It shows the Character Sheet's `State:` line — health condition, fatigue word, then the active state tags, in the same colours — preceded by the current hit points of every location that has taken damage, under the short names `H C A RA LA RL LL` (e.g. `H:4 LA:3 State: serious wound \| Fresh`). `MapStartRow` became dynamic (`CombatStatusRow + 1` while the bar is up) so the map shifts down a row during a fight instead of losing its top row; every cursor, floating number and NPC indicator already measured from that one property. Rules `GLB-030`–`GLB-034`; new code file `GameConsole.CombatStatusBar.cs`. |
| 0.4 | 2026-11-12 | Review round 4 (`arena/be80133b-myroguelikedev`): **audit of `RoguelikeMapEditor` against the main game.** No code changed. Ten discrepancies `DSC-46`–`DSC-55`. Headline finding: the editor and the game read **different keys for the same field** — the editor uses `ambientSoundId`, the game and `areas.json5` use `ambientSound` — so saving areas from the editor silently deletes all four ambient loops in live data; and `positionalSound` (`river_1` → `river_flow`) has no field in the editor's model at all. Three `Cell` fields (`ItemWeaponHp`, `CorpseDeathMinute`, `OtherCorpses`) and `GroundItemDto.InstanceId` are also absent, which is latent data loss today because `1town_map.json` is pristine, but would erase corpse decay state and ground-weapon wear on the first save. The tile model is 10 fields behind the game's and `combatEffects` parses to a type name instead of its values (dormant — the editor UI reads neither). Confirmed the shared `Json5Lenient` really is byte-identical apart from the namespace, so these are specific drift points, not a systemic fork. |
| 0.5 | 2026-11-12 | Review round 5 (`arena/5e5dcda4-myroguelikedev`). **Code fix.** `DSC-46` and `DSC-47` closed — the two live data-loss paths in the map editor. The `DSC-38`/`39`/`40` rows were also re-marked 📄 (documented-only design questions) and `DSC-55` ✓ (verified consistent), because they had been carrying a ✅ that wrongly implied they were fixed; the fixed-in-code count is now 12. `AreaSerializer` now reads and writes `ambientSound` and `positionalSound` (the keys the game's `Json5AreaParser` and `areas.json5` actually use) instead of the C# field name `ambientSoundId`; the editor's `AreaDefinition` gained the missing `PositionalSoundId`; and `TileViewerConsole`'s area-edit path carries it through when replacing an area. `Save` was restructured to build its optional trailing fields as a list, so comma placement follows what is written rather than a chain of ternaries. Verified by replicating the reader and writer over the real `areas.json5`: all 5 areas load with 4 ambient and 1 positional sound (previously 0 and 0), and all four present/absent field combinations produce well-formed blocks. The remaining editor findings (`DSC-48`–`DSC-54`) are still open. |
| 0.6 | 2026-11-12 | Review round 6 (`arena/22dabde6-myroguelikedev`). **UI fix.** The combat status bar was drawn from column 0 while the info bar above it prints a leading space and so starts `Map:` in column 1 — the two rows were a character out of step for their whole length. The bar now begins at column 1 (`CombatStatusIndent`), putting its first glyph under the `M` of `Map:`. Rule `GLB-035`. |
| 0.7 | 2026-11-12 | Review round 7 (`arena/22dabde6-myroguelikedev`). **New UI feature.** The Inventory's Ready-hand `Choose` menu gains **Switch hands** when the Weapon hand is empty and the Ready hand holds a one-handed weapon. It moves the weapon across as a **free action** — no AP, no round — since the hand was already empty and the weapon already drawn; this also clears the −40% `OffHandSkillPenalty` the weapon suffered while it sat in the Ready hand. The entry is hidden for bows, two-handed weapons, shields, torches and broken weapons, and when the right arm is destroyed. Rule `INV-047`; new code file `GameConsole.HandSwap.cs`. |
| 0.8 | 2026-11-12 | Review round 8 (`arena/22dabde6-myroguelikedev`). **UI fix.** `INV-047`'s Switch hands became **bidirectional**. It was Ready→Weapon only, which could not serve the case it was asked for: with a weapon in the Weapon hand and the Ready hand empty, equipping a new weapon from the backpack puts it in the **Ready** hand, because equipping takes the first empty compatible slot and `WeaponHand` is occupied. Offering the swap on the Weapon Hand row too lets the old weapon move across first, so the new one can be equipped into the Weapon hand. `GetHandSwapDirection` returns the direction (or `None`) and gates on the destination: the other hand must be empty, `FilterSlotsForWeapon` must accept the item there, and the destination arm must have HP (`WeaponHand`→Right Arm, `ReadyHand`→Left Arm). Both directions stay free. |
| 0.9 | 2026-11-12 | Review round 9 (`arena/911c3ed9-myroguelikedev`). **New feature.** A **bow can now be equipped in the Ready hand** (`INV-016` reversed) and used to **Ward Location** while a one-handed weapon fills the Weapon hand. As a penalty the bow takes damage on **every blow the ward stops**, using the Damage Weapon formula (`max(0, attackerRoll − bow.weaponAP)` off its per-instance HP); at 0 it breaks and drops. Unlike a bow *parry* there is no Critical-Success escape, since a ward is passive. Supporting changes: `GetWardItem` accepts a ranged weapon in the Ready hand (`CMB-103`); `GetReadyHandWeaponTileId` excludes bows so a Ready-hand bow never becomes an off-hand melee weapon at −40%; `ChooseEquipSlot` keeps a bow's default home in the Weapon hand so relaxing `INV-016` does not silently send every equipped bow to the Ready hand; `GetHandSwapDirection` allows bows to switch hands too. Rules `CMB-107`, `CMB-108`. |
| 0.10 | 2026-11-12 | Review round 10 (`arena/5cb47e08-myroguelikedev`). **Rule addition.** A bow warding from the Ready hand is now **spared by the attacker's Fumble**, mirroring the way a parrying bow is spared by the defender's Critical. A ward has no roll of its own, so the escape had to come from the other side of the exchange. `ApplyAttackDamageQueued` gained an optional `attackerDegree` parameter (default `Success`, so the projectile caller is unaffected) and the melee caller passes the real `ex.AttackDegree`. Note: the melee caller already gates on `AttackDegree >= Success`, so a Fumble does not reach this code today and the bow was **already** spared on a Fumble by construction — the guard makes that explicit and keeps it true if the gate is ever relaxed. `CMB-107` updated. |
| 0.11 | 2026-11-12 | Review round 11 (`arena/b9af567b-myroguelikedev`). **Spec overhaul for traversal, fatigue, carry weight & lockpicking (no code changes).** Added **§0.1 Table of contents & quick reference**; added three full world-traversal subsections under §3.4: **§3.4.1 Jumping (`WLD-047`–`WLD-055`)** with exact `Athletics − Weight_kg` distance breakpoints (`30/40/55/75/100/130`), diagonal scaling, desperate `max + 1` jumps, flight-path vs landing rules, distance modifiers, and `ResolveJumpFumbleInjury`; **§3.4.2 Swimming, water depth, breath & drowning (`WLD-056`–`WLD-066`)** with the `floor((STR + CON) / 2) × 1000 g` sink limit, bottom-walking exit restrictions, full `SwimFatigueIntervalActions` table, light-extinguishing underwater transition, breath/asphyxia Endurance checks, drowning at `Incapacitated` (level 6), and submerged looting; and **§3.4.3 Doors, containers, keys & lockpicking (`WLD-067`–`WLD-074`)** with key lock/unlock rules and the full `GetLockDcInfo` table. Expanded **§4.7 Fatigue (`FAT-001`–`FAT-008`)** with all fatigue sources, hard gates, and recovery paths; expanded **§5.2 (`INV-022`, `INV-048`)** with worked carry-capacity examples, UI non-display note, and a 3-way `Carry vs Jump vs Swim` weight comparison; added an active-skills callout in **§7.1** and corrected stale claims in `SKL-LOCKPICKING` (untrained characters *can* pick locks at raw 0; blank/unknown `lockDC` is `trivial`, not `0`; door → `closed` vs container → `open`), `SKL-ENDURANCE` (added 5th use: jump-fumble leg injury), and `SKL-SWIM`. Documented three newly uncovered code discrepancies: **`DSC-56`** (swim-load and swim-fumble Fatigue never recover), **`DSC-57`** (`autoSuccessRolls` suppresses crits on `1–5` and `GetDegree` overrides `nearlyImpossible`'s `1`-only cap on `2–5`), and **`DSC-58`** (no shipped tile defines `"jammed"`, and `o`/`Shift+L` do not guard `"jammed"`). |
| 0.12 | 2026-11-12 | Review round 12 (`arena/5a6f8a52-myroguelikedev` / `arena/e7f949ea-myroguelikedev`). **New mechanics & data: Combat Stamina Pool (`MaxSP`), `AWF`/`WWF` weight factors, `zone_lowest + 10%` Blood-Loss anchor, `40`-action recovery (`DSC-56` closed), and `Potion of Vigor`.** Every combatant (player, NPCs, monsters) gained a Stamina Pool mapped by remaining SP% to `Fresh` (`100–83%`), `Winded` (`83–67%`), `Tired` (`67–50%`), `Wearied` (`50–33%`), `Exhausted` (`33–17%`), `Debilitated` (`17–1%`), and `Incapacitated` (`0%` floor — stamina drain alone never causes `Semi-Conscious`/`Comatose`/`Dead`). Combat actions deduct SP: move `1 × AWF`/tile, regain footing `1 × AWF`, jump `2 × AWF`, floor pickup/re-arm `1`, evade `2`, parry `1 × WWF`, melee hit `2 × WWF`, bow shot `1 / 1.5 / 2`. Blood Loss tracks `BloodLossFatigue` separately and pulls Stamina down to **`zone_lowest + 10%`** (`77%, 60%, 43%, 27%, 11%, 0%`). Non-blood-loss Fatigue and spent Stamina recover outside combat at **1 level per 40 actions** (matching Swimming recovery) and across bed sleep (`DSC-56` closed). Added `potion_vigor` (`Potion of Vigor`, glyph `173`, `#df1515`, weight `300`, cost `"25"`) to `DATA/tiles.json5` (116 tiles total), restoring `1d3+1` non-blood-loss Fatigue levels with no effect on `BloodLossFatigue`. Upper combat status bar (`GLB-032`) displays `{Fatigue} (SP {spPct}%)` (e.g. `Tired (SP 60%)`). Synced `Stamina`, `BloodLossFatigue`, and `StaminaRecoverActions` across `PlayerState`/`PlayerSerializer` and both Game & Editor `NpcState.cs`. Rules `RES-009`, `FAT-009`–`FAT-017`; updated `GLB-008`, `GLB-032`, `WLD-065`, `FAT-001`–`FAT-008`, `ITM-008`, `INV-042`, `SKL-ATHLETICS`, `DSC-56 ✅`. |
| 0.13 | 2026-11-12 | Review round 13 (`arena/f4a20910-myroguelikedev`). **Balance tuning.** Doubled Combat Stamina Pool to **`MaxSP = raw Athletics × 2`** (`(STR + DEX) × 2` fallback when unlisted; `RES-009`, `FAT-009`), and added equipped **`shield` and `improvisedShield` weight** (held in `ReadyHand` / `WeaponHand` on the player or `Equipment.ReadyHand` / non-disarmed `WeaponTileId` / `Equipment.WeaponHand` on an NPC) into `GetArmourWeightKg` so **`AWF = 1 + (Armour + Boots + Helmet + Clothing + Shield)_kg / 30`** (`FAT-011`). |
| 0.14 | 2026-11-12 | Review round 14 (`arena/d5c8cf1f-myroguelikedev`). **Fatigue ladder penalty rework.** Replaced the flat `−20 / −40 / −80` skill penalties, `walk/run` split movement penalties, and `−1 / −2 / −3` AP penalties in `GameConsole.Fatigue.cs` with proportional skill grades and updated combat penalties: `Fresh` (no penalty), `Winded` (skill `−1/3` = `ceil(skill × 2/3)`, no movement penalty), `Tired` (skill `−1/3`, movement `−1` tile), `Wearied` (skill `−1/2` = `ceil(skill / 2)`, movement `−1` tile, initiative `−2`), `Exhausted` (skill `−1/2`, movement `floor(b/2)`, initiative `−4`, AP `−1`), `Debilitated` (skill to `1/5` = `ceil(skill / 5)`, movement `floor(b/2)`, initiative `−6`, AP `−1`), `Incapacitated` (skill to `1/5`, immobile `0`, initiative `−8`, AP `−2`). Updated `§0.1`, `§4.7`, `SKL-00D`, `SKL-ATHLETICS`, and `§8.4`. |
| 0.15 | 2026-11-12 | Review round 15 (`arena/5a3c1a60-myroguelikedev`). **Full Combat Special Effects specification (`§6.6`, no code changes).** Added a **Combat Special Effects** quick-reference row in **§0.1** and expanded **§6.6** from a summary table into a full mechanical reference (`CMB-052`–`CMB-064`, `CMB-109`–`CMB-115`): documented the `4 × 4` melee `LevelsWon` matrix (including unrolled defence = `Fail`, passive `1` defender level on attacker `Fumble`, and `1` attacker level on a fumbled parry against a missed attack), ranged `LandProjectile` levels (`Success = 1`, `Critical = 2`, offering `Bypass Armor` on `Critical` and `Choose Location` `≤ 8` tiles or on `Critical`), Player Wheel UI & `Choose Location` upward popup controls (max 1× per effect per exchange), `ChooseEffectsAI` smart skip guards & `PickLocationAI` priority, pre-strike `ApplyEffects` execution order & `WeaponLostConsequences`, full per-effect subsections for all **10 implemented Special Effects** (`Accidental Injury`, `Arise`, `Bleed`, `Blind Opponent`, `Bypass Armor`, `Choose Location`, `Circumvent Parry`, `Damage Weapon`, `Disarm Opponent`, `Enhance Parry`), and the 5 authored `combatEffects` weapon tags in `DATA/tiles.json5` (`bleed` live vs `impale`/`bash`/`stunLocation`/`sunder` unused). Corrected three prior inaccuracies in `CMB-062` (`steps ≥ 4` is `Hopeless` for the *resister*, auto-disarming rather than hiding the option), `CMB-063` (`d` in `d + ceil(d × 0.7) ≥ v` is `disarmer.STR`, not size-step bonus), and `CMB-073` / `§8.2` (`Choose Location` on ranged `Critical` works at any range; `TargetWeaponHandLocation` is used by `PickLocationAI`). |

| 0.16 | 2026-11-12 | Review round 16 (`arena/b4e25ce5-myroguelikedev`). **New offensive Combat Special Effect: `Bash` (`CMB-116`, `CMB-117`, `SKL-ACROBATICS`).** Added `SpecialEffect.Bash` (`EffectSide.Attacker`, AI priority #8 after `Bleed` and before `Choose Location`), available in melee when `defender.SIZ ≤ attacker.SIZ × 2` and the attacker wields a `"bash"` weapon (`mace`, `sword_wooden` → `1` tile per `5` pre-mitigation damage), an equipped `itemType: "shield"` (`shield_heater` → `1` tile per `3` pre-mitigation damage, using the shield's `1d4` damage if unarmed), or an `itemType: "improvisedShield"` in `WeaponHand` only (`item_chair_wooden`, `item_chair_wooden_mirrored`, `item_stool_wooden` → `1` tile per `3` pre-mitigation damage). Pushes the recipient away from the attacker along `(sign(defX − atkX), sign(defY − atkY))` applying the `1.5` diagonal movement-cost rule (`max(1, floor(cardinal / 1.5))`) based on rolled weapon + `DamageBonus` **prior** to parry, ward, and armour subtractions. Standing back to a `type: "wall"` tile prevents movement and adds **`+1d3`** damage (`Damage + 1d3`); being forced into a `type: "object_immovable"` tile stops on the preceding tile and requires a **Hard** (`ceil(skill × 2 / 3)`) check on `max(Acrobatics, Athletics)` or knocks the recipient **`"prone"`** (`SKL-ACROBATICS` now `[IMPL]`; `DSC-06` / `OQ-11` narrowed to `impale`, `stunLocation`, `sunder`). |

| 0.17 | 2026-11-12 | Review round 17 (`arena/0dd3bce0-myroguelikedev`). **Post-combat NPC routine return & anti-teleport fixes (`WLD-037`).** Fixed three interlocking bugs when allies (such as `goose_albert`) joined combat outside their routine area: (1) escalating to hostility, `"approaching"`, or `"combat"` now snapshots the NPC's interrupted routine position/facing/state (`HasRoutineReturnPoint`, `RoutineReturnLevel/X/Y/FacingDx/Dy/State` on `NpcStateDto`) and calls `NpcActionRunner.PauseRoutineForInterruption` to clear stale `PendingPath` steps while preserving `ActiveMoveTarget` (plus an anti-teleport adjacency guard in `StepOnce` so displaced NPCs never teleport back onto pre-combat path steps on the first `PerformAction` after `EndCombat()`); (2) `EndCombat()` resets `CurrentState` out of `"combat"`, leaves surviving NPCs on their combat-end tile on the end frame, and `ContinueReturningNpcsToArea()` (now invoked in both `PerformAction` and `EndCombatRound`, while `_npcActionRunner.Tick` skips dead/unconscious/combat/hostile/returning NPCs) walks surviving non-hostile NPCs step-by-step at `BasicSpeed` back to their interrupted position before calling `ResumeRoutineAfterReturn`; (3) `MoveNpcAlongPath` now opens closed doors along the path when `CanOpenDoors && CanFitThroughDoors`, `RemoveNpcFromCell` restores any remaining living occupant if two NPCs ever shared a cell, and `NpcActionRunner.CompilePath` falls back to the nearest walkable adjacent tile within area bounds when a routine's final target tile is occupied by another NPC (fixing `[route] goose_albert: A* failed ... to (-2,-13)` when Oswin stands at the bar). |

| 0.18 | 2026-11-12 | Review round 18 (`arena/3368a224-myroguelikedev`). **Bash Stamina drain (`−17%`), back-to-`object_immovable` parity, & Combat EXP Fatigue restoration (`CMB-116`, `CMB-117`, `CHR-039`, `CMB-093`, `FAT-013`, `FAT-018`).** (1) Updated `SpecialEffect.Bash`: bashing a target standing back to a `type: "wall"` tile now drains **`−17%` Stamina** (`BashStaminaDrainFraction = 0.17` of `MaxSP` via `DrainBashStamina` → `SpendStamina`) in addition to the existing `+1d3` bonus damage; bashing a target with a `type: "object_immovable"` tile directly at their back (`IsBashImmovableBlockingStep`, even if `bashMaxTiles == 0`) or along the knockback path (`ExecuteBashKnockback`, e.g. barrel on the 2nd tile of a 3-tile bash) triggers the Hard `max(Acrobatics, Athletics)` check (`ceil(skill × 2 / 3)`), and on failure both knocks the target **`"prone"`** and drains **`−17%` Stamina**. (2) Updated `AwardExperienceIfMajorWound` (plus wired `ApplyAccidentalInjury` to call it): both the **Player** and **`playerAlly` NPCs** (persisted in `NpcStateDto.ExperiencePoints`; non-ally creatures and enemy NPCs do not earn EXP) can earn `npc.ExpPoints` on inflicting the first Major wound or kill, and earning EXP in combat restores **`1` non-blood-loss Fatigue level** via `RestoreFatigueFromCombatExp` (syncing Stamina upward to the restored band's anchor, or topping Stamina to `100%` if already `Fresh` with no `BloodLossFatigue`). |

| 0.19 | 2026-11-12 | Review round 19 (`arena/a62f3877-myroguelikedev`). **Inventory UI equipped weight display (`INV-048`).** `DrawInventoryMenu` now displays the total weight of equipped items (`X.Xkg`, right-aligned in `InventoryLabelColor`) on the row after one empty separator row below `Boots` (or `Quiver` when equipped), directly above the `"Stuff I carry:"` storage weight (`X.Xkg`). Updated `GetInventoryBoxHeight` (`31` → `32`) and `GetInventoryStorageVisibleRows` (`boxHeight − 8 − InvEquipCount − extra`) so all storage rows and the `"Total: X.X kg."` / footer rows remain aligned. |
| 0.20 | 2026-11-12 | Review round 20 (`arena/c03a66df-myroguelikedev`). **Dynamic weapon-reach Engagement, movement, Withdraw, and ranged minimum distance (`CMB-118`–`CMB-123`).** Replaced permanent “has attacked/been attacked” engagement flags with position- and weapon-based per-opponent range (ordinary S/M-size weapons reach adjacent in all directions; ordinary L-size weapons also reach the second cardinal tile; shields and improvised shields always reach adjacent only). Weapon size also continues to govern parry/ward damage checks. Melee attacks use the attacker’s own reach. Engaged movement is a one-tile orbit (no Run/Jump and no diagonal surcharge); unengaged Walk is Stamina-free, Run pays the normal per-tile cost, and approach movement stops on first engagement. Added defensive `Withdraw`: choose Walk/Run to leave that opponent’s reach without moving closer. Added minimum ranged distance of 2 tiles for bow IDs, 3 for sling, and 1 for crossbow. |
| 0.21 | 2026-11-12 | Review round 21. Added `Outmanoeuvre` (`CMB-124`): a one-AP opposed fatigue-adjusted Evade vs effective Combat Style action. The existing degree ranks and opposed comparison (`GLB-026`–`GLB-028`) govern; it succeeds only when the player wins with Success/Critical and the enemy rolls Fail/Fumble, then allows one Walk step to close past an enemy's extended-reach L-size weapon or move away to disengage. Added `engaged` tags to Player combat status and NPC Examine only while each is currently Engaged in combat (`CMB-125`). |
| 0.22 | 2026-11-12 | Review round 22. The Outmanoeuvre combat-menu entry now appears only while the Player is Engaged; the existing melee, standing, and eligibility checks still apply. Updated `CMB-124`. |
| 0.23 | 2026-11-12 | Review round 23. Inventory equipped, storage, and total weights now include a space before `kg`; the total weight value is aligned in the same column as the `Stuff I carry` weight. Updated `INV-048`. |
| 0.24 | 2026-11-12 | Review round 24. Documented combat target priorities, conditional stunned/disarmed retargeting, prone-target Outmanoeuvre Easy Evade, distance-based combat termination, fatigue retreat, tactical Ally Withdraw, NPC swim thresholds, blocked-pursuit alert/return and weapon/shield recovery. |
| 0.25 | 2026-11-12 | Review round 25. NPC equipment recovery now treats visible `improvisedShield` items as shields only when NPC STR ≥ 15; if seeking both weapon and shield, it prioritizes a real weapon but can still take the improvised shield as a shield. |
| 0.26 | 2026-11-12 | Review round 26. The `~` Event Log wraps long messages at word boundaries, indents continuation rows by three columns, preserves whole words and combat colors, and scrolls by wrapped display row. |
| 0.27 | 2026-11-12 | Review round 27. Added an Options submenu above Load Game with a Full Screen toggle wired to the SadConsole game host. |
| 0.28 | 2026-11-12 | Review round 28. Ready-hand shields, including improvised shields, can be used to attack when no wielded melee weapon is available and Weapon Hand is empty or unusable. |
| 0.29 | 2026-11-12 | Review round 29. Fixed attack and Outmanoeuvre cursor movement getting trapped by invalid intermediate cells; melee range is validated on selection. |
| 0.30 | 2026-11-12 | Review round 30. Cursor movement remains continuous through intermediate tiles; melee reach is validated on selection. |
| 0.31 | 2026-11-12 | Review round 31. Removed `weaponReach` from runtime mechanics: weapon size determines reach for ordinary weapons, while shields and improvised shields always have adjacent-only attack reach. Weapon size continues to govern parry/ward checks. |
| 0.32 | 2026-11-12 | Review round 32. Added the sling ranged weapon and virtual Inventory Pouch backed by persisted stone contents (capacity 20); sling shots consume Pouch stones, cost no stamina, require at least 2 tiles, and animate stones in `#787878`. |
| 0.33 | 2026-11-12 | Review round 33. Small stones now consolidate across both tile IDs into one shared Stone stack, and equipping the sling selects Weapon Hand so its Pouch is visible and refilled from carried stones. |
| 0.34 | 2026-11-12 | Review round 34. Ambient loops now blend on shared area borders at 65% toward / 35% away from the facing direction, with per-voice volume scaling applied on top of each ambient definition. |
| 0.35 | 2026-11-12 | Review round 35. Changed shared ambient-area borders to play both distinct ambient loops simultaneously at their full configured volumes, independent of facing. |
| 0.36 | 2026-11-14 | Review round 36. Border selection now skips containing areas with the primary area’s same ambient ID and pairs it with the smallest containing area that has a different ambience; debug output includes area IDs and sound IDs. |
| 0.37 | 2026-11-12 | Review round 37. Restore facing-based ambient border mixing: 65% toward the area faced and 35% to the other ambience, or 50/50 when facing sideways; multipliers scale configured variant volume. Remove temporary ambient diagnostic logging. |
| 0.38 | 2026-11-12 | Review round 38. Add saved fog-of-war exploration masks for the overworld and each interior level; use packed bits for partially explored chunks and a single flag for fully explored chunks. Remember the complete bright+dim FOV. |
| 0.39 | 2026-11-12 | Review round 39. Render unexplored terrain in grayscale fog; restore and persist original saturation for explored terrain. Discovered ObjTiles remain visible in map memory, while NPCs and corpses remain hidden outside current sight. |
| 0.40 | 2026-11-12 | Review round 40. New games start with an extra circular explored area centered on the start point, at twice the current full-FOV radius; loading a saved game does not apply this initial reveal. |
| 0.41 | 2026-11-12 | Review round 41. Add distinct SFX for shield Bash, weapon Bash, and shield parries against non-ranged attacks; shield parry picks randomly among five clips. |
| 0.42 | 2026-11-12 | Review round 42. Reduce the new-game initial exploration circle from 2× to 1× the current full-FOV radius. |
| 0.43 | 2026-11-18 | **Fixes `INV-047` (thrown weapons).** `GetHandSwapDirection` accepted only `weaponType: One-handed` (plus bows), so the Inventory's **Switch hands** entry never appeared for the six `weaponType: "thrown"` weapons in `tiles.json5` — `dagger`, `dart`, `hatchet`, `hand_axe`, `shortspear`, `javelin`. A hatchet in the Ready hand with an empty Weapon hand therefore offered only Unequip/Drop: the weapon stayed ward-only (or off-hand at −40% once the right arm was unusable) and could only be moved across by unequipping it into Storage and equipping it again. Thrown weapons are one-handed in every other respect (they equip into and ward from the Ready hand, and attack from it at the off-hand penalty), so the gate now allows `One-handed`, `ranged…` and `thrown` through one helper, `IsHandSwappableWeapon`. The sling stays excluded by the destination-slot check, which never lets a ranged weapon into the Ready hand. No DATA change. Updated the `INV-047` row and `CMB-103`'s wording. |
| 0.44 | 2026-11-18 | **Stair arrival and ally follow.** Stair/portal arrival now lands on the destination tile or a uniformly random free walkable neighbour instead of refusing or overwriting; an arriving actor is never placed on the player or another NPC, and with all nine tiles occupied the player stays put with "The way is occupied." and an NPC retries later (`WLD-075`; `CTL-013` updated). Allies now follow the player across levels **only while the player is in combat** (`WLD-076`), withdrawing first while engaged (`WLD-077`); outside combat no follow goal is granted and stale ones are dropped; the same-side pursuit filter admits player-as-target for allies only. All NPC transitions share `INpcWorldAccess.TryTransitionNpc`; scripted `moveTo` now also clears the NPC's old cell. New code file `GameConsole.LevelArrival.cs`; new `tests/check_stair_arrival.py`. |
| 0.45 | 2026-11-28 | Branch `arena/68e21e13-myroguelikedev`. **Wake-up world rebuild (sleep is a freeze).** While the player slept no `PerformAction` ran, so NPC routines, the simple-animal AI and mouse spawning were all frozen and everyone was left standing where they had been the night before. `FastForwardThroughTimeSkip` now rebuilds the world instead of replaying it: crossed boundaries contribute only their important side effects (`ReplayImportantEffects`, on the level the entry walks on), and the entry live at wake time decides each NPC's position - a go-to-bed walk ends *in bed* (an already-asleep NPC keeps its exact tile), any other walk lands the NPC on a random waypoint of it and continues from there, and idle-only entries land on a random weighted idle target. Placement prefers the waypoint, then a random free neighbour, and never uses an occupied tile or the player's tile (`WLD-078`-`WLD-081`). Added `wakePlacement` (`randomOnPath` / `entryEnd` / `keepPosition`) to `npcRoutines.json5`. Animals gained data-driven schedules: `NpcScheduleEntry` can now carry `behavior` (`hunt` / `wander` / `sleep`), `bounds`, `level` and `anchor`, and the new `cat_ginger_routine` - wander 06:00-18:00, hunt 18:00-20:45, sleep 20:45-06:00 inside `[-41,-21,28,10]` - replaces the hardcoded hours in `GameConsole.SimpleAnimals.cs`; after a sleep `ReseedAnimalsAfterSleep` keeps a sleeping animal where it curled up and drops a hunting/wandering one on a random free tile of its area, so waking at 19:00 finds the cat mid-hunt (`WLD-082`, `WLD-083`). Also fixed Gerrit's eight `wait` actions, which used a key the loader ignored (`actions` instead of `minTurns`/`maxTurns`). Updated `GLB-008`, `WLD-041`. No editor changes: `npcRoutines.json5` is not written by `RoguelikeMapEditor`. |
| 0.46 | 2026-11-28 | Branch `arena/68e21e13-myroguelikedev`. **Fighting fatigue bottoms out at Semi-Conscious; a collapsed player fights on in Auto mode.** `StaminaToFatigueLevel` mapped `0% SP` to `Incapacitated` (6), which left `Semi-Conscious` reachable only through Bleed/drowning/asphyxia and left a spent fighter able to keep acting at 1 AP. The whole SP% → Fatigue ladder was retuned to 9-point bands: `Fresh` ≥ 89%, `Winded` 75–88%, `Tired` 60–74%, `Wearied` 45–59%, `Exhausted` 25–44%, `Debilitated` 12–24%, `Incapacitated` 5–11% and **`Semi-Conscious` `0–4%`**, so the spent end reads **`Debilitated` → `Incapacitated` → `Semi-Conscious`** and **`0` Stamina is `Semi-Conscious` (7)**, the Stamina floor — **`Comatose` (8) / `Dead` (9) stay bleed, drowning and asphyxia only** (`FAT-010`). `GetZoneAnchorPercent` was re-derived from the new bands (`100 / 85 / 70 / 55 / 35 / 22 / 11 / 4 / 0 %`): the bottom bands are too narrow to hold `zone_lowest + 10%` (`15%` and `10%` would both overshoot into a healthier band, bouncing the character straight back UP a level), so `Incapacitated` is pinned to its own ceiling (`11%`) and `Semi-Conscious` to the top of its band (`4%`), keeping a visible `SP 4%` sliver rather than an exact zero (`FAT-014`). `Incapacitated` is a real band again, so the immobility and no-jump gates apply at `≥ 6` once more (`FAT-006`). `GetZoneAnchorStamina` no longer special-cases level 7: it simply reads the table, so a collapsed creature is anchored at `4%` and a `Comatose`/`Dead` one at `0%` (`FAT-014`). Overflow: a player driven to `Semi-Conscious` by Stamina drain has no AP and is skipped by `GetNextActor` every round, so the fight used to play on with him motionless and no explanation. `SpendStamina` now calls `EnterFatigueCollapse`, forcing `_isAutoCombat` and logging "You cannot fight any more - combat continues automatically."; `PumpCombat` does the same for any encounter already in that state and drops a stale `ChoosingAction` menu, `HandleCombatModeInput` swallows action keys while collapsed, and the forced flag is released if Fatigue recovers mid-fight. Rounds still resolve at normal speed (sounds, animations) - the player is skipped, not fast-forwarded (`FAT-019`, `FAT-006`). Hardened the pump loop: `PumpCombat` now advances a round only when some combatant still holds an action point, because a collapsed NPC resolves its turn at `0` AP and could otherwise spin forever; `StepNpcTowardReturnPoint` and `StepNpcTowardNearestArea` use the `Semi-Conscious` gate so they never return without spending AP. No DATA or editor changes. |
| 0.47 | 2026-11-28 | Branch `arena/68e21e13-myroguelikedev`. **Brawn gains a use: forcing doors.** The `s` Use Skill menu listed only `Lockpicking` and `Mechanisms`, so the `brawn` skill (`STR + SIZ`, already authored in `DATA/skills.json5` and used by Impale withdrawal and Trip resistance) had no out-of-combat action. `Brawn` is now the menu's second entry and, like Lockpicking, asks for one of the four cardinal directions. An adjacent **closed but unlocked** door is simply pushed `open` with no roll; a **`locked` or `jammed`** door is forced with a Brawn check whose difficulty is read from the tile's existing **`objectAP`** (`WLD-085`): `objectAP ≤ 5` is **Standard** and every further 5 AP raises the grade one step - `10` Hard, `15` Formidable, `20` Herculean, `25+` Hopeless (`steps = floor(max(0, objectAP - 5) / 5)` through `SkillDifficulty`). Fatigue is applied first and the grade is a floor, so a hard door never improves a withered Brawn; a grade that flattens Brawn to `0` reports Hopeless without rolling. **Success or Critical destroys the lock and swings the door open** - the door itself is never broken: `MainState` becomes `"open"`, `LockId`/`LockDC` are cleared, so it stays an ordinary door that simply can no longer be locked - **Fail** costs `1d2 × AWF` Stamina - which can itself tip the player down a Stamina band - and **Fumble** adds `1d3` damage to the Chest (`WLD-084`, `WLD-086`). Blocked at `Fatigue ≥ 7` like Lockpicking. Each attempt opens with the new `door_wooden_shoulder_bash` SFX (two variants, chosen at random by `SoundManager`): on success the door's `openSound` is queued behind the thud, while Fail and Fumble play only the bash. Added that entry to `DATA/sound_fx.json5`; the two `.wav` files are content assets and are not carried by this diff. No other `DATA` or editor changes: `objectAP` was already present on every door (`5`) and heavy immovable. |
| 0.48 | 2026-11-28 | Branch `arena/68e21e13-myroguelikedev`. **Prone now makes a sound.** Forcing a door had a thud, but falling over was silent. A new sfx entry `body_fall_prone` (`prone1.wav`, `prone2.wav`, `prone3.wav`, random one each time) is played whenever **anyone** - player or NPC - becomes prone. Rather than sprinkling a call across the six places that can knock someone down (Trip `CMB-135`, Bash into `object_immovable` `CMB-117`, Evade dives, the jump's desperate/fumbled landing `WLD-050`/`WLD-054`, and a Serious/Major leg wound `CMB-045`), the cue hangs off the single `AddEffect` chokepoint: it fires only when `"prone"` is **newly** added, so re-applying the status to someone already down stays silent and `ResolveArise`'s removal (`CMB-053`) is untouched. Playback goes through `PlayPositionalOneShot` at the combatant's tile, matching the NPC door sounds: attenuated by `minRadius 2` / `maxRadius 12` and panned relative to the player's facing, and an NPC on another level (`LevelContext` mismatch) is inaudible. The player is always audible. `EFF-002` updated. No gameplay, AP, SP or timing change - this is purely audible, and nothing waits on it. |
| 0.49 | 2026-11-28 | Branch `arena/68e21e13-myroguelikedev`. **Bash and Stun Location drain 14% Stamina, not 17%.** `BashStaminaDrainFraction` went from `0.17` to `0.14`. Three separate callers share that one constant, and all three move together: the `Bash` wall-slam, the failed Hard balance check against an `object_immovable` (`CMB-117`), and the **`Stun Location`** Chest/Abdomen drain (`CMB-134`) — which is a different effect that happened to reuse `DrainBashStamina`, so it had to change too or the two would silently diverge. Near the floor the drain costs one fewer Stamina band: against a target already in the `5–11%` sliver, `17%` of `MaxSP` could drop it straight to `0` and force an early collapse, where `14%` only does so once it is under ~`2%`. The percentage is now stated once, as `BashStaminaDrainPercent = 14` with `BashStaminaDrainFraction` derived from it (`/ 100.0`), and the six user-facing strings that used to hardcode `17%` — the `Bash` and `Stun Location` effect-wheel help, both wall-slam lines, the immovable-balance line, and the Stun Location torso line — are interpolated from it, so a future retune touches one number instead of seven places. `CMB-116`, `CMB-117`, `CMB-134`, `FAT-013`, `RES-009`, §8.2 and §9 updated; the historical `0.17`/`0.18` rows keep their original wording on purpose. No AP, timing or wording-of-rules change beyond the number. |
| 0.50 | 2026-11-28 | Branch `arena/68e21e13-myroguelikedev`. **The Character Sheet's `State:` line wraps.** Everything on that line (the `State:` label, the health condition, and the fatigue word) was printed as one run and could carry up to six pipe-joined tags after it - `CurrentState`, `stunned`, `prone`, `blinded`, `bleeding` and `swimming`/`underwater`. In a narrow window or with a badly wounded character the line simply ran on past the sheet's border and painted over the frame. The tags are now emitted one at a time against a running column: a tag that would cross the right edge starts a new row at the tag column instead of being drawn through the border, and the pipe separator goes with the row that has the text, so a wrapped continuation never begins with an orphaned pipe. The limit is `x1 + w - 3`, keeping clear of the border and of the scroll-bar column the Skills tab uses. Every state still reaches the screen - nothing is silently dropped to fit - and only a single tag wider than the whole row is clipped. The wrapped rows sit below `State:` inside the sheet's own blank space, so no other field moves. No DATA, AP, SP or timing change - presentation only. |
| 0.51 | 2026-11-28 | Branch `arena/8c9f149a-myroguelikedev`. **The NPC Examine `State:` line wraps too.** The Look-mode Examine window printed the NPC info block with a single running column: `State:`, the health condition, the fatigue word, `CurrentState`, `engaged`, `blinded` and then the comma-joined `Effects` list. With enough effects - or a long effect name - that line ran past the window's right border and painted over the frame and whatever sat beside it; the embedding-weapon line had the same problem. The line is now emitted fragment by fragment against a running column, exactly like the Character Sheet fix (`0.50`): a tag that would cross the right edge starts a new row at the left margin, and the ` | ` separator travels with the row holding the text, so a continuation row never starts with an orphaned pipe. The fixed head (`State:`, health condition, fatigue) never breaks, and each effect is kept whole where it fits - only a single fragment wider than the whole row, or one arriving after the block's last available row, is clipped. Rows are capped at the space between the info block and the footer so a pathological list cannot overlap the description or the footer. `PrintSegment` now takes the right edge and clips, so the `Team: ... | Disposition: ...` row is bounded as well. Every state still reaches the screen; the info block reports the rows it really used, so the description starts below the wrapped tags. No DATA, AP, SP or timing change - presentation only. |
| 0.52 | 2026-11-28 | Branch `arena/8c9f149a-myroguelikedev`. **Sleeping until the 13:00 test rain produced no rain.** `GameConsole.Rain.cs` has a testing shortcut: from `RainTriggerMinutes` (`780` = 13:00) onward, `UpdateRain` starts rain once per day (`testTrigger = MinutesToday >= 780 && _rainLastTriggerDay != DayNumber`). The marker that is supposed to mean "today's rain has already run" was being written in **two** places: `UpdateRain` (correct - only when the rain actually starts) and `ResetRainAfterSleep`, which set it whenever the post-sleep clock already read `>= 13:00`. Combined with the bed menu (`_pendingSleepMinutes` snaps to the nearest half hour, so 11:30 + Up gives 13:00), the sequence was: `UpdateSleepFade` reaches full black, calls `SetTimeOfDayForward(780)` and then `ResetRainAfterSleep()` - which marked day 1 as already rained - and only afterwards does any real-time `Update` frame reach `UpdateRain`. `testTrigger` could therefore never be true again for the rest of the day, and the wake-up was dry. Walking to 13:00 instead of sleeping still worked, which is why it looked intermittent. `ResetRainAfterSleep` now resets only `StopRain()` and the hourly `RainStarter`, leaving `_rainLastTriggerDay` to `UpdateRain` alone, so a nap landing on or past 13:00 wakes into the first frame of rain. Waking on a **later day** is unchanged: the weekday part of the old condition was that day's own "already rained" flag, and rain had already been stopped by `StopRain()`, so no visible behaviour is lost. No DATA or editor changes. |
| 0.53 | 2026-11-28 | Branch `arena/8c9f149a-myroguelikedev`. **A collapsed, bleeding player froze combat forever.** Reported as: at `Incapacitated` Fatigue while bleeding, the game hangs. Three compounding causes, all in the combat pump. **(1)** `FatigueAdjustedAp` grants **1 AP at `Incapacitated`** (the `Math.Max(1, ...)` floor) and `RollInitiativeAndStartRound` grants AP *before* running `TickBleeding`, so a player who starts the round at `Incapacitated` and bleeds into `Semi-Conscious` holds an AP he can no longer use. `PumpCombat` sees `IsFatigueIncapacitated`, forces Auto mode and drops `ChoosingAction`; `GetNextActor` then returns the player, `RunAutoPlayerTurn` finds no `_autoTarget` (Auto mode had never been asked to pick one), sets `_isAutoCombat = false` and `ChoosingAction` and returns **without spending the AP**; `continue` puts the loop back at the top, which re-forces Auto and drops the menu again - an infinite `while (true)` that never draws, never reads input and never reaches `EndCombatRound()`. **(2)** Even with a target, an auto turn whose target was out of reach returned with AP untouched (the old `else { AP = 0; ... }` branch is now unreachable), the same stall one step further on. **(3)** If *no* combatant is granted AP at all, `GetNextActor` returns null every pass and the old nobody-can-act branch called `EndCombatRound()` unconditionally - which re-rolls zero AP for everybody and repeats forever (rounds ticked but the game still hung). Fixes: losing the auto target now re-acquires one (`FindAutoCombatTarget`, nearest living conscious enemy on the player's level, Engaged preferred) while Auto mode is collapse-forced, and **every** auto turn that cannot act spends its AP and marks the cycle; `PumpCombat` verifies each auto turn changed AP or menu state and spends the turn if not; and a round in which every `ActionPointsMax` is `0` is resolved once and the fight ends (`EndUnplayableCombatRound`) via the normal `EndCombat()` cleanup, which also releases NPCs that would otherwise stay stuck in `CurrentState = "combat"`. Existing behaviour kept deliberately: an exhausted round still goes through `EndCombatRound()` (and bleeding still drains a level per round), the `Semi-Conscious` "forced Auto + 0 AP" design is unchanged, and the pre-existing `Any(ActionPointsRemaining > 0) -> EndCombat()` branch is untouched. Rules `FAT-020`, `FAT-021`. No DATA or editor changes. |
| 0.54 | 2026-11-28 | Branch `arena/8c9f149a-myroguelikedev`. **The map has a name: Thorneholt.** The info bar printed `Map: 1town_map [Main World]` - the internal map id was leaking into the UI. `WorldMap`/`WorldMapDto` gained an optional **`DisplayName`** (game and map-editor copies both, with `Save`/`Load` so the editor's `SaveOnExit()` cannot strip it), `DATA/1town_map.json` gained `"DisplayName": "Thorneholt"` right after `MapId`, and `DrawInfoBar` now prints `Map: Thorneholt [Main World]`. `MapId` is untouched - it stays the serialization identity, and the fallback maps built when the world file is missing or fails to load also carry the display name. A blank/absent `DisplayName` falls back to `MapId`, so older maps and existing `world_save.json` files keep working and simply show the id until re-saved. The editor's own load/save status lines still use `MapId` (they describe the file, not the place). Rule `WLD-004b`, `GLB-030` updated. No mechanic, timing or save-format break. |
| 0.55 | 2026-11-28 | Branch `arena/8c9f149a-myroguelikedev`. **Map name only - the rest of the info bar stays.** `0.54` renamed the map in row 0; an interim `0.55` then stripped the bar down to the bare place name, which was overreach: the task was to change the *name*, not to remove the rest of the status line. `DrawInfoBar` is back to its original layout - `Map: {place} [{context}]   Player: ({x},{y})   Facing: …   Time: … ({DayName}, Day N)   Sun: …%` - with the single difference that `{place}` is `WorldMap.DisplayName` (`Thorneholt`) instead of `MapId` (`1town_map`). The `[Main World]` context, coordinates, facing, time, day and sun % are restored unchanged, as is the leading space that keeps `CombatStatusIndent = 1` lined up (`GLB-035`). `GLB-030`/`GLB-035` restored to their pre-`0.55` wording with the place name noted. No data, save or mechanic change. |

| 0.56 | 2026-11-28 | **Info bar location label.** Removed the `Map:` prefix and `[Main World]` label; the place name appears on its own in the overworld. Named levels still show `[Level: <name>]`, and coordinates, facing, time, day and sun remain unchanged. The leading space preserves combat-bar alignment. Rules `GLB-030` and `GLB-035` updated; no data or save format changes. |

| 0.57 | 2026-11-28 | **Sleep, rain and routines.** A sleep ending at or after 13:00 skips that day’s demo rain instead of forcing rain on waking; the 8% hourly baseline restarts at wake time, and rainy hours no longer accumulate rolls. Wake snapshots now use the active schedule even without crossed boundaries, and preserve an already sleeping NPC only while the active entry still ends in sleep. Gerrit therefore wakes and resumes his 21:00 patrol when the player wakes at 22:00. If placement is blocked, a waking NPC resumes from its existing position. No data or save changes. Rules `GLB-008b`, `WLD-078`–`WLD-080`. |

| 0.58 | 2026-11-28 | **Training dummy as an object.** `dummy` is now an `object_immovable` with AP 3, `trainingTarget` and `IsIndestructible` flags, and no finite HP. The authored placement moved from the NPC to the object layer and its NPC state was removed. Any weapon can strike it, including aimed ranged and thrown weapons; damage is reported without draining HP. Existing saves migrate legacy NPC-layer placements when safe. Ordinary object weapon restrictions remain unchanged. Rules `TLD-003`–`TLD-006b`. |

| 0.59 | 2026-11-28 | **Gerrit trains at the dummy.** Enabled the existing afternoon `randomPool`, selecting nonempty action lists uniformly after each finishes. `train_dummy` walks next to the dummy and makes ten scheduled strikes rather than waiting. A new bounded `attackTrainingTarget` action uses the shared automatic-hit object damage formula with the NPC’s weapon, respects target level and proximity, and shows floating damage with positional impact audio without damaging the indestructible target or entering combat. Fixed resumed-entry waits to count down before remaining actions. Rule `WLD-039b`; no save or editor format changes. |

| 0.60 | 2026-11-28 | **Training action build fix.** Renamed its strike-count locals to avoid a C# switch-scope collision with the `wait` action’s `min` and `max` variables. No mechanics or data changes. |

| 0.61 | 2026-11-28 | **Guard impact audio and 13:00 demo rain.** `training_dummy_hit` uses the wooden impact sound with the fireplace’s 1/9-tile positional radii, leaving other object sounds unchanged. The 13:00 demo remains active in normal play and has its own 96-second timer, independent of the natural 8%-per-hour process; overlapping events share one visual/audio effect. Sleep still skips an elapsed demo rather than forcing rain on waking and resets the natural baseline. Rules `GLB-008b`, `WLD-039b`. |
| 0.62 | 2026-12-12 | **New Game music and Options controls.** `NEW GAME` starts the non-looping intro WAV (`DATA/Music/Intro.wav`) once when Music is enabled. Options adds a Music ON/OFF toggle (OFF by default) and a 0–100% volume slider (default 50%, adjustment step in `DATA/sound_fx.json5`); Left/Right adjusts volume and Enter toggles Music. User selections persist to `options.json`, with missing or invalid values safely falling back to the data defaults. The game project copies `DATA/SFX`, `DATA/Ambience` and `DATA/Music` assets to matching output paths. Rules `GLB-037`–`GLB-038`. |
| 0.63 | 2026-12-12 | **Resolve music assets from the output directory.** `EffectLoader`, `SoundFxSerializer` and Options now prefer paths under `AppContext.BaseDirectory`, with working-directory fallback, so `Intro.wav`, sound definitions and persisted Music ON/volume settings resolve when launching from an IDE or `dotnet run`. Turning Music OFF before New Game no longer consumes the one-shot guard; failed playback can be retried. Rules `GLB-037`–`GLB-038`. |
| 0.64 | 2026-12-12 | **Report failed intro playback.** If New Game music is enabled but the intro cannot load or start (including a zero volume setting), the message panel now states the reason; failed attempts remain retryable. Rules `GLB-038`. |
| 0.65 | 2026-12-12 | **Write music diagnostics to `gameDebug.log`.** New Game now records whether the intro was skipped because Music is OFF or the one-shot already started, whether playback succeeded, or the specific failure reason. Rules `GLB-038`. |
| 0.66 | 2026-12-12 | **Keep music diagnostics path-independent.** File and directory failures now report the configured `DATA/Music/Intro.wav` path and a short reason, rather than the machine-specific absolute path from the platform exception. Rules `GLB-038`. |
| 0.67 | 2026-12-12 | **Remove temporary music debug logging.** Intro outcomes are no longer appended to `gameDebug.log`; a playback failure still appears in the New Game message panel. Rules `GLB-038`. |
| 0.68 | 2026-12-12 | **Combat Shapeshifting Artifact.** Remember and persist the latest NPC that awarded the player combat XP (`goose_albert` default); roll data-driven d100 thresholds on each newly crossed fatigue band; transform into the NPC's full body with Fresh/full Stamina. Nonhuman forms use natural weapons/armour, store equipped gear and pickups without auto-equipping, and cannot open Player Inventory; container Take/Put remains available through Storage. Reversion restores the original body's pre-shift damage while carrying form Fatigue and setting original-body Stamina to the top of that Fatigue band; stored gear remains unequipped. A shifted QuickSave queues the whole world/player/NPC snapshot until normal reversion; fatal-death acknowledgement restores the body and discards queued saves. Added smoke-puff VFX. Rules `CMB-138`–`CMB-143`, `DATA/shapeshifting_artifact.json5`, `PlayerState.ArtifactFormId`. |
| 0.69 | 2026-12-12 | **Hoofling currency, food Fatigue recovery and shapeshift audio.** Added `coin_hoofling` (H), with `12 H = 1 SSC`; all `tiles.json5` costs now mean H and trade prices/balances display SSC and H, using each vendor formula or sell-back rate consistently in both the trade list and settlement. Vendor gold budgets remain configured in SSC and are converted to H. Added the bakery’s missing `bread_loaf` food item and Inventory `Eat` (2 AP in combat, 1 AP from a quick slot); every `12 H` of eaten food value restores one non-blood-loss Fatigue level, leftovers carry forward, and after the second recovery a 12-hour in-game cooldown begins. Food progress/cooldown and master clock ticks persist across saves. Registered `poof_of_smoke` on both shapeshift and reversion and added its WAV asset. Rules `INV-028`, `INV-050`, `FAT-022`, `RES-007`. |
| 0.70 | 2026-12-12 | **Drop embedded weapons during artifact shapeshift.** Weapons embedded in the Player are dropped into the ground pile on the current tile before the original-body snapshot is captured; their item identities and weapon condition are retained, and reversion no longer restores the embedded state. Updated `CMB-140` and added a source-level regression check. |
| 0.71 | 2026-12-12 | **Restrict food use to out of combat.** Food cannot be eaten in Combat mode or assigned to a quick slot; old saved quick-slot IDs for food are pruned. Eating remains a free out-of-combat inventory action. Updated `INV-029`, `INV-050`, `ITM-013`, `FAT-022` and added regression coverage. |
| 0.72 | 2026-12-12 | **Keep artifact fatigue rolls in the Debug Log.** Shapeshift roll messages no longer enter the main combat/event log; the successful “The artifact shifts you into…” message remains visible in the main message window. Added regression coverage. |
| 0.73 | 2026-12-12 | **Increase the shapeshift chances at every Fatigue band and add Semi-Conscious.** Default d100 ranges are Winded 1–3, Tired 1–5, Wearied 1–7, Exhausted 1–8, Debilitated 1–9, Incapacitated 1–10 and Semi-Conscious 1–12. No roll occurs at Comatose or worse. |
| 0.74 | 2026-12-12 | **Add Orson Whitby's JSON5-driven vendor dialogue.** Greeting lines are randomized by default and overridden in the configured morning/evening windows; talk works at one or two cardinal tiles, Orson's runtime start state and vendor inventory are present, and stock entries can be gated by player class Rank (the current items all require Rank 0). Orson replaces Gorrin in `vendors.json5`. |
| 0.75 | 2026-12-12 | **Keep singleton ground items out of piles.** Empty ground cells store one item directly while preserving its `InstanceId` in optional `Cell.ItemInstanceId`; a second item promotes the cell to `pile_generic` without losing identity or weapon condition. Looting or NPC pickup demotes a pile when only one item remains, and legacy one-entry piles are normalized after player weapon condition is loaded. Corpse loot, the map editor and world save/load retain scalar and pile IDs. Added regression checks for placement, demotion, migration and condition handling. |

### 11.1 Self-check for this version

**Coverage**

| Section | Status | Notes |
|---|---|---|
| 0. How to use | ✅ complete | ID/status/table conventions |
| 1. Overview | ✅ complete | loop, tech stack |
| 2. Global Conventions | ✅ complete | clock, coords, RNG, rounding, dice, all 23 live key bindings; screen layout, combat bar, Event Log wrapping and start-menu options (`GLB-030`–`GLB-038`, incl. `(SP %)`); inventory actions `INV-034`–`INV-050` |
| 3. World Map | ✅ complete | structure, 5 layers, **all 139 tiles**, light, movement + **jumping (§3.4.1), swimming/drowning (§3.4.2), doors/keys/lockpicking (§3.4.3)** (`WLD-001`–`WLD-086`), travel, NPCs/spawns (incl. post-combat routine return `WLD-037`), transitions |
| 4. Character Sheet | ✅ complete | 80-point buy, 7 attributes, every derived stat with its table, XP, 9 resources (`RES-001`–`RES-009`), 11 effects, **fatigue ladder + Combat Stamina Pool (`MaxSP`, `AWF`/`WWF`, `zone_lowest + 10%`), sources & recovery (`FAT-001`–`FAT-022`)** |
| 5. Inventory & Equipment | ✅ complete | 15 slots, weight/capacity + **Carry vs Jump vs Swim thresholds** (`INV-001`–`INV-050`), virtual persisted sling Pouch, 13 item categories, 15 actions, 6 loot sources |
| 6. Combat | ✅ complete | AP-cycle engine, 10-step damage pipeline, wounds/death, **full Combat Special Effects system & all 16 per-effect breakdowns incl. `Bash` and `Withdraw` (§6.6, `CMB-052`–`CMB-064`, `CMB-109`–`CMB-121`), Outmanoeuvre (`CMB-124`), engaged status (`CMB-125`) and Shapeshifting Artifact (`CMB-138`–`CMB-143`)**, weapon reach/Engagement, ranged, prone/evade/ward, AI, worked example, object combat |
| 7. Skills | ✅ complete | 23 standard + 38 professional cards in the exact template (`SKL-ACROBATICS` now `[IMPL]`), 7 combat styles, live-usage census |
| 8. Balance Tables | ✅ complete | every constant with its identifier; magic numbers called out |
| 9. Code Map | ✅ complete | 80 files mapped, including Shapeshifting Artifact rules/data, food recovery and container transfers, "where to edit what" |
| 10. Discrepancies & Open Questions | ✅ complete | **58** discrepancies (`DSC-01`–`DSC-58`) — **13 fixed in code**, 3 documented-only design questions, 1 verified-consistent — plus **18** open questions (2 answered) |
| 11. Changelog | ✅ complete | v0.1–v0.74 |

Numbered rule ranges are gapless: `WLD` (1–86), `CHR` (1–41), `RES` (1–9), `FAT` (1–22), `INV` (1–50), `CMB` (1–143), `GLB` (1–38), `DSC` (1–58), `OQ` (1–18). The pre-existing `WLD-043` identifier is duplicated between the fog-of-war and named-level entries.

### Where `[UNKNOWN]` / `[PARTIAL]` is still used

| Tag count | Where |
|---|---|
| `[UNKNOWN]` | only `CMB-023` (Sprint) — every other unknown was resolved from code and turned into a `DSC`/`OQ` entry instead |
| `[PARTIAL]` | `CTL-011` (journal), `CTL-015` (skills menu), `CTL-016` (stealth overlay), `ITM-012` (unused slot item types), `INV-037` (auto-equip), `INV-044` (ammo matching), `LUT-005` (vendor stock level gate), `EFF-008` (sleeping), `WLD-016` (signs), `CHR-036`, `CHR-041`, `CMB-102`, `CMB-115`, `SKL-CS` presence in data only |
| `[UNUSED]` | 53 of the 61 player skills (deliberate — more skills will be added), `LockDifficulty`, `ExperienceTable.Thresholds`, `Dice.SkillCheck`, `SignFastTravelId`/`TransferDestMapId`/`TransferSymbol`/`SceneryTile`, `LuckPoints`, `MagicPoints`, `TreasureType`, 4 tile flags, legacy weapon combat effect tag (`sunder`; Two-handed eligibility is used instead) |

### Top 5 questions for you (v0.2)

Answered since v0.1: **progression** (`OQ-05`: no levels for now), **locks** (`OQ-07`: all trivial in the first city — now enforced in code), **lethality** (`OQ-09`: the double application was a bug and is fixed), **monsters** (`OQ-08`: bugbear/orc not implemented yet, so their style values do not matter), **skills** (`SKL-00E`: the 53 unused skills are deliberate — more will be added).

Still open, in priority order:

1. **No real shield exists (`OQ-16`, `DSC-40`).** `shield_heater` is defined but placed nowhere in the world, in NPC equipment, or in vendor stock; the 30 improvised shields (chairs/stools) are the only wardable objects in the game. Place one, or add it to `vendor_orson_whitby`, or is chair-only warding acceptable for now?
2. **Should Ward Location be a special effect (`OQ-18`, `DSC-39`)?** Right now it is a **free** action available every round with no cost, and it is absent from the special-effect wheel entirely. Mythras makes it a manoeuvre that costs a level of success. Keep it free?
3. **NPCs cannot ward (`OQ-17`, `DSC-38`).** `_wardLocation` is player-only; a shield-bearing NPC only ever guards its Left Arm. Add a field to `NpcStateDto`?
4. **Stealth (`OQ-01`).** `stealth` is still never rolled; `h` only draws NPC vision cones. Real opposed check, or remove from the skill list?
5. **Combat styles (`OQ-10`).** The 7 style names are mechanically identical; only the number matters. Should each grant a distinct manoeuvre or weapon-set bonus?

*(Runners-up: `TreasureType`/random loot does not exist; sleeping from a bed does not heal HP directly unless a day boundary with eligible Serious wounds passes; `Sprint` unimplemented.)*

---

**Turn/head-wound clarification (2026-11-16):** An explicit Skip is a Turn because time passes; declining a melee/projectile reaction ticks existing stun once after resolution without defense AP/SP cost. Newly inflicted stun still retains its full duration. Serious/Major wounds to Head also cause the same head-stun behavior (Formidable-or-worse skills, random Walk, no attacks/jumps/inventory, defenses allowed) as Stun Location, for the wound’s 1d3 Turns. `HeadWoundStunTurns` is stored separately on player/NPC saves and mirrored in editor NPC state, defaults to zero for old saves, and ticks alongside other stun timers. Non-head wounds do not extend this head-specific duration. Concurrent head timers expire independently; their penalties do not stack.


### Impale and Withdraw weapon (effect 19, 2026-11-16)

Only a striking weapon with `combatEffects: ["impale"]` offers **Impale**.
Roll the weapon damage expression twice and keep the higher, then add Damage
Modifier once (respecting `dmgMod`). Parry, ward and armour resolve normally.
An injuring **melee** hit automatically embeds the actual striking item in the
struck location before wound/death processing, removing it from its hand.
The usable WeaponHand weapon has priority. Only when it cannot be used does a
usable ReadyHand weapon supply the strike. Before queuing melee Impale damage,
capture the actual hand and InstanceId; embedding verifies that exact instance
is still in the captured slot. Matching TileIds never substitute for identity.
The Impale weapon rolls also read that instance's condition, not another hand's
HP. A normal single item retains its InstanceId and metadata when embedded and
recovered; embedding one unit from a stack retains the held stack's identity
and creates a distinct identity only for the separated unit. Legacy NPCs with
only a WeaponTileId materialize equipment identity once before capture.
There is no keep/leave prompt or immediate withdrawal. Projectile Impale gets
the higher damage roll but does not embed the held launcher or create a duplicate projectile.
Prepare Counter can target Impale; an incompatible counter weapon substitutes Choose Location.

Embedded items impose a strongest-only difficulty floor on subsequent skill
attempts (not a stacking penalty). Hard = ceil(raw skill × 2/3), Formidable = ceil(raw skill / 2),
Herculean = ceil(raw skill / 5); a worse existing adjusted value remains worse.
Lockpicking, Jumping and Swim keep their legacy custom calculations.
Incapacitated prevents attacks and reactions and makes self-withdrawal fail.

| Victim SIZ | S | M | L | H | E |
|---|---|---|---|---|---|
| 1–10 | Formidable | Herculean | Incapacitated | Incapacitated | Incapacitated |
| 11–20 | Hard | Formidable | Herculean | Incapacitated | Incapacitated |
| 21–30 | None | Hard | Formidable | Herculean | Incapacitated |
| 31–40 | None | None | Hard | Formidable | Herculean |
| 41–50 | None | None | None | Hard | Formidable |
| 51–60 | None | None | None | None | Hard |

**Withdraw weapon** is an Action-phase entry, separate from the existing
Withdraw special effect. Arrows/numpad diagonals choose self or an adjacent
creature, including noncombatant friends; Enter attempts withdrawal, Esc returns.
No embedded weapon means no AP cost and a return to ChoosingAction.
With several weapons, manual withdrawal opens a chest-style weapon list. Up/Down selects an embedded instance; Enter attempts to withdraw that item; Esc returns to target selection without spending AP. Entries show weapon name, location and a shortened InstanceId. Automatic attempts retain oldest-first selection.

External withdrawal is an unopposed Brawn attempt costing **2 AP**, requiring a
free usable Weapon Hand (both hands free/usable for Two-handed weapons), and
equips the recovered weapon. Self-withdrawal costs **1 AP**, rolls Brawn with
the embedded penalty still applied, and drops the recovered item, not equips it.
Failed attempts still cost AP and consume an Active turn. Successful withdrawal
rolls half normal weapon damage, rounded down, without Damage Modifier,
ignoring armour, against the original location; normal wound/death processing
still applies. NPC/auto turns may attempt withdrawal before rearming/attacking only when fatigue is strictly higher than Exhausted, and at most once per actor per encounter (success or failure).

`DATA/impale.json5` configures AP costs, legacy exception-skill penalties and all six SIZ
bands (grade 0=None through 4=Incapacitated). Missing file uses compatible
defaults; malformed values report file/field and fall back to defaults.
Player/NPC `EmbeddedWeapons` defaults to empty on old saves. Each record owns
`Weapon` (full ItemInstanceDto, including identity and armour condition),
`Location`, and nullable `WeaponHp`. Player saves explicitly map the list;
the editor mirrors the NPC DTO. Death transfers embedded weapons into loot.
Look and NPC Examine display: “The [weapon name] iron still bites deep within his flesh.”


**Initial Disarm difficulty correction (2026-11-16; generalized below):** Disarm was first migrated to multiplicative difficulty grades (×2, ×1.5, ×1, ×2/3, ×1/2, ×1/5), plus no-roll Automatic/Hopeless endpoints. The physical limit is victim STR ≤ twice disarmer STR, replacing the former 70%-extra rule. The later default-grade clarification below extends this to other named-grade paths, excluding Lockpicking, Jumping and Swim. No save/editor format changes.


### Wounded limbs, real off-hand attacks and item-safe drops (2026-11-16)

- All Serious wounds still record a permanent scar and prevent attacking/starting spells for 1d3 completed Active/Reactive Turns; Parry/Evade remain possible if AP and physical ability allow. No spell-casting system is introduced by this change.
- A Serious limb wound requires opposed Endurance against the successful attack's original roll and captured effective skill. Ties resist. Winning retains limb function and does not cause a held item drop or leg-induced prone. Losing disables that limb until it is restored to **positive** HP; zero HP does not restore function. Arm failure drops whatever it holds, including a shield; leg failure causes prone. A later successful resistance does not cure an already disabled limb.
- Major limbs remain unusable. Existing Major-limb death checks and Serious/Major torso death rules are preserved.
- `UselessWoundedLimbs` stores canonical disabled-limb names on player/NPC saves. Player serialization explicitly maps it; editor NPC state mirrors it. Healing to positive HP clears the recorded disability; scars remain. Old saves default to an empty list because past Endurance results cannot be reconstructed; existing Major wounds remain disabled by severity.
- WeaponHand is preferred only when usable. While Right Arm is unusable, both player and NPC select the **actual** usable ReadyHand melee weapon (or existing shield fallback), never an imaginary transfer of the main weapon. Existing off-hand melee Combat Style penalty remains −40. A two-handed main weapon additionally needs the support arm. ReadyHand cannot attack while its own limb is disabled or stunned.
- Hand equipment, hand switching, withdrawal and shield usability use the same wound/stun checks. Disabled legs feed the movement/jump restrictions. Ordinary wound stun still prevents attacking even when the off-hand is functional.
- Disarm, weapon-breaking and wound-induced drops transfer the complete held item/stack. Identity, quantity, mirror, lock data, armour condition and weapon HP (including zero for broken weapons) survive. A dropped item is scalar on an empty tile and becomes part of a `pile_generic` only when another item is already there. `Cell.ItemInstanceId` preserves scalar identity across save/load, conversion to piles and pickup; scalar weapon condition remains on the cell and moves back into the weapon-condition registry when converted or retrieved. NPC pickup retains that identity and transfers recovered weapon HP back to the NPC condition key.
- NPC auto-rearm does not equip a main-hand weapon into a disabled arm or pretend it is held in ReadyHand. It may still attack with an already equipped usable ReadyHand weapon.

Validation: dependency-free source-contract/rule-example checks and C# syntax parsing; not compiled gameplay/save-round-trip tests. Both builds require an available .NET SDK.


### Automatic weapon withdrawal and blindness Turn clarification (2026-11-16)

Automatic weapon withdrawal requires fatigue **strictly above Exhausted**
(Debilitated or worse), applies to NPCs and player auto-combat, and allows only
**one performed attempt per actor per encounter**, across self and external
targets. An attempt is recorded before action completion can pump another Turn;
success and failed Brawn rolls both consume it. Invalid targets, blocked hands,
or insufficient AP do not consume the attempt. Manual withdrawal is unchanged.
The attempt marker resets at combat start/end, not on a new round or auto-mode
toggle. It is combat-transient, like existing blindness/preparations; no save or
editor format changed.

Blindness now uses the shared once-only Turn completion hook and application
version guard used by stun timers. Parry, Evade and explicit Skip count alongside
Active actions. Both ordinary and counter-applied blindness store exactly the
rolled 1d3 and preserve its full duration through the application Turn.


### Counter Blind Opponent / counter targets / AI parry usefulness (2026-11-16)

- A prepared **Blind Opponent** charge can trigger while its owner is the attacker and the enemy defender selects Blind Opponent. Consume one matching charge, cancel the enemy's blinding effect before its Evade resistance roll, and automatically blind that enemy defender for 1d3 Turns. This reflection works even unarmed; it adds no weapon-damage hit, AP/SP cost, roll or Turn and cannot be reflected again. Other selected effects and normal strike/parry resolution remain unchanged. Blindness uses the shared versioned Turn timer.
- **Accidental Injury** is removed from the preparation target wheel. The original Accidental Injury effect remains available normally on a fumble.
- **Counter Stun Location compatibility is intentional and unchanged:** a current `bash` weapon retains Stun Location. Without `bash`, choose Bleed or Choose Location with equal probability when Bleed is supported; otherwise Choose Location. The ordinary offensive Stun Location effect still uses `stunLocation`; counter compatibility is a separate rule. A no-weapon/invalid-weapon counter cannot produce a damaging response, under the existing fallback policy.
- NPC/player-auto effect selection receives the current melee exchange. Enhance Parry is useful only when a successful parry faces a larger attacking weapon; it is omitted when ordinary parry already reduces raw damage to zero. This filter is used for both ordinary picks and any remaining picks after Force Failure. No new damage/RNG roll is made to evaluate usefulness.
- No save, DATA or editor format changes.


### Default skill difficulty grades / Force Failure precedence (2026-11-16)

`SkillDifficulty` is the shared default named-grade table:

| Grade | Adjustment |
|---|---|
| Automatic | No roll required |
| Very Easy | ×2 |
| Easy | ×1.5 |
| Standard | Unchanged |
| Hard | ×2/3 |
| Formidable | ×1/2 |
| Herculean | ×1/5 |
| Hopeless | No attempt permitted |

Round fractional adjusted values up. Disarm retains explicit no-roll handling
for Automatic/Hopeless; the numeric helper alone is not a replacement for that
control flow. **Force Failure takes priority over Automatic resistance**,
including automatic counter resistance-failure guarantees.

Default grades now cover Disarm, Impale difficulty, Head Stun Location and head
wound skill floors, rear-attack Evade, ranged/thrown range/prone difficulties,
Easy Evade against a prone target's Outmanoeuvre, and Bash obstacle balance.
Impale keeps the strongest embedded grade only; its Incapacitated outcome is
unchanged. Head/Impale/rear-Evade/ranged difficulty floors use the lower of the
current adjusted value and the grade-adjusted raw skill, avoiding repeated
multiplication of those status floors. Disarm retains its existing ordering:
size grade on effective Combat Style, then status floors.

**Exceptions:** Lockpicking, Jumping and Swim are deliberately not migrated.
Their lock/distance/depth modifiers, fatigue formulas and legacy Impale caps
remain unchanged. Generic skill queries select the legacy path for swim and
lockpicking; jumping opts in at the action's Athletics calculations, without
exempting unrelated Athletics/Brawn/Endurance checks. Endurance for breath or a
jump-fumble injury remains an Endurance check and uses default status grades.
The old `hardPenalty`, `formidablePenalty`, `herculeanPenalty` fields in
`DATA/impale.json5` remain compatible but now apply only to those exception
paths. No other authored tile or save format changes are required.

Flat non-grade modifiers such as blindness (−25) and off-hand use (−40) remain
unchanged; they are not named difficulty grades. No editor update is needed:
this changes runtime calculations and clarifies existing DATA fields, not a
format the editor reads/writes.


### Bypass Armor + Sunder — AP-only damage (2026-11-16)

When both effects survive counter resolution, skip armour reduction and apply
all post-parry/ward strike damage to the **current Armour Points of the struck
location**. Existing layers are reduced outermost first, clamped at zero.
There is **no HP damage or overflow**, including against bare locations or
already-destroyed armour. Example: 8 damage against 5 AP removes 5 AP and deals
0 HP; 3 damage against 5 AP leaves 2 AP and deals 0 HP. Full deflection still
means zero strike AP damage; partial parry/ward reduction still applies.

Ordinary Sunder retains overflow-to-HP; Bypass Armor alone still deals damage
to HP without damaging AP. With a third Bash pick, wall-bonus damage also goes
to the originally struck location's AP; it cannot leak into Chest HP. Bash
knockback/obstacle checks/stamina effects are otherwise unchanged. AP-only
hits do not trigger HP-injury-dependent Bleed, Stun Location, Impale embedding,
wound/death consequences or XP from HP injury. Logs identify AP-only damage.

No save/editor/DATA format changes: current AP already persists using the
existing equipment/aggregate armour condition fields. Regression checks:
`tests/check_bypass_sunder.py` plus the existing counter/Sunder contracts;
these are source/rule examples, not compiled gameplay tests.


### NPC blindness display and thrown Attack targeting (2026-11-16)

NPC Examine State now appends `blinded` after `engaged` (when engaged), before
other Effects. It reads the combat blindness timer, including counter-applied
blindness; unengaged blinded NPCs still show the tag. Expired blindness is not
displayed.

Player combat **Attack** with a WeaponHand thrown weapon enters projectile aim
mode, with adjacent targets resolved in melee. There is no separate Throw action. Outmanoeuvre is not a
throw. Six thrown tile definitions had duplicate `weaponType` fields whose later
`One-handed` value masked `thrown`; those duplicate values have been removed.
Existing ranges are unchanged. No new fields, save migration or editor code
changes are needed; the editor already reads `weaponType` and `range`.

### Combat thrown cursor and immovable object targets (2026-11-16)

With a thrown weapon equipped, combat Attack aiming can move through
visible adjacent cells and onward to the weapon's maximum range. Adjacent
cells are cursor transit cells, not legal shots: the weapon-specific minimum empty-tile gap is
still enforced on confirmation, except adjacent thrown-weapon targets use melee. This also fixes movement from the player's
tile when no hostile was available for initial ranged auto-targeting.

A player may manually aim a thrown weapon at an `object_immovable` ObjTile with
`objectHP`, including `object_barrel_empty`. NPC occupants retain targeting
priority. Confirmation requires visibility, a clear projectile line, a usable
weapon arm and legal throwing range. The throw costs the normal `load + 1` AP,
uses Combat Style (Hard beyond effective range), animates the actual thrown
weapon and spends normal projectile stamina. Objects do not parry/evade or
grant creature special effects. On success, existing object AP reduces rolled
weapon damage plus Damage Modifier; object HP, hit/break sounds and destruction
use the existing object damage path. Broken weapons contribute no weapon dice.
The same thrown instance drops on the target cell on a hit, or scatters using
the existing miss rules, retaining condition and metadata. Non-thrown melee
object restrictions remain unchanged. This does not add outside-combat object
throwing or object targeting for bows/slings. No DATA/save/editor schema changes.


### Adjacent melee, projectile gaps and NPC obstruction (2026-11-16)

This supersedes earlier fixed two-tile throwing minima. Range bands in DATA count
**empty tiles between shooter and target**, not center-to-center steps. Convert
to center distance by adding one. For thrown weapons, the first band also sets
the minimum throw gap. Thus `2/3/5`: adjacent (distance 1) is melee and retains
the item; distance 2 is invalid/red; throws start at distance 3, effective ends
at 4, and maximum is 6. Bow IDs require two empty tiles (distance 3), crossbow
IDs one (distance 2), sling three (distance 4). Crossbow matching precedes bow.
Legacy missing/invalid bands use a gap of 10 (distance 11).

Attack permits adjacent melee against NPCs and damageable objects
with a held thrown weapon, without consuming/releasing it. Outside-combat Shift+A uses the same adjacent-melee/otherwise-projectile selection. The cursor remains movable through invalid range cells;
invalid ranges and blocked firing lines display red and cannot fire.

Objects on the Obj layer, including `object_immovable`, do not block projectiles.
Walls anywhere on the line, including the endpoint, block; closed/opaque doors
between shooter and target block too. Any intervening active NPC blocks shots
in bands 1 and 2. In band 3 (past the effective band), intervening NPCs can be
shot over only if there is at least one empty tile between shooter and first
NPC, between consecutive intervening NPCs, and between last NPC and target.
Adjacent NPCs therefore prevent the shot, even in band 3. NPCs are considered
on the existing discrete projectile path; off-path neighbors are not blockers.
Dead/unconscious/out-of-fight NPCs are not standing blockers. The same policy
serves cursor color, Tab selection, player confirmation and NPC ranged checks.
No DATA/save/editor fields changed; only interpretation of existing range bands.


### Unified Attack input and hostile targets (2026-11-16)

`t` invokes Talk. Removed the Throw combat-menu entry and Shift+T throw binding.
Use Attack (Shift+A outside combat, or Shift+A while the combat action menu is
open). A held thrown weapon attacks adjacent targets in melee without releasing
the item, and throws at valid non-melee distances. The action-menu shortcut
respects Attack availability (prone/stun restrictions are not bypassed).

Outside-combat aim uses the same cursor drawing, movement limits, normal
yellow/orange attack color and red invalid-range/blocked-line color as combat.
Confirmation uses the same range/obstruction checks and then the unified attack
resolver. A visible, active hostile may be attacked even if it is not yet in
the encounter order; a valid ranged target joins before the shot resolves.
Allies and downed targets remain protected; range, visibility and line of fire
still apply. Rejected ranged targets join no encounter and consume nothing.
No equipment/save/editor formats changed; keyboard help removes Shift+T.


### Impale identity and withdrawal selection (2026-11-16)

The wrong-item bug for two same-type weapons is fixed by capturing slot and
InstanceId, not by searching WeaponHand then ReadyHand for a matching TileId.
Player/NPC hand usability remains shared with ordinary attack selection; stunned
or wound-disabled arms cannot supply an Impale weapon. Arm Stun Location drops
held weapons and improvised shields, but a real shield remains strapped on and
unusable until the stun ends. Wound-induced drops retain existing rules.

For multiple embedded items (including self-withdrawal), choose the target then
use the centered inventory/chest-style selector. Name, struck location, list
number and short identity distinguish entries. The list scrolls as needed.
Selecting/closing the window costs no AP. Enter revalidates adjacency, level,
line of sight, selected record membership, required hands and AP before the
existing withdrawal roll. Success removes exactly that record, preserving
others; failure keeps all records. One embedded item still attempts directly.
AI/auto keeps oldest-first selection, existing fatigue eligibility and the
once-per-encounter performed-attempt limit. No DATA/save/editor format changes.

This fixes Impale's own hand/condition path; the broader Accidental Injury,
Damage Weapon and prepared-counter wrong-hand audit finding is separate work.


### Actual-hand condition checks and recovery transfer (2026-11-16)

- A usable, equipped WeaponHand supplies attacks and weapon counters. A second
  weapon in ReadyHand is Ward-only while Right Arm is usable, including when
  WeaponHand is empty. A broken main weapon does not silently select the other
  weapon. Real-shield parry/ward/attack fallback rules remain unchanged.
- If Right Arm is unusable, an actual usable one-handed melee weapon in ReadyHand
  may attack, parry and counter at the existing -40 Combat Style penalty. Both
  players and NPCs use the same selection. An unusable Left Arm cannot attack or
  Ward with its held item. ReadyHand thrown weapons may Ward like other
  one-handed weapons; ReadyHand bows retain Ward-only behavior.
- Strike damage, Accidental Injury, bow/ward wear damage rolls, Damage Weapon's
  striking/parrying damage, prepared-counter eligibility and Sunder eligibility
  consult the selected hand's condition. Same TileId never identifies the hand:
  player items and NPC ReadyHand use InstanceId keys; NPC main/natural weapons
  retain the existing main-weapon condition registry key. Unarmed damage cannot
  inherit an unused broken weapon's condition. Impale retains its captured
  slot/InstanceId verification. Projectile damage behavior is otherwise unchanged.
- When Right Arm changes from unusable to usable (healing, stun expiration,
  encounter-end stun clearing or immortal recovery), move the same ReadyHand
  melee weapon instance into WeaponHand if the destination is empty and both
  arms are usable. This is free, not an extra Turn. There is no swap/overwrite:
  an occupied WeaponHand stays occupied and resumes priority. A naturally healthy
  empty hand does not trigger automatic equipment movement.
- Transfer preserves InstanceId, quantity, armour AP, weapon HP, mirror, lock
  metadata and quick-slot identity. NPC DTOs move directly; only their weapon-HP
  registry entry changes from the ReadyHand InstanceId key to the NPC main key.
  A player's ReadyHand Ward selection is cleared because that item moved.

No new DATA fields, tuning constants, save migration or editor format changes.
Existing equipment slots/instance DTOs and condition registries persist the result.
Regression checks are source contracts plus independent identity/accounting
examples, not compiled gameplay execution.

### Combat effect / wound ordering correction (2026-11-16)

For a surviving body strike, calculate damage after parry, ward and armour to
establish effect eligibility. Resolve Stun Location (positive main-location HP
damage) and Bleed (positive total HP damage, including Bash wall damage) before
subtracting HP or processing any wound-related Endurance checks, including the
Bash wall Chest wound. Effect resistance/forced failure is unchanged. Thus a
Serious/Major wound from this strike cannot stun or kill the target before the
selected effects resolve. Stun duration still uses calculated damage; blocked
and AP-only strikes do not gain these effects. Impale embedding stays before
wound/death processing. Wound consequences, XP and death/pain handling run once
through their existing paths after effect resolution.

Regression: `python tests/check_effect_wound_order.py` (source contracts;
compiled gameplay validation still required). Manually check Serious Head/arm
hits with each effect, resisted and forced-failure cases, lethal hits, blocked
hits, AP-only Bypass+Sunder, and a Bleed + Bash wall Chest wound.

### Active Weapon (2026-11-16)

**Active Weapon** is the weapon currently wielded under the existing usable-hand
rules, for both the player and NPCs. A usable WeaponHand weapon takes priority
(two-handed weapons still require the other arm). When the WeaponHand/right arm
is disabled, a usable, eligible ReadyHand weapon becomes the Active Weapon at
the existing −40 Combat Skill penalty. A ReadyHand weapon is not active merely
because a usable WeaponHand is empty; it remains ward-only. Shield/fist attack
fallbacks are not Active Weapons.

Disarm Opponent and Damage Weapon target the opponent's **Active Weapon**:
eligibility, resistance size, weapon AP/HP and dropped equipment slot all refer
to that weapon. The inactive WeaponHand item is left untouched when ReadyHand
is active. ReadyHand condition uses its own instance key; drops preserve the
complete item and its metadata/condition. Natural weapons remain immune to
Disarm and do not drop when broken, as before. Recovery transfer rules are
unchanged. No DATA schema or editor changes are required.

Regression: `python tests/check_active_weapon.py` (source contracts only).
Manually verify player and NPC Disarm/Damage Weapon against active main hand,
active ReadyHand with empty and occupied disabled main hand (including identical
weapon types in both hands), inactive ReadyHand with healthy main arm, shield
fallback, break/drop/pickup condition, and recovery transfer.

### Disarm landing stays on the victim's level (2026-11-16)

Disarm trajectory and item placement both use the disarmed character's current
level (NPC `LevelContext`, player current level). Every path tile's opacity and
existence are checked on that same map, not whichever map is displayed. Existing
direction, distance, diagonal cost, wall/closed-door stopping and item-instance
preservation rules are unchanged. Stairs do not transfer a flying/dropped item
to another level. No DATA/schema/editor changes.

Regression: `python tests/check_disarm_level.py` (source contracts only).
Manual gameplay: disarm an NPC on a non-displayed level with different walls
at the same coordinates on the displayed map, in both wall/no-wall directions;
verify the landing follows only the NPC's map. Repeat near stairs and a closed
and open door, and verify ordinary on-screen/player disarms are unchanged.

### NPC level-local actions, water and stair pursuit (2026-11-16)

A creature can see, target, attack or interact spatially with another creature
only on the **same level**. NPC combat target candidates, remembered combat
selection and tactical alternate targets are level-filtered. Melee entry,
exchange/effect resolution, damage preparation/commit, NPC ranged entry and
embedded-weapon withdrawal reject cross-level interactions. Automatic
withdrawal and NPC equipment visibility trace LOS on the acting NPC's level.
Player combat-sense rolls ignore NPCs on other levels. Encounter distance uses the stair-continuous separation rule below; all
spatial action/visibility checks still require matching levels.

All NPC water movement checks read `GetWaterDepthInLevel(npc.LevelContext, ...)`,
including approach/path validation, movement commit, retreat, tactical Withdraw,
rearming and head-stunned movement. Player swimming keeps its current-level
wrapper. Viewing a watery lower floor cannot block an NPC's dry upper-floor
path, or vice versa. After the NPC actually changes levels, subsequent checks
use the new LevelContext. No destination-floor water is consulted for movement
on the old floor.

**Pursuit is not targeting across levels.** Hostile/playerAlly NPCs remember a
previously selected enemy for navigation independently of encounter target
selection. Hostiles beginning combat/pursuit of the player also remember that
known enemy. If the enemy changes floors and there is no local combat target,
the NPC can approach a connecting stair/portal through the existing DATA area
graph. It walks on its own map, crosses only when physically at the portal,
updates occupancy and LevelContext, and cannot attack as part of that crossing.
An occupied or impassable arrival cell no longer prevents the crossing outright: the
arriving NPC lands on a free neighbour of it (`WLD-075`), and only when all nine tiles
are taken does it wait and retry on a later turn. Subsequent actions reacquire
same-level targets. No new enemy is discovered on another floor.

Pursuit memory is transient (cleared when NPC state is loaded), but survives
ordinary encounter cleanup so a withdrawn player's stair transition can still
be followed on subsequent world actions. Out-of-combat off-screen awareness
advances remembered stair pursuit instead of trying to see the player through
floors. Allies with a valid cross-floor pursuit route defer routine return/idle
scheduling. Incapacitated, stunned/prone or currently engaged NPCs do not perform
a pursuit step; debilitated hostiles retain their retreat behavior. Missing
area/portal routes do not teleport characters. Existing independent off-screen
fight initiation and ranged simulation limitations are not changed here.

No DATA fields, save format or editor changes. Existing npcAreas.json5 portal
links are used. This change does not implement general autonomous NPC battles,
fix off-screen ranged simulation, or add level identities to floating damage
numbers. NPC stair pursuit follows the remembered enemy as a navigation goal;
it never authorizes cross-floor attacks or target-floor terrain checks.

Validation: `python tests/check_npc_level_rules.py` adds six source-contract
checks, not engine execution. Manual gameplay checks still required:

- Put enemy/ally/player at overlapping coordinates on different levels: no
  cross-floor targeting, melee, projectile or embedded-weapon interaction.
- Withdraw and descend from a dry upper floor to a watery lower floor. Pursuer
  approaches the upstairs portal using upstairs terrain, crosses only there,
  then evaluates downstairs movement against downstairs water and Swim skill.
- Reverse displayed/NPC water layouts; repeat ordinary moves, retreat,
  tactical Withdraw, rearm and random stunned movement.
- Test occupied stair arrivals, missing portal routes, dead targets, enemy
  remaining at the arrival tile, multi-floor pursuit, same-floor retargeting,
  blocked/water-inaccessible paths and save/load (pursuit memory resets).
- Ensure allies do not simultaneously return home/run schedules and pursue;
  confirm routine behavior resumes after pursuit ceases.

### Stair arrival, blocked transitions and ally follow (2026-11-18)

Arriving on a level now resolves a landing tile before anything moves (`WLD-075`).
The stored stair destination is a target: if it is occupied the arriving actor takes
one of the eight neighbours, chosen uniformly at random from the free walkable ones.
No arriving actor is ever placed on the player or on another NPC, and when all nine
tiles are unavailable the player stays put with **"The way is occupied."** while an
NPC waits and retries later. This replaces the previous behaviour where NPCs were
refused outright and the player could be placed onto an occupied destination.

Every NPC level change goes through one helper (`INpcWorldAccess.TryTransitionNpc`),
so pursuit, routine return, scripted `moveTo` and ally following all share the rule;
the `moveTo` case now also unregisters the NPC from its old cell, which it previously
skipped.

Allies (`Team: playerAlly`) follow the player between levels **only while the player is
in combat** (`WLD-076`); a peaceful stair change leaves them to their routines and
clears any stale follow memory. An ally still engaged with an opponent withdraws
first and crosses on a later turn (`WLD-077`); the same-side pursuit filter that used
to reject a player-as-target for allies now admits exactly that one case, and only
while `_combatEncounter != null`.

No DATA fields, save format or editor changes: the area graph already supplies the
portal tiles and both arrival helpers read existing walkability/occupancy state. The
random choice uses the existing `Dice` facility.

Validation: `python tests/check_stair_arrival.py` covers source contracts, the
nine-tile candidate set and the blocked/fallback arithmetic (not compiled gameplay).
Manual checks: block a stair destination with an NPC and with the player in turn;
fill all nine tiles and confirm the player does not move and sees "The way is
occupied."; confirm a following ally crosses during a fight, that it withdraws first while
engaged, that an ally does **not** follow after a peaceful stair change, and that a
hostile pursuer still waits while engaged.

### NPC ranged/thrown combat on any displayed level (2026-11-16)

Combat NPCs can shoot or throw regardless of whether their floor is displayed,
or their position is inside the screen/FOV. Shooter and target must still occupy
**the same level**. Projectile obstruction (walls, opaque doors, missing terrain,
and intervening creatures) reads the shooter's map. The player is an intervening
creature only when physically on that map. Existing range bands/gaps, AP
`max(0, Load) + 1`, skills, stamina, shield Parry, Evade, hit effects and wounds
are shared with normal projectile resolution. Stunned/prone or otherwise
attack-ineligible NPCs cannot launch. Land/shallow-water restrictions use the
NPC's level. This does not create independent encounters where none exists.

**Keep a weapon:** before throwing, NPC AI counts usable weapon copies across
WeaponHand, ReadyHand and Storage together. It throws only with more than one,
so at least one remains. Shields, ammunition, broken weapons and zero-count
stacks are not spare weapons. Quantity counts as copies; the legacy WeaponTileId
and the equipped main-hand instance count only once. Example: one equipped
dagger plus one stored sword permits throwing the dagger; a lone dagger does
not. A two-dagger stack permits one throw, not both.

A thrown weapon is taken from the Active Weapon slot. If a suitable thrown
weapon is in storage while a non-projectile weapon is active, AI can spend an
Active action swapping to it when the chosen target is at a legal clear throwing
range. The old weapon goes into storage. If the active hand becomes empty or
its weapon is broken, carried equipment is considered before ground rearming:
a usable stored weapon (preferring non-thrown) or eligible ReadyHand weapon can
be readied. Readying costs **1 AP and completes that Active action**; it is not
performed during a reaction or a throw completion callback. Thus dagger throw
then sword equip are separate Active actions. Existing hand usability and
ReadyHand restrictions still apply, including off-hand skill penalties.

Throws detach one actual copy and preserve its identity/metadata/condition.
Splitting a stack creates a distinct ID for the departing copy and copies its
condition; remaining copies keep their existing identity. Main-hand NPC HP keys
are transferred to item-instance keys in flight/storage and back when equipped.
After resolution, hits drop at the target and misses/Parry/Evade use existing
scatter rules on the **captured launch level**, never the displayed level.
Fired ammunition retains the existing NPC carried-supply abstraction; this
change does not add NPC quiver/ammo depletion.

Launch-level identity is captured for both player and NPC projectile exchanges.
If either participant leaves that level before resolution, no new interaction
is applied across floors; a thrown item still lands on its launch level.
Projectile launch animation/sound is shown only when its path is on the player's
level and intersects visible cells. Projectile floating damage and impact/
pain/death sounds are suppressed for nonvisible/off-level impacts; simulation
and textual combat logging continue. Other melee feedback is unchanged.

Regression: `python tests/check_npc_projectiles.py` (source contracts and
independent accounting examples, not engine execution). Manual verification:

- Same-floor NPC archers fighting on a nondisplayed interior, then outside the
  viewport on the displayed map; confirm AP, reactions and wounds still resolve.
- Reverse wall/water layouts between displayed and combat floors; confirm only
  combat-floor terrain matters. Check closed/open doors, missing terrain, near/
  far-band intervening NPCs and player occupancy on same versus different floor.
- Dagger in hand + sword in storage: throw, keep sword, equip sword on later
  Active action. Lone dagger (hand or storage) must not be thrown. Test two-copy
  stacks, ReadyHand fallback, legacy WeaponTileId-only NPCs and broken reserves.
- Stored dagger + held sword: separate ready, throw and re-equip actions. Check
  insufficient AP, stunned/prone fighters, and minimum-range adjacent melee.
- Hit, miss, shield Parry and Evade: exactly one recoverable thrown copy on the
  correct floor, retaining HP/metadata and stack conservation. Save/reload items.
- No stray projectile animation, impact numbers or projectile sounds on another
  floor; confirm visible player projectile behavior remains unchanged.

No DATA/schema/editor changes are required.

### Encounter termination: directional distance across stairs (2026-11-16)

The existing encounter break threshold (`StartDistance`) and enemy/friend pair
policy remain unchanged: combat ends by distance only when no active enemy is
within the threshold of any active friend (player or ally). Equality remains
inside the encounter. This is a **straight-line Euclidean separation**, not a
walked path length or a sum of absolute distances.

On the same level, use the creatures' actual map coordinates. When a combatant
crosses a stair, preserve its position in an encounter-only projection: the
stair's destination coordinate translation contributes **zero** distance.
Subsequent movements on that floor add their signed `(dx, dy)` to that position.
Thus continuing North increases separation from an enemy to the South, while
moving South reduces it. Perpendicular movement updates the vector before its
Euclidean magnitude is calculated; there is no negative scalar distance.

Example: enemy at `(0, 0)`, player five tiles North at `(0, -5)`. A stair to
another floor's `(100, 200)` leaves encounter separation at 5. Moving three
tiles North there makes it 8; moving two South makes it 6. The raw coordinate
jump to `(100, 200)` never counts. Movement by the pursuing NPC updates its own
projected position in the same way. Multiple floor transitions and backtracking
retain net directional displacement. Stair elevation itself adds no distance.

The projection exists **only for encounter termination**. It does not permit
cross-floor sight, targeting, melee, projectiles, engagement or item actions.
Unrelated combat groups starting on different levels are not considered close
merely because their raw coordinates overlap: without a common tracked frame,
their cross-level separation is not comparable (treated as infinity). Groups
that actually meet on one level are aligned to a common frame; new participants
on a tracked level inherit its frame. Same-level distance always uses physical
coordinates, including when different stair routes reconnect on that level.
For cross-level comparisons each participant retains the directional history
of the stairs it actually traversed, not an inferred building-wide map offset.

Tracker records belong to the encounter and use stable player/NPC IDs, not the
per-round initiative combatant objects. They survive round rebuilding and are
discarded with the encounter. Player stair use records departure and arrival;
NPC occupancy removal/placement captures both sides of stair transitions,
including pursuit and existing routine/return portal transitions. No new DATA,
save fields, editor changes, RNG or pathfinding are involved. A fight that has
already ended is not reopened by walking back inside its former threshold.

Verification: `python tests/check_encounter_stair_distance.py` covers source
contracts and independent arithmetic examples (not compiled game execution).
Manual gameplay still required: walk North/South before and after stairs with
widely shifted destination coordinates; test diagonal/perpendicular movement,
multiple floors, round rollover, NPC-vs-NPC pursuit, both actors crossing,
returning through stairs, new reinforcements, unrelated off-level fights, and
same-level reconnection. Confirm threshold equality/end conditions and that
cross-floor attacks remain blocked.

### Level-local damage numbers and player perception (2026-11-16)

Floating damage numbers belong to the level where the damage occurred. NPC
melee/projectile damage and accidental self-injury pass the damaged NPC's
LevelContext explicitly. Creation rejects a different level from the player's;
each retained number also stores its level, and drawing rechecks against the
current displayed level so a stair transition cannot carry an existing number
onto another floor. Player jump/object damage uses the current-level wrapper.
Lifetime/colour and existing same-level visibility rules are unchanged.

`RollCombatPerceptionFor` already rejects off-level NPCs before checking
visibility, rolling dice or logging perception messages, and clears their stale
sensed-enemy membership. This guard is retained and explicitly regression-tested.
No player Perception roll is made for a creature on another floor.

Validation: `python tests/check_level_feedback.py` (four source-contract checks,
not compiled rendering/gameplay). Manual checks: off-floor melee/projectile and
accidental injury at overlapping screen coordinates; no numbers or perception
messages/RNG checks. Damage a visible same-floor creature, immediately change
floors while its number lives, and verify the number is not drawn on the new
map. Confirm ordinary same-floor damage/perception behavior remains unchanged.
No DATA, save format or editor changes.

### NPC Impale reserve and cancellation-only counter (2026-11-16)

NPCs do not choose Impale when committing their only weapon would leave no
backup. A usable additional carried weapon (WeaponHand/ReadyHand/Storage,
counting physical copies without double-counting legacy WeaponTileId) or a usable
carried shield allows Impale. Shields in equipment or storage count; broken/
zero-quantity items do not. Improvised shields retain the existing STR
requirement. Thus one sword alone forbids Impale; sword + shield, sword + stored
weapon, or sword + ReadyHand weapon permits it. This restriction is NPC-only:
player selection is unchanged.

The policy is checked in melee/projectile effect eligibility and revalidated
at effect/damage preparation before the Impale double roll/embedding. A thrown
copy has already left the NPC's inventory when projectile effects are selected,
so its retained carried weapon is a reserve without counting the launched copy
again. The separate thrown-weapon keep-one-weapon rule remains unchanged.

**NPC prepared counters against Impale are cancellation-only, even with a
backup weapon/shield.** Consume one matching preparation and cancel incoming
Impale, but do not generate an automatic hit, Impale embedding, Bash, Stun
Location or any compatible substitute. A lone countered Impale leaves no body
strike, like a miss. Other surviving body-strike effects can still authorize
the existing one shared hit; this is not blanket cancellation of unrelated
picks. Player counters and NPC counters against other effects keep their existing
rules. No extra AP, reaction or chain is introduced by cancellation.

This removes the NPC Impale-response embedding example from the queue-staleness
audit; it is not a general serialization fix for all counters (player responses
can still require that fix).

Validation: `python tests/check_npc_impale_policy.py` (four source contracts/
independent examples, not compiled combat). Manually check lone weapon, spare
stored/ReadyHand weapon, shield, broken reserves, stack quantities and a thrown
weapon with one retained backup. Test NPC counter Impale with and without a
shield: no response damage/effect; player counter behavior remains unchanged.
Test countered Impale + surviving Bleed versus lone countered Impale.
No DATA/schema/editor changes.

### Projectile timing exception: Marksman and staged damage (2026-11-16)

**Accepted rule:** the general effects-before-location/damage selection rule has
a projectile exception. For a successful ranged attack:

1. Stage one base hit-location roll and raw damage roll; do not subtract HP or
   process wound Endurance yet.
2. Resolve the defender's projectile defence. Successful Evade discards the
   pending hit and its staged rolls. A failed/fumbled Evade leaves a potential
   hit for effect resolution; Parry retains its existing resolution rules.
3. Offer the eligible special effects. The original location is legitimately
   known when choosing Marksman; previewing it is not a bug. Marksman changes
   only to an allowed adjacent location and does not reroll the staged damage.
4. Use the final location's armour, applying any selected armour-bypass or other
   legal damage modifiers. Retain the same underlying damage dice rather than
   drawing new dice merely because Marksman moved the location.
5. Apply the resolved effects and injury using the existing gates. No HP damage
   or wound-related Endurance precedes committed effect resolution.

This clarification does **not** change which effects are eligible, expand the
Marksman adjacency table, enable Marksman on thrown weapons, or award extra
choices for an Evade fumble. Existing projectile levels-of-success calculation
remains unchanged unless separately revised. Other effect-specific modifiers
(such as Impale) are not cancelled by the no-reroll-for-Marksman rule.

**Implementation status:** this is a rule/spec update, not a gameplay fix.
Currently ResolveProjectileDefence runs first; LandProjectile then rolls the
base location before selection; ApplyAttackDamageQueued rolls damage after
selection. Marksman already reuses that one location roll and does not reroll
damage when the location moves, and armour/HP resolve at the final location.
However, staging location and raw damage *before* Evade is not implemented.
That staging gap must not be confused with the withdrawn audit complaint about
revealing the base location. Future implementation must preserve staged rolls
through ProjectileExchange rather than rolling again on completion.

### Location map naming (2026-11-16)

Authored location files use `<location>_map.json`. The current and initial
location is `DATA/1town_map.json` (`MapId: "1town_map"`), renamed from
`worldmap_main.json`. Each file owns its exterior chunks and named interior
levels; there is no single intended all-world map. The existing WorldMap DTO
and serializer names remain format/container names, not a promise of one global
geographic map. Multi-location travel/loading is not implemented by this rename.

Levels and stair IDs are prefixed with the location token (the filename before
`_map.json`): `1town_tavern_cpes_lv1`, `1town_tavern_cpes_lv2`,
`1town_tavern_cpes_lv3`, including the `_up` stair suffix. The ground floor is
still exterior/null LevelContext, not a new named level. Interior Levels.Name,
StairDestLevel, NPC-area map references, area contexts, and matching lock/key IDs
are updated together. NPC portal IDs also carry `1town_`. Local `main`/null
contexts retain their existing meaning within this location.

The game loads the renamed template on New Game and when overlaying a save.
The editor accepts the location path in its existing startup prompt; randomly
created fallback filenames now end in `_map.json`. Both projects copy DATA JSON
and JSON5 files via repository-relative paths so the renamed template reaches
build output. No new JSON fields or format changes.

Old save files containing unprefixed interior/lock IDs are not migrated by this
content rename. Start a new game for the renamed location; do not mix an old
world/player/NPC save set with the renamed template. Build outputs and historical
local saves are not edited. Authored areas/NPC files remain shared for now;
separating those by location is future work.

### Sound diagnostics cleanup (2026-11-16)

Removed temporary combat sound-selection debug logging (swing, parry,
armour-hit and damage-hit). Sound matching, fallback IDs, playback and queue
sequencing are unchanged. Ambient diagnostic logging was already removed.
Unrelated gameplay/debug logging and the general debug logger remain enabled.
No sound DATA or editor changes are required.

### Extended melee line of effect (2026-11-16)

Current reach pattern (offset from wielder):
- L: `(±2,0)`, `(0,±2)` and `(±1,±1)` only.
- H: `(±2,0)`, `(0,±2)` and `(±2,±2)` only. No adjacent attacks.
- E: cardinal distances 2–4, unchanged. No adjacent attacks.
- S/M and unarmed: adjacent tiles including diagonals.

L's adjacent diagonal exception supersedes the earlier blanket prohibition on
adjacent long-weapon attacks. H's second diagonal checks its intervening diagonal
cell; offset positions such as `(2,1)` are not reachable. No new corner-squeezing
rule is introduced.
Shields/improvised shields stay adjacent-only. Reach is derived from WeaponSize,
not a new field. The cursor supports the full E reach.

The shared attack/engagement predicate checks every intervening tile on the
attacker's level: missing terrain, walls and opaque/closed doors block. Objects
on ObjTile, including tables, do not block. Target cells are not treated as
intervening cells: attacking an NPC on a table targets that NPC before object
attack fallback, both in the directional world action and combat cursor flow.
NPC/auto attacks use the same reach check; ResolveAttack also validates before
rolling. No diagonal-corner policy change, projectile change, or editor/schema
change is introduced. Validate in game with L/H distance 2, E distances 2–4,
a wall/closed versus open door at each intervening cell, and a hostile standing
on table_wooden. Tests are source contracts, not compiled gameplay.

Close-range clarification: only L's adjacent diagonals are permitted for ordinary
L/H/E weapons. Shields/improvised shields remain adjacent-only despite size.
Cursor movement may cross non-attackable transit cells, but Enter validates the
exact pattern. Engagement uses the same legal weapon range.

### Chest and pile scrolling (2026-11-16)

Chest/Pile (and other shared container) Take and Put item lists keep the keyboard
selection visible when contents exceed the list viewport. A proportional right
scrollbar follows Inventory's shaded track/block thumb style, but its moving
thumb uses the container border color, not Inventory's title color. The bar
appears only for overflow; item labels reserve its column. Opening a container
resets the scroll, and transfers/list changes clamp it. Root content preview and
quantity prompts are unchanged. No DATA/schema/editor changes.

### Ally tactical Withdraw level isolation (2026-11-16)

ShouldAllyWithdrawTactically filters enemies by the ally's LevelContext before
counting or comparing distances, and rejects a current opponent on another
floor. Thus one local enemy plus any number of remote enemies remains a
single-enemy fight for this decision. Local alternative-enemy distance rules,
hostile fatigue Withdraw, and actual post-Withdraw targeting are unchanged.
No DATA/schema/editor changes. Source regression:
`tests/check_npc_level_rules.py::NpcLevelRules.test_tactical_ally_withdraw_uses_only_local_enemies`.

### NPC Examine State line wrapping (2026-11-28)

The Examine window's NPC block is drawn in `DrawNpcExamineInfoBlock`:
race/gender, then `Team: ... | Disposition: ...`, then the State line
(`State: {health} [| {fatigue}] | {CurrentState} [| engaged] [| blinded]`, then each
`Effects` entry), then any embedded-weapon text.

The State line wraps like the Character Sheet's (`GameConsole.CharSheet.cs`,
changelog `0.50`):

- The `State:` label, the health condition and the fatigue word are a fixed
  head and never break.
- Each following tag is placed whole on the current row. If it would cross
  `left + width` (the window's inner right edge) it moves to a new row starting
  at the left margin, and it takes its ` | ` separator with it.
- A continuation row therefore never begins with an orphaned pipe, and effects
  are not comma-joined on one unwrappable line any more.
- Only a single fragment wider than a whole row - or a fragment that arrives
  after the last row the block is allowed - is clipped.
- The block reports the rows it actually used, so the description begins below
  the wrapped tags rather than under the second line.

`PrintSegment` takes the right edge and clips, so no fragment of the shape
`State:` line or the `Team:/Disposition:` row can draw past the border.
Presentation only: no AP, SP, timing, DATA or editor change.

### NPC combat loadouts and natural attacks

Humanlike NPCs prepare their hands once when they enter an encounter, without spending AP: their authored `WeaponTileId` is placed in `WeaponHand`, preferring an existing stored/equipped instance. A stored shield is preferred for a free `ReadyHand`; otherwise a carried light can fill it. Existing unrelated hand equipment is preserved, and two-handed weapons require the ready hand free. Injured hands cannot wield items: an eligible one-handed weapon can be readied in the usable left hand, with the normal 40-point off-hand skill penalty. Rearming from the ground costs its normal AP and can use the ready hand when the weapon hand is injured. The loadout is not recreated each round after a drop. Animals use their natural `WeaponTileId` without a hand and cannot be disarmed or drop it from hand injuries. The existing generic hit-location pools still apply to animals; this does not introduce animal-specific anatomy.

A humanlike combatant without a weapon or shield strikes unarmed for `1d3` plus the normal damage bonus, including with a usable left arm if the right arm is incapacitated. On its turn it first tries a usable carried weapon, then a reachable ground weapon on its own or an adjacent tile. Picking it up and readying it costs 2 AP, separately from movement; if insufficient AP remains it can fight unarmed instead. If a weapon is farther away, the NPC may walk toward a square adjacent to a visible weapon (or its remembered dropped weapon). If engagement blocks walking, it may spend 1 AP on the same opposed Evade-versus-Combat-Skill outmanoeuvre used by the player; only a successful roll permits the legal disengaging step. Unreachable or unavailable weapons leave normal unarmed combat as the fallback. A ready-hand shield remains a valid shield attack rather than a punch.

**NPC recovery audit:** Humanlike NPCs retain their combat-style skill when punching after disarm. Recovery preserves each item’s condition and chooses an intact instance from a mixed-condition pile. A two-handed weapon cannot be equipped without a free usable ready hand, nor can its wielder ready a shield. Ground pickup cannot reach through opaque tiles or blocked diagonal corners; outmanoeuvring cannot place an NPC on the player. Animals’ natural weapon condition still affects their attack damage.

### Oswin's two lanterns

Oswin starts a new game with two separate lanterns. At 20:00 he walks to `(1,4)` and places one, then walks to `(-7,-5)` and places the other; at 05:00 he visits the same sites and collects both before returning to the tavern. All four item actions are `important`, so sleep/time skips replay them in schedule order on the main-world level. Important actions replayed for the active entry are not repeated when its remaining walk resumes. If a location already holds an item, placement adds to a ground pile rather than destroying either item, and a lit lantern in a pile still emits light. Scheduled placement can use an appropriate light in Oswin's ready hand if none remains in storage; ordinary item actions require the NPC to be on the correct level and at or adjacent to the target. Existing saves retain their stored inventory; the extra initial lantern applies to new games.

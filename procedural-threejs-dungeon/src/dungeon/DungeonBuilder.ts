import * as THREE from 'three';
import {
  DAIS_STAIR, Dir, DIRS, DIR_NORMAL, FOUNDATION_DEPTH, PALETTE, Rng, STAIR, T, WALL_COURSES, WALL_HEIGHT, WALL_THICKNESS,
} from './DungeonConfig';
import {
  ArchBuilder, at, BarrelBuilder, chamferBox, DoorBuilder, DoorLeaf, PartCollector, PropBuilder,
  StairBuilder, TableBuilder, TileBuilder, valueNoise, WallModuleBuilder,
} from './ProceduralGeometries';
import type { MaterialLibrary } from './ProceduralShaders';

type Theme = 'stone' | 'cave';
type CellKind = 'floor' | 'stair' | 'water' | 'pit' | 'spike';
interface Cell { i: number; j: number; theme: Theme; kind: CellKind; level: number }
interface WallEdge { cell: Cell; dir: Dir }

export interface Torch {
  position: THREE.Vector3;
  power: number;
  shadow: boolean;
  phase: number;
}
export interface Door {
  pivot: THREE.Group;
  swing: number;
  open: boolean;
}
export interface CutGroup { dir: Dir; upper: THREE.Group }

export interface Dungeon {
  root: THREE.Group;
  cuts: CutGroup[];
  torches: Torch[];
  doors: Door[];
  vaults: THREE.Group;
  grid: THREE.LineSegments;
}

const key = (i: number, j: number) => `${i},${j}`;
const OFF: Record<Dir, [number, number]> = DIR_NORMAL;
/** yaw that turns local +z into the room for a wall on side `dir` */
const WALL_YAW: Record<Dir, number> = { N: 0, S: Math.PI, W: Math.PI / 2, E: -Math.PI / 2 };

const IDENTITY = new THREE.Matrix4();
/** Matrix at grid coordinates (tile units on X/Z, metres on Y). */
const G = (gx: number, gz: number, y = 0, ry = 0) => at(IDENTITY, gx * T, y, gz * T, ry);

export class DungeonBuilder {
  private cells = new Map<string, Cell>();
  private rng = new Rng(1337);
  private main = new PartCollector(this.rng);
  private vault = new PartCollector(this.rng);
  private upper: Record<Dir, PartCollector> = {
    N: new PartCollector(this.rng), S: new PartCollector(this.rng), E: new PartCollector(this.rng), W: new PartCollector(this.rng),
  };
  private extras: Record<Dir, THREE.Object3D[]> = { N: [], S: [], E: [], W: [] };
  private loose: THREE.Object3D[] = [];
  private torches: Torch[] = [];
  private doors: Door[] = [];
  /** edges ("cellI,cellJ,dir") where a door / arch replaces the automatic wall */
  private skip = new Set<string>();
  private mats: MaterialLibrary & { glowSprite: THREE.SpriteMaterial };

  constructor(mats: MaterialLibrary & { glowSprite: THREE.SpriteMaterial }) {
    this.mats = mats;
  }

  /* ---------------- layout ---------------- */

  private room(x0: number, z0: number, w: number, d: number, theme: Theme = 'stone', level = 0, kind: CellKind = 'floor') {
    for (let i = x0; i < x0 + w; i++)
      for (let j = z0; j < z0 + d; j++) this.cells.set(key(i, j), { i, j, theme, level, kind });
  }
  private remove(...list: [number, number][]) {
    list.forEach(([i, j]) => this.cells.delete(key(i, j)));
  }

  private layout() {
    this.room(1, 1, 8, 7, 'cave');
    this.remove([1, 1], [2, 1], [1, 2], [8, 1], [1, 7]);
    this.room(3, 2, 4, 3, 'cave', 0, 'water');
    this.room(7, 3, 1, 2, 'cave', 0, 'water');

    this.room(9, 4, 6, 3); // spike corridor
    this.room(11, 5, 2, 2, 'stone', -T, 'spike');
    this.room(15, 2, 7, 7); // stores
    this.room(22, 4, 2, 2, 'stone', 0, 'stair');
    this.room(24, 2, 5, 6, 'stone', STAIR.rise); // raised barracks
    this.room(15, 9, 2, 3); // link to hall

    this.room(14, 12, 12, 11); // throne hall
    this.room(17, 12, 6, 2, 'stone', DAIS_STAIR.rise);
    this.room(18, 14, 4, 1, 'stone', 0, 'stair');

    this.room(3, 11, 9, 8); // guard room & cells
    this.room(12, 14, 2, 2);
    this.room(5, 8, 2, 3);

    this.room(3, 21, 10, 7, 'cave'); // pit cavern
    this.remove([3, 21], [4, 21], [3, 22], [3, 27], [12, 27], [12, 26], [11, 27]);
    this.room(12, 20, 1, 2, 'cave');
    this.room(13, 20, 1, 2);
    this.room(6, 23, 2, 2, 'cave', 0, 'pit');
  }

  /* ---------------- floors ---------------- */

  private buildFloors() {
    const c = this.main;
    for (const cell of this.cells.values()) {
      const { i, j, level } = cell;
      const m = G(i + 0.5, j + 0.5, level);
      const depth = FOUNDATION_DEPTH + Math.max(level, 0);
      if (cell.kind === 'pit') continue;
      if (cell.kind === 'water') {
        this.caveFloor(i, j, -0.42);
        const water = new THREE.Mesh(new THREE.PlaneGeometry(T, T, 1, 1).rotateX(-Math.PI / 2), this.mats.water);
        water.position.set((i + 0.5) * T, -0.09, (j + 0.5) * T);
        water.receiveShadow = true;
        this.loose.push(water);
        this.shore(cell);
        continue;
      }
      if (cell.theme === 'cave') {
        this.caveFloor(i, j, level);
        continue;
      }
      if (cell.kind === 'stair') {
        TileBuilder.foundation(c, m, FOUNDATION_DEPTH);
        continue;
      }
      TileBuilder.floor(c, m, cell.kind === 'spike' ? 0x5f584e : PALETTE.floor);
      TileBuilder.foundation(c, m, cell.kind === 'spike' ? FOUNDATION_DEPTH - T / 2 : depth);
      if (cell.kind === 'spike') PropBuilder.spikes(c, m);
      // dressed stone face on exposed raised / sunken sides
      for (const dir of DIRS) {
        const nb = this.cells.get(key(i + OFF[dir][0], j + OFF[dir][1]));
        if (!nb || nb.level >= level - 0.01 || nb.kind === 'stair') continue;
        const h = level - nb.level;
        const rows = Math.round(h / (T / 3)) || 1;
        const face = at(m, OFF[dir][0] * (T / 2 - 0.035), 0, OFF[dir][1] * (T / 2 - 0.035), WALL_YAW[dir]);
        for (let k = 0; k < rows; k++) {
          const rh = h / rows;
          const split = (k % 2 ? 0.28 : 0.55) * T - T / 2;
          for (const [a, b] of [[-T / 2, split], [split, T / 2]]) {
            c.add('stone', chamferBox(b - a - 0.01, rh - 0.01, 0.09, 0.012, 0.004, this.rng), at(face, (a + b) / 2, -rh * (k + 0.5) - 0.01, 0), { color: PALETTE.stoneCool });
          }
        }
      }
    }
  }

  private caveFloor(i: number, j: number, level: number) {
    const g = new THREE.PlaneGeometry(T, T, 8, 8);
    g.rotateX(-Math.PI / 2);
    g.translate((i + 0.5) * T, level, (j + 0.5) * T);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v), z = pos.getZ(v);
      pos.setY(v, level - 0.028 + valueNoise(x * 2.3, 0, z * 2.3) * 0.04 + valueNoise(x * 7, 1, z * 7) * 0.012);
    }
    g.computeVertexNormals();
    const tint = new THREE.Color(PALETTE.dirt);
    this.main.add('dirt', g, IDENTITY, { color: tint, edges: false, vary: 0 });
    this.main.add('rock', new THREE.BoxGeometry(T, FOUNDATION_DEPTH - 0.04, T), at(IDENTITY, (i + 0.5) * T, level - 0.035 - (FOUNDATION_DEPTH - 0.04) / 2, (j + 0.5) * T), { color: 0x4a4038, edges: false, vary: 0 });
    for (let p = 0; p < 3; p++) {
      const s = this.rng.range(0.02, 0.06);
      this.main.add('rock', new THREE.DodecahedronGeometry(s, 0), at(IDENTITY, (i + this.rng.next()) * T, level + s * 0.2, (j + this.rng.next()) * T, this.rng.next() * 6, this.rng.next()), { color: 0x776a58, edges: false });
    }
  }

  private shore(cell: Cell) {
    for (const dir of DIRS) {
      const nb = this.cells.get(key(cell.i + OFF[dir][0], cell.j + OFF[dir][1]));
      if (!nb || nb.kind === 'water') continue;
      for (let k = 0; k < 4; k++) {
        const along = (k / 4 - 0.375) * T;
        const x = (cell.i + 0.5) * T + OFF[dir][0] * T * 0.5 + (OFF[dir][1] !== 0 ? along : 0);
        const z = (cell.j + 0.5) * T + OFF[dir][1] * T * 0.5 + (OFF[dir][0] !== 0 ? along : 0);
        PropBuilder.rock(this.main, x, -0.42, z, this.rng.range(0.07, 0.13), this.rng.range(0.36, 0.52), 0x6a675c);
      }
    }
  }

  /* ---------------- walls ---------------- */

  private perimeter(): WallEdge[] {
    const edges: WallEdge[] = [];
    for (const cell of this.cells.values())
      for (const dir of DIRS)
        if (!this.cells.has(key(cell.i + OFF[dir][0], cell.j + OFF[dir][1])) && !this.skip.has(`${cell.i},${cell.j},${dir}`)) edges.push({ cell, dir });
    return edges;
  }

  private buildWalls() {
    const edges = this.perimeter();
    const stoneSet = new Set(edges.filter((e) => e.cell.theme === 'stone').map((e) => `${e.cell.i},${e.cell.j},${e.dir}`));
    // step in grid space along each wall's local +x
    const along: Record<Dir, [number, number]> = { N: [1, 0], S: [-1, 0], W: [0, -1], E: [0, 1] };
    const verts = new Map<string, { x: number; z: number; h: number; v: number; dirs: Dir[]; level: number }>();

    for (const { cell, dir } of edges) {
      const { i, j } = cell;
      const [nx, nz] = OFF[dir];
      if (cell.theme === 'cave') {
        this.rockEdge(cell, dir);
        continue;
      }
      const [ax, az] = along[dir];
      const hasNext = stoneSet.has(`${i + ax},${j + az},${dir}`);
      const hasPrev = stoneSet.has(`${i - ax},${j - az},${dir}`);
      const base = cell.kind === 'stair' ? 0 : cell.level;
      const extra = cell.kind === 'stair' || cell.kind === 'spike' ? 3 : 0;
      const off = WALL_THICKNESS / 2 - 0.01;
      const m = G(i + 0.5 + nx * 0.5 + (nx * off) / T, j + 0.5 + nz * 0.5 + (nz * off) / T, base, WALL_YAW[dir]);
      WallModuleBuilder.build(this.main, this.upper[dir], m, { hasPrev, hasNext, ragged: true, courses: WALL_COURSES + extra });

      const ends: [number, number][] =
        dir === 'N' ? [[i, j], [i + 1, j]] : dir === 'S' ? [[i, j + 1], [i + 1, j + 1]] : dir === 'W' ? [[i, j], [i, j + 1]] : [[i + 1, j], [i + 1, j + 1]];
      for (const [x, z] of ends) {
        const k = key(x, z);
        const v = verts.get(k) ?? { x, z, h: 0, v: 0, dirs: [], level: base };
        if (dir === 'N' || dir === 'S') v.h++;
        else v.v++;
        v.dirs.push(dir);
        v.level = Math.min(v.level, base);
        verts.set(k, v);
      }
    }

    for (const v of verts.values()) {
      const corner = v.h > 0 && v.v > 0;
      const end = v.h + v.v === 1;
      const rhythm = (v.h === 2 && v.x % 3 === 0) || (v.v === 2 && v.z % 3 === 0);
      if (!corner && !end && !rhythm) continue;
      const front = v.dirs.find((d) => d === 'S' || d === 'E');
      const dir = front ?? v.dirs[0];
      const h = v.level < 0 ? WALL_HEIGHT + T : v.level === 0 && v.x === 24 ? WALL_HEIGHT + T : WALL_HEIGHT + 0.05;
      WallModuleBuilder.pilaster(this.main, this.upper[dir], G(v.x, v.z, v.level), h);
    }
  }

  private rockEdge(cell: Cell, dir: Dir) {
    const [nx, nz] = OFF[dir];
    const cx = (cell.i + 0.5) * T + nx * T * 0.5, cz = (cell.j + 0.5) * T + nz * T * 0.5;
    const tx = Math.abs(nz), tz = Math.abs(nx);
    for (let k = 0; k < 2; k++) {
      const s = (k - 0.5) * T * 0.5;
      const out = this.rng.range(0.2, 0.34);
      const x = cx + tx * s + nx * out, z = cz + tz * s + nz * out;
      const wave = valueNoise(x * 0.9, 2, z * 0.9);
      PropBuilder.rock(this.upper[dir], x, -0.5, z, this.rng.range(0.3, 0.4), 1.35 + wave * 1.5 + this.rng.range(-0.1, 0.2));
      PropBuilder.rock(this.main, x - nx * 0.04, -0.55, z - nz * 0.04, this.rng.range(0.2, 0.28), this.rng.range(0.62, 0.95));
    }
  }

  /* ---------------- openings ---------------- */

  private addLeaves(leaves: DoorLeaf[], frame: THREE.Matrix4) {
    for (const leaf of leaves) {
      const holder = new THREE.Group();
      frame.decompose(holder.position, holder.quaternion, holder.scale);
      const pivot = new THREE.Group();
      pivot.position.copy(leaf.hinge);
      const meshes = leaf.collector.build(this.mats.surfaces, 'leaf');
      const door: Door = { pivot, swing: leaf.swing, open: false };
      meshes.children.forEach((ch) => (ch.userData.door = door));
      pivot.add(meshes);
      holder.add(pivot);
      this.loose.push(holder);
      this.doors.push(door);
    }
  }

  private archway(m: THREE.Matrix4, widthTiles: number) {
    const total = widthTiles * T;
    const span = total - 0.2;
    const spring = WALL_HEIGHT - 0.26 - span / 2;
    ArchBuilder.build(this.main, m, { span, spring, style: 'roman', depth: WALL_THICKNESS * 1.4, ring: 0.13, piers: true, pierWidth: 0.1 });
    ArchBuilder.fillAbove(this.main, m, total, span / 2 + 0.13, spring, WALL_HEIGHT);
  }

  private buildOpenings() {
    // double door between the cavern passage and the throne hall
    const dd = G(14, 21, 0, Math.PI / 2);
    this.addLeaves(DoorBuilder.build(this.main, dd, 2), dd);

    // single door in the north wall of the stores
    this.skip.add('19,2,N');
    const sd = G(19.5, 2 - WALL_THICKNESS / 2 / T, 0);
    this.addLeaves(DoorBuilder.build(this.main, sd, 1), sd);

    // low parapet on the barracks' west edge so the stair flight stays visible
    for (const j of [6, 7]) {
      this.skip.add(`24,${j},W`);
      const m = G(24 + WALL_THICKNESS / 2 / T, j + 0.5, STAIR.rise, Math.PI / 2);
      WallModuleBuilder.build(this.main, this.main, m, { hasPrev: j === 7, hasNext: j === 6, courses: 2 });
    }

    this.archway(G(16, 12), 2);
    this.archway(G(6, 11), 2);
    this.archway(G(15, 5.5, 0, Math.PI / 2), 3);

    // iron-barred prison cells with two swinging gates
    for (let j = 11; j < 19; j++) {
      const m = G(6, j + 0.5, 0, Math.PI / 2);
      if (j === 13 || j === 17) {
        const c = new PartCollector(this.rng);
        PropBuilder.bars(c, at(IDENTITY, T / 2, 0.03, 0), T - 0.08);
        this.addLeaves([{ collector: c, hinge: new THREE.Vector3(-T / 2, 0, 0), swing: 1 }], m);
      } else PropBuilder.bars(this.main, m);
      box(this.main, G(6, j, 0.93), 0.13, 1.86, 0.13);
    }
    box(this.main, G(6, 19, 0.93), 0.13, 1.86, 0.13);
    for (let i = 3; i < 6; i++) {
      WallModuleBuilder.build(this.main, this.main, G(i + 0.5, 15), { hasPrev: i > 3, hasNext: i < 5, ragged: true, courses: 6 });
    }
  }

  /* ---------------- lights ---------------- */

  private flame(position: THREE.Vector3, size: number, list: THREE.Object3D[]) {
    const flame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.38, 0), this.mats.flame);
    flame.scale.setScalar(size);
    flame.position.copy(position);
    flame.position.y -= size * 0.08;
    flame.frustumCulled = false;
    const glow = new THREE.Sprite(this.mats.glowSprite);
    glow.scale.setScalar(size * 2.8);
    glow.position.copy(position);
    glow.position.y += size * 0.2;
    list.push(flame, glow);
  }

  private wallTorch(i: number, j: number, dir: Dir, shadow = false) {
    const [nx, nz] = OFF[dir];
    const level = this.cells.get(key(i, j))?.level ?? 0;
    const m = G(i + 0.5 + nx * 0.48, j + 0.5 + nz * 0.48, level, WALL_YAW[dir]);
    const p = PropBuilder.wallTorch(this.upper[dir], m);
    this.flame(p, 0.34, this.extras[dir]);
    const lightPos = p.clone().add(new THREE.Vector3(-nx * 0.14, 0.14, -nz * 0.14));
    this.torches.push({ position: lightPos, power: 1, shadow, phase: this.rng.next() * 100 });
  }

  private standTorch(gx: number, gz: number, level = 0, shadow = false) {
    const p = PropBuilder.brazier(this.main, G(gx, gz, level));
    this.flame(p, 0.36, this.loose);
    this.torches.push({ position: p.clone().add(new THREE.Vector3(0, 0.7, 0)), power: 0.9, shadow, phase: this.rng.next() * 100 });
  }

  private buildLights() {
    this.wallTorch(16, 2, 'N', true);
    this.wallTorch(15, 7, 'W');
    this.wallTorch(10, 4, 'N', true);
    this.wallTorch(8, 11, 'N', true);
    this.wallTorch(3, 17, 'W');
    this.wallTorch(3, 13, 'W');
    this.wallTorch(14, 17, 'W', true);
    this.wallTorch(24, 12, 'N');
    this.wallTorch(26, 2, 'N');
    this.standTorch(17.5, 13.5, DAIS_STAIR.rise, true);
    this.standTorch(22.5, 13.5, DAIS_STAIR.rise);
    this.standTorch(5.5, 23, 0, true);
    this.standTorch(8.5, 22.2);
    this.standTorch(9.2, 25.3);
    this.standTorch(8.5, 6.5);
    const glows: THREE.Object3D[] = [];
    const lp = PropBuilder.lantern(this.main, glows, this.mats.glow, G(28.5, 7.4, STAIR.rise));
    this.loose.push(...glows);
    this.torches.push({ position: lp.add(new THREE.Vector3(-0.15, 0.2, -0.15)), power: 0.55, shadow: false, phase: 3 });
  }

  /* ---------------- props ---------------- */

  private buildStairsAndArches() {
    StairBuilder.build(this.main, G(23, 5, 0, -Math.PI / 2), { widthTiles: 2, runTiles: STAIR.runTiles, rise: STAIR.rise, steps: STAIR.steps });
    StairBuilder.build(this.main, G(20, 14.5, 0), { widthTiles: 4, runTiles: DAIS_STAIR.runTiles, rise: DAIS_STAIR.rise, steps: DAIS_STAIR.steps });

    // blind gothic arch framing the throne, with flanking roman arches
    const zN = 12 + 0.13 / T;
    ArchBuilder.build(this.upper.N, G(20, zN, DAIS_STAIR.rise), { span: 2.6 * T, spring: 1.45, style: 'gothic', depth: 0.24, ring: 0.17, piers: true, pierWidth: 0.2 });
    ArchBuilder.build(this.upper.N, G(23.5, zN), { span: 2 * T - 0.24, spring: 1.55, style: 'roman', depth: 0.2, ring: 0.13, piers: true });
    PropBuilder.niche(this.main, G(17.5, 2, 0), 0.56);
    PropBuilder.niche(this.main, G(10.5, 11, 0), 0.5);

    // toggleable vault ribs (gothic in corridors, arcade across the hall)
    for (const x of [9, 11, 13]) {
      ArchBuilder.build(this.vault, G(x + 0.02, 5.5, 0, Math.PI / 2), { span: 3 * T - 0.24, spring: 1.6, style: 'gothic', depth: 0.2, ring: 0.14, piers: true, pierWidth: 0.12 });
    }
    for (const z of [9.5, 11]) ArchBuilder.build(this.vault, G(16, z), { span: 2 * T - 0.24, spring: 1.75, style: 'gothic', depth: 0.2, ring: 0.13, piers: true, pierWidth: 0.12 });
    for (const z of [16, 20])
      for (const x of [16, 20, 24]) {
        ArchBuilder.build(this.vault, G(x, z), { span: 4 * T - 0.3, spring: 1.75, style: 'gothic', depth: 0.22, ring: 0.16, piers: true, pierWidth: 0.15 });
      }
  }

  private buildProps() {
    const c = this.main;
    const yaw = () => this.rng.next() * Math.PI * 2;
    const barrel = (x: number, z: number, y = 0) => BarrelBuilder.build(c, G(x, z, y, yaw()));
    const onTable = (gx: number, gz: number, y = 0) => G(gx, gz, y + 0.76);

    // guard room
    TableBuilder.build(c, G(9, 12.5));
    PropBuilder.mug(c, onTable(8.4, 12.35));
    PropBuilder.mug(c, onTable(9.7, 12.7));
    PropBuilder.plate(c, onTable(8.9, 12.6));
    PropBuilder.candle(c, onTable(9.3, 12.35), 0.18);
    PropBuilder.stool(c, G(8.5, 13.5));
    PropBuilder.stool(c, G(9.5, 13.5));
    PropBuilder.stool(c, G(10.5, 12.5));
    PropBuilder.bench(c, G(7, 16.5, 0, Math.PI / 2));
    PropBuilder.post(c, G(8.5, 15.5));
    PropBuilder.post(c, G(10.5, 16.5));
    barrel(11.5, 18.5);
    barrel(10.5, 18.5);
    PropBuilder.bucket(c, G(11.5, 11.5));
    PropBuilder.bed(c, G(3.5, 12, 0), 0x55603a);
    PropBuilder.bed(c, G(3.5, 17, 0), 0x5a4a34);
    PropBuilder.straw(c, G(4.8, 14.2));
    PropBuilder.straw(c, G(4.6, 18.3), 0.38);
    PropBuilder.bucket(c, G(5.5, 11.5));
    PropBuilder.bones(c, G(4.8, 16.2));

    // stores
    for (const [x, z] of [[21.5, 2.5], [20.5, 2.5], [21.5, 3.5]]) barrel(x, z);
    PropBuilder.crate(c, G(15.5, 8.5, 0, 0.06), 0.68);
    PropBuilder.crate(c, G(16.5, 8.5, 0, -0.1), 0.66);
    PropBuilder.crate(c, G(15.5, 7.5, 0, 0.03), 0.64);
    PropBuilder.crate(c, G(15.52, 8.45, 0.68, 0.4), 0.46);
    PropBuilder.crate(c, G(21.5, 8.5), 0.7);
    barrel(20.5, 8.5);
    TableBuilder.build(c, G(18.5, 6, 0, Math.PI / 2));
    PropBuilder.candle(c, onTable(18.4, 5.5), 0.12);
    PropBuilder.plate(c, onTable(18.55, 6.4));
    PropBuilder.stool(c, G(17.5, 6));

    // barracks
    for (const x of [24.5, 26, 27.5]) PropBuilder.bed(c, G(x, 3, STAIR.rise), 0x6a3430);
    PropBuilder.crate(c, G(28.5, 4.5, STAIR.rise), 0.55);
    PropBuilder.straw(c, G(28.2, 6.3, STAIR.rise), 0.34);
    PropBuilder.stool(c, G(26.5, 5.5, STAIR.rise));
    barrel(24.5, 7.5, STAIR.rise);

    // throne hall
    const d = DAIS_STAIR.rise;
    PropBuilder.throne(c, G(20, 12.75, d));
    PropBuilder.carpet(c, G(20, 13.6, d), 2 * T - 0.1, 0.8 * T);
    PropBuilder.carpet(c, G(20, 17.65, 0), 2 * T - 0.1, 5.2 * T);
    for (let s = 0; s < 2; s++) {
      PropBuilder.carpet(c, G(20, 14.75 - s * 0.5, (d / 2) * (s + 1) - 0.012), 2 * T - 0.1, 0.34);
    }
    PropBuilder.bookshelf(c, G(14.23, 13.5, 0, Math.PI / 2));
    PropBuilder.bookshelf(c, G(14.23, 18.5, 0, Math.PI / 2));
    PropBuilder.bookshelf(c, G(14.23, 19.5, 0, Math.PI / 2));
    PropBuilder.curtain(c, G(23.5, 12.45), 1.15, 1.6);
    PropBuilder.bench(c, G(23.5, 13.2));
    barrel(25.5, 12.5);
    barrel(25.5, 13.5);
    barrel(25.45, 14.5);
    TableBuilder.build(c, G(23.5, 19, 0, Math.PI / 2));
    PropBuilder.candle(c, onTable(23.4, 18.3), 0.2);
    PropBuilder.candle(c, onTable(23.55, 18.5), 0.12);
    PropBuilder.mug(c, onTable(23.5, 19.6));
    PropBuilder.plate(c, onTable(23.4, 19.1));
    PropBuilder.bench(c, G(22.5, 19, 0, Math.PI / 2));
    PropBuilder.bench(c, G(24.5, 19, 0, Math.PI / 2));
    PropBuilder.crate(c, G(15.5, 22.5), 0.7);
    PropBuilder.crate(c, G(16.5, 22.5, 0, 0.12), 0.6);
    PropBuilder.crate(c, G(15.52, 22.5, 0.7, -0.3), 0.45);
    PropBuilder.stool(c, G(17.5, 22.5));

    // corridor & caverns
    barrel(9.5, 6.5);
    PropBuilder.bones(c, G(13.5, 4.6));
    PropBuilder.bones(c, G(2.6, 5.5));
    PropBuilder.bones(c, G(10.4, 23.8));
    for (const [x, z, h] of [[1.9, 5.9, 0.6], [2.3, 6.4, 0.4], [7.9, 2.0, 0.8], [4.2, 26.6, 0.5], [4.6, 26.9, 0.7], [10.8, 25.2, 0.45]]) {
      PropBuilder.rock(c, x * T, -0.03, z * T, 0.13, h);
    }
    this.buildPit();
  }

  private buildPit() {
    const centre = G(7, 24);
    const R = 0.62;
    const shape = new THREE.Shape();
    shape.moveTo(-T, -T);
    shape.lineTo(T, -T);
    shape.lineTo(T, T);
    shape.lineTo(-T, T);
    const hole = new THREE.Path();
    hole.absarc(0, 0, R, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const ring = new THREE.ExtrudeGeometry(shape, { depth: 0.12, bevelEnabled: false, curveSegments: 32 });
    ring.rotateX(-Math.PI / 2);
    this.main.add('dirt', ring, at(centre, 0, -0.128, 0), { color: PALETTE.dirt, edges: false, vary: 0 });
    // shaft lining: rings of stones getting darker with depth
    for (let k = 0; k < 6; k++) {
      const shade = new THREE.Color(PALETTE.stoneCool).multiplyScalar(Math.pow(0.6, k));
      for (let s = 0; s < 18; s++) {
        const a = ((s + (k % 2) * 0.5) / 18) * Math.PI * 2;
        this.main.add('stone', chamferBox(0.21, 0.2, 0.1, 0.014, 0.008, this.rng), at(centre, Math.sin(a) * (R + 0.035), -0.12 - k * 0.21, Math.cos(a) * (R + 0.035), a), { color: shade });
      }
    }
    this.main.add('stone', new THREE.CircleGeometry(R + 0.03, 32).rotateX(-Math.PI / 2), at(centre, 0, -1.33, 0), { color: 0x030202, edges: false, vary: 0 });
    // flagstone apron around the pit
    for (let i = 4; i < 10; i++)
      for (let j = 22; j < 27; j++) {
        if (i >= 6 && i < 8 && j >= 23 && j < 25) continue;
        const dist = Math.hypot(i + 0.5 - 7, j + 0.5 - 24);
        if (dist < 1.8 || (dist < 2.8 && this.rng.next() < 0.3)) TileBuilder.floor(this.main, G(i + 0.5, j + 0.5, 0.022), 0x8e806a);
      }
  }

  private buildGrid(): THREE.LineSegments {
    const pts: number[] = [];
    for (const cell of this.cells.values()) {
      if (cell.kind === 'pit' || cell.kind === 'stair') continue;
      const x0 = cell.i * T, z0 = cell.j * T, x1 = x0 + T, z1 = z0 + T, y = cell.level + 0.03;
      pts.push(x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x7fe8ff, transparent: true, opacity: 0.55 }));
    lines.visible = false;
    return lines;
  }

  build(): Dungeon {
    this.layout();
    this.buildOpenings(); // registers skipped wall edges first
    this.buildFloors();
    this.buildWalls();
    this.buildStairsAndArches();
    this.buildProps();
    this.buildLights();

    const root = new THREE.Group();
    root.add(this.main.build(this.mats.surfaces, 'static'));
    const cuts: CutGroup[] = DIRS.map((dir) => {
      const upper = this.upper[dir].build(this.mats.surfaces, `upper-${dir}`);
      upper.add(...(this.extras[dir].length ? this.extras[dir] : [new THREE.Group()]));
      root.add(upper);
      return { dir, upper };
    });
    const vaults = this.vault.build(this.mats.surfaces, 'vaults');
    vaults.visible = false;
    root.add(vaults);
    if (this.loose.length) root.add(...this.loose);
    const grid = this.buildGrid();
    root.add(grid);
    return { root, cuts, torches: this.torches, doors: this.doors, vaults, grid };
  }

  /* ---------------- model workshop ---------------- */

  /** Showcase of each generator on a clean tile grid. */
  buildWorkshop(): { root: THREE.Group; doors: Door[]; grid: THREE.LineSegments } {
    for (let i = 0; i < 12; i++)
      for (let j = 0; j < 10; j++) {
        this.cells.set(key(i, j), { i, j, theme: 'stone', kind: 'floor', level: 0 });
        TileBuilder.floor(this.main, G(i + 0.5, j + 0.5));
        TileBuilder.foundation(this.main, G(i + 0.5, j + 0.5), 0.4);
      }
    const c = this.main;
    // wall modules with pilasters
    for (let i = 0; i < 4; i++) WallModuleBuilder.build(c, c, G(i + 0.5, 0.12), { hasPrev: i > 0, hasNext: i < 3 });
    WallModuleBuilder.pilaster(c, c, G(0, 0.12));
    WallModuleBuilder.pilaster(c, c, G(4, 0.12));
    // doors, 1 and 2 tiles
    const d1 = G(5.5, 0.5), d2 = G(7.5, 0.5);
    this.addLeaves(DoorBuilder.build(c, d1, 1), d1);
    this.addLeaves(DoorBuilder.build(c, d2, 2), d2);
    // arches
    ArchBuilder.build(c, G(10.5, 0.5), { span: 2 * T - 0.3, spring: 1.6, style: 'gothic', depth: 0.24, ring: 0.15, piers: true, pierWidth: 0.15 });
    ArchBuilder.build(c, G(10.5, 2.5), { span: T - 0.16, spring: 0.9, style: 'roman', depth: 0.2, ring: 0.1, piers: true, pierWidth: 0.08 });
    // stairs: 2x1 run and 1x1
    StairBuilder.build(c, G(2, 3.5, 0, Math.PI / 2), { widthTiles: 1, runTiles: 2, rise: STAIR.rise, steps: STAIR.steps });
    StairBuilder.build(c, G(4.5, 3.5, 0, Math.PI / 2), { widthTiles: 1, runTiles: 1, rise: DAIS_STAIR.rise, steps: DAIS_STAIR.steps });
    // barrels
    BarrelBuilder.build(c, G(5.5, 4.5));
    BarrelBuilder.build(c, G(6.5, 4.5, 0, 1));
    BarrelBuilder.build(c, G(6, 4.5, T, 2), 0.8);
    // table set
    TableBuilder.build(c, G(9, 4.5));
    PropBuilder.stool(c, G(8.5, 5.5));
    PropBuilder.mug(c, G(8.6, 4.5, 0.76));
    PropBuilder.candle(c, G(9.3, 4.4, 0.76));
    // other props
    PropBuilder.crate(c, G(1.5, 7.5), 0.68);
    PropBuilder.bookshelf(c, G(3.5, 7.5));
    PropBuilder.throne(c, G(5.5, 7.5));
    PropBuilder.bed(c, G(7.5, 7), 0x6a3430);
    PropBuilder.brazier(c, G(9.5, 7.5));
    PropBuilder.post(c, G(10.5, 7.2));
    PropBuilder.bones(c, G(10.5, 5.5));

    const root = new THREE.Group();
    root.add(this.main.build(this.mats.surfaces, 'workshop'));
    this.flame(new THREE.Vector3(9.5 * T, 1.22, 7.5 * T), 0.36, this.loose);
    root.add(...this.loose);
    const grid = this.buildGrid();
    grid.visible = true;
    root.add(grid);
    return { root, doors: this.doors, grid };
  }
}

function box(c: PartCollector, m: THREE.Matrix4, w: number, h: number, d: number) {
  c.add('stone', chamferBox(w, h, d, 0.015), m, { color: PALETTE.stoneCool });
}

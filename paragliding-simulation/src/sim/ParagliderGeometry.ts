/**
 * ParagliderGeometry.ts
 * ---------------------------------------------------------------------------
 * 100% procedural paraglider: ram-air canopy, suspension & brake lines,
 * risers, gloved hands / arms, harness, legs and a live flight instrument.
 *
 * Everything lives in the PILOT FRAME: origin at the pilot's eye,
 * -Z forward, +X right, +Y up.
 */
import * as THREE from "three";

const { clamp, lerp, smoothstep } = THREE.MathUtils;

export interface RigPose {
  brakeLeft: number;
  brakeRight: number;
  /** canopy roll relative to the pilot, positive = right */
  relativeRoll: number;
  /** canopy lead relative to the pilot, positive = ahead */
  relativeSurge: number;
  speedbar: number;
  weightShift: number;
  stall: number;
  airspeed: number;
  time: number;
  /** viewport aspect ratio, keeps hands on screen for narrow displays */
  aspect: number;
}

export interface InstrumentData {
  altitude: number;
  agl: number;
  vario: number;
  airspeed: number;
  heading: number;
}

/* -------------------------------------------------------------------------- */
/* Canopy                                                                     */
/* -------------------------------------------------------------------------- */

const ARC_RADIUS = 6.7;
const ARC_HALF_ANGLE = 0.9;
const ROOT_CHORD = 2.85;
const CELLS = 38;
const SPAN_SEGMENTS = CELLS * 4;
const CHORD_SEGMENTS = 30;
/** carabiner height in the pilot frame; also the canopy pivot */
const PIVOT = new THREE.Vector3(0, -0.5, -0.12);

/** NACA 4-digit style half thickness for unit chord. */
function halfThickness(u: number): number {
  const t = 0.17;
  return (
    5 * t *
    (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1015 * u ** 4)
  );
}

const chordAt = (s: number): number =>
  ROOT_CHORD * (0.24 + 0.76 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(s), 2.6))));

interface DeformState {
  brakeLeft: number;
  brakeRight: number;
  speedbar: number;
  stall: number;
  airspeed: number;
  time: number;
}

/**
 * Point on the canopy skin. s = span (-1 left .. +1 right), u = chord
 * (0 leading edge .. 1 trailing edge). Coordinates are relative to the pivot.
 */
function canopyPoint(s: number, u: number, top: boolean, out: THREE.Vector3): THREE.Vector3 {
  const theta = s * ARC_HALF_ANGLE;
  const chord = chordAt(s);

  // cells balloon between their ribs
  const cellPhase = (s * 0.5 + 0.5) * CELLS;
  const bulge = Math.abs(Math.sin(Math.PI * cellPhase));
  const inflate = bulge * 0.045 * Math.sin(Math.PI * Math.min(1, u * 1.1));

  const camber = 0.16 * u * (1 - u);
  const th = halfThickness(u);
  const profile = top ? (camber + th) * chord + inflate : (camber - th * 0.42) * chord - inflate * 0.5;

  const radius = ARC_RADIUS + profile;
  const sweep = Math.pow(Math.abs(s), 2.2) * 0.42;
  return out.set(
    Math.sin(theta) * radius,
    Math.cos(theta) * radius,
    (u - 0.36) * chord + sweep,
  );
}

/** Brake deflection, fabric flutter and stall collapse, applied in place. */
function deformPoint(s: number, u: number, p: THREE.Vector3, d: DeformState): THREE.Vector3 {
  const theta = s * ARC_HALF_ANGLE;
  const rx = Math.sin(theta);
  const ry = Math.cos(theta);
  const spanWeight = smoothstep(Math.abs(s), 0.04, 0.6) * (1 - 0.35 * smoothstep(Math.abs(s), 0.85, 1));

  // soft transition across the centre line
  const rightShare = smoothstep(s, -0.12, 0.12);
  const brake = lerp(d.brakeLeft, d.brakeRight, rightShare);
  const trailing = Math.max(0, (u - 0.6) / 0.4);
  const deflect = brake * 0.62 * trailing * trailing * spanWeight;

  const flutter =
    Math.sin(d.time * 23 + s * 31 + u * 9) * 0.006 * trailing * (d.airspeed / 10) +
    d.stall * Math.sin(d.time * 9 + s * 11 + u * 6) * Math.sin(d.time * 5.3 - s * 17) * 0.28;

  // accelerating pulls the leading edge down a little
  const barDip = d.speedbar * 0.16 * (1 - u);

  const n = -deflect + flutter - barDip;
  p.x += rx * n;
  p.y += ry * n;
  p.z -= deflect * 0.18;
  p.x *= 1 - d.stall * 0.1;
  return p;
}

const canopyVertex = /* glsl */ `
  attribute float surf;
  varying vec2 vSpanChord;
  varying float vSurf;
  varying vec3 vNormalW;
  varying vec3 vWorld;
  void main() {
    vSpanChord = uv;
    vSurf = surf;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const canopyFragment = /* glsl */ `
  uniform vec3 sunDirection;
  uniform float cells;
  varying vec2 vSpanChord;
  varying float vSurf;
  varying vec3 vNormalW;
  varying vec3 vWorld;

  float band(float x, float lo, float hi) {
    float w = fwidth(x) + 1e-4;
    return smoothstep(lo - w, lo + w, x) * (1.0 - smoothstep(hi - w, hi + w, x));
  }

  void main() {
    float s = vSpanChord.x;
    float u = vSpanChord.y;
    float a = abs(s);
    bool under = vSurf > 0.5;

    vec3 orange = vec3(0.95, 0.19, 0.015);
    vec3 yellow = vec3(1.0, 0.55, 0.02);
    vec3 navy   = vec3(0.012, 0.035, 0.14);
    vec3 white  = vec3(0.82, 0.84, 0.86);

    vec3 col = under ? white : orange;
    float swoosh = u - (0.30 + 0.42 * a * a);
    col = mix(col, under ? orange : yellow, band(swoosh, 0.0, 0.2));
    col = mix(col, navy, band(swoosh, 0.2, 0.27));
    col = mix(col, navy, band(a, 0.76, 1.01));
    col = mix(col, under ? yellow : white, band(a, 0.73, 0.76));
    if (!under) col = mix(col, white, band(u, -0.01, 0.07));

    // stitched rib seams and trailing edge tape
    float cell = (s * 0.5 + 0.5) * cells;
    float fw = fwidth(cell);
    float seam = 1.0 - smoothstep(fw * 0.6, fw * 1.6 + 0.015, abs(fract(cell + 0.5) - 0.5));
    col *= 1.0 - seam * 0.38;
    col *= 1.0 - band(u, 0.978, 1.01) * 0.6;

    // open ram-air intakes under the nose
    if (under) {
      float mouth = band(u, 0.008, 0.06) * (1.0 - band(a, 0.82, 1.01));
      float rib = smoothstep(0.06, 0.16, abs(fract(cell * 0.5 + 0.5) - 0.5) * 2.0);
      col = mix(col, vec3(0.008), mouth * rib);
      // internal diagonal ribs showing through the cloth
      float ghost = 0.5 + 0.5 * cos(cell * 6.28318);
      col *= 1.0 - smoothstep(0.75, 1.0, ghost) * 0.12 * band(u, 0.08, 0.8);
    }

    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorld);
    if (dot(N, V) < 0.0) N = -N;
    float diffuse = max(dot(N, sunDirection), 0.0);
    float through = max(dot(-N, sunDirection), 0.0);
    float sky = 0.5 + 0.5 * N.y;
    vec3 light = mix(vec3(0.32, 0.28, 0.24), vec3(0.45, 0.56, 0.75), sky) * 0.95
               + vec3(1.35, 1.25, 1.1) * diffuse
               + vec3(1.0, 0.82, 0.62) * through * 0.62; // translucent nylon
    float sheen = pow(1.0 - max(dot(N, V), 0.0), 4.0) * 0.18;
    gl_FragColor = vec4(col * light + sheen * vec3(0.6, 0.75, 1.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class ProceduralCanopy {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material: THREE.ShaderMaterial;
  private readonly base: Float32Array;
  private readonly params: Float32Array;
  private readonly scratch = new THREE.Vector3();

  constructor(sunDirection: THREE.Vector3) {
    const cols = SPAN_SEGMENTS + 1;
    const rows = CHORD_SEGMENTS + 1;
    const count = cols * rows * 2;
    this.base = new Float32Array(count * 3);
    this.params = new Float32Array(count * 2);
    const surf = new Float32Array(count);
    const p = new THREE.Vector3();

    for (let k = 0; k < 2; k++) {
      for (let i = 0; i < cols; i++) {
        const s = (i / SPAN_SEGMENTS) * 2 - 1;
        for (let j = 0; j < rows; j++) {
          const u = Math.pow(j / CHORD_SEGMENTS, 1.5); // dense at the nose
          const v = k * cols * rows + i * rows + j;
          canopyPoint(s, u, k === 0, p).toArray(this.base, v * 3);
          this.params[v * 2] = s;
          this.params[v * 2 + 1] = u;
          surf[v] = k;
        }
      }
    }

    const index: number[] = [];
    for (let k = 0; k < 2; k++) {
      const o = k * cols * rows;
      for (let i = 0; i < SPAN_SEGMENTS; i++) {
        for (let j = 0; j < CHORD_SEGMENTS; j++) {
          const a = o + i * rows + j;
          const b = a + rows;
          if (k === 0) index.push(a, a + 1, b, b, a + 1, b + 1);
          else index.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
    // close both wingtips
    for (const i of [0, SPAN_SEGMENTS]) {
      for (let j = 0; j < CHORD_SEGMENTS; j++) {
        const t = i * rows + j;
        const b = cols * rows + t;
        index.push(t, b, t + 1, t + 1, b, b + 1);
      }
    }

    this.geometry.setIndex(index);
    this.geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(this.base.slice(), 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.geometry.setAttribute("uv", new THREE.BufferAttribute(this.params, 2));
    this.geometry.setAttribute("surf", new THREE.BufferAttribute(surf, 1));
    this.geometry.computeVertexNormals();

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        sunDirection: { value: sunDirection.clone().normalize() },
        cells: { value: CELLS },
      },
      vertexShader: canopyVertex,
      fragmentShader: canopyFragment,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.group.add(mesh);
    this.group.position.copy(PIVOT);
    this.group.rotation.order = "ZXY";
  }

  update(pose: RigPose): void {
    const position = this.geometry.getAttribute("position") as THREE.BufferAttribute;
    const out = position.array as Float32Array;
    const p = this.scratch;
    for (let v = 0; v < position.count; v++) {
      p.fromArray(this.base, v * 3);
      deformPoint(this.params[v * 2], this.params[v * 2 + 1], p, pose).toArray(out, v * 3);
    }
    position.needsUpdate = true;
    this.geometry.computeVertexNormals();

    this.group.rotation.set(-pose.relativeSurge, 0, -pose.relativeRoll);
    this.group.updateMatrix();
  }

  /** Lower-surface attachment point in the pilot frame. */
  anchor(s: number, u: number, pose: RigPose, out: THREE.Vector3): THREE.Vector3 {
    canopyPoint(s, u, false, out);
    deformPoint(s, u, out, pose);
    return out.applyMatrix4(this.group.matrix);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

/* -------------------------------------------------------------------------- */
/* Small helpers                                                              */
/* -------------------------------------------------------------------------- */

const UP = new THREE.Vector3(0, 1, 0);
const tmpDir = new THREE.Vector3();

/** Stretch a unit-height (Y) mesh between two points. */
function span(mesh: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
  tmpDir.subVectors(b, a);
  const length = tmpDir.length();
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, tmpDir.divideScalar(length || 1));
  mesh.scale.y = length;
}

class LineBatch {
  readonly object: THREE.LineSegments;
  private readonly positions: Float32Array;
  private cursor = 0;

  constructor(maxSegments: number, color: number, opacity = 1) {
    this.positions = new Float32Array(maxSegments * 6);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage),
    );
    this.object = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }),
    );
    this.object.frustumCulled = false;
  }

  begin(): void {
    this.cursor = 0;
  }

  add(a: THREE.Vector3, b: THREE.Vector3): void {
    a.toArray(this.positions, this.cursor);
    b.toArray(this.positions, this.cursor + 3);
    this.cursor += 6;
  }

  end(): void {
    this.object.geometry.setDrawRange(0, this.cursor / 3);
    this.object.geometry.attributes.position.needsUpdate = true;
  }

  get material(): THREE.LineBasicMaterial {
    return this.object.material as THREE.LineBasicMaterial;
  }
}

/* -------------------------------------------------------------------------- */
/* Suspension lines, risers and brake system                                  */
/* -------------------------------------------------------------------------- */

const ROWS: ReadonlyArray<{ u: number; z: number }> = [
  { u: 0.09, z: -0.055 }, // A
  { u: 0.34, z: 0.0 }, // B
  { u: 0.66, z: 0.055 }, // C
];
const STATIONS = [0.09, 0.22, 0.36, 0.5, 0.64, 0.78];
const BRAKE_STATIONS = [0.2, 0.34, 0.48, 0.62, 0.76, 0.9];

export class ProceduralRigging {
  readonly group = new THREE.Group();
  private readonly mains = new LineBatch(200, 0x20262e, 0.85);
  private readonly brakeLines = [new LineBatch(48, 0xfff1b0), new LineBatch(48, 0xfff1b0)];
  private readonly straps: THREE.Mesh[] = [];
  private readonly pulleys: THREE.Mesh[] = [];
  private readonly riserTops: THREE.Vector3[][] = [[], []];

  constructor(private readonly canopy: ProceduralCanopy) {
    this.group.add(this.mains.object, this.brakeLines[0].object, this.brakeLines[1].object);
    const webbing = new THREE.MeshStandardMaterial({ color: 0x1c2a44, roughness: 0.85 });
    const webbingA = new THREE.MeshStandardMaterial({ color: 0xc8352b, roughness: 0.85 });
    const strapGeometry = new THREE.BoxGeometry(0.012, 1, 0.004);
    const metal = new THREE.MeshStandardMaterial({ color: 0xb9c2cc, metalness: 0.8, roughness: 0.3 });
    const ring = new THREE.TorusGeometry(0.018, 0.005, 6, 14);

    for (let side = 0; side < 2; side++) {
      for (let row = 0; row < 3; row++) {
        const strap = new THREE.Mesh(strapGeometry, row === 0 ? webbingA : webbing);
        this.straps.push(strap);
        this.riserTops[side].push(new THREE.Vector3());
        this.group.add(strap);
      }
      const pulley = new THREE.Mesh(ring, metal);
      this.pulleys.push(pulley);
      this.group.add(pulley);
    }
  }

  /** @param toggles current toggle positions, [left, right], pilot frame */
  update(pose: RigPose, spread: number, toggles: THREE.Vector3[]): void {
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const junction = new THREE.Vector3();
    const carabiner = new THREE.Vector3();
    this.mains.begin();

    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1;
      carabiner.set(sign * 0.23 - pose.weightShift * 0.03, PIVOT.y - sign * pose.weightShift * 0.035, PIVOT.z);

      ROWS.forEach((row, r) => {
        const top = this.riserTops[side][r];
        top.set(
          sign * 0.37 * spread + pose.relativeRoll * 0.18,
          0.19 - sign * pose.relativeRoll * 0.1 - (r === 0 ? pose.speedbar * 0.09 : 0),
          -0.5 + row.z - pose.relativeSurge * 0.15,
        );
        span(this.straps[side * 3 + r], carabiner, top);

        // cascade: riser -> junction -> pairs of attachment points
        for (let i = 0; i < STATIONS.length; i += 2) {
          this.canopy.anchor(sign * STATIONS[i], row.u, pose, a);
          this.canopy.anchor(sign * STATIONS[i + 1], row.u, pose, b);
          junction.addVectors(a, b).multiplyScalar(0.5).lerp(top, 0.42);
          this.mains.add(top, junction);
          this.mains.add(junction, a);
          this.mains.add(junction, b);
        }
      });

      this.updateBrake(side, sign, pose, toggles[side]);
    }
    this.mains.end();
  }

  private updateBrake(side: number, sign: number, pose: RigPose, toggle: THREE.Vector3): void {
    const brake = side === 0 ? pose.brakeLeft : pose.brakeRight;
    const tension = smoothstep(brake, 0.02, 0.3);
    const slack = 1 - tension;
    const batch = this.brakeLines[side];
    batch.begin();

    const pulley = this.pulleys[side].position;
    pulley.copy(this.riserTops[side][2]);
    pulley.y -= 0.075;
    pulley.z += 0.03;

    // trailing edge fan -> junctions -> one main brake line
    const main = new THREE.Vector3();
    const anchors = BRAKE_STATIONS.map((s) =>
      this.canopy.anchor(sign * s, 0.995, pose, new THREE.Vector3()),
    );
    anchors.forEach((p) => main.add(p));
    main.divideScalar(anchors.length).lerp(pulley, 0.45);
    main.z += 0.35 * slack;

    for (let i = 0; i < anchors.length; i += 2) {
      const j = new THREE.Vector3().addVectors(anchors[i], anchors[i + 1]).multiplyScalar(0.5);
      j.lerp(main, 0.55);
      j.z += 0.18 * slack;
      batch.add(anchors[i], j);
      batch.add(anchors[i + 1], j);
      batch.add(j, main);
    }

    // slack lines bow back in the airflow, loaded lines run straight
    const wobble = Math.sin(pose.time * 7 + side * 2) * 0.02 * slack;
    this.sag(batch, main, pulley, new THREE.Vector3(sign * 0.15 * slack, -0.3 * slack, (0.9 + wobble * 6) * slack), 16);
    this.sag(batch, pulley, toggle, new THREE.Vector3(sign * (0.11 * slack + wobble), -0.02 * slack, 0.06 * slack), 14);
    batch.end();

    batch.material.color.setRGB(1, lerp(0.82, 0.62, tension), lerp(0.45, 0.02, tension));
  }

  private sag(batch: LineBatch, from: THREE.Vector3, to: THREE.Vector3, offset: THREE.Vector3, steps: number): void {
    const control = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5).add(offset);
    const curve = new THREE.QuadraticBezierCurve3(from.clone(), control, to.clone());
    const prev = from.clone();
    const next = new THREE.Vector3();
    for (let i = 1; i <= steps; i++) {
      curve.getPoint(i / steps, next);
      batch.add(prev, next);
      prev.copy(next);
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Pilot: lofted anatomy, fabric, gloves, boots and flight deck                */
/* -------------------------------------------------------------------------- */

const UPPER_ARM = 0.3;
const FOREARM = 0.29;
const THIGH_L = 0.44;
const SHIN_L = 0.41;

/** Uniform 1-D Catmull-Rom through control values (u in [0, 1]). */
function catmull1D(values: readonly number[], u: number): number {
  const n = values.length - 1;
  const x = clamp(u, 0, 1) * n;
  const i = Math.min(n - 1, Math.floor(x));
  const t = x - i;
  const p0 = values[Math.max(0, i - 1)];
  const p1 = values[i];
  const p2 = values[i + 1];
  const p3 = values[Math.min(n, i + 2)];
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

/** Two-bone inverse kinematics: returns the mid joint (elbow or knee). */
function solveTwoBone(
  root: THREE.Vector3,
  target: THREE.Vector3,
  l1: number,
  l2: number,
  pole: THREE.Vector3,
  outJoint: THREE.Vector3,
  outEnd: THREE.Vector3,
): void {
  const dir = new THREE.Vector3().subVectors(target, root);
  const dist = clamp(dir.length(), Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.995);
  dir.normalize();
  outEnd.copy(root).addScaledVector(dir, dist);
  const along = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const off = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const bend = pole.clone().addScaledVector(dir, -pole.dot(dir));
  if (bend.lengthSq() < 1e-8) bend.set(0, 1, 0).addScaledVector(dir, -dir.y);
  bend.normalize();
  outJoint.copy(root).addScaledVector(dir, along).addScaledVector(bend, off);
}

interface LoftSection {
  center: THREE.Vector3;
  rx: number;
  ry: number;
  squareness?: number;
}

/**
 * Smooth loft along stations using parallel-transported frames.
 * Cross sections are superellipses: squareness = 2 is an ellipse, higher values
 * approach a rounded rectangle (palms, soles, webbing).
 */
function buildLoftGeometry(
  sections: readonly LoftSection[],
  radial: number,
  closedEnds = true,
): THREE.BufferGeometry {
  const rings = sections.length;
  const cols = radial + 1;
  const vertCount = rings * cols + (closedEnds ? 2 : 0);
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];

  const tangents: THREE.Vector3[] = sections.map((_, i) => {
    const a = sections[Math.max(0, i - 1)].center;
    const b = sections[Math.min(rings - 1, i + 1)].center;
    return new THREE.Vector3().subVectors(b, a).normalize();
  });

  // Parallel transport of the lateral axis so cross sections never twist.
  const lateral: THREE.Vector3[] = [];
  let prevX = new THREE.Vector3(1, 0, 0).addScaledVector(tangents[0], -tangents[0].x).normalize();
  if (prevX.lengthSq() < 0.1) prevX = new THREE.Vector3(0, 0, 1).cross(tangents[0]).normalize();
  for (let i = 0; i < rings; i++) {
    const t = tangents[i];
    const x = prevX.clone().addScaledVector(t, -prevX.dot(t));
    if (x.lengthSq() < 1e-8) x.set(1, 0, 0).addScaledVector(t, -t.x);
    x.normalize();
    lateral.push(x);
    prevX = x;
  }

  const p = new THREE.Vector3();
  const bAxis = new THREE.Vector3();
  for (let i = 0; i < rings; i++) {
    const s = sections[i];
    const t = tangents[i];
    const xa = lateral[i];
    bAxis.crossVectors(t, xa); // xa x b = t (right-handed ring)
    const sq = s.squareness ?? 2;
    const power = 2 / sq;
    for (let j = 0; j <= radial; j++) {
      const angle = (j / radial) * Math.PI * 2;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const px = Math.sign(ca) * Math.pow(Math.abs(ca), power) * s.rx;
      const py = Math.sign(sa) * Math.pow(Math.abs(sa), power) * s.ry;
      p.copy(s.center).addScaledVector(xa, px).addScaledVector(bAxis, py);
      const v = i * cols + j;
      p.toArray(positions, v * 3);
      uvs[v * 2] = j / radial;
      uvs[v * 2 + 1] = i / (rings - 1);
    }
  }

  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  if (closedEnds) {
    const c0 = rings * cols;
    const c1 = c0 + 1;
    sections[0].center.clone().addScaledVector(tangents[0], -Math.min(0.003, sections[0].rx)).toArray(positions, c0 * 3);
    sections[rings - 1].center
      .clone()
      .addScaledVector(tangents[rings - 1], Math.min(0.003, sections[rings - 1].rx))
      .toArray(positions, c1 * 3);
    for (let j = 0; j < radial; j++) {
      indices.push(j, c0, j + 1);
      const a = (rings - 1) * cols + j;
      indices.push(a, a + 1, c1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  weldRingSeams(geometry, rings, radial);
  return geometry;
}

/** Average normals across the duplicated UV seam of a ring loft. */
function weldRingSeams(geometry: THREE.BufferGeometry, rings: number, radial: number): void {
  const n = geometry.getAttribute("normal") as THREE.BufferAttribute;
  const cols = radial + 1;
  for (let i = 0; i < rings; i++) {
    const a = i * cols;
    const b = a + radial;
    const x = n.getX(a) + n.getX(b);
    const y = n.getY(a) + n.getY(b);
    const z = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l);
    n.setXYZ(b, x / l, y / l, z / l);
  }
  n.needsUpdate = true;
}

interface ColoredPart {
  geometry: THREE.BufferGeometry;
  color?: THREE.Color | ((p: THREE.Vector3) => THREE.Color);
  matrix?: THREE.Matrix4;
}

/** Merge many coloured sub-meshes into one vertex-coloured buffer geometry. */
function mergeParts(parts: readonly ColoredPart[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const v = new THREE.Vector3();
  const c = new THREE.Color();

  for (const part of parts) {
    let g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    if (part.matrix) g.applyMatrix4(part.matrix);
    const p = g.getAttribute("position") as THREE.BufferAttribute;
    const n = g.getAttribute("normal") as THREE.BufferAttribute;
    const u = g.getAttribute("uv") as THREE.BufferAttribute | undefined;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      pos.push(v.x, v.y, v.z);
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
      if (part.color !== undefined) {
        if (typeof part.color === "function") c.copy(part.color(v));
        else c.copy(part.color);
      } else {
        const vc = g.getAttribute("color") as THREE.BufferAttribute | undefined;
        if (vc) c.fromBufferAttribute(vc, i);
        else c.setRGB(1, 1, 1);
      }
      col.push(c.r, c.g, c.b);
    }
    part.geometry.dispose();
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  merged.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  merged.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return merged;
}

function placement(pos: THREE.Vector3, rotation?: THREE.Euler, scale?: THREE.Vector3): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  m.compose(pos, new THREE.Quaternion().setFromEuler(rotation ?? new THREE.Euler()), scale ?? new THREE.Vector3(1, 1, 1));
  return m;
}

/** Procedural fabric weave or leather grain bump texture. */
function makeBumpTexture(kind: "weave" | "grain"): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      let v = 128;
      if (kind === "weave") {
        const warp = (x % 3) - 1;
        const weft = (y % 3) - 1;
        v = 128 + (warp + weft) * 6 + (Math.random() - 0.5) * 30;
      } else {
        v = 128 + (Math.sin(x * 1.7 + Math.sin(y * 0.9)) * Math.cos(y * 1.3)) * 24 + (Math.random() - 0.5) * 44;
      }
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

/**
 * A limb sleeve / trouser mesh whose smooth geometry is refitted every frame
 * to a Catmull-Rom curve through its joint positions.
 */
class DynamicLimb {
  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly curve: THREE.CatmullRomCurve3;
  private readonly rings: number;
  private readonly radial: number;
  private readonly bandAmp: Float32Array;

  constructor(
    samples: number,
    radial: number,
    private readonly paint: (out: THREE.Color, u: number, angle: number, local: THREE.Vector3) => void,
    material: THREE.Material,
    private readonly folds: readonly [number, number, number][] = [],
  ) {
    this.rings = samples;
    this.radial = radial;
    this.bandAmp = new Float32Array(samples);
    const sections: LoftSection[] = Array.from({ length: samples }, (_, i) => ({
      center: new THREE.Vector3(0, -i * 0.02, 0),
      rx: 0.06,
      ry: 0.06,
    }));
    this.geometry = buildLoftGeometry(sections, radial);
    (this.geometry.getAttribute("position") as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute(
      "color",
      new THREE.BufferAttribute(new Float32Array(this.geometry.getAttribute("position").count * 3), 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 10);
    this.curve = new THREE.CatmullRomCurve3(
      Array.from({ length: 5 }, () => new THREE.Vector3()),
      false,
      "centripetal",
    );
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }

  update(
    controls: readonly THREE.Vector3[],
    profile: (u: number) => { rx: number; ry: number; sq?: number; ox?: number; oy?: number },
  ): void {
    const cp = this.curve.points;
    const last = controls.length - 1;
    for (let i = 0; i < cp.length; i++) {
      const u = i / (cp.length - 1);
      const x = u * last;
      const idx = Math.min(last - 1, Math.floor(x));
      cp[i].lerpVectors(controls[idx], controls[idx + 1], x - idx);
    }
    this.curve.updateArcLengths();

    for (let i = 0; i < this.rings; i++) {
      const u = i / (this.rings - 1);
      let amp = 0;
      for (const [c, w, a] of this.folds) {
        const d = (u - c) / w;
        amp += a * Math.exp(-d * d);
      }
      this.bandAmp[i] = amp;
    }

    const pos = this.geometry.getAttribute("position") as THREE.BufferAttribute;
    const col = this.geometry.getAttribute("color") as THREE.BufferAttribute;
    const pa = pos.array as Float32Array;
    const ca = col.array as Float32Array;
    const cols = this.radial + 1;
    const pt = new THREE.Vector3();
    const t = new THREE.Vector3();
    const xa = new THREE.Vector3();
    const prevX = new THREE.Vector3();
    const xb = new THREE.Vector3();
    const p = new THREE.Vector3();
    const c = new THREE.Color();

    for (let i = 0; i < this.rings; i++) {
      const u = i / (this.rings - 1);
      this.curve.getPointAt(u, pt);
      this.curve.getTangentAt(u, t);
      if (i === 0) {
        xa.set(1, 0, 0).addScaledVector(t, -t.x);
        if (xa.lengthSq() < 1e-5) xa.set(0, 0, 1).addScaledVector(t, -t.z);
        xa.normalize();
      } else {
        xa.copy(prevX).addScaledVector(t, -prevX.dot(t)).normalize();
      }
      prevX.copy(xa);
      xb.crossVectors(t, xa);
      const r = profile(u);
      const power = 2 / (r.sq ?? 2);
      const amp = this.bandAmp[i];

      for (let j = 0; j <= this.radial; j++) {
        const angle = (j / this.radial) * Math.PI * 2;
        // diagonal cloth wrinkles varying around the limb
        const w =
          amp *
          (Math.sin(u * 118 + angle * 2.3) * 0.6 + Math.cos(u * 173 - angle * 3.1) * 0.4);
        const rr = 1 + w;
        const ca1 = Math.cos(angle);
        const sa = Math.sin(angle);
        const px = Math.sign(ca1) * Math.pow(Math.abs(ca1), power) * r.rx * rr;
        const py = Math.sign(sa) * Math.pow(Math.abs(sa), power) * r.ry * rr;
        p.copy(pt).addScaledVector(xa, px + (r.ox ?? 0)).addScaledVector(xb, py + (r.oy ?? 0));
        const idx = i * cols + j;
        pa[idx * 3] = p.x;
        pa[idx * 3 + 1] = p.y;
        pa[idx * 3 + 2] = p.z;
        this.paint(c, u, angle, p);
        ca[idx * 3] = c.r;
        ca[idx * 3 + 1] = c.g;
        ca[idx * 3 + 2] = c.b;
      }
    }
    const base = this.rings * cols;
    this.curve.getPointAt(0, pt);
    pt.toArray(pa, base * 3);
    this.paint(c, 0, 0, pt);
    ca[base * 3] = c.r;
    ca[base * 3 + 1] = c.g;
    ca[base * 3 + 2] = c.b;
    this.curve.getPointAt(1, pt);
    pt.toArray(pa, (base + 1) * 3);
    this.paint(c, 1, 0, pt);
    ca[(base + 1) * 3] = c.r;
    ca[(base + 1) * 3 + 1] = c.g;
    ca[(base + 1) * 3 + 2] = c.b;

    pos.needsUpdate = true;
    col.needsUpdate = true;
    this.geometry.computeVertexNormals();
    weldRingSeams(this.geometry, this.rings, this.radial);
  }
}

/* --- Boot parameters (ankle local frame: -Z toe, +Y up, sole bottom y=-0.105) --- */

const BOOT_Z0 = 0.066;
const BOOT_Z1 = -0.212; // 27.8 cm foot length, linear in u so lofts never bunch
const BOOT_SQ = 3.1;
// 11 control values at uniform u = 0, 0.1 ... 1.0 along boot length
const BOOT_W = [0.018, 0.038, 0.046, 0.049, 0.051, 0.053, 0.054, 0.054, 0.053, 0.052, 0.05];
const BOOT_H = [0.06, 0.105, 0.128, 0.12, 0.106, 0.094, 0.078, 0.064, 0.05, 0.046, 0.044]; // upper height above welt

interface BootDims {
  z: number;
  w: number;
  yb: number;
  yt: number;
}

function bootDims(u: number, out: BootDims): void {
  out.z = lerp(BOOT_Z0, BOOT_Z1, u);
  // round plan-view toe cap over the last 4.5 cm
  const tTip = clamp((u - 0.84) / 0.16, 0, 1);
  const roundW = u > 0.84 ? Math.sqrt(Math.max(0, 1 - tTip * tTip)) : 1;
  out.w = Math.max(0.0012, catmull1D(BOOT_W, u) * 1.08 * roundW);
  out.yb = -0.084 + 0.013 * smoothstep(u, 0.8, 1); // toe spring
  out.yt = out.yb + catmull1D(BOOT_H, u) * (0.55 + 0.45 * roundW);
}

/** Throat channel depth along the instep where laces bridge over the tongue. */
function bootThroatDrop(x: number, z: number): number {
  const along = smoothstep(z, -0.11, -0.084) * (1 - smoothstep(z, -0.004, 0.024));
  const lateral = 1 - smoothstep(Math.abs(x), 0.01, 0.024);
  return 0.007 * along * lateral;
}

function bootDimsAtZ(z: number, out: BootDims): void {
  bootDims(clamp((BOOT_Z0 - z) / (BOOT_Z0 - BOOT_Z1), 0, 1), out);
  out.z = z;
}

/** Smooth un-depressed leather surface height at (x, z). */
function bootRawTop(x: number, z: number): number {
  const d = { z: 0, w: 1, yb: 0, yt: 0 };
  bootDimsAtZ(z, d);
  const ratio = clamp(Math.abs(x) / d.w, 0, 0.999);
  const half = (d.yt - d.yb) / 2;
  return (d.yb + d.yt) / 2 + half * Math.pow(1 - Math.pow(ratio, BOOT_SQ), 1 / BOOT_SQ);
}

function buildBootUpper(): THREE.BufferGeometry {
  const count = 72;
  const s: BootDims = { z: 0, w: 0, yb: 0, yt: 0 };
  const sections: LoftSection[] = [];
  for (let i = 0; i < count; i++) {
    const u = 0.5 - 0.5 * Math.cos((i / (count - 1)) * Math.PI);
    bootDims(u, s);
    sections.push({
      center: new THREE.Vector3(0, (s.yb + s.yt) / 2, s.z),
      rx: s.w,
      ry: (s.yt - s.yb) / 2,
      squareness: BOOT_SQ,
    });
  }
  const g = buildLoftGeometry(sections, 36);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const cols = 37;
  // carve the throat channel into the upper instep
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    for (let j = 0; j <= cols - 1; j++) {
      const v = i * cols + j;
      const y = pos.getY(v);
      const x = pos.getX(v);
      const topWeight = smoothstep(y, sec.center.y, sec.center.y + sec.ry * 0.35);
      pos.setY(v, y - bootThroatDrop(x, sec.center.z) * topWeight);
    }
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  weldRingSeams(g, sections.length, 36);

  const leather = new THREE.Color(0x7a5234);
  const suede = new THREE.Color(0x684226);
  const darkLeather = new THREE.Color(0x4d311d);
  const randColor = new THREE.Color(0x332922);
  const tongueDark = new THREE.Color(0x1e1915);
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    const yb = sec.center.y - sec.ry;
    const yt = sec.center.y + sec.ry;
    for (let j = 0; j < cols; j++) {
      const v = i * cols + j;
      const x = pos.getX(v);
      const y = pos.getY(v);
      const z = pos.getZ(v);
      const hNorm = clamp((y - yb) / Math.max(0.004, yt - yb), 0, 1); // 0 at sole, 1 at instep top
      // base: suede on side panels, leather on toe box
      c.copy(leather).lerp(suede, smoothstep(Math.abs(x), 0.028, 0.045) * 0.55);
      // darker oiled leather heel counter and toe cap
      c.lerp(darkLeather, (1 - smoothstep(z, 0.024, 0.04)) * 0.85);
      c.lerp(darkLeather, smoothstep(z, -0.14, -0.165) * 0.7);
      // clean rubber rand / mudguard along the bottom, rising over the toe bumper
      const randTop = 0.26 + 0.18 * smoothstep(z, -0.13, -0.2);
      const randMask = 1 - smoothstep(hNorm, randTop - 0.025, randTop + 0.025);
      c.lerp(randColor, randMask);
      // inside the recessed throat channel tint darker
      const inChannel = bootThroatDrop(x, z) / 0.007;
      c.lerp(tongueDark, inChannel * 0.5);
      colors[v * 3] = c.r;
      colors[v * 3 + 1] = c.g;
      colors[v * 3 + 2] = c.b;
    }
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

function buildLoftColored(
  sections: LoftSection[],
  radial: number,
  paint: (c: THREE.Color, u: number, angle: number, p: THREE.Vector3, s: LoftSection) => void,
  closedEnds = true,
): THREE.BufferGeometry {
  const g = buildLoftGeometry(sections, radial, closedEnds);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const cols = radial + 1;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < sections.length; i++) {
    const u = i / (sections.length - 1);
    for (let j = 0; j <= radial; j++) {
      const v = i * cols + j;
      const p = new THREE.Vector3(pos.getX(v), pos.getY(v), pos.getZ(v));
      paint(c, u, (j / radial) * Math.PI * 2, p, sections[i]);
      colors[v * 3] = c.r;
      colors[v * 3 + 1] = c.g;
      colors[v * 3 + 2] = c.b;
    }
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

function buildBootSole(): THREE.BufferGeometry {
  const count = 64;
  const s: BootDims = { z: 0, w: 0, yb: 0, yt: 0 };
  const sections: LoftSection[] = [];
  for (let i = 0; i < count; i++) {
    const u = 0.5 - 0.5 * Math.cos((i / (count - 1)) * Math.PI);
    bootDims(u, s);
    const bottom = -0.105 + 0.011 * smoothstep(u, 0.86, 1) + 0.004 * (1 - smoothstep(u, 0, 0.05));
    const top = Math.max(bottom + 0.006, s.yb + 0.003);
    sections.push({
      center: new THREE.Vector3(0, (bottom + top) / 2, s.z),
      rx: s.w * 1.08 + 0.0015,
      ry: (top - bottom) / 2,
      squareness: 4.5,
    });
  }
  const foam = new THREE.Color(0xe6dfd0);
  const outsole = new THREE.Color(0x202226);
  const welt = new THREE.Color(0x8d8270);
  const parts: ColoredPart[] = [
    {
      geometry: buildLoftColored(sections, 36, (c, u, _a, p, sec) => {
        const lift = 0.011 * smoothstep(u, 0.86, 1);
        if (p.y < -0.098 + lift) c.copy(outsole);
        else if (Math.abs(p.y - (sec.center.y + sec.ry * 0.72)) < 0.0016) c.copy(welt);
        else c.copy(foam);
      }),
    },
  ];

  for (let row = 0; row < 11; row++) {
    const z = 0.04 - row * 0.019;
    const taper = z < -0.14 ? Math.max(0.4, 1 - ((Math.abs(z + 0.14) / 0.068) ** 2)) : 1;
    for (const side of [-1, 1]) {
      const lug = new THREE.BoxGeometry(0.024 * taper, 0.007, 0.011);
      parts.push({
        geometry: lug,
        color: outsole,
        matrix: placement(new THREE.Vector3(side * 0.024 * taper, -0.107, z), new THREE.Euler(0, side * 0.38, 0)),
      });
    }
  }
  return mergeParts(parts);
}

function buildBootLacesAndTrim(): { laces: THREE.BufferGeometry; trim: THREE.BufferGeometry; tongue: THREE.BufferGeometry } {
  const laceParts: ColoredPart[] = [];
  const trimParts: ColoredPart[] = [];
  const zs = [-0.008, -0.023, -0.038, -0.053, -0.068, -0.082];
  const metal = new THREE.Color(0x4c515a);
  const laceColor = new THREE.Color(0xe6dcc6);

  const eyeletPos = (x: number, z: number): THREE.Vector3 =>
    new THREE.Vector3(x, bootRawTop(x, z) + 0.0005, z);

  zs.forEach((z, k) => {
    const xe = 0.0285 - k * 0.0005;
    for (const side of [-1, 1]) {
      const p = eyeletPos(side * xe, z);
      const ring = new THREE.TorusGeometry(0.0036, 0.0013, 8, 14);
      const normal = new THREE.Vector3(side * 0.5, 1, 0.3).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
      trimParts.push({
        geometry: ring,
        color: metal,
        matrix: new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)),
      });
    }
  });

  // Laces bridge across the throat channel over the tongue (use raw leather profile)
  const laceCurve = (x0: number, z0: number, x1: number, z1: number, arch: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const x = lerp(x0, x1, t);
      const z = lerp(z0, z1, t);
      const y = bootRawTop(x, z) + 0.0048 + Math.sin(t * Math.PI) * arch;
      pts.push(new THREE.Vector3(x, y, z));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.0019, 7, false);
  };

  laceParts.push({ geometry: laceCurve(-0.028, zs[0], 0.028, zs[0], 0.001), color: laceColor });
  for (let k = 0; k < zs.length - 1; k++) {
    const xe0 = 0.0285 - k * 0.0005;
    const xe1 = 0.0285 - (k + 1) * 0.0005;
    laceParts.push({ geometry: laceCurve(-xe0, zs[k], xe1, zs[k + 1], 0.0025), color: laceColor });
    laceParts.push({ geometry: laceCurve(xe0, zs[k], -xe1, zs[k + 1], 0.0042), color: laceColor });
  }
  // small neat bow at top of laces
  const knotP = new THREE.Vector3(0, bootRawTop(0, zs[0]) + 0.008, zs[0] + 0.004);
  laceParts.push({
    geometry: new THREE.SphereGeometry(0.0038, 10, 8),
    color: laceColor,
    matrix: placement(knotP, undefined, new THREE.Vector3(1.2, 0.85, 1)),
  });
  for (const side of [-1, 1]) {
    laceParts.push({
      geometry: new THREE.TorusGeometry(0.007, 0.0018, 8, 16),
      color: laceColor,
      matrix: placement(
        knotP.clone().add(new THREE.Vector3(side * 0.008, 0, 0.006)),
        new THREE.Euler(1.2, side * 0.4, side * 0.35),
        new THREE.Vector3(1.2, 0.65, 1),
      ),
    });
  }

  // Tongue fills the recessed throat under the laces and peeks slightly at the top
  const tongueSections: LoftSection[] = [];
  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const z = lerp(0.032, -0.088, t);
    // top pokes slightly above the throat up near ankle, end tucks into vamp
    const pinch = i === 0 || i === 23 ? 0.55 : Math.sin(Math.PI * (0.16 + 0.72 * t));
    const width = 0.017 * (0.65 + 0.35 * pinch);
    const topY = lerp(bootRawTop(0, z) + 0.004, bootRawTop(0, z) - 0.0018, smoothstep(z, 0.028, 0.004));
    tongueSections.push({
      center: new THREE.Vector3(0, topY - 0.0045, z),
      rx: width,
      ry: 0.0045,
      squareness: 2.6,
    });
  }
  const tongue = buildLoftColored(tongueSections, 20, (c, u) => c.setHex(u < 0.1 ? 0x2c3038 : 0x363b44));

  return { laces: mergeParts(laceParts), trim: mergeParts(trimParts), tongue };
}

const standardSmooth = (color: number, roughness = 0.85, metalness = 0): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });

export class ProceduralPilot {
  readonly group = new THREE.Group();
  /** brake-line attachment point on each toggle loop [left, right], pilot frame */
  readonly toggles = [new THREE.Vector3(), new THREE.Vector3()];

  private readonly hands: THREE.Group[] = [];
  private readonly sleeves: DynamicLimb[] = [];
  private readonly trousers: DynamicLimb[] = [];
  private readonly boots: THREE.Group[] = [];
  private readonly torso: THREE.Mesh;
  private readonly deck: THREE.Group;

  private readonly screen: HTMLCanvasElement;
  private readonly screenTexture: THREE.CanvasTexture;
  private readonly bumpTextures: THREE.CanvasTexture[] = [];

  constructor() {
    const weave = makeBumpTexture("weave");
    const grain = makeBumpTexture("grain");
    this.bumpTextures.push(weave, grain);

    const sleeveMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      bumpMap: weave,
      bumpScale: 0.0015,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.93,
      bumpMap: weave,
      bumpScale: 0.0018,
    });
    const bootUpperMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
      bumpMap: grain,
      bumpScale: 0.0014,
    });
    const bootSoleMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    const gloveMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      bumpMap: grain,
      bumpScale: 0.0012,
    });
    const laceMat = standardSmooth(0xd8ceb4, 0.88);
    const tongueMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      bumpMap: weave,
      bumpScale: 0.0015,
    });
    const metalMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.78,
    });
    const torsoMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.86,
      bumpMap: weave,
      bumpScale: 0.0015,
    });

    const bootUpperGeo = buildBootUpper();
    const bootSoleGeo = buildBootSole();
    const bootExtras = buildBootLacesAndTrim();
    const collarGeo = mergeParts([
      {
        geometry: new THREE.TorusGeometry(0.042, 0.01, 12, 32),
        color: new THREE.Color(0x4f3320),
      },
    ]);

    for (const side of [-1, 1]) {
      const outer = side < 0 ? Math.PI : 0; // outer leg side in loft angle
      const sleeve = new DynamicLimb(
        30,
        24,
        (out, u, angle) => {
          out.setHex(0x286d89);
          out.lerp(new THREE.Color(0x1f556e), (1 - smoothstep(u, 0.06, 0.22)) * 0.7);
          out.lerp(new THREE.Color(0x1e546d), Math.exp(-(((u - 0.45) / 0.085) ** 2)) * 0.5);
          const seam = Math.exp(-(((angle - Math.PI * 0.5) / 0.09) ** 2));
          out.multiplyScalar(1 - seam * 0.2);
        },
        sleeveMat,
        [
          [0.15, 0.06, 0.03],
          [0.44, 0.08, 0.055],
          [0.88, 0.06, 0.11],
        ],
      );
      this.sleeves.push(sleeve);
      this.group.add(sleeve.mesh);

      const trouser = new DynamicLimb(
        36,
        28,
        (out, u, angle) => {
          out.setHex(0x7f745b); // khaki-tan cotton hiking trousers
          out.lerp(new THREE.Color(0x675d49), (1 - smoothstep(u, 0.06, 0.2)) * 0.4);
          out.lerp(new THREE.Color(0x655b48), Math.exp(-(((u - 0.47) / 0.08) ** 2)) * 0.55);
          // soft crease shading that follows cloth folds
          out.multiplyScalar(0.95 + 0.07 * Math.sin(u * 118 + angle * 2.3));
          // cargo pocket body and flap on outer thigh
          const outerAlign = Math.cos(angle - outer);
          if (u > 0.23 && u < 0.41 && outerAlign > 0.08) {
            const edge = u < 0.24 || u > 0.398 || outerAlign < 0.15 ? 1 : 0;
            out.lerp(new THREE.Color(0x928668), 0.75);
            if (edge) out.setHex(0x5b523f); // stitched pocket seam
            if (u > 0.255 && u < 0.275) out.setHex(0x5e5442); // flap line
            if (u > 0.305 && u < 0.325 && Math.abs(outerAlign - 0.55) < 0.06) out.setHex(0x3b362d); // button
          }
          // harness leg-strap webbing
          if (u > 0.125 && u < 0.165) out.setHex(0x1d2026);
          if (u > 0.121 && u <= 0.125) out.setHex(0x9b9074);
          out.lerp(new THREE.Color(0x695f4b), smoothstep(u, 0.9, 0.97) * 0.65);
        },
        pantsMat,
        [
          [0.2, 0.07, 0.03],
          [0.47, 0.095, 0.05],
          [0.86, 0.08, 0.08],
        ],
      );
      this.trousers.push(trouser);
      this.group.add(trouser.mesh);

      const boot = new THREE.Group();
      boot.add(
        new THREE.Mesh(bootUpperGeo, bootUpperMat),
        new THREE.Mesh(bootSoleGeo, bootSoleMat),
        new THREE.Mesh(bootExtras.laces, laceMat),
        new THREE.Mesh(bootExtras.trim, metalMat),
        new THREE.Mesh(bootExtras.tongue, tongueMat),
      );
      const collar = new THREE.Mesh(collarGeo, bootUpperMat);
      collar.rotation.x = Math.PI / 2 + 0.16;
      collar.position.set(0, 0.035, 0.022);
      collar.scale.set(1.02, 1, 1.12);
      boot.add(collar);
      boot.traverse((o) => (o.frustumCulled = false));
      this.boots.push(boot);
      this.group.add(boot);

      const hand = this.buildGlove(side, gloveMat);
      this.hands.push(hand);
      this.group.add(hand);
    }

    this.torso = this.buildTorsoAndHarness(torsoMat, pantsMat);
    this.group.add(this.torso);

    this.screen = document.createElement("canvas");
    this.screen.width = 320;
    this.screen.height = 200;
    this.screenTexture = new THREE.CanvasTexture(this.screen);
    this.screenTexture.colorSpace = THREE.SRGBColorSpace;
    this.screenTexture.anisotropy = 4;
    this.deck = this.buildFlightDeck();
    this.group.add(this.deck);
  }

  private buildGlove(side: number, gloveMat: THREE.Material): THREE.Group {
    const hand = new THREE.Group();
    // hand local frame: origin = wrist joint, +Y = wrist->knuckles, +Z = back of hand
    const thumbSign = -side;

    const yList = [-0.022, 0.0, 0.028, 0.055, 0.076, 0.087];
    const wList = [0.03, 0.035, 0.042, 0.043, 0.041, 0.032];
    const tList = [0.021, 0.023, 0.021, 0.019, 0.017, 0.012];
    const palmSections: LoftSection[] = [];
    for (let i = 0; i < 26; i++) {
      const u = i / 25;
      palmSections.push({
        center: new THREE.Vector3(0, catmull1D(yList, u), 0.003),
        rx: catmull1D(wList, u),
        ry: catmull1D(tList, u),
        squareness: 2.6,
      });
    }

    const charcoal = new THREE.Color(0x2e333d);
    const suede = new THREE.Color(0x4c443b);
    const rubber = new THREE.Color(0x171920);
    const orange = new THREE.Color(0xcf522d);

    const parts: ColoredPart[] = [
      {
        geometry: buildLoftColored(palmSections, 30, (c, _u, _a, p, s) => {
          const palmar = 1 - smoothstep(p.z, s.center.z - 0.013, s.center.z - 0.004);
          c.copy(charcoal).lerp(suede, palmar);
        }),
      },
    ];

    // Fingers wrap the toggle bar along local X centred at (y=0.08, z=-0.029)
    const fingerX = [0.03, 0.01, -0.01, -0.03].map((v) => v * thumbSign);
    const knuckleY = [0.079, 0.083, 0.081, 0.074];
    const baseR = [0.0095, 0.0101, 0.0096, 0.0084];

    fingerX.forEach((fx, f) => {
      const curve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(fx, knuckleY[f] - 0.02, 0.008),
          new THREE.Vector3(fx, knuckleY[f], 0.004),
          new THREE.Vector3(fx, 0.099, -0.017),
          new THREE.Vector3(fx, 0.091, -0.046),
          new THREE.Vector3(fx, 0.07, -0.041),
        ],
        false,
        "centripetal",
      );
      const sections: LoftSection[] = [];
      for (let i = 0; i < 28; i++) {
        const u = i / 27;
        const tip = u > 0.76 ? 0.28 + 0.72 * Math.cos(((u - 0.76) / 0.24) * Math.PI * 0.5) : 1;
        const r = lerp(baseR[f], baseR[f] * 0.85, u) * (1 + 0.04 * Math.sin(u * 19)) * tip;
        sections.push({
          center: curve.getPoint(u),
          rx: r,
          ry: r * 0.94,
          squareness: 2.2,
        });
      }
      parts.push({
        geometry: buildLoftColored(sections, 16, (c, u) => {
          c.copy(charcoal).lerp(suede, smoothstep(u, 0.45, 0.8) * 0.6);
          const crease = Math.exp(-(((u - 0.38) / 0.028) ** 2)) + Math.exp(-(((u - 0.64) / 0.026) ** 2));
          c.multiplyScalar(1 - crease * 0.25);
        }),
      });
    });

    // Thumb resting along the radial side, pad sitting on the inner top of the toggle
    const thumbCurve = new THREE.CatmullRomCurve3(
      [
        new THREE.Vector3(thumbSign * 0.028, 0.022, 0.004),
        new THREE.Vector3(thumbSign * 0.043, 0.042, 0.0),
        new THREE.Vector3(thumbSign * 0.036, 0.068, -0.016),
        new THREE.Vector3(thumbSign * 0.02, 0.088, -0.024),
      ],
      false,
      "centripetal",
    );
    const thumbSections: LoftSection[] = [];
    for (let i = 0; i < 24; i++) {
      const u = i / 23;
      const tip = u > 0.76 ? 0.3 + 0.7 * Math.cos(((u - 0.76) / 0.24) * Math.PI * 0.5) : 1;
      const r = lerp(0.014, 0.0098, u) * tip;
      thumbSections.push({ center: thumbCurve.getPoint(u), rx: r, ry: r * 0.94, squareness: 2.3 });
    }
    parts.push({
      geometry: buildLoftColored(thumbSections, 16, (c, u) => c.copy(charcoal).lerp(suede, smoothstep(u, 0.5, 0.85) * 0.4)),
    });

    // Low-profile knuckle protector shield on back of hand (+Z)
    const shieldSections: LoftSection[] = [];
    for (let i = 0; i < 16; i++) {
      const u = i / 15;
      const shape = Math.sin(Math.PI * (0.1 + 0.82 * u));
      shieldSections.push({
        center: new THREE.Vector3(0, lerp(0.034, 0.081, u), 0.0185),
        rx: Math.max(0.003, shape * 0.029),
        ry: Math.max(0.0015, shape * 0.005),
        squareness: 2.8,
      });
    }
    parts.push({
      geometry: buildLoftColored(shieldSections, 20, (c, u) => {
        c.copy(rubber);
        if (u > 0.42 && u < 0.5) c.copy(orange); // single small accent bar
      }),
    });

    // Slim glove gauntlet wrapping up the forearm from y=-0.052 to wrist
    const cuffSections: LoftSection[] = [];
    for (let i = 0; i < 16; i++) {
      const u = i / 15;
      cuffSections.push({
        center: new THREE.Vector3(0, lerp(-0.052, 0.006, u), 0),
        rx: lerp(0.04, 0.034, u),
        ry: lerp(0.034, 0.027, u),
        squareness: 2.4,
      });
    }
    parts.push({
      geometry: buildLoftColored(cuffSections, 24, (c, u) => {
        c.setHex(0x232831);
        if (u < 0.13) c.setHex(0x171a21);
      }),
    });
    // small wrist logo badge on back of gauntlet
    parts.push({
      geometry: new THREE.SphereGeometry(0.011, 12, 8),
      color: orange,
      matrix: placement(new THREE.Vector3(0, -0.024, 0.027), undefined, new THREE.Vector3(1.1, 0.7, 0.22)),
    });

    const gloveMesh = new THREE.Mesh(mergeParts(parts), gloveMat);
    gloveMesh.frustumCulled = false;
    hand.add(gloveMesh);

    // Toggle handle bar along local X at (0, 0.08, -0.029)
    const barGeo = new THREE.CylinderGeometry(0.0102, 0.0102, 0.088, 20);
    barGeo.rotateZ(Math.PI / 2);
    const barParts: ColoredPart[] = [{ geometry: barGeo, color: rubber }];
    for (const sx of [-1, 1]) {
      barParts.push({
        geometry: new THREE.SphereGeometry(0.0104, 12, 10),
        color: charcoal,
        matrix: placement(new THREE.Vector3(sx * 0.044, 0, 0), undefined, new THREE.Vector3(0.65, 1, 1)),
      });
      for (let r = 0; r < 3; r++) {
        const ring = new THREE.TorusGeometry(0.0103, 0.0011, 6, 20);
        ring.rotateY(Math.PI / 2);
        barParts.push({
          geometry: ring,
          color: new THREE.Color(0x30343d),
          matrix: placement(new THREE.Vector3(sx * (0.014 + r * 0.011), 0, 0)),
        });
      }
    }
    const barMesh = new THREE.Mesh(mergeParts(barParts), gloveMat);
    barMesh.position.set(0, 0.08, -0.029);
    barMesh.frustumCulled = false;
    hand.add(barMesh);

    // Close-fitting webbing loop hugging the knuckle arch
    const strapParts: ColoredPart[] = [];
    const webbing = new THREE.Color(0x262a33);
    for (const sx of [-1, 1]) {
      const curve = new THREE.CatmullRomCurve3(
        [
          new THREE.Vector3(sx * 0.045, 0.08, -0.028),
          new THREE.Vector3(sx * 0.047, 0.088, -0.004),
          new THREE.Vector3(sx * 0.022, 0.088, 0.022),
          new THREE.Vector3(0, 0.088, 0.028),
        ],
        false,
        "centripetal",
      );
      const sections: LoftSection[] = [];
      for (let i = 0; i < 20; i++) {
        sections.push({ center: curve.getPoint(i / 19), rx: 0.006, ry: 0.0014, squareness: 3 });
      }
      strapParts.push({ geometry: buildLoftColored(sections, 8, (c) => c.copy(webbing)) });
    }
    const straps = new THREE.Mesh(mergeParts(strapParts), gloveMat);
    straps.frustumCulled = false;
    hand.add(straps);
    const ringMesh = new THREE.Mesh(
      mergeParts([
        {
          geometry: new THREE.TorusGeometry(0.0048, 0.0016, 8, 16),
          color: new THREE.Color(0x3d434e),
        },
      ]),
      gloveMat,
    );
    ringMesh.position.set(0, 0.089, 0.028);
    ringMesh.frustumCulled = false;
    hand.add(ringMesh);

    return hand;
  }

  private buildTorsoAndHarness(material: THREE.Material, pantsMat: THREE.Material): THREE.Mesh {
    // Sitting proportions: eye ~0.20 m above shoulders, ~0.78 m above seat bottom
    const centers = [
      new THREE.Vector3(0, -0.79, 0.08),
      new THREE.Vector3(0, -0.7, 0.07),
      new THREE.Vector3(0, -0.56, 0.08),
      new THREE.Vector3(0, -0.38, 0.1),
      new THREE.Vector3(0, -0.23, 0.12),
      new THREE.Vector3(0, -0.14, 0.12),
    ];
    const rx = [0.145, 0.152, 0.158, 0.172, 0.176, 0.095];
    const ry = [0.105, 0.11, 0.112, 0.116, 0.11, 0.07];
    const curve = new THREE.CatmullRomCurve3(centers, false, "centripetal");
    const sections: LoftSection[] = [];
    for (let i = 0; i < 28; i++) {
      const u = i / 27;
      sections.push({
        center: curve.getPoint(u),
        rx: catmull1D(rx, u),
        ry: catmull1D(ry, u),
        squareness: 2.4,
      });
    }
    const geometry = buildLoftColored(sections, 32, (c, u, angle) => {
      c.setHex(0x286d89);
      const sy = Math.sin(angle); // +1 faces forward (-Z)
      if (sy > 0.2) c.lerp(new THREE.Color(0x226079), 0.25);
      if (sy > 0.95) c.setHex(0x163240); // zip placket
      if (u > 0.92) c.setHex(0x1d4a5d); // collar fleece
      if (u < 0.08) c.setHex(0x1d5369); // jacket hem
    });
    const torso = new THREE.Mesh(geometry, material);
    torso.frustumCulled = false;

    // Trousers pelvis bridging both thighs into one pair of pants
    const pelvisCurve = new THREE.CatmullRomCurve3(
      [new THREE.Vector3(0, -0.83, 0.08), new THREE.Vector3(0, -0.75, 0.075), new THREE.Vector3(0, -0.66, 0.075)],
      false,
      "centripetal",
    );
    const pelvisSections: LoftSection[] = [];
    for (let i = 0; i < 18; i++) {
      const u = i / 17;
      const w = catmull1D([0.12, 0.158, 0.156, 0.142], u);
      const d = catmull1D([0.09, 0.118, 0.116, 0.102], u);
      pelvisSections.push({
        center: pelvisCurve.getPoint(u),
        rx: w,
        ry: d,
        squareness: 2.5,
      });
    }
    const pelvis = new THREE.Mesh(
      buildLoftColored(pelvisSections, 28, (c, u) => {
        c.setHex(0x7f745b).lerp(new THREE.Color(0x695f4b), smoothstep(u, 0.85, 1) * 0.3);
      }),
      pantsMat,
    );
    pelvis.frustumCulled = false;
    pelvis.userData.pelvis = true;
    this.group.add(pelvis);

    const harnessMat = standardSmooth(0x1a1d24, 0.9);
    const metal = new THREE.MeshStandardMaterial({ color: 0xc0c8d2, metalness: 0.85, roughness: 0.25 });
    const harness = new THREE.Group();
    // compact padded harness seat under the buttocks

    for (const side of [-1, 1]) {
      const carabiner = new THREE.Vector3(side * 0.23, -0.5, -0.12); // matches riser attachment
      const strapPaths = [
        [new THREE.Vector3(side * 0.11, -0.2, 0.12), new THREE.Vector3(side * 0.17, -0.34, 0.01), carabiner],
        [new THREE.Vector3(side * 0.13, -0.74, 0.06), new THREE.Vector3(side * 0.185, -0.62, -0.04), carabiner],
      ];
      for (const pts of strapPaths) {
        const c = new THREE.CatmullRomCurve3(pts);
        const s: LoftSection[] = [];
        for (let i = 0; i < 14; i++) {
          s.push({ center: c.getPoint(i / 13), rx: 0.013, ry: 0.0032, squareness: 4 });
        }
        const m = new THREE.Mesh(buildLoftGeometry(s, 8), harnessMat);
        m.frustumCulled = false;
        harness.add(m);
      }
      const biner = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0065, 10, 24), metal);
      biner.position.copy(carabiner);
      biner.rotation.y = Math.PI / 2;
      biner.scale.y = 1.3;
      harness.add(biner);
    }
    // Chest strap webbing curved around rib cage
    const chestCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.155, -0.33, 0.12),
      new THREE.Vector3(-0.115, -0.325, 0.005),
      new THREE.Vector3(0, -0.32, -0.022),
      new THREE.Vector3(0.115, -0.325, 0.005),
      new THREE.Vector3(0.155, -0.33, 0.12),
    ]);
    const chestSecs: LoftSection[] = [];
    for (let i = 0; i < 24; i++) {
      chestSecs.push({ center: chestCurve.getPoint(i / 23), rx: 0.004, ry: 0.011, squareness: 3 });
    }
    const chestMesh = new THREE.Mesh(buildLoftGeometry(chestSecs, 10), harnessMat);
    harness.add(chestMesh);
    // Compact buckle on front of chest strap
    const buckle = new THREE.Mesh(
      new THREE.BoxGeometry(0.03, 0.022, 0.012),
      standardSmooth(0x30343c, 0.5),
    );
    buckle.position.set(0.03, -0.32, -0.024);
    harness.add(buckle);
    harness.traverse((o) => (o.frustumCulled = false));
    this.group.add(harness);
    return torso;
  }

  private buildFlightDeck(): THREE.Group {
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.072, 0.028), standardSmooth(0x171a20, 0.6));
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.052, 0.008), standardSmooth(0x2c313a, 0.5));
    bezel.position.z = 0.016;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(0.073, 0.0456),
      new THREE.MeshBasicMaterial({ map: this.screenTexture, toneMapped: false }),
    );
    face.position.z = 0.0205;
    const deck = new THREE.Group();
    deck.add(shell, bezel, face);
    // Velcro mounting straps around riser
    for (const y of [-0.025, 0.025]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.012, 0.042), shell.material);
      band.position.set(0, y, -0.006);
      deck.add(band);
    }
    deck.traverse((o) => (o.frustumCulled = false));
    return deck;
  }

  drawInstrument(d: InstrumentData): void {
    const ctx = this.screen.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#c5d1b8";
    ctx.fillRect(0, 0, 320, 200);
    ctx.fillStyle = "#18221a";
    ctx.font = "bold 20px monospace";
    ctx.textAlign = "left";
    ctx.fillText("ALT m", 12, 26);
    ctx.fillText("VARIO m/s", 172, 26);
    ctx.fillText("AIR km/h", 12, 126);
    ctx.fillText("AGL m", 172, 126);
    ctx.font = "bold 52px monospace";
    ctx.fillText(String(Math.round(d.altitude)), 12, 78);
    ctx.fillText(`${d.vario >= 0 ? "+" : ""}${d.vario.toFixed(1)}`, 165, 78);
    ctx.fillText(String(Math.round(d.airspeed * 3.6)), 12, 178);
    ctx.fillText(String(Math.round(d.agl)), 172, 178);
    ctx.fillRect(0, 98, 320, 3);
    ctx.fillRect(157, 0, 3, 200);
    this.screenTexture.needsUpdate = true;
  }

  update(pose: RigPose, spread: number): void {
    const yAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();
    const xAxis = new THREE.Vector3();
    const dorsal = new THREE.Vector3();
    const basis = new THREE.Matrix4();

    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      const brake = i === 0 ? pose.brakeLeft : pose.brakeRight;
      const breathe = Math.sin(pose.time * 1.6 + i * 1.4) * 0.0035 + Math.sin(pose.time * 7.3 + i * 3) * 0.0008;

      yAxis
        .set(side * lerp(-0.14, -0.12, brake), lerp(0.28, -0.34, brake), lerp(-0.95, -0.93, brake))
        .normalize();
      dorsal.set(side * 0.36, 1, 0.05).normalize();
      zAxis.copy(dorsal).addScaledVector(yAxis, -dorsal.dot(yAxis)).normalize();
      xAxis.crossVectors(yAxis, zAxis).normalize();
      basis.makeBasis(xAxis, yAxis, zAxis);

      const wrist = new THREE.Vector3(
        side * lerp(0.33, 0.25, brake) * spread - pose.weightShift * 0.02 + Math.sin(pose.time * 1.3 + i) * 0.003,
        lerp(-0.215, -0.53, brake) + breathe,
        lerp(-0.45, -0.32, brake) - Math.sin(brake * Math.PI) * 0.025,
      );

      const hand = this.hands[i];
      hand.position.copy(wrist);
      hand.quaternion.setFromRotationMatrix(basis);
      hand.updateMatrix();
      this.toggles[i].set(0, 0.091, 0.029).applyMatrix4(hand.matrix);

      // Sleeve from shoulder through IK elbow into the glove gauntlet
      const shoulder = new THREE.Vector3(side * 0.195, -0.215, 0.09);
      const sleeveEnd = new THREE.Vector3(0, -0.028, 0).applyMatrix4(hand.matrix);
      const elbowJoint = new THREE.Vector3();
      solveTwoBone(
        shoulder,
        sleeveEnd,
        UPPER_ARM,
        FOREARM,
        new THREE.Vector3(side * 1.0, -1.0, 0.2),
        elbowJoint,
        new THREE.Vector3(),
      );
      const shoulderTop = shoulder.clone().add(new THREE.Vector3(0, 0.03, 0.02));
      this.sleeves[i].update(
        [shoulderTop, shoulder.clone().lerp(elbowJoint, 0.5), elbowJoint, elbowJoint.clone().lerp(sleeveEnd, 0.52), sleeveEnd],
        (u) => {
          const base = catmull1D([0.064, 0.056, 0.048, 0.046, 0.041, 0.034, 0.027], u);
          return { rx: base, ry: base * 0.95, sq: 2.05, oy: Math.exp(-(((u - 0.66) / 0.1) ** 2)) * 0.003 };
        },
      );

      // Seated legs with exact bone lengths, shins extending forward-down
      const bar = pose.speedbar;
      const sway = Math.sin(pose.time * 1.15 + i) * 0.003;
      const hip = new THREE.Vector3(side * 0.11, -0.74, 0.04);
      const thighDir = new THREE.Vector3(
        side * lerp(0.085, 0.065, bar),
        lerp(0.27, 0.14, bar),
        -0.95,
      ).normalize();
      const knee = hip.clone().addScaledVector(thighDir, THIGH_L);
      const shinDir = new THREE.Vector3(
        side * lerp(0.07, 0.045, bar),
        lerp(-0.64, -0.42, bar),
        lerp(-0.76, -0.9, bar),
      ).normalize();
      const ankle = knee.clone().addScaledVector(shinDir, SHIN_L);
      ankle.y += sway;

      const forward = new THREE.Vector3(side * 0.05 - pose.weightShift * 0.03, lerp(0.08, -0.38, bar), -0.98).normalize();
      const zf = forward.clone().negate();
      const xf = new THREE.Vector3().crossVectors(UP, zf).normalize();
      const yf = new THREE.Vector3().crossVectors(zf, xf).normalize();
      const boot = this.boots[i];
      boot.position.copy(ankle);
      boot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xf, yf, zf));

      const cuffPoint = ankle.clone().addScaledVector(shinDir, -0.095);
      const hipInner = new THREE.Vector3(side * 0.055, -0.74, 0.08);
      this.trousers[i].update(
        [hipInner, hip.clone().lerp(knee, 0.5), knee, knee.clone().lerp(cuffPoint, 0.5), cuffPoint],
        (u) => {
          const base = catmull1D([0.09, 0.088, 0.078, 0.067, 0.068, 0.06, 0.053], u);
          const pocket = Math.pow(Math.sin(Math.PI * clamp((u - 0.225) / 0.185, 0, 1)), 1.2) * 0.022;
          const strap = u > 0.135 && u < 0.175 ? 1.05 : 1;
          return { rx: base * strap, ry: base * 0.96, sq: 2.15, ox: side * pocket };
        },
      );
    }

    // Flight instrument strapped to the left riser, facing the pilot's eye
    const riserCarabiner = new THREE.Vector3(-0.23, -0.5, -0.12);
    const riserTop = new THREE.Vector3(-0.37 * spread, 0.19, -0.5);
    const onRiser = riserCarabiner.clone().lerp(riserTop, 0.62);
    onRiser.x -= 0.014;
    const toEye = onRiser.clone().negate().normalize();
    const dx = new THREE.Vector3().crossVectors(UP, toEye).normalize();
    const dy = new THREE.Vector3().crossVectors(toEye, dx).normalize();
    this.deck.position.copy(onRiser);
    this.deck.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(dx, dy, toEye));
  }

  dispose(): void {
    this.screenTexture.dispose();
    for (const t of this.bumpTextures) t.dispose();
  }
}

/* -------------------------------------------------------------------------- */
/* Assembly                                                                   */
/* -------------------------------------------------------------------------- */
export class ParagliderGeometry {
  readonly root = new THREE.Group();
  readonly canopy: ProceduralCanopy;
  readonly rigging: ProceduralRigging;
  readonly pilot: ProceduralPilot;

  constructor(sunDirection: THREE.Vector3) {
    this.canopy = new ProceduralCanopy(sunDirection);
    this.rigging = new ProceduralRigging(this.canopy);
    this.pilot = new ProceduralPilot();
    this.root.add(this.canopy.group, this.rigging.group, this.pilot.group);
  }

  update(pose: RigPose): void {
    const spread = clamp(pose.aspect / 1.5, 0.42, 1);
    this.canopy.update(pose);
    this.pilot.update(pose, spread);
    this.rigging.update(pose, spread, this.pilot.toggles);
  }

  dispose(): void {
    this.canopy.dispose();
    this.pilot.dispose();
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}

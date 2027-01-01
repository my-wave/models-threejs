/** Headless checks: npm-free run with `npx tsx tests/sim.ts` */
import * as THREE from "three";
import { Weapon } from "../src/game/weapon/stateMachine";
import { CasingSim, initPhysics } from "../src/game/physics/casings";
import { STATICS, constrainPlayer, TARGETS } from "../src/game/world/layout";
import { aimPose, poseFrom } from "../src/game/weapon/pose";
import { CONFIG } from "../src/game/config";

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
let failures = 0;
const check = (name: string, ok: boolean, extra = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`);
  if (!ok) failures++;
};

/* ---------- 1. state machine ---------- */
function cycles(interruptChance: number) {
  const w = new Weapon(200);
  let shots = 0, ejects = 0, stuck = false, lost = false, illegal = false;
  for (let n = 0; n < 60 && !stuck; n++) {
    let guard = 0;
    const before = w.fired;
    w.trigger();
    if (w.fired !== before + 1) illegal = true;
    shots++;
    while (w.state !== "ready") {
      if (rnd() < 0.05) w.trigger();
      if (rnd() < 0.05 || w.state === "open" || w.state === "spent") w.reload();
      if (rnd() < interruptChance) w.interrupt();
      w.update(1 / 60);
      ejects += w.drain().filter((e) => e === "eject").length;
      if (w.accounted() !== w.total) lost = true;
      if (++guard > 5000) { stuck = true; break; }
    }
  }
  check(`60 shoot/reload cycles, interrupt chance ${interruptChance}`,
    !stuck && !lost && !illegal && w.fired === shots && ejects === shots,
    `fired=${w.fired} ejected=${ejects} reserve=${w.reserve}`);
}
cycles(0);
cycles(0.04);
{
  const w = new Weapon(0);
  w.trigger();
  for (let i = 0; i < 300; i++) { w.reload(); w.update(1 / 60); }
  w.trigger();
  check("last round, empty pouch", w.fired === 1 && w.accounted() === w.total && w.state === "spent");
}

{
  const w = new Weapon(5);
  w.trigger();
  w.reload(); // pressed during the recoil lock
  for (let i = 0; i < 300; i++) w.update(1 / 60);
  check("R during recoil is remembered", w.state === "ready" && w.accounted() === w.total);
}

/* ---------- 2. sights ---------- */
{
  const a = aimPose();
  const cam = new THREE.PerspectiveCamera(CONFIG.camera.aimFov, 16 / 9, CONFIG.camera.near, 150);
  cam.updateMatrixWorld();
  const project = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyQuaternion(a.quat).add(a.pos).project(cam);
  const front = project(0.8155, 0.0262);
  const notch = project(0.1805, 0.0264);
  check("front blade tip on screen centre", Math.hypot(front.x, front.y) < 1e-6);
  check("rear notch centred, shoulders level with blade", Math.abs(notch.x) < 1e-6 && Math.abs(notch.y) < 0.005, `y=${notch.y.toFixed(4)}`);
  for (const t of TARGETS) {
    // the bullet follows the view ray, so compare it with the blade tip's ray at range
    const tip = new THREE.Vector3(0.8155, 0.0262, 0).applyQuaternion(a.quat).add(a.pos);
    const err = tip.multiplyScalar(t.distance / -tip.z);
    check(`sight vs impact at ${t.distance} m`, Math.hypot(err.x, err.y) < 0.001, `${(Math.hypot(err.x, err.y) * 100).toFixed(4)} cm`);
  }
}

/* ---------- 3. casing physics ---------- */
await initPhysics();
function stress(label: string, violent: boolean, shots: number) {
  const sim = new CasingSim(STATICS);
  const C = CONFIG.casing;
  const poses = [aimPose(), poseFrom(CONFIG.poses.hip), poseFrom(CONFIG.poses.reload)];
  let overlapsAtSpawn = 0, belowFloor = 0, outside = 0, inRifle = 0, samples = 0;
  const player = new THREE.Vector3(0, 1.65, 0);
  const wp = new THREE.Vector3(), wq = new THREE.Quaternion();
  let yaw = 0, pitch = 0, lever = 0;
  const vel = new THREE.Vector3();
  for (let shot = 0; shot < shots; shot++) {
    const base = shot % 3 === 0 ? poses[0] : shot % 3 === 1 ? poses[1] : poses[2];
    for (let f = 0; f < 150; f++) {
      if (violent) {
        if (f % 12 === 0) vel.set((rnd() - 0.5) * 5, 0, (rnd() - 0.5) * 5);
        if (f % 7 === 0) { yaw += (rnd() - 0.5) * 2.6; pitch = (rnd() - 0.5) * 2.4; }
      } else yaw = shot * 0.9;
      player.addScaledVector(vel, 1 / 60);
      constrainPlayer(player, CONFIG.player.radius);
      const view = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, "YXZ"));
      wq.copy(view).multiply(base.quat);
      wp.copy(base.pos).applyQuaternion(view).add(player);
      lever = Math.min(1, f / 25);
      sim.update(1 / 60, wp, wq, lever);
      if (f === Math.ceil(25 * CONFIG.timing.extractAt)) {
        const p = new THREE.Vector3(-0.0355, 0.0098, 0);
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -0.21);
        const j = (a: number[], b: number[]) => new THREE.Vector3(a[0] + (rnd() - 0.5) * 2 * b[0], a[1] + (rnd() - 0.5) * 2 * b[1], a[2] + (rnd() - 0.5) * 2 * b[2]);
        // initial overlap test along the case axis
        const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
        for (const o of [-C.halfLength, 0, C.halfLength]) if (sim.rifleHit(p.clone().addScaledVector(ax, o), 0)) overlapsAtSpawn++;
        sim.eject(p, q, j(C.velocity, C.velocityJitter), j(C.spin, C.spinJitter));
      }
      for (const c of sim.casings) {
        samples++;
        if (c.pos.y < -0.001) belowFloor++;
        if (Math.abs(c.pos.x) > 7.001 || c.pos.z > 6.001 || c.pos.z < -56.001) outside++;
        // centre of a case must never be inside the rifle itself
        const local = c.pos.clone().sub(wp).applyQuaternion(wq.clone().invert());
        if (sim.rifleHit(local, -0.002)) inRifle++;
      }
    }
  }
  const resting = sim.casings.filter((c) => c.stage === "world" && c.pos.y < 0.05).length;
  check(`${label}: no spawn overlap`, overlapsAtSpawn === 0, `${overlapsAtSpawn}`);
  check(`${label}: never below floor / outside walls`, belowFloor === 0 && outside === 0, `floor=${belowFloor} walls=${outside}`);
  check(`${label}: never inside rifle`, inRifle / samples < 1e-4, `${inRifle}/${samples} samples, guard bounces=${sim.guardHits}`);
  console.log(`      cases at rest on floor: ${resting}/${sim.casings.length}, still in gun: ${sim.casings.filter((c) => c.stage === "gun").length}`);
}
stress("steady", false, 30);
stress("running + fast turns + aiming", true, 60);

console.log(failures ? `${failures} FAILURE(S)` : "all checks passed");
process.exit(failures ? 1 : 0);

/**
 * Every tunable value lives here. Units: metres, seconds, degrees.
 * NOTE: the reference video could not be viewed, so all *timings* are placeholders.
 * Rifle-local axes: +X muzzle, +Y up, +Z right side. Origin = breech face on bore axis.
 * Camera axes: +X right, +Y up, -Z forward.
 */
export type V3 = [number, number, number];
export type PoseCfg = { pos: V3; dir: V3; up: V3 };

export const CONFIG = {
  player: {
    eyeHeight: 1.65,
    walkSpeed: 2.6,
    sprintSpeed: 4.4,
    aimSpeedScale: 0.5,
    mouseSensitivity: 0.0022,
    aimSensitivityScale: 0.6,
    /** distance kept from walls/props so the 1.2 m of rifle ahead of the eye never enters them */
    radius: 1.3,
  },
  camera: { hipFov: 70, aimFov: 40, near: 0.01, far: 150 },
  /** top of the front blade: the sight line is this far above the bore */
  sight: { height: 0.0262, eyeX: -0.235 },
  aim: { time: 0.28 },
  poses: {
    /** breech-face position in camera space + barrel direction + rifle up vector */
    hip: { pos: [0.105, -0.128, -0.34], dir: [-0.105, 0.06, -1], up: [-0.06, 1, 0] } as PoseCfg,
    /** reload pose, taken from the two reload stills of the reference */
    reload: { pos: [-0.06, -0.105, -0.37], dir: [-0.62, 0.55, -0.56], up: [0.4, 0.75, 0.52] } as PoseCfg,
  },
  timing: {
    fireLock: 0.35,
    leverOpen: 0.42,
    insert: 1.05,
    leverClose: 0.38,
    /** fraction of the lever stroke at which the extractor throws the case (30 of 35 degrees) */
    extractAt: 30 / 35,
    /** fractions of the insert phase */
    grabAt: 0.3,
    seatAt: 0.82,
    reloadPoseBlend: 0.26,
  },
  ammo: { reserve: 60 },
  recoil: {
    cameraPitch: 5.5,
    cameraYaw: 1.1,
    /** fraction of the climb that is not recovered */
    cameraKeep: 0.18,
    cameraAttack: 22,
    cameraRecover: 4.2,
    weaponBack: 0.075,
    weaponBackAimed: 0.035,
    weaponPitch: 9,
    weaponPitchAimed: 4.5,
    weaponRoll: 3.5,
    stiffness: 130,
    damping: 17,
    fovPunch: 3,
  },
  ballistics: { hipSpread: 1.0, range: 120 },
  flash: { duration: 0.06, lightIntensity: 16, lightDuration: 0.1 },
  smoke: {
    maxParticles: 700,
    jet: 18,
    cloud: 26,
    linger: 12,
    /** swirl strength that breaks the cloud into wisps (m/s^2) */
    turbulence: 0.55,
    breechPuffs: 7,
    wind: [0.16, 0.02, 0.05] as V3,
    softness: 0.35,
    opacity: 1,
  },
  casing: {
    step: 1 / 240,
    radius: 0.0095,
    halfLength: 0.0295,
    mass: 0.017,
    restitution: 0.38,
    friction: 0.45,
    /** ejection velocity in rifle space (m/s) and random spread */
    velocity: [-1.55, 1.9, 0.08] as V3,
    velocityJitter: [0.25, 0.3, 0.16] as V3,
    spin: [2, 3, 16] as V3,
    spinJitter: [4, 5, 7] as V3,
    max: 40,
  },
  debug: { slowMotion: 0.12 },
  audio: { master: 0.8 },
};

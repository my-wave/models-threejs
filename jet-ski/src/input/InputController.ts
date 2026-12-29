// src/input/InputController.ts
import type { InputState } from '../types';

const DEAD_ZONE = 0.12;
const CAPTURED = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyV', 'KeyR', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

/** Radial dead zone with rescaling so output starts at 0. */
function deadZone(v: number): number {
  const a = Math.abs(v);
  return a < DEAD_ZONE ? 0 : (Math.sign(v) * (a - DEAD_ZONE)) / (1 - DEAD_ZONE);
}

const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));
const approach = (current: number, target: number, rate: number, dt: number): number =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

/** Keyboard, mouse-orbit and gamepad input normalised into an {@link InputState}. */
export class InputController {
  private readonly state: InputState = {
    throttle: 0, brake: 0, steer: 0, lean: 0, leanIn: 0, stand: false,
    cameraToggle: false, reset: false, orbitX: 0, orbitY: 0,
  };
  private readonly keys = new Set<string>();
  private readonly pointerTarget: HTMLElement;
  private stand = false;
  private pendingToggle = false;
  private pendingReset = false;
  private dragging = false;
  private dragX = 0;
  private dragY = 0;
  private padY = false;
  private padA = false;
  private padBack = false;

  public constructor(pointerTarget: HTMLElement) {
    this.pointerTarget = pointerTarget;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    pointerTarget.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  /**
   * Poll devices and return the smoothed state. The returned object is reused.
   * @param dt frame time [s]
   */
  public sample(dt: number): Readonly<InputState> {
    const k = this.keys;
    const down = (a: string, b: string): number => (k.has(a) || k.has(b) ? 1 : 0);
    let throttle = down('KeyW', 'ArrowUp');
    let brake = down('KeyS', 'ArrowDown');
    let steer = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
    let leanIn = down('ShiftLeft', 'ShiftRight');
    let lean = 0;
    let orbitX = 0;
    let orbitY = 0;

    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      const button = (i: number): number => pad.buttons[i]?.value ?? 0;
      throttle = Math.max(throttle, button(7) > 0.05 ? button(7) : 0);
      brake = Math.max(brake, button(6) > 0.05 ? button(6) : 0);
      steer += deadZone(pad.axes[0] ?? 0);
      lean += button(5) - button(4);
      leanIn = Math.max(leanIn, Math.abs(button(5) - button(4)));
      orbitX += deadZone(pad.axes[2] ?? 0);
      orbitY += deadZone(pad.axes[3] ?? 0);
      const y = button(3) > 0.5;
      const a = button(0) > 0.5;
      const back = button(8) > 0.5;
      if (y && !this.padY) this.pendingToggle = true;
      if (a && !this.padA) this.stand = !this.stand;
      if (back && !this.padBack) this.pendingReset = true;
      this.padY = y;
      this.padA = a;
      this.padBack = back;
      break;
    }

    const s = this.state;
    s.throttle = approach(s.throttle, Math.min(1, throttle), 14, dt);
    s.brake = approach(s.brake, Math.min(1, brake), 14, dt);
    s.steer = approach(s.steer, clamp1(steer), 9, dt);
    s.lean = approach(s.lean, clamp1(lean), 9, dt);
    s.leanIn = approach(s.leanIn, Math.min(1, leanIn), 8, dt);
    const perSecond = Math.max(dt, 1e-3) * 600;
    s.orbitX = clamp1(orbitX + this.dragX / perSecond);
    s.orbitY = clamp1(orbitY + this.dragY / perSecond);
    this.dragX = this.dragY = 0;
    s.stand = this.stand;
    s.cameraToggle = this.pendingToggle;
    s.reset = this.pendingReset;
    this.pendingToggle = this.pendingReset = false;
    return s;
  }

  /** Remove every listener. */
  public dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.pointerTarget.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || !CAPTURED.has(e.code)) return;
    e.preventDefault();
    this.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyV') this.pendingToggle = true;
    if (e.code === 'KeyR') this.pendingReset = true;
    if (e.code === 'Space') this.stand = !this.stand;
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly onBlur = (): void => {
    this.keys.clear();
    this.dragging = false;
  };

  private readonly onPointerDown = (): void => {
    this.dragging = true;
  };

  private readonly onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragX += e.movementX;
    this.dragY += e.movementY;
  };

  private readonly onPointerUp = (): void => {
    this.dragging = false;
  };
}
